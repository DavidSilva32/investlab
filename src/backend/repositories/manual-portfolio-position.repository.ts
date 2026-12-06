import { and, desc, eq, sql } from "drizzle-orm";
import { ApplicationError } from "@/backend/errors/application-error";
import {
  mcpMutationReplaysRepository,
  type McpMutationKey,
} from "@/backend/repositories/mcp-mutation-replays.repository";
import { activeReconciliationLinks } from "@/backend/services/position-reconciliation";
import { getDatabaseClient } from "@/infrastructure/database/client";
import { logger } from "@/infrastructure/logging/logger";
import { requireDataOwnerId } from "@/infrastructure/auth/data-owner-context";
import {
  manualPortfolioAdjustmentEvents,
  manualPortfolioPositionSnapshots,
  manualPortfolioPositions,
  portfolioAssetClassifications,
  positionReconciliationEvents,
} from "@/infrastructure/database/schema";

type DatabaseTransaction = Parameters<
  Parameters<ReturnType<typeof getDatabaseClient>["transaction"]>[0]
>[0];

function saoPauloCalendarDate(value: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(value);
  const date = Object.fromEntries(
    parts
      .filter(({ type }) => type !== "literal")
      .map(({ type, value: part }) => [type, part]),
  ) as Record<"year" | "month" | "day", string>;
  return `${date.year}-${date.month}-${date.day}`;
}

export type ManualPortfolioPositionClassification = {
  assetClass: string | null;
  subClass: string | null;
  geography: string | null;
};

export type ManualPortfolioPositionInput = Pick<
  typeof manualPortfolioPositions.$inferInsert,
  | "id"
  | "assetKey"
  | "product"
  | "assetCode"
  | "institution"
  | "quantity"
  | "currency"
  | "unitPrice"
  | "totalValue"
  | "valueBasis"
  | "positionDate"
  | "convertedValueBrl"
  | "conversionDate"
  | "informationalCdiPercentage"
>;

export type ManualPositionReplayResult = {
  position: Record<string, unknown>;
  classification: ManualPortfolioPositionClassification;
};

export class ManualPortfolioPositionRepository {
  private async recordSnapshot(
    transaction: DatabaseTransaction,
    position: typeof manualPortfolioPositions.$inferSelect,
    status: "ACTIVE" | "DELETED",
    recordedAt: Date,
  ) {
    await transaction
      .insert(manualPortfolioPositionSnapshots)
      .values({
        userId: position.userId,
        assetKey: position.assetKey,
        product: position.product,
        assetCode: position.assetCode,
        currency: position.currency,
        totalValue: position.totalValue,
        convertedValueBrl: position.convertedValueBrl,
        positionDate: position.positionDate,
        conversionDate: position.conversionDate,
        valueBasis: position.valueBasis,
        status,
        recordedAt,
      })
      .onConflictDoNothing({
        target: [
          manualPortfolioPositionSnapshots.userId,
          manualPortfolioPositionSnapshots.assetKey,
          manualPortfolioPositionSnapshots.recordedAt,
        ],
      });
  }

  async list(
    requestId?: string,
    reader: Pick<
      ReturnType<typeof getDatabaseClient>,
      "select"
    > = getDatabaseClient(),
  ) {
    const userId = requireDataOwnerId();
    try {
      return await reader
        .select()
        .from(manualPortfolioPositions)
        .where(eq(manualPortfolioPositions.userId, userId))
        .orderBy(
          manualPortfolioPositions.product,
          desc(manualPortfolioPositions.updatedAt),
        );
    } catch (error) {
      logger.error("manual_portfolio_positions_query_failed", {
        requestId,
        error,
      });
      throw error;
    }
  }

  async listSnapshots(
    requestId?: string,
    reader: Pick<
      ReturnType<typeof getDatabaseClient>,
      "select"
    > = getDatabaseClient(),
  ) {
    const userId = requireDataOwnerId();
    try {
      return await reader
        .select()
        .from(manualPortfolioPositionSnapshots)
        .where(eq(manualPortfolioPositionSnapshots.userId, userId))
        .orderBy(
          manualPortfolioPositionSnapshots.recordedAt,
          manualPortfolioPositionSnapshots.assetKey,
        );
    } catch (error) {
      logger.error("manual_portfolio_position_snapshots_query_failed", {
        requestId,
        error,
      });
      throw error;
    }
  }

  async create(
    input: ManualPortfolioPositionInput,
    requestId?: string,
    classification?: ManualPortfolioPositionClassification,
    idempotency?: McpMutationKey,
  ) {
    const userId = requireDataOwnerId();
    try {
      return await getDatabaseClient().transaction(async (transaction) => {
        if (idempotency) {
          const reservation = await mcpMutationReplaysRepository.reserve(
            transaction,
            idempotency,
          );
          if (reservation.replayed) {
            return {
              mcpReplayResult: reservation.result as ManualPositionReplayResult,
            };
          }
        }
        await transaction.execute(
          sql`LOCK TABLE ${manualPortfolioPositions}, ${positionReconciliationEvents} IN SHARE ROW EXCLUSIVE MODE`,
        );
        const [position] = await transaction
          .insert(manualPortfolioPositions)
          .values({ ...input, userId })
          .returning();
        await this.recordSnapshot(
          transaction,
          position,
          "ACTIVE",
          position.createdAt,
        );
        if (classification) {
          await transaction
            .insert(portfolioAssetClassifications)
            .values({
              assetKey: input.assetKey,
              userId,
              ...classification,
            })
            .onConflictDoUpdate({
              target: [
                portfolioAssetClassifications.userId,
                portfolioAssetClassifications.assetKey,
              ],
              set: {
                assetClass: sql.raw('excluded."assetClass"'),
                subClass: sql.raw('excluded."subClass"'),
                geography: sql.raw('excluded."geography"'),
                updatedAt: new Date(),
              },
              setWhere: eq(portfolioAssetClassifications.userId, userId),
            });
        }
        if (idempotency) {
          const replayResult = {
            position,
            classification: classification ?? {
              assetClass: null,
              subClass: null,
              geography: null,
            },
          };
          await mcpMutationReplaysRepository.complete(
            transaction,
            idempotency,
            {
              ...replayResult,
            },
          );
          return { mcpReplayResult: replayResult };
        }
        return position;
      });
    } catch (error) {
      logger.error("manual_portfolio_position_create_failed", {
        requestId,
        error,
      });
      throw error;
    }
  }

  async update(
    id: string,
    input: Omit<ManualPortfolioPositionInput, "id" | "assetKey">,
    requestId?: string,
    classification?: ManualPortfolioPositionClassification,
    expectedUpdatedAt?: Date,
    idempotency?: McpMutationKey,
  ) {
    const userId = requireDataOwnerId();
    try {
      return await getDatabaseClient().transaction(async (transaction) => {
        if (idempotency) {
          const reservation = await mcpMutationReplaysRepository.reserve(
            transaction,
            idempotency,
          );
          if (reservation.replayed) {
            return {
              mcpReplayResult: reservation.result as ManualPositionReplayResult,
            };
          }
        }
        await transaction.execute(
          sql`LOCK TABLE ${manualPortfolioPositions}, ${positionReconciliationEvents} IN SHARE ROW EXCLUSIVE MODE`,
        );
        const [previous] = await transaction
          .select()
          .from(manualPortfolioPositions)
          .where(
            and(
              eq(manualPortfolioPositions.id, id),
              eq(manualPortfolioPositions.userId, userId),
            ),
          )
          .for("update")
          .limit(1);
        if (!previous) {
          if (idempotency) {
            throw new ApplicationError("Esta posição não existe mais.", 404);
          }
          return null;
        }
        if (
          expectedUpdatedAt &&
          previous.updatedAt.getTime() !== expectedUpdatedAt.getTime()
        ) {
          throw new ApplicationError(
            "A posição mudou desde a última consulta. Atualize a lista antes de salvar.",
            409,
          );
        }
        const reconciliationEvents = await transaction
          .select()
          .from(positionReconciliationEvents)
          .where(
            and(
              eq(
                positionReconciliationEvents.manualAssetKey,
                previous.assetKey,
              ),
              eq(positionReconciliationEvents.userId, userId),
            ),
          )
          .orderBy(
            desc(positionReconciliationEvents.recordedAt),
            desc(positionReconciliationEvents.id),
          );
        if (
          activeReconciliationLinks(
            reconciliationEvents,
            saoPauloCalendarDate(new Date()),
          ).length &&
          (input.assetCode !== previous.assetCode ||
            input.institution !== previous.institution ||
            input.currency !== previous.currency ||
            input.product !== previous.product)
        ) {
          throw new ApplicationError(
            "Desfaça a conciliação antes de alterar a identidade desta posição.",
            409,
          );
        }
        const hasEconomicChange =
          input.quantity !== previous.quantity ||
          input.unitPrice !== previous.unitPrice ||
          input.totalValue !== previous.totalValue ||
          input.currency !== previous.currency ||
          input.convertedValueBrl !== previous.convertedValueBrl;
        await this.recordSnapshot(
          transaction,
          previous,
          "ACTIVE",
          previous.updatedAt,
        );
        const updatedAt = new Date(
          Math.max(Date.now(), previous.updatedAt.getTime() + 1),
        );
        const [position] = await transaction
          .update(manualPortfolioPositions)
          .set({ ...input, updatedAt })
          .where(
            and(
              eq(manualPortfolioPositions.id, id),
              eq(manualPortfolioPositions.userId, userId),
            ),
          )
          .returning();
        if (!position) {
          if (idempotency) {
            throw new ApplicationError("Esta posição não existe mais.", 404);
          }
          return null;
        }
        await this.recordSnapshot(
          transaction,
          position,
          "ACTIVE",
          position.updatedAt,
        );
        if (hasEconomicChange) {
          await transaction.insert(manualPortfolioAdjustmentEvents).values({
            assetKey: position.assetKey,
            userId,
            eventType: "NEUTRAL_ADJUSTMENT",
            previousQuantity: previous.quantity,
            quantity: position.quantity,
            previousUnitPrice: previous.unitPrice,
            unitPrice: position.unitPrice,
            previousTotalValue: previous.totalValue,
            totalValue: position.totalValue,
            previousCurrency: previous.currency,
            currency: position.currency,
            previousValueBasis: previous.valueBasis,
            valueBasis: position.valueBasis,
            previousPositionDate: previous.positionDate,
            positionDate: position.positionDate,
            previousConvertedValueBrl: previous.convertedValueBrl,
            convertedValueBrl: position.convertedValueBrl,
            previousConversionDate: previous.conversionDate,
            conversionDate: position.conversionDate,
            recordedAt: position.updatedAt,
            requestId: requestId ?? null,
          });
        }
        if (classification) {
          await transaction
            .insert(portfolioAssetClassifications)
            .values({
              assetKey: position.assetKey,
              userId,
              ...classification,
            })
            .onConflictDoUpdate({
              target: [
                portfolioAssetClassifications.userId,
                portfolioAssetClassifications.assetKey,
              ],
              set: {
                assetClass: sql.raw('excluded."assetClass"'),
                subClass: sql.raw('excluded."subClass"'),
                geography: sql.raw('excluded."geography"'),
                updatedAt: new Date(),
              },
              setWhere: eq(portfolioAssetClassifications.userId, userId),
            });
        }
        if (idempotency) {
          const [savedClassification] = await transaction
            .select()
            .from(portfolioAssetClassifications)
            .where(
              and(
                eq(portfolioAssetClassifications.userId, userId),
                eq(portfolioAssetClassifications.assetKey, position.assetKey),
              ),
            )
            .limit(1);
          const replayResult = {
            position,
            classification: classification ??
              savedClassification ?? {
                assetClass: null,
                subClass: null,
                geography: null,
              },
          };
          await mcpMutationReplaysRepository.complete(
            transaction,
            idempotency,
            replayResult,
          );
          return { mcpReplayResult: replayResult };
        }
        return position;
      });
    } catch (error) {
      logger.error("manual_portfolio_position_update_failed", {
        requestId,
        error,
      });
      throw error;
    }
  }

  async delete(
    id: string,
    requestId?: string,
    expectedUpdatedAt?: Date,
    mcpMutation?: {
      key: McpMutationKey;
      replayResult: unknown;
    },
  ) {
    const userId = requireDataOwnerId();
    try {
      return await getDatabaseClient().transaction(async (transaction) => {
        if (mcpMutation) {
          const reservation = await mcpMutationReplaysRepository.reserve(
            transaction,
            mcpMutation.key,
          );
          if (reservation.replayed) {
            return { mcpReplayResult: reservation.result };
          }
        }
        await transaction.execute(
          sql`LOCK TABLE ${manualPortfolioPositions}, ${positionReconciliationEvents} IN SHARE ROW EXCLUSIVE MODE`,
        );
        const [position] = await transaction
          .select()
          .from(manualPortfolioPositions)
          .where(
            and(
              eq(manualPortfolioPositions.id, id),
              eq(manualPortfolioPositions.userId, userId),
            ),
          )
          .for("update")
          .limit(1);
        if (!position) {
          if (mcpMutation) {
            throw new ApplicationError("Esta posição não existe mais.", 404);
          }
          return null;
        }
        if (
          expectedUpdatedAt &&
          position.updatedAt.getTime() !== expectedUpdatedAt.getTime()
        ) {
          throw new ApplicationError(
            "A posição mudou desde a última consulta. Atualize a lista antes de excluir.",
            409,
          );
        }
        await this.recordSnapshot(
          transaction,
          position,
          "ACTIVE",
          position.updatedAt,
        );
        const recordedAt = new Date(
          Math.max(Date.now(), position.updatedAt.getTime() + 1),
        );
        await this.recordSnapshot(
          transaction,
          {
            ...position,
            positionDate: saoPauloCalendarDate(recordedAt),
          },
          "DELETED",
          recordedAt,
        );
        const [deleted] = await transaction
          .delete(manualPortfolioPositions)
          .where(
            and(
              eq(manualPortfolioPositions.id, id),
              eq(manualPortfolioPositions.userId, userId),
            ),
          )
          .returning({ id: manualPortfolioPositions.id });
        if (deleted && mcpMutation) {
          await mcpMutationReplaysRepository.complete(
            transaction,
            mcpMutation.key,
            mcpMutation.replayResult,
          );
        }
        return deleted ?? null;
      });
    } catch (error) {
      logger.error("manual_portfolio_position_delete_failed", {
        requestId,
        error,
      });
      throw error;
    }
  }
}

export const manualPortfolioPositionRepository =
  new ManualPortfolioPositionRepository();
