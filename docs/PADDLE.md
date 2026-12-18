# Paddle: card checkout in US dollars

Paymob only charges in Egyptian pounds. Paddle lets students outside Egypt pay by card (and
Apple Pay, Google Pay, PayPal where Paddle offers them) in **US dollars**. Paddle is the
*merchant of record*: it charges the buyer, adds and pays each country's sales tax or VAT,
handles refunds and chargebacks, and pays you out.

Paymob stays exactly as it is for EGP. **Paddle is off until the settings below are set.** With
any of them missing, the site behaves exactly as before: Paymob only, no Paddle script, nothing
from Paddle allowed in the Content Security Policy, and `/api/webhooks/paddle` answers 404.

## Two modes

- **Auto-renewing plans** (when any `PADDLE_PRICE_ID_*` is set): US$ checkout sells SatlyPrep
  Pro as a subscription that renews every 1, 3, 6 or 12 months until the student cancels. Prices,
  country prices and the free trial come from Paddle's catalog. SAT-date passes stay EGP only.
- **One-time passes** (no `PADDLE_PRICE_ID_*` set): the older flow below, priced from
  `PADDLE_MONTHLY_PRICE_USD`. Nothing renews.

## Auto-renewing plans

1. **Prices:** each plan's price id comes from its own setting: `PADDLE_PRICE_ID_1M`,
   `PADDLE_PRICE_ID_3M`, `PADDLE_PRICE_ID_6M`, `PADDLE_PRICE_ID_12M` (set only the plans you want
   to sell; sandbox and live ids differ, so they are never written in the code). The server reads
   each price from Paddle's API (cached 10 minutes) and only sells it when it belongs to
   `PADDLE_PRODUCT_ID`, is active, bills on the plan's cycle (1, 3, 6 months or 1 year), has a US$
   base price, a quantity of 1 and a trial of 7 days or less. Subscribe and the landing page show
   those exact prices. Paddle charges local prices where the price has country overrides (for
   example GB, IE, AU) and adds tax.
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

## One-time passes (no price ids set)

1. On **Subscribe**, a "Pay in" switch shows **EGP · Egypt** and **US$ · Other countries**. It
   starts on EGP for visitors whose device time zone (or browser language) points to Egypt and on
   US$ for everyone else. The student can switch; both options charge the full price, so the
   choice can't be used to pay less.
2. US$ checkout: the server prices the plan from `PADDLE_MONTHLY_PRICE_USD`, records a pending
   payment, and creates a Paddle transaction with that exact price (quantity fixed at 1). The
   browser loads Paddle.js and opens Paddle's checkout over the page.
3. Paddle calls `POST /api/webhooks/paddle`. The server checks the `Paddle-Signature` header
   (HMAC-SHA256 with your webhook secret, 60-second window) and only grants Premium for a
   `transaction.completed` that this server created, with the same price, currency and
   reference and no Paddle discount. Premium is granted by the same code Paymob uses, so passes
   stack the same way. Repeats of the same event change nothing.
4. If the webhook is late, the payment-result page asks the server, which reads the transaction
   from Paddle's API.
5. An approved full refund or a chargeback takes Premium away (like a Paymob refund). A partial
   refund is logged for an admin and changes nothing.

Discount codes are priced in EGP, so they work with the EGP checkout only for now. Admin
revenue shows EGP and USD totals separately.

## USD prices

There is one USD setting: `PADDLE_MONTHLY_PRICE_USD`, the price of **1 month in whole US
dollars**. The 3, 6 and 12 month packs and the SAT-date passes are derived from it with the same
formulas as the EGP prices. For example, with `10`: 1 month $10, 3 months $26, 6 months $46,
12 months $78. Paddle may add tax at checkout depending on the buyer's country (Paddle's
"account setting" tax mode).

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
3. **Checkout settings:** set the default payment link to your site's address and add the
   domain to the approved list.
4. **Create a product** in Catalog > Products (for example "SatlyPrep Pro", tax category for
   digital goods or e-learning as Paddle suggests). Copy its id (`pro_...`) into
   `PADDLE_PRODUCT_ID`. For auto-renewing plans, add a recurring price per plan (monthly, every
   3 months, every 6 months, yearly; quantity 1; optional trial of up to 7 days with card
   required) and copy each price id (`pri_...`) into its `PADDLE_PRICE_ID_*` setting. For
   one-time passes you don't need prices: the server sends the price with each checkout.
5. **API key:** Developer tools > Authentication > API keys. Create one that can read and write
   **transactions** and, for auto-renewing plans, read **prices**, read and write
   **subscriptions**, and create **customer portal sessions**. Put it in `PADDLE_API_KEY`
   (secret).
6. **Client-side token:** Developer tools > Authentication > Client-side tokens. Put it in
   `PADDLE_CLIENT_TOKEN` (this one is public; the browser uses it).
7. **Notification destination:** Developer tools > Notifications > New destination.
   - URL: `https://<your domain>/api/webhooks/paddle`
   - Events: `transaction.completed`, `transaction.canceled`, `adjustment.created`,
     `adjustment.updated`, and for auto-renewing plans also `subscription.created`,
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
   | `PADDLE_MONTHLY_PRICE_USD` | e.g. `10` (one-time passes only; not needed for auto-renewing plans) |
   | `PADDLE_PRICE_ID_1M` | `pri_...` monthly price (auto-renewing plans) |
   | `PADDLE_PRICE_ID_3M` | `pri_...` every-3-months price |
   | `PADDLE_PRICE_ID_6M` | `pri_...` every-6-months price |
   | `PADDLE_PRICE_ID_12M` | `pri_...` yearly price |

   Sandbox keys and tokens only work with `PADDLE_ENV=sandbox` and live ones with
   `production`; the server refuses to turn Paddle on with a mismatch and logs which setting is
   wrong at startup (names only, never values).
9. **Test in sandbox:** pick US$ on Subscribe, pay with Paddle's test card, and check that Pro
   turns on and the payment shows on the payment-result page. Refund it from the Paddle
   dashboard and check that Pro turns off. For auto-renewing plans also check: a new account
   gets the free trial and Account settings shows the renewal date; a second checkout on an
   account that already had a trial is charged at once; **Cancel Auto-Renewal** and **Keep my
   plan** change the plan in Paddle; **Manage billing** opens Paddle's portal; and a renewal
   (in sandbox, change the next billing date or use "Bill now" in the dashboard) records a new
   payment and moves the renewal date.
10. **Go live:** repeat steps 4 to 8 in the live Paddle account and set `PADDLE_ENV=production`.

To turn Paddle off again, remove any one of the settings (for example `PADDLE_ENV`) and redeploy.
To go back from auto-renewing plans to one-time passes, remove the `PADDLE_PRICE_ID_*` settings
(and set `PADDLE_MONTHLY_PRICE_USD`); plans already sold keep renewing in Paddle until cancelled,
and their webhooks keep working.
