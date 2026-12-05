import { getDatabaseClient } from "@/infrastructure/database/client";
import { DataSourceRefreshRepository } from "./data-source-refresh.repository";
import { StockFundamentalsRepository } from "./stock-fundamentals.repository";

class ReservationUnavailable extends Error {}

/**
 * Reserve the CVM source and the identified issuer together. A rejected issuer
 * rolls back even the source-status update, preserving the last real attempt.
 * Fetches and other external work must run only after the transaction commits.
 */
export class CvmRefreshAdmissionRepository {
  constructor(
    private readonly source = new DataSourceRefreshRepository(),
    private readonly issuers = new StockFundamentalsRepository(),
  ) {}

  async claim({
    ticker,
    cnpj,
    sourceVersion,
    mode,
  }: {
    ticker: string;
    cnpj: string;
    sourceVersion: string;
    mode: "scheduled" | "admin";
  }) {
    try {
      return await getDatabaseClient().transaction(async (tx) => {
        const sourceToken = await this.source.claimCvmStatements(tx);
        if (!sourceToken) return { status: "source_busy" } as const;

        const issuerToken = await this.issuers.claimRefresh(
          ticker,
          cnpj,
          sourceVersion,
          mode,
          tx,
        );
        if (!issuerToken) throw new ReservationUnavailable();
        return { status: "reserved", sourceToken, issuerToken } as const;
      });
    } catch (error) {
      if (!(error instanceof ReservationUnavailable)) throw error;
      return { status: "issuer_not_due" } as const;
    }
  }
}
