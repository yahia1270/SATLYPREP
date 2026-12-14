/**
 * Test helper: make a request look like it came from the SatlyPrep web app.
 *
 * Every real sign-in sets the satly_csrf cookie next to satly_session, and the app echoes it in
 * the X-CSRF-Token header on every request. Tests that build a session cookie by hand pass their
 * headers through this so cookie-session requests carry a matching token, like the browser does.
 */
export const TEST_CSRF_TOKEN = 'test-csrf-token-0123456789abcdef01234567';

export function withCsrf(headers: Record<string, string>): Record<string, string> {
  const cookieKey = Object.keys(headers).find((k) => k.toLowerCase() === 'cookie');
  const cookie = cookieKey ? headers[cookieKey] : '';
  if (!cookieKey || !/(?:^|;\s*)satly_session=/.test(cookie)) return headers;
  let token = /(?:^|;\s*)satly_csrf=([^;]+)/.exec(cookie)?.[1];
  const out = { ...headers };
  if (!token) {
    token = TEST_CSRF_TOKEN;
    out[cookieKey] = `${cookie}; satly_csrf=${token}`;
  }
  out['X-CSRF-Token'] = token;
  return out;
}
