// Log hygiene for URLs: request paths are written to the server log ([SLOW], [API_ERROR]) and to
// security_audit_logs.endpoint. Paymob puts its payment signature in the query string
// (POST /api/webhooks/paymob?hmac=..., GET /api/account/billing/paymob/response?...&hmac=...),
// so a raw req.originalUrl would copy it into every log line that names the request.
//
// These helpers only change what is written to logs. Request handlers keep reading req.query, so
// Paymob signature checks are unaffected.

/** Query parameter names whose values are never logged (case-insensitive, whole name). */
const SENSITIVE_QUERY_PARAM =
  /^(?:hmac|signature|sig|x-goog-signature|x-goog-credential|x-amz-signature|x-amz-credential|token|access_token|id_token|refresh_token|payment_token|auth_token|client_secret|secret|password|passwd|pass|otp|code|oobcode|ticket|key|api_key|apikey|session|sessionid|jwt|auth|authorization|credential)$/i;

/** What a secret query value is replaced with in logs. */
export const REDACTED = '[REDACTED]';

function isSensitiveParam(rawName: string): boolean {
  let name = rawName;
  try {
    name = decodeURIComponent(rawName.replace(/\+/g, ' '));
  } catch {
    // keep the raw name
  }
  // Paymob's redirect flattens nested fields ("source_data.pan", "obj[hmac]"): judge the last part.
  const last = name.split(/[.[\]]+/).filter(Boolean).pop() ?? name;
  return SENSITIVE_QUERY_PARAM.test(name.trim()) || SENSITIVE_QUERY_PARAM.test(last.trim());
}

function redactQuery(query: string): string {
  return query
    .split('&')
    .map((pair) => {
      if (!pair) return pair;
      const eq = pair.indexOf('=');
      const name = eq === -1 ? pair : pair.slice(0, eq);
      if (eq === -1 || !isSensitiveParam(name)) return pair;
      return `${name}=${REDACTED}`;
    })
    .join('&');
}

/**
 * Returns the URL (or path with query string) with the values of secret query parameters
 * replaced by [REDACTED]. Paths, other parameters and fragments are kept. Never throws.
 */
export function redactUrlForLog(url: unknown): string {
  if (typeof url !== 'string') return '';
  const q = url.indexOf('?');
  if (q === -1) return url;
  const hash = url.indexOf('#', q);
  const base = url.slice(0, q);
  const query = hash === -1 ? url.slice(q + 1) : url.slice(q + 1, hash);
  const fragment = hash === -1 ? '' : url.slice(hash);
  return `${base}?${redactQuery(query)}${fragment}`;
}

/**
 * Redacts `name=value` pairs for secret parameter names anywhere inside free text (an endpoint
 * label, an error message), for text that is not a single URL.
 */
export function redactSecretParamsInText(text: string): string {
  return text.replace(/([?&;\s]|^)([A-Za-z0-9_.\-[\]%]+)=([^\s&#"'<>]*)/g, (match, sep, name, value) =>
    value && isSensitiveParam(name) ? `${sep}${name}=${REDACTED}` : match
  );
}

/**
 * Finds security_audit_logs rows whose endpoint still holds a query-string secret (written before
 * endpoints were redacted) and, only when `apply` is true, rewrites the endpoint without it.
 * Nothing else in the row changes. Never prints or returns the secret values.
 */
export async function redactStoredAuditEndpoints(opts: { apply: boolean; batchSize?: number }) {
  const { and, asc, eq, gt, sql } = await import('drizzle-orm');
  const { db } = await import('../../db/index.ts');
  const { securityAuditLogs } = await import('../../db/schema.ts');
  const batchSize = Math.min(Math.max(opts.batchSize ?? 500, 1), 5000);
  // Cheap pre-filter (any query string); the exact check is redactUrlForLog below.
  const hasQuery = sql`${securityAuditLogs.endpoint} LIKE '%=%'`;
  let lastId = 0;
  let matched = 0;
  let redacted = 0;
  for (;;) {
    const rows = await db
      .select({ id: securityAuditLogs.id, endpoint: securityAuditLogs.endpoint })
      .from(securityAuditLogs)
      .where(and(gt(securityAuditLogs.id, lastId), hasQuery))
      .orderBy(asc(securityAuditLogs.id))
      .limit(batchSize);
    if (rows.length === 0) break;
    for (const row of rows) {
      lastId = row.id;
      const clean = redactSecretParamsInText(redactUrlForLog(row.endpoint));
      if (clean === row.endpoint) continue;
      matched += 1;
      if (opts.apply) {
        await db.update(securityAuditLogs).set({ endpoint: clean }).where(eq(securityAuditLogs.id, row.id));
        redacted += 1;
      }
    }
  }
  return { rowsWithSecret: matched, redacted, applied: opts.apply };
}
