import { ApplicationError } from "@/backend/errors/application-error";
import { upstreamRetryDate } from "@/lib/http/retry-after";
import { DataSourceRefreshRepository } from "@/backend/repositories/data-source-refresh.repository";

/** Registry and screener archives use the same source slot as issuer refreshes.
 * Finishing an archive read alone does not mean any company data was saved.
 */
export class CvmArchiveAccessService {
  constructor(
    private readonly source: Pick<
      DataSourceRefreshRepository,
      "claimCvmStatements" | "finishCvmStatements"
    > = new DataSourceRefreshRepository(),
  ) {}

  async read<T>(readArchive: () => Promise<T>): Promise<T> {
    const token = await this.source.claimCvmStatements();
    if (!token) {
      throw new ApplicationError(
        "A CVM já está em atualização. Os dados salvos continuam disponíveis.",
        409,
      );
    }
    let readSucceeded = false;
    let retryAfter: Date | null = null;
    try {
      const archive = await readArchive();
      readSucceeded = true;
      return archive;
    } catch (error) {
      if (error instanceof ApplicationError && error.statusCode === 429) {
        retryAfter = upstreamRetryDate(error.retryAfterSeconds);
      }
      throw error;
    } finally {
      await this.source.finishCvmStatements(
        token,
        readSucceeded
          ? { status: "COMPLETED", recordSuccess: false }
          : { status: "FAILED", retryAfter },
      );
    }
  }
}
