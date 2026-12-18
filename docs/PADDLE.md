# Paddle: SatlyPrep Pro checkout

Paddle is the only checkout. Students pick **SatlyPrep Pro** for a month, 3 months, 6 months or a
year; the plan renews for the same length until they cancel. Paddle is the *merchant of record*:
it charges the buyer (card, PayPal, Apple Pay and the other methods turned on in Paddle), adds
and pays each country's sales tax or VAT, handles refunds and chargebacks, and pays you out.

**Checkout is off until the settings below are set.** With `PADDLE_ENV`, a key, the product or
every price id missing or invalid, the server logs `[PADDLE] Checkout is OFF` with the setting
names at startup, Subscribe says checkout isn't available, no Paddle script loads, nothing from
Paddle is allowed in the Content Security Policy, and `/api/webhooks/paddle` answers 404.
`PADDLE_ENV` is never guessed: it must be `sandbox` or `production`.

## Prices in the visitor's currency

Subscribe and the landing page ask Paddle.js for each plan's price with
`Paddle.PricePreview()`. No country or address is sent (Cloud Run gives the server no country),
so Paddle works out the visitor's country from their connection and returns the price in their
currency, using the price's country overrides where it has them (for example GB, IE, AU) and
US dollars elsewhere. The page shows Paddle's `formattedTotals.total` exactly as Paddle sends
it: the browser does no price math and no re-formatting. Checkout shows the final amount, with
any tax, before the student pays.

## Checkout

1. Subscribe (signed in, with the immediate-access box ticked) posts to
   `POST /api/payments/create`. The server checks the plan, records a pending payment, and
   creates a Paddle transaction for that student with the plan's price (with or without the
   trial, see below) and quantity 1.
2. The browser opens it with `Paddle.Checkout.open()` in the **overlay** display mode and the
   **one-page** variant, with the student's email filled in (from their account, or Firebase
   sign-in). Discount codes and logging out are hidden.
3. When payment succeeds, Paddle sends the student to `/payment-result/<id>`, which checks the
   payment with the server (and Paddle's API if the webhook is late), then offers the dashboard.
4. Paddle's default payment link points at `/subscribe`. A link with `?_ptxn=txn_...` keeps the
   transaction id through the redirect to `/#subscribe`, and Paddle.js opens that checkout (same
   overlay, one-page settings) as soon as it loads.

Plans live in one file, `src/lib/proPlans.ts`: each `Plan` has its period, label, months, the
name of its price setting (`PADDLE_PRICE_ID_*`), an optional badge and the feature list. To
change a label or badge, edit that file; to change a price, change it in Paddle.

## How the plans work

1. **Prices:** each plan's price id comes from its own setting: `PADDLE_PRICE_ID_1M`,
   `PADDLE_PRICE_ID_3M`, `PADDLE_PRICE_ID_6M`, `PADDLE_PRICE_ID_12M` (set only the plans you want
   to sell; sandbox and live ids differ, so they are never written in the code). The server reads
   each price from Paddle's API (cached 10 minutes) and only sells it when it belongs to
   `PADDLE_PRODUCT_ID`, is active, bills on the plan's cycle (1, 3, 6 months or 1 year), has a US$
   base price, a quantity of 1 and a trial of 7 days or less. Only plans with a price id are
   listed, in the order and with the labels in `src/lib/proPlans.ts`.
2. **One free trial per person:** the catalog prices carry Paddle's 3-day trial (card needed).
   The server sends the catalog price only to a student who could still start the site's own
   72-hour trial (same checks: verified email, never had a trial on this email, device and network
   limits) and has never paid for a Paddle plan. Everyone else gets a copy of the same price
   without a trial, so they pay at checkout. When a Paddle trial starts, the site trial is marked
   used, so the two never add up. A student already in the site trial can subscribe; their plan
   starts at once with no second trial.
3. **Who can subscribe:** a student who already has an auto-renewing plan, or a paid pass that is
   still running, is asked to manage that plan or wait for the pass to end (HTTP 409).
4. **Linking:** a Paddle subscription is linked to a student only through a transaction this
   server created for them (`transaction.completed` for that transaction, or
   `subscription.created` naming it, which the server re-reads from Paddle). Subscriptions it
   didn't start are ignored and logged.
5. **Staying in sync:** for every `subscription.*` event and every renewal, the server reads the
   subscription from Paddle's API and applies its current state, so late, repeated or
   out-of-order events can't leave access wrong:

   | Paddle status | Access |
   | --- | --- |
   | `trialing` | Pro until the trial ends |
   | `active` | Pro until the end of the paid period (plus 6 hours, so a renewal that lands a little late never locks anyone out) |
   | `active` with a scheduled cancel or pause | Pro until that date, then free; no further charges |
   | `past_due` (renewal payment failed) | Pro for 3 more days while Paddle retries the card; then suspended until a payment succeeds |
   | `paused` | free |
   | `canceled` | free |

   Each renewal (`transaction.completed` on a linked subscription) is recorded as a payment once,
   in the currency charged.
6. **Managing a plan:** Account settings shows the plan and the next renewal date, with **Cancel
   Auto-Renewal** (Paddle cancels at the end of the period; during a trial nothing is charged),
   **Keep my plan** (undoes a scheduled cancel) and **Manage billing**, which opens Paddle's
   customer portal (payment method, invoices, cancel) in a new tab. Server routes:
   `POST /api/payments/paddle/cancel`, `POST /api/payments/paddle/resume`,
   `POST /api/payments/paddle/portal`.
7. **Refunds, chargebacks and account deletion:** an approved full refund or chargeback of any
   plan payment takes Pro away and cancels the Paddle subscription at once. Deleting an account
   cancels its Paddle subscription at once too.

Paddle discount codes aren't used: checkout hides the discount field, and a checkout that has a
Paddle discount is not activated (logged for an admin).

## Payments made before Paddle (Paymob)

Paymob, the earlier EGP checkout, has been removed: its routes, services and settings are gone.
Nothing in the database was dropped. Old Paymob payments, subscriptions and history rows stay,
so students keep the Pro time they paid for and their payment history still shows. An admin
refund of an old Paymob payment still revokes Pro and is recorded here; the money itself is
sent back from the Paymob dashboard. Old Paymob discount codes stay in the database but don't
apply to Paddle checkout.

## What is yours to do

These steps are yours: they need your identity, your agreement to Paddle's terms and your bank
details. Start in Paddle's **sandbox** (a separate test account at sandbox-vendors.paddle.com)
before going live.

1. **Sign up as a Paddle seller** and verify your identity. During sign-up, check that Paddle
   accepts sellers and payouts from your country.
2. **Pass Paddle's website review.** Paddle reviews the domain you sell on before live payments
   work. Expect them to want your own domain (a shared `*.run.app` address may not pass) and
   live, linked **Terms**, **Privacy** and **Refund** pages whose wording fits Paddle as the
   seller of record. Paddle's reviewers may ask for changes.
3. **Checkout settings:** set the default payment link to your site's Subscribe page (for
   example `https://<your domain>/subscribe`) and add the domain to the approved list. In the
   sandbox this is already set to `https://satlyprep.ai.studio/subscribe`.
4. **Create a product** in Catalog > Products (for example "SatlyPrep Pro", tax category for
   digital goods or e-learning as Paddle suggests). Copy its id (`pro_...`) into
   `PADDLE_PRODUCT_ID`. Add a recurring price per plan (monthly, every 3 months, every 6 months,
   yearly; quantity 1; optional trial of up to 7 days with card required; country prices if you
   want them) and copy each price id (`pri_...`) into its `PADDLE_PRICE_ID_*` setting.
5. **API key:** Developer tools > Authentication > API keys. Create one that can read and write
   **transactions**, read **prices**, read and write
   **subscriptions**, and create **customer portal sessions**. Put it in `PADDLE_API_KEY`
   (secret).
6. **Client-side token:** Developer tools > Authentication > Client-side tokens. Put it in
   `PADDLE_CLIENT_TOKEN` (this one is public; the browser uses it, and the server hands it to
   the page, so it is never written in the code). Sandbox tokens start with `test_`, live ones
   with `live_`.
7. **Notification destination:** Developer tools > Notifications > New destination.
   - URL: `https://<your domain>/api/webhooks/paddle`
   - Events: `transaction.completed`, `transaction.canceled`, `adjustment.created`,
     `adjustment.updated`, `subscription.created`,
     `subscription.activated`, `subscription.trialing`, `subscription.updated`,
     `subscription.past_due`, `subscription.paused`, `subscription.resumed`,
     `subscription.canceled`
   - Copy the destination's secret key into `PADDLE_WEBHOOK_SECRET` (secret).
8. **Set the environment variables on Cloud Run** (keep the two secrets in Secret Manager;
   `scripts/cloud-run/move-secrets.sh` now includes them):

   | Variable | Value |
   | --- | --- |
   | `PADDLE_ENV` | `sandbox` while testing, then `production` |
   | `PADDLE_API_KEY` | API key (secret) |
   | `PADDLE_CLIENT_TOKEN` | client-side token |
   | `PADDLE_WEBHOOK_SECRET` | notification secret (secret) |
   | `PADDLE_PRODUCT_ID` | `pro_...` |
   | `PADDLE_PRICE_ID_1M` | `pri_...` monthly price |
   | `PADDLE_PRICE_ID_3M` | `pri_...` every-3-months price |
   | `PADDLE_PRICE_ID_6M` | `pri_...` every-6-months price |
   | `PADDLE_PRICE_ID_12M` | `pri_...` yearly price |

   Sandbox keys and tokens only work with `PADDLE_ENV=sandbox` and live ones with
   `production`; the server refuses to turn Paddle on with a mismatch and logs which setting is
   wrong at startup (names only, never values).
9. **Test in sandbox:** check that Subscribe shows a price on every plan, pick one, pay with
   Paddle's test card (4242 4242 4242 4242, any future date, any CVC) in the overlay, and check
   that Pro turns on and the payment shows on the payment-result page. Refund it from the Paddle
   dashboard and check that Pro turns off. Also check: a new account
   gets the free trial and Account settings shows the renewal date; a second checkout on an
   account that already had a trial is charged at once; **Cancel Auto-Renewal** and **Keep my
   plan** change the plan in Paddle; **Manage billing** opens Paddle's portal; and a renewal
   (in sandbox, change the next billing date or use "Bill now" in the dashboard) records a new
   payment and moves the renewal date.
10. **Go live:** repeat steps 4 to 8 in the live Paddle account and set `PADDLE_ENV=production`.

To turn checkout off again, remove any one of the settings (for example `PADDLE_ENV`) and
redeploy; plans already sold keep renewing in Paddle until cancelled.

`PADDLE_MONTHLY_PRICE_USD` (the older one-time US$ passes) is no longer used and can be deleted.
