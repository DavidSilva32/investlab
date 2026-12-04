import { createHmac, randomBytes } from "node:crypto";

import {
  getCurrentLogContext,
  runWithLogContext,
} from "@/infrastructure/logging/request-context";

type LogContext = {
  error?: unknown;
  [key: string]: unknown;
};

const errorTypes = new Set([
  "ApplicationError",
  "DatabaseError",
  "DrizzleQueryError",
  "Error",
  "RangeError",
  "ReferenceError",
  "SyntaxError",
  "TypeError",
  "UnknownError",
  "ZodError",
]);
const methods = new Set([
  "DELETE",
  "GET",
  "HEAD",
  "OPTIONS",
  "PATCH",
  "POST",
  "PUT",
]);
const modules = new Set([
  "admin",
  "analyses",
  "auth",
  "billing",
  "cdb-rates",
  "cron",
  "emergency-reserve",
  "finance-capacity",
  "finance-close",
  "finance-overview",
  "financial-categories",
  "financial-entries",
  "financial-entry-relations",
  "financial-recurrences",
  "financial-statement-import",
  "imports",
  "learning",
  "portfolio",
  "positions",
  "privacy",
  "proventos",
  "screener",
  "settings",
  "unknown",
  "webhooks",
]);
const statusLabels = new Set([
  "available",
  "closed",
  "completed",
  "failed",
  "idle",
  "no_history",
  "open",
  "pending",
  "ready",
  "running",
  "skipped",
  "success",
  "unavailable",
]);
const numericFields = [
  "activeFilterCount",
  "alreadyImported",
  "assetClasses",
  "assets",
  "bytesRead",
  "cacheReadMs",
  "cachedPeriods",
  "calculationMs",
  "completedFiles",
  "count",
  "duplicatesSkipped",
  "durationMs",
  "expectedProfileCount",
  "factCount",
  "fundamentals",
  "fundamentalsLoadMs",
  "fundamentalsRefreshMs",
  "httpStatus",
  "imported",
  "issuerCount",
  "issuerMetadataMs",
  "marketProviderMs",
  "matchedRows",
  "matchedSecurities",
  "metadataReadMs",
  "missingFactCount",
  "movements",
  "normalizationMs",
  "normalizedPeriods",
  "objectives",
  "occurrences",
  "opportunities",
  "page",
  "pageSize",
  "periods",
  "persistedFactCount",
  "points",
  "positionCount",
  "positions",
  "queryLength",
  "quoteFallbackMs",
  "quoteMs",
  "rates",
  "records",
  "recurrences",
  "refreshMs",
  "repositoryReadMs",
  "requestedAssets",
  "requestedTickers",
  "resultCount",
  "results",
  "retryAfterSeconds",
  "rows",
  "scenarios",
  "selectedTickerCount",
  "series",
  "shareClassReconciliationCount",
  "status",
  "statusCount",
  "streamWaitMs",
  "timeToHeadersMs",
  "totalMs",
  "unzipProcessingMs",
  "year",
];
const booleanFields = [
  "available",
  "cacheIdentityMatches",
  "cacheValid",
  "claimed",
  "cnpjAvailable",
  "cnpjMatches",
  "complete",
  "configured",
  "cvmCodeMatches",
  "fenced",
  "fundamentalsCacheHit",
  "fundamentalsIsStale",
  "hasCdi",
  "hasIpca",
  "hasObservedBalance",
  "hasSelic",
  "latestPeriodMatches",
  "mapped",
  "marketCapIdentityVerified",
  "marketDataFallbackAttempted",
  "marketDataFallbackAvailable",
  "marketDataIdentityVerified",
  "quoteAvailable",
  "requiredAccountMatches",
];
const uuidV4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const customIdKey = randomBytes(32);
const routeTemplateFormat =
  /^\/api(?:\/(?:[a-z0-9-]+|\[[a-zA-Z0-9.]+\]|\.well-known))*$/;

function safeErrorType(type: unknown) {
  return typeof type === "string" && errorTypes.has(type)
    ? type
    : "UnknownError";
}

function sanitize(context: LogContext, serverRequestId: unknown) {
  const result: Record<string, string | number | boolean> = {};

  if (
    typeof context.requestId === "string" &&
    context.requestId.length <= 128
  ) {
    // Keep server-generated IDs only when their provenance is known. Request IDs
    // supplied by clients are fingerprinted even if they look like UUIDs.
    result.requestId =
      serverRequestId === context.requestId && uuidV4.test(context.requestId)
        ? context.requestId
        : `trace-${createHmac("sha256", customIdKey).update(context.requestId).digest("hex").slice(0, 24)}`;
  }
  if (typeof context.method === "string" && methods.has(context.method)) {
    result.method = context.method;
  }
  if (typeof context.module === "string" && modules.has(context.module)) {
    result.module = context.module;
  }
  if (
    typeof context.routeTemplate === "string" &&
    context.routeTemplate.length <= 192 &&
    routeTemplateFormat.test(context.routeTemplate)
  ) {
    result.route = context.routeTemplate;
  }
  if (context.reason === "unauthenticated") {
    result.reason = context.reason;
  }
  if (context.errorType !== undefined) {
    result.errorType = safeErrorType(context.errorType);
  }

  for (const field of numericFields) {
    const value = context[field];
    if (
      typeof value === "number" &&
      Number.isSafeInteger(value) &&
      value >= 0
    ) {
      result[field] = value;
    }
  }
  if (typeof context.status === "string" && statusLabels.has(context.status)) {
    result.status = context.status;
  }
  for (const field of booleanFields) {
    const value = context[field];
    if (typeof value === "boolean") result[field] = value;
  }

  return result;
}

function write(
  level: "info" | "warn" | "error",
  event: string,
  context: LogContext = {},
) {
  // Error messages, stacks, and causes can contain SQL, values or secrets.
  // Default-deny also applies to contextual fields, including nested objects.
  const inheritedContext = getCurrentLogContext();
  const mergedContext = { ...inheritedContext, ...context };
  const safeContext = sanitize(
    mergedContext,
    inheritedContext?.serverRequestId,
  );
  const payload = {
    level,
    event: /^[a-z][a-z0-9_.]{0,95}$/.test(event) ? event : "unclassified_event",
    timestamp: new Date().toISOString(),
    ...safeContext,
    ...(mergedContext.error instanceof Error
      ? { error: { type: safeErrorType(mergedContext.error.name) } }
      : {}),
  };
  console[level](JSON.stringify(payload));
}

export const logger = {
  withContext: <T>(context: LogContext, operation: () => T) =>
    runWithLogContext(context, operation),
  info: (event: string, context?: LogContext) => write("info", event, context),
  warn: (event: string, context?: LogContext) => write("warn", event, context),
  error: (event: string, context?: LogContext) =>
    write("error", event, context),
};
