import React from 'react';
import { FileText, Mail, ReceiptText, ShieldCheck } from 'lucide-react';
import {
  LEGAL_CONTACT_EMAIL,
  LEGAL_DOCUMENTS_VERSION,
  LEGAL_EFFECTIVE_DATE_LABEL,
  DATA_RETENTION_DAYS,
  REFUND_WINDOW_DAYS,
  SELLER_DETAILS,
  SUPPORT_RESPONSE_TIME,
  sellerDetailsFilled,
} from '../lib/legal.ts';
import { navLinkClick } from '../lib/navLink.ts';
import type { NavRoute } from '../components/SidebarLayout.tsx';

/*
 * Plain-language Terms & Conditions, Privacy Policy, Refund Policy and Contact page, written from what the platform actually
 * does (see src/server and src/db/schema.ts). These are drafts: have them reviewed by a lawyer
 * qualified in the law that applies to you before relying on them. When you change either document, bump LEGAL_DOCUMENTS_VERSION in
 * src/lib/legal.ts so every user is asked to accept the new version.
 */

interface Section {
  id: string;
  title: string;
  body: React.ReactNode;
}

const mail = (
  <a className="text-blue-600 dark:text-blue-400 underline" href={`mailto:${LEGAL_CONTACT_EMAIL}`}>
    {LEGAL_CONTACT_EMAIL}
  </a>
);

const DocLink = ({ to, label }: { to: LegalDoc; label: string }) => (
  <a href={`/${to}`} className="text-blue-600 dark:text-blue-400 underline">
    {label}
  </a>
);

/**
 * Who sells SatlyPrep. The seller details in src/lib/legal.ts are placeholders until the owner
 * fills them in; until then nothing about the seller is shown.
 */
const seller = sellerDetailsFilled() ? (
  <>
    SatlyPrep is run by {SELLER_DETAILS.legalName}, {SELLER_DETAILS.postalAddress}
    {SELLER_DETAILS.registrationNumber.trim()
      ? `, registration number ${SELLER_DETAILS.registrationNumber}`
      : ''}
    .
  </>
) : null;

const months = (days: number) => Math.round(days / 30.4);

const TERMS: Section[] = [
  {
    id: 'agreement',
    title: '1. Agreement to these Terms',
    body: (
      <p>
        These Terms &amp; Conditions (“Terms”) are an agreement between you and SatlyPrep (“SatlyPrep”,
        “we”, “us”). By creating an account, or by continuing to use SatlyPrep after being asked to
        accept these Terms, you agree to them and to our Privacy Policy. If you don’t agree, don’t
        use SatlyPrep and delete your account in Account Settings. {seller}
      </p>
    ),
  },
  {
    id: 'eligibility',
    title: '2. Who can use SatlyPrep',
    body: (
      <ul>
        <li>You must be at least 13 years old.</li>
        <li>
          If you are under 18, you may only use SatlyPrep with the permission of a parent or legal
          guardian, who agrees to these Terms and the Privacy Policy on your behalf and is
          responsible for any purchases.
        </li>
        <li>You must give accurate information and keep it up to date.</li>
      </ul>
    ),
  },
  {
    id: 'accounts',
    title: '3. Your account',
    body: (
      <ul>
        <li>One account per person. Don’t share your account or let others use it.</li>
        <li>
          Keep your sign-in details safe and tell us at {mail} if you think someone else has used
          your account.
        </li>
        <li>
          Display names must not impersonate others or be offensive. We may change or reject
          display names that break this rule.
        </li>
      </ul>
    ),
  },
  {
    id: 'service',
    title: '4. What SatlyPrep is — and isn’t',
    body: (
      <>
        <p>
          SatlyPrep is an independent study platform with practice questions, timed drills,
          full-length practice tests modeled on the Digital SAT format, and progress analytics.
        </p>
        <ul>
          <li>
            SatlyPrep is not affiliated with, endorsed by or connected to the College Board. SAT® is
            a registered trademark of the College Board.
          </li>
          <li>
            Our practice questions are original SatlyPrep content, not official test questions.
          </li>
          <li>
            Scores shown on SatlyPrep are practice estimates, not official scores, and don’t predict
            or guarantee any result on a real test.
          </li>
          <li>
            We may add, change or remove features, questions and tests at any time.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'payments',
    title: '5. Plans, payments and refunds',
    body: (
      <ul>
        <li>
          SatlyPrep has a free plan with daily limits and paid plans: one-time passes (for a number
          of months, or until a chosen SAT test date) and, for card payments in US dollars, plans
          that renew automatically (every month, 3 months, 6 months or year). The price, currency
          and how often you are charged are shown before you pay.
        </li>
        <li>
          Payments are processed by a third-party payment provider. We don’t see or store your full
          card details. For payment issues, contact {mail}.
        </li>
        <li>
          One-time passes don’t renew automatically. An exam-date pass ends at the end of the
          chosen test date. Access ends when your pass expires.
        </li>
        <li>
          Auto-renewing plans renew automatically at the end of each period, and you are charged
          the plan’s price each time, until you cancel. You can cancel anytime in Account settings;
          you keep access until the end of the period you already paid for and are not charged
          again. If your plan starts with a free trial, it becomes paid when the trial ends unless
          you cancel before then. The 3-day free trial needs a card at checkout and there is one free
          trial per person.
        </li>
        <li>
          Premium starts as soon as your payment goes through. At checkout you tick a box to ask
          for this. If you live in the European Union or the United Kingdom, the law gives you 14
          days to cancel an online purchase, but for digital content that right ends once access
          starts at your request. Our own refund windows below still apply.
        </li>
        <li>
          Refunds: full refund within {REFUND_WINDOW_DAYS.oneMonth} calendar days of purchase for
          the 1-month plan, {REFUND_WINDOW_DAYS.examPass} calendar days for exam-date passes and{' '}
          {REFUND_WINDOW_DAYS.multiMonth} calendar days for 3-, 6- and 12-month passes. Billing
          errors are always refunded. See the <DocLink to="refund-policy" label="Refund Policy" />.
          This doesn’t limit any rights you have under consumer protection law.
        </li>
        <li>
          A sale takes its stated percentage off your first payment only; renewals are charged at
          the normal price. Sale discounts and referral rewards (free premium days) have no cash
          value, can’t be exchanged or transferred, and may be cancelled if obtained by abuse (for
          example, fake accounts).
        </li>
      </ul>
    ),
  },
  {
    id: 'use',
    title: '6. Acceptable use',
    body: (
      <>
        <p>You agree not to:</p>
        <ul>
          <li>copy, scrape, download in bulk, republish or sell our questions, explanations or tests;</li>
          <li>use bots or scripts, or try to get around daily limits, timers or paywalls;</li>
          <li>interfere with, probe or attack the site’s security;</li>
          <li>create multiple accounts to get free premium days or discounts;</li>
          <li>post or upload anything unlawful, harmful, or that infringes someone else’s rights;</li>
          <li>harass other users or misuse reporting tools.</li>
        </ul>
      </>
    ),
  },
  {
    id: 'content',
    title: '7. Our content and your content',
    body: (
      <ul>
        <li>
          All questions, explanations, tests, designs and software on SatlyPrep belong to SatlyPrep
          or its licensors. You get a personal, non-transferable licence to use them for your own
          study while your account is active.
        </li>
        <li>
          Notes, highlights and answers you create stay yours. You allow us to store and process
          them to run the service, and to use anonymous, combined statistics (such as average
          solving time) to improve SatlyPrep.
        </li>
        <li>
          If you share your score report with us for the Student Results page, we only publish it
          with your permission, with personal details hidden, and you can ask us to remove it at
          any time.
        </li>
      </ul>
    ),
  },
  {
    id: 'termination',
    title: '8. Suspension and closing your account',
    body: (
      <ul>
        <li>
          You can delete your account at any time in Account Settings.
        </li>
        <li>
          We may suspend or close accounts that break these Terms. Where reasonable we’ll tell you
          why. If we close your account without a breach on your part, we’ll refund the unused part
          of any paid pass.
        </li>
        <li>
          If we stop running SatlyPrep, we’ll tell you by email at least 30 days before, where we
          can, and refund the unused part of any paid pass.
        </li>
      </ul>
    ),
  },
  {
    id: 'liability',
    title: '9. Disclaimers and liability',
    body: (
      <ul>
        <li>
          SatlyPrep is provided “as is”. We work to keep it accurate and available but can’t promise
          it will be error-free or always online.
        </li>
        <li>
          To the extent the law allows, our total liability to you for any claim is limited to the
          amount you paid us in the 12 months before the claim. Nothing in these Terms limits
          liability that can’t be limited by law.
        </li>
      </ul>
    ),
  },
  {
    id: 'law',
    title: '10. Governing law and disputes',
    body: (
      <ul>
        <li>
          These Terms are governed by the laws of the country where SatlyPrep is operated, and
          the courts of that country can hear disputes about them.
        </li>
        <li>
          If you are a consumer living in another country, you keep the protections that the
          consumer law of your country gives you and that can’t be waived by agreement, and you can
          bring a claim in the courts where you live.
        </li>
        <li>
          Before going to court, please email {mail} so we can try to solve the problem.
        </li>
      </ul>
    ),
  },
  {
    id: 'changes',
    title: '11. Changes and contact',
    body: (
      <ul>
        <li>
          We may update these Terms. If the change is important we’ll ask you to accept the new
          version when you next sign in; you can instead delete your account.
        </li>
        <li>Questions: {mail}</li>
      </ul>
    ),
  },
];

const PRIVACY: Section[] = [
  {
    id: 'who',
    title: '1. Who we are',
    body: (
      <p>
        SatlyPrep (“we”) runs this website and is responsible for your personal data. Contact us
        about privacy at {mail}. {seller}
      </p>
    ),
  },
  {
    id: 'collect',
    title: '2. What we collect',
    body: (
      <ul>
        <li>
          <strong>Account details:</strong> name or display name, email address and profile photo
          (from Google if you sign in with Google). Passwords are handled by Google Firebase
          Authentication; we never see or store them.
        </li>
        <li>
          <strong>Study profile:</strong> answers you give during onboarding, such as grade level,
          target score, previous score, planned test date, focus area and study goals.
        </li>
        <li>
          <strong>Study activity:</strong> the questions you answer, your answers, whether they were
          correct, time spent, practice-test scores, bookmarks, notes, highlights, study plan, and
          question reports.
        </li>
        <li>
          <strong>Purchases:</strong> plan, price, discount or referral code used, and payment status
          and reference numbers from our payment provider. We don’t receive your full card number.
        </li>
        <li>
          <strong>Security and device data:</strong> IP address, browser/device type, sign-in
          sessions and security events (for example failed sign-ins), used to keep accounts safe and
          prevent abuse.
        </li>
        <li>
          <strong>Free-trial checks:</strong> when you start the free trial we store a one-way code
          (a keyed hash) made from your IP address, from a random device ID kept in a cookie, and
          from a summary of your browser’s settings (a device fingerprint), plus a risk score worked
          out from these. We use them only to stop the same person taking the trial many times.
          They never block you on their own. We don’t ask for your phone number.
        </li>
        <li>
          <strong>Agreement records:</strong> which version of these documents you accepted, when,
          and the IP address and browser you used, so we can show that you agreed.
        </li>
        <li>
          <strong>Checkout choices:</strong> that you asked for Premium to start right away at
          checkout, and when.
        </li>
        <li>
          <strong>Survey answers and messages</strong> you send us.
        </li>
        <li>
          <strong>Score reports</strong> you choose to share for the Student Results page (with
          personal details hidden).
        </li>
      </ul>
    ),
  },
  {
    id: 'use',
    title: '3. How we use it and why',
    body: (
      <ul>
        <li>To create your account and provide the service you signed up for (our agreement with you).</li>
        <li>To personalise practice, track your progress and show analytics.</li>
        <li>To process payments, refunds and referral rewards, and keep records the law requires.</li>
        <li>To protect accounts and the platform from fraud, abuse and attacks (our legitimate interest).</li>
        <li>To send service messages, such as verification emails and important updates.</li>
        <li>
          To improve SatlyPrep using combined, anonymous statistics (for example the average time
          students take on a question).
        </li>
        <li>Where we rely on your consent, you can withdraw it at any time.</li>
      </ul>
    ),
  },
  {
    id: 'public',
    title: '4. What other users can see',
    body: (
      <ul>
        <li>
          Question statistics shown to others (such as average time and accuracy) are combined and
          never identify you.
        </li>
        <li>Shared score reports appear only with your permission and with personal details hidden.</li>
      </ul>
    ),
  },
  {
    id: 'sharing',
    title: '5. Who we share data with',
    body: (
      <>
        <p>We don’t sell your personal data. We share it only with providers that help us run SatlyPrep:</p>
        <ul>
          <li>Google, United States and other countries: sign-in (Firebase Authentication) and hosting (Google Cloud);</li>
          <li>Neon, United States: our database, which holds your account and study data;</li>
          <li>
            Paddle, United Kingdom: our reseller and payment provider for Pro plans (they receive your email,
            country and what you buy, and handle your payment details themselves);
          </li>
          <li>Paymob: payments made with our earlier checkout (they received your name, email and the amount);</li>
          <li>Resend, United States: sending account and service emails;</li>
          <li>Cloudflare, United States: the “are you human” check on sign-up and sign-in (Turnstile);</li>
          <li>Desmos, United States: the graphing calculator, which loads from their site;</li>
          <li>
            YouTube (Google), Vimeo and Loom, United States: lesson videos. These sites receive your
            IP address and may set their own cookies when a video loads.
          </li>
        </ul>
        <p>
          This means your data may be stored and processed outside your own country, mainly in
          the United States. Some countries, including those in the EU, require safeguards or
          official approval for these transfers. We rely on our providers’ data protection terms
          and are working to complete any approvals the law requires.
        </p>
        <p>
          We may also share data if the law requires it, or to protect our users or the platform.
        </p>
      </>
    ),
  },
  {
    id: 'cookies',
    title: '6. Cookies and local storage',
    body: (
      <>
        <p>We only use cookies that the site needs to work or to stay secure:</p>
        <ul>
          <li>
            <strong>satly_session:</strong> keeps you signed in. Deleted when you sign out or the
            session ends.
          </li>
          <li>
            <strong>satly_csrf:</strong> protects your account from forged requests. Lasts as long
            as your sign-in.
          </li>
          <li>
            <strong>satly_device:</strong> a random device ID used to keep your sign-ins safe and
            to stop free-trial abuse. Lasts up to 400 days.
          </li>
        </ul>
        <p>
          Cloudflare’s human check, the Desmos calculator and lesson videos from YouTube, Vimeo or
          Loom can set their own cookies when they load. We also use your browser’s local storage
          for preferences such as dark mode, dismissed announcements and a test break timer. We
          don’t use advertising, analytics or cross-site tracking cookies.
        </p>
      </>
    ),
  },
  {
    id: 'retention',
    title: '7. How long we keep data',
    body: (
      <ul>
        <li>We keep your account and study data while your account is open.</li>
        <li>
          When you delete your account, we delete your profile, study activity, notes, bookmarks and
          subscription. Payment and order records (amount, plan, date and payment reference) are
          kept, no longer linked to your account, because tax and accounting law requires us to keep
          them. Our payment provider keeps its own transaction records under its policies.
        </li>
        <li>
          Security logs (which include IP addresses, and email addresses while the account exists)
          are deleted after {months(DATA_RETENTION_DAYS.securityLogs)} months. When you delete your
          account, we remove your email address from them straight away.
        </li>
        <li>
          Free-trial and invite records are deleted after{' '}
          {months(DATA_RETENTION_DAYS.trialRecords)} months. When you delete your account, your
          email address in them is replaced by a one-way code, so the same email can’t take the
          free trial or an invite reward twice.
        </li>
        <li>
          If an account is banned, we keep its email address on a blocked list so it can’t sign up
          again.
        </li>
      </ul>
    ),
  },
  {
    id: 'rights',
    title: '8. Your rights',
    body: (
      <ul>
        <li>See and correct your profile in Account Settings.</li>
        <li>Delete your account and data at any time in Account Settings.</li>
        <li>
          Ask us for a copy of your data in a format you can reuse, ask us to limit how we use it,
          or object to how we use it, by emailing {mail}. We answer within 30 days.
        </li>
        <li>Withdraw any consent you gave, at any time, without affecting what we did before.</li>
        <li>
          If you’re unhappy with how we handled your data, you can complain to your local data
          protection authority.
        </li>
      </ul>
    ),
  },
  {
    id: 'children',
    title: '9. Students under 18',
    body: (
      <p>
        Many of our users are high-school students. SatlyPrep isn’t for children under 13. If you’re
        under 18, a parent or guardian must agree to this Privacy Policy for you. Parents can contact
        us at {mail} to see or delete their child’s data. If we learn that a child under 13 has an
        account, we delete it.
      </p>
    ),
  },
  {
    id: 'security',
    title: '10. Security',
    body: (
      <p>
        We use encrypted connections (HTTPS), secure sign-in cookies, rate limits, two-factor
        authentication for administrators and access logging. No system is perfectly secure; if a
        breach affects your data, we’ll notify you and the authorities as the law requires.
      </p>
    ),
  },
  {
    id: 'changes',
    title: '11. Changes to this policy',
    body: (
      <p>
        If we make important changes we’ll ask you to review and accept the updated policy when you
        next sign in.
      </p>
    ),
  },
];

const REFUND: Section[] = [
  {
    id: 'summary',
    title: '1. Summary',
    body: (
      <ul>
        <li>
          SatlyPrep Premium is sold as one-time passes (for 1, 3, 6 or 12 months, or until a chosen
          SAT test date) and, for card payments in US dollars, as plans that renew automatically.
          The price, currency and how often you are charged are shown before you pay.
        </li>
        <li>One-time passes don’t renew automatically, so you won’t be charged again unless you buy another pass.</li>
        <li>
          Auto-renewing plans renew automatically until you cancel. Cancel anytime in Account
          settings to stop future payments; access lasts until the end of the period you paid for.
          The refund times below apply to each payment, counted from the day of that payment.
        </li>
        <li>
          No payment is taken during the 3-day free trial. If you don’t cancel before it ends, your
          plan’s first payment is taken then, and the refund times below count from that day.
        </li>
      </ul>
    ),
  },
  {
    id: 'windows',
    title: '2. When you can get a full refund',
    body: (
      <>
        <p>You can ask for a full refund of what you paid within these times after your purchase:</p>
        <ul>
          <li>
            <strong>1-month plan:</strong> {REFUND_WINDOW_DAYS.oneMonth} calendar days.
          </li>
          <li>
            <strong>Exam-date passes:</strong> {REFUND_WINDOW_DAYS.examPass} calendar days.
          </li>
          <li>
            <strong>3-, 6- and 12-month passes:</strong> {REFUND_WINDOW_DAYS.multiMonth} calendar days.
          </li>
        </ul>
        <p>Your account must be in good standing, without breaking our Terms &amp; Conditions.</p>
      </>
    ),
  },
  {
    id: 'always',
    title: '3. Refunds outside those times',
    body: (
      <ul>
        <li>
          Billing errors are always refunded, for example being charged twice, or paying without
          Premium being activated on your account.
        </li>
        <li>
          If we close your account without a breach on your part, we refund the unused part of any
          paid pass.
        </li>
        <li>
          If we stop running SatlyPrep, we refund the unused part of any paid pass.
        </li>
        <li>
          This policy is in addition to, and doesn’t limit, your rights under consumer protection
          law.
        </li>
      </ul>
    ),
  },
  {
    id: 'legal-rights',
    title: '4. Your legal right to cancel',
    body: (
      <ul>
        <li>
          <strong>EU and UK:</strong> the law gives you 14 days to cancel an online purchase. For
          digital content like Premium, that right ends once access starts at your request. At
          checkout you tick a box to ask for access to start right away, so the refund windows
          above apply instead.
        </li>
        <li>
          <strong>Everywhere else:</strong> you keep any rights your local consumer law gives you.
        </li>
      </ul>
    ),
  },
  {
    id: 'how',
    title: '5. How to ask for a refund',
    body: (
      <ol className="list-decimal pl-5 space-y-1.5">
        <li>
          Find the order reference for your purchase in Payment History, in Account Settings.
        </li>
        <li>
          Email {mail} with your account email, the order reference and the reason for the
          refund.
        </li>
        <li>
          Once we have checked it, the money goes back to the card or wallet you paid with, through
          our payment provider, in 3 to 5 days.
        </li>
      </ol>
    ),
  },
  {
    id: 'after',
    title: '6. What happens after a refund',
    body: (
      <ul>
        <li>The Premium access that came with the refunded purchase ends, and your account goes back to the free plan.</li>
        <li>
          Sale discounts and referral rewards (free premium days) have no cash value. We refund the
          amount you actually paid.
        </li>
      </ul>
    ),
  },
];

const CONTACT: Section[] = [
  {
    id: 'email',
    title: '1. Email',
    body: (
      <>
        <p>
          You can reach SatlyPrep by email at {mail}. Write to us about your account,
          payments and refunds, privacy requests, or a problem with a question.
        </p>
        <p>We usually reply within {SUPPORT_RESPONSE_TIME}.</p>
      </>
    ),
  },
  {
    id: 'online',
    title: '2. Online only',
    body: (
      <p>
        SatlyPrep is an online-only service, so there is no phone line or office to visit. Email is
        the way to reach us.
      </p>
    ),
  },
  {
    id: 'payments',
    title: '3. Payments and refunds',
    body: (
      <p>
        For a payment question or a refund, email us from your account’s email address and include
        the order reference from Payment History in Account Settings. See our{' '}
        <DocLink to="refund-policy" label="Refund Policy" /> for what can be refunded and when.
      </p>
    ),
  },
  ...(seller
    ? [
        {
          id: 'seller',
          title: '4. Who runs SatlyPrep',
          body: <p>{seller}</p>,
        },
      ]
    : []),
  {
    id: 'safety',
    title: `${seller ? 5 : 4}. Keep your account safe`,
    body: (
      <p>
        Never send your password, your full card number or a sign-in code to anyone, including us.
        We only need your account email and order reference to help.
      </p>
    ),
  },
];

export type LegalDoc = 'terms' | 'privacy' | 'refund-policy' | 'contact';

const DOCS: Record<LegalDoc, { title: string; label: string; icon: React.ReactNode; sections: Section[] }> = {
  terms: { title: 'Terms & Conditions', label: 'Legal', icon: <FileText className="h-4 w-4" />, sections: TERMS },
  privacy: { title: 'Privacy Policy', label: 'Legal', icon: <ShieldCheck className="h-4 w-4" />, sections: PRIVACY },
  'refund-policy': { title: 'Refund Policy', label: 'Legal', icon: <ReceiptText className="h-4 w-4" />, sections: REFUND },
  contact: { title: 'Contact Us', label: 'Support', icon: <Mail className="h-4 w-4" />, sections: CONTACT },
};

export const DOC_ORDER: LegalDoc[] = ['terms', 'privacy', 'refund-policy', 'contact'];

/** Page titles, also used by the server when it pre-renders /terms, /privacy, /refund-policy and /contact. */
export const LEGAL_DOC_TITLES: Record<LegalDoc, string> = {
  terms: DOCS.terms.title,
  privacy: DOCS.privacy.title,
  'refund-policy': DOCS['refund-policy'].title,
  contact: DOCS.contact.title,
};

export function LegalDocumentPage({
  doc,
  onNavigate,
}: {
  doc: LegalDoc;
  onNavigate: (route: NavRoute) => void;
}) {
  const { title, label, icon, sections } = DOCS[doc];
  const others = DOC_ORDER.filter((d) => d !== doc);
  return (
    <article className="max-w-3xl mx-auto space-y-6">
      <header className="space-y-2 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400">
          {icon}
          <span>{label}</span>
        </div>
        <h1 className="text-3xl font-display font-bold text-slate-900 dark:text-white">{title}</h1>
        {doc !== 'contact' && (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Effective {LEGAL_EFFECTIVE_DATE_LABEL} · Version {LEGAL_DOCUMENTS_VERSION}
          </p>
        )}
        <p className="text-sm">
          See also:{' '}
          {others.map((d, i) => (
            <React.Fragment key={d}>
              {i > 0 && ' · '}
              <a
                href={`/${d}`}
                onClick={(e) => navLinkClick(e, () => onNavigate(d))}
                className="text-blue-600 dark:text-blue-400 underline"
              >
                {DOCS[d].title}
              </a>
            </React.Fragment>
          ))}
        </p>
      </header>

      <nav aria-label="Contents" className="text-sm">
        <ol className="grid sm:grid-cols-2 gap-1">
          {sections.map((s) => (
            <li key={s.id}>
              <a href={`#${doc}-${s.id}`} onClick={(e) => {
                e.preventDefault();
                document.getElementById(`${doc}-${s.id}`)?.scrollIntoView({ behavior: 'smooth' });
              }} className="text-slate-600 dark:text-slate-300 hover:text-blue-600">
                {s.title}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      {sections.map((s) => (
        <section key={s.id} id={`${doc}-${s.id}`} className="space-y-2 scroll-mt-6">
          <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white">{s.title}</h2>
          <div className="text-sm leading-relaxed text-slate-700 dark:text-slate-300 space-y-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1.5">
            {s.body}
          </div>
        </section>
      ))}
    </article>
  );
}
