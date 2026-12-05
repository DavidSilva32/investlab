import { ApplicationError } from "@/backend/errors/application-error";
import { DataSourceRefreshRepository } from "@/backend/repositories/data-source-refresh.repository";
import { upstreamRetryDate } from "@/lib/http/retry-after";

export class BrapiRefreshGateService {
  constructor(
    private readonly source: Pick<
      DataSourceRefreshRepository,
      "claimBrapiQuotes" | "finishBrapiQuotes" | "getBrapiQuotesStatus"
    > = new DataSourceRefreshRepository(),
  ) {}

  async run<T>(
    operation: () => Promise<T>,
    persisted?: (result: T) => boolean,
  ) {
    const token = await this.source.claimBrapiQuotes();
    if (!token) {
      const retryAt = (await this.source.getBrapiQuotesStatus())?.retryAfter;
      const retryMs = retryAt ? retryAt.getTime() - Date.now() : 0;
      if (retryMs > 0) {
        throw new ApplicationError(
          "A BRAPI limitou novas consultas.",
          429,
          Math.ceil(retryMs / 1000),
        );
      }
      throw new ApplicationError(
        "Uma atualização de cotações já está em andamento.",
        409,
      );
    }
    let outcome: Parameters<
      DataSourceRefreshRepository["finishBrapiQuotes"]
    >[1] = {
      status: "FAILED",
      retryAfter: null,
    };
    try {
      const result = await operation();
      outcome = persisted?.(result)
        ? { status: "COMPLETED" }
        : { status: "COMPLETED", recordSuccess: false };
      return result;
    } catch (error) {
      if (error instanceof ApplicationError && error.statusCode === 429) {
        outcome = {
          status: "FAILED",
          retryAfter: upstreamRetryDate(error.retryAfterSeconds),
        };
      }
      throw error;
    } finally {
      await this.source.finishBrapiQuotes(token, outcome);
    }
  }
}
