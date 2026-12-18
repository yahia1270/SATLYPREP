# Cloud Run hardening: secrets, unused keys, instance cap, Cloudflare

Status: scripts in this repo, not yet run against production. Everything here is run by the owner
from Google Cloud Shell (signed in to the project that hosts the service). Nothing in CI changes
production.

Find the service name and region first:

```bash
gcloud run services list --format="table(metadata.name,region,status.url)"
export SERVICE=...   # from the list
export REGION=...    # from the list
```

## 1. Move secrets to Secret Manager

```bash
bash scripts/cloud-run/move-secrets.sh
```

For every secret-like variable that is set as plain text on the service (database URLs, Paddle
keys, the 2FA encryption key, mail and SMS tokens, and so on: see `SECRET_NAMES` in the script),
the script creates a Secret Manager secret with the same name and value, lets the service's runtime
account read it, and then swaps the plain variable for a reference to the secret in one update.
Values are copied, never printed, and never changed, so the app behaves the same. Other plain
variables (URLs, flags, `PADDLE_ENV`, ...) stay as they are.

Afterwards, check that the site still signs in and loads questions. If anything is wrong, roll back
in the console (Cloud Run > service > Revisions > previous revision > Manage traffic > 100%).

## 2. Remove keys the code no longer reads

The code on main never reads these, so they only add risk if they are still set:

| Variable | Why it is unused |
| --- | --- |
| `GEMINI_API_KEY` | No code calls Gemini (no `@google/genai` import anywhere in `src/` or `server.ts`). AI Studio may add it back on its own deploys. |
| `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD` | Not read anywhere. |
| `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME` | Only read when `ALLOW_LEGACY_CLOUDSQL_FALLBACK=true` (`src/db/index.ts`). The database is Neon. |
| `ALLOW_LEGACY_CLOUDSQL_FALLBACK` | Should not be `true` once the Cloud SQL variables are gone. |
| `ADMIN_ACCESS_CODE_RESET` | Break-glass flag; must be removed after one restart. |

Also remove the providers you do not use (only one mail and one SMS path is needed):
`SENDGRID_API_KEY` / `SMTP_*` if Resend sends mail, and `TWILIO_*` / `SMS_WEBHOOK_*` if no SMS
alerts are sent.

```bash
gcloud run services update "$SERVICE" --region "$REGION" \
  --remove-env-vars GEMINI_API_KEY,SQL_HOST,SQL_USER,SQL_PASSWORD,SQL_DB_NAME,SQL_ADMIN_USER,SQL_ADMIN_PASSWORD,ALLOW_LEGACY_CLOUDSQL_FALLBACK,ADMIN_ACCESS_CODE_RESET
# If move-secrets.sh already turned some of them into secrets, remove those references too:
gcloud run services update "$SERVICE" --region "$REGION" --remove-secrets GEMINI_API_KEY,SQL_PASSWORD,SQL_ADMIN_PASSWORD
```

Then revoke the old keys at their source (Google AI Studio API keys page for the Gemini key; the
old Cloud SQL instance's users, or the instance itself if nothing uses it).

## 3. Cap instances (DoS cost limit)

```bash
MAX_INSTANCES=3 bash scripts/cloud-run/cap-instances.sh
```

Sets max instances (default 3), 80 concurrent requests per instance and a 60 s request timeout.
A flood then slows the site down instead of multiplying the bill. Sign-in, sign-up, 2FA, checkout
and other sensitive rate limits are shared by every instance through the database
(`docs/security/SHARED_RATE_LIMITS.md`); the per-request flood guard stays per instance, so fewer
instances also keeps that one tighter.
Run it again after every redeploy from AI Studio, which may reset scaling settings.

## 4. Cloudflare in front

`satlyprep.ai.studio` belongs to Google's `ai.studio` domain, so Cloudflare cannot proxy it.
Cloudflare needs a domain you own (for example `satlyprep.com`, if you hold it).

1. Cloudflare dashboard > Add a domain > Free plan. Change the nameservers at your registrar to the
   two Cloudflare shows, and wait until Cloudflare says the domain is active.
2. Google Cloud console > Cloud Run > Manage custom domains > Add mapping: pick the service and the
   domain (it asks you to verify the domain in Search Console). It shows DNS records.
3. In Cloudflare DNS, add those records with the proxy **off** (grey cloud) until Google shows the
   certificate as issued, then turn the proxy **on** (orange cloud).
4. Cloudflare > SSL/TLS: mode **Full (strict)**. Security > Bots: Bot Fight Mode on.
   Security > WAF > Rate limiting rules: for example 100 requests per 10 s per IP on `/api/`.
   Keep "I'm Under Attack" mode for an active attack only.
5. Update the app for the new domain: `APP_URL` and `CORS_ALLOWED_ORIGIN` on Cloud Run, Firebase
   Authentication > Settings > Authorized domains, and Paddle's default payment link and approved domain.
6. Client IPs: with Cloudflare in front, the app must also trust Cloudflare's addresses, or every
   visitor looks like the same Cloudflare IP to the rate limiter. Set `TRUST_PROXY` to
   `loopback,linklocal,` followed by every range listed at
   https://www.cloudflare.com/ips-v4 and https://www.cloudflare.com/ips-v6 (comma-separated).

Domain mapping is not offered in every Cloud Run region; if the console does not offer it, a
Google Cloud load balancer in front of the service does the same job but has a monthly cost.

Limit: the service's own `*.run.app` address stays reachable, so an attacker can skip Cloudflare.
The instance cap in step 3 is what bounds the cost in that case. Closing the `run.app` address
completely needs a load balancer with ingress set to "internal and Cloud Load Balancing".
