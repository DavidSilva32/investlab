import { ApplicationError } from "@/backend/errors/application-error";
import { expect, it, vi } from "vitest";
import { CvmArchiveAccessService } from "@/backend/services/cvm-archive-access.service";

it("does not access CVM archives if the shared slot is occupied", async () => {
  const read = vi.fn();
  const finishCvmStatements = vi.fn();
  const service = new CvmArchiveAccessService({
    claimCvmStatements: vi.fn().mockResolvedValue(null),
    finishCvmStatements,
  });
  await expect(service.read(read)).rejects.toMatchObject({ statusCode: 409 });
  expect(read).not.toHaveBeenCalled();
  expect(finishCvmStatements).not.toHaveBeenCalled();
});

it("releases an archive read without changing the last successful database update", async () => {
  const read = vi.fn().mockResolvedValue(["archive-rows"]);
  const finishCvmStatements = vi.fn().mockResolvedValue(true);
  const service = new CvmArchiveAccessService({
    claimCvmStatements: vi.fn().mockResolvedValue("lease"),
    finishCvmStatements,
  });
  await expect(service.read(read)).resolves.toEqual(["archive-rows"]);
  expect(finishCvmStatements).toHaveBeenCalledWith("lease", {
    status: "COMPLETED",
    recordSuccess: false,
  });
});

it("releases the slot without recording any success if an archive read fails", async () => {
  const read = vi.fn().mockRejectedValue(new Error("archive error"));
  const finishCvmStatements = vi.fn().mockResolvedValue(true);
  const service = new CvmArchiveAccessService({
    claimCvmStatements: vi.fn().mockResolvedValue("lease"),
    finishCvmStatements,
  });
  await expect(service.read(read)).rejects.toThrow("archive error");
  expect(finishCvmStatements).toHaveBeenCalledWith("lease", {
    status: "FAILED",
    retryAfter: null,
  });
});

it.each([
  new ApplicationError("limitou", 429, 60),
  new ApplicationError("falhou", 503),
])("only applies an upstream delay for a rate limit", async (error) => {
  const finishCvmStatements = vi.fn().mockResolvedValue(true);
  const service = new CvmArchiveAccessService({
    claimCvmStatements: vi.fn().mockResolvedValue("lease"),
    finishCvmStatements,
  });
  await expect(
    service.read(async () => {
      throw error;
    }),
  ).rejects.toBe(error);
  expect(finishCvmStatements).toHaveBeenCalledWith("lease", {
    status: "FAILED",
    retryAfter: error.statusCode === 429 ? expect.any(Date) : null,
  });
});
