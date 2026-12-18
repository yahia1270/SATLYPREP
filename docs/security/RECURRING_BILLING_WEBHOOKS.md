# Recurring billing: webhook security requirements

> **Update (2026-12-18):** Paymob has been removed; Paddle is the only checkout (see `docs/PADDLE.md`). The Paymob routes and code described here no longer exist. This note is kept for the history of the fix.


Status (2026-12-07): **recurring billing is disabled** (`RECURRING_BILLING_ENABLED = false` in
`src/server/helpers/recurringBilling.ts`). Checkout refuses `billingType: 'recurring'`, and every
Paymob Subscription Module webhook is signature-checked, logged as
`PAYMENT_SUBSCRIPTION_WEBHOOK_IGNORED`, answered with HTTP 200 and otherwise **ignored**. It writes no
subscription, payment, history or `payment_events` row and stores no payload.

## Why (final audit finding F-01)

Paymob signs Subscription Module callbacks with
`HMAC-SHA512("{trigger_type}for{subscription_data.id}", HMAC_SECRET)`
([Paymob docs](https://developers.paymob.com/paymob-docs/developers/subscription/hmac-calculation-for-subscription-callback)).
Nothing else in the body is signed, and the signature for a given subscription and trigger is
**identical every billing cycle**. Up to commit `04cae98`, the handler:

1. deduplicated on the unsigned `paymob_request_id`, so a replay with a new id extended Premium again;
2. set `currentPeriodEnd` from the unsigned `next_billing` / `frequency` (any expiry, e.g. 2099);
3. bound an unknown subscription id to an account through the unsigned `client_info.email` or
   `initial_transaction`, then granted Premium;
4. stored the full body, signature included, in `payment_events.payload`.

Anyone holding one valid signature (log leak, database read, backup) could mint Premium for any
account. Regression tests: `src/server/services/paymob.subscriptionWebhook.test.ts`.

## Required before `RECURRING_BILLING_ENABLED` may become `true`

A new handler (do not resurrect the pre-`04cae98` code) must meet **all** of these, each with a test:

1. **Authenticity:** keep the HMAC check (constant time, fail closed when the secret is missing).
2. **Integrity of everything used:** treat every field except `trigger_type` and
   `subscription_data.id` as untrusted. Before any state change, fetch the subscription (and, for a
   charge, its transaction) **from Paymob's API server-side** with the secret key, and use only that
   response for state, amount, currency, period dates, plan and customer. If Paymob ever offers a
   signature over the full payload, verify that instead, in addition to the API check for amounts.
3. **Binding:** act only on a subscription id that the server itself stored when it created the
   subscription for a specific local user (`subscriptions.paymobSubscriptionId`, set from our own
   API call, never from a webhook). Never look up accounts by webhook email, name, phone,
   `initial_transaction` or `merchant_order_id`. An unknown id is logged and ignored.
4. **Amount and plan:** a renewal must match the local plan's price, currency and Paymob plan id
   (from our records). A mismatch means no activation plus an alert.
5. **Idempotency:** dedupe on an authoritative identifier from the API response (for example the
   renewal transaction id), with a unique index, inside the same DB transaction that changes
   entitlement. Use the same lock order as the transaction webhook (subscription row, then order).
   A renewal may extend the period at most once per billing cycle.
6. **Monotonic, bounded dates:** new period end = previous end + the plan's length (from our plan
   table), capped at a sane maximum. Never take a date from the webhook.
7. **Downgrades** (suspended / failed / canceled) also require API confirmation, so a replayed old
   "suspended" event cannot cut off a paying user.
8. **No signature storage:** store payloads only through `redactWebhookPayloadForStorage` (already
   applied to every `payment_events` insert). Never log or return signatures or raw bodies.
9. **Monitoring:** alert on any rejected or unmatched subscription event, and on more than one
   extension per subscription per cycle.
10. **Tests:** replay with new request ids, forged dates, email/initial-transaction binding, wrong
    amount, cross-user subscription id, concurrent delivery, downgrade replay. Plus a staging run in
    Paymob test mode (create, renew, fail, cancel) before the flag flips.

## Cleaning up signatures already stored

Rows written before this fix may contain `hmac` in `payment_events.payload`. To remove them (counts
only are printed, never values; event ids and idempotency are kept):

```bash
# take a Neon branch / backup first
DATABASE_URL=... npx tsx scripts/redact-stored-webhook-signatures.ts          # dry run: counts rows
DATABASE_URL=... npx tsx scripts/redact-stored-webhook-signatures.ts --apply  # removes the signature keys
```

Then rotate `PAYMOB_HMAC_SECRET` in the Paymob dashboard and AI Studio Secrets if there is any chance
a database copy, backup or log containing old signatures was exposed. Rotation invalidates every
previously captured signature.
