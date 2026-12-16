# Paddle: card checkout in US dollars

Paymob only charges in Egyptian pounds. Paddle lets students outside Egypt pay by card (and
Apple Pay, Google Pay, PayPal where Paddle offers them) in **US dollars**. Paddle is the
*merchant of record*: it charges the buyer, adds and pays each country's sales tax or VAT,
handles refunds and chargebacks, and pays you out.

Paymob stays exactly as it is for EGP. **Paddle is off until every setting below is set.** With
any of them missing, the site behaves exactly as before: Paymob only, no Paddle script, nothing
from Paddle allowed in the Content Security Policy, and `/api/webhooks/paddle` answers 404.

## How it works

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
   `PADDLE_PRODUCT_ID`. You don't need to create prices: the server sends the price with each
   checkout.
5. **API key:** Developer tools > Authentication > API keys. Create one with permission to read
   and write **transactions**. Put it in `PADDLE_API_KEY` (secret).
6. **Client-side token:** Developer tools > Authentication > Client-side tokens. Put it in
   `PADDLE_CLIENT_TOKEN` (this one is public; the browser uses it).
7. **Notification destination:** Developer tools > Notifications > New destination.
   - URL: `https://<your domain>/api/webhooks/paddle`
   - Events: `transaction.completed`, `transaction.canceled`, `adjustment.created`,
     `adjustment.updated`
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
   | `PADDLE_MONTHLY_PRICE_USD` | e.g. `10` |

   Sandbox keys and tokens only work with `PADDLE_ENV=sandbox` and live ones with
   `production`; the server refuses to turn Paddle on with a mismatch and logs which setting is
   wrong at startup (names only, never values).
9. **Test in sandbox:** pick US$ on Subscribe, pay with Paddle's test card, and check that Pro
   turns on and the payment shows on the payment-result page. Refund it from the Paddle
   dashboard and check that Pro turns off.
10. **Go live:** repeat steps 4 to 8 in the live Paddle account and set `PADDLE_ENV=production`.

To turn Paddle off again, remove any one of the settings (for example `PADDLE_ENV`) and redeploy.
