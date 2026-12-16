import React from 'react';
import { FileText, Mail, ReceiptText, ShieldCheck } from 'lucide-react';
import {
  BUSINESS_ADDRESS,
  CONTACT_PHONE,
  LEGAL_CONTACT_EMAIL,
  LEGAL_DOCUMENTS_VERSION,
  LEGAL_EFFECTIVE_DATE_LABEL,
  REFUND_WINDOW_DAYS,
  SUPPORT_RESPONSE_TIME,
} from '../lib/legal.ts';
import { navLinkClick } from '../lib/navLink.ts';
import type { NavRoute } from '../components/SidebarLayout.tsx';

/*
 * Plain-language Terms & Conditions, Privacy Policy, Refund Policy and Contact page, written from what the platform actually
 * does (see src/server and src/db/schema.ts). These are drafts: have them reviewed by a lawyer
 * qualified in Egyptian law (including the Personal Data Protection Law, No. 151 of 2020) before
 * relying on them. When you change either document, bump LEGAL_DOCUMENTS_VERSION in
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

const TERMS: Section[] = [
  {
    id: 'agreement',
    title: '1. Agreement to these Terms',
    body: (
      <p>
        These Terms &amp; Conditions (“Terms”) are an agreement between you and SatlyPrep (“SatlyPrep”,
        “we”, “us”). By creating an account, or by continuing to use SatlyPrep after being asked to
        accept these Terms, you agree to them and to our Privacy Policy. If you don’t agree, don’t
        use SatlyPrep and delete your account in Account Settings.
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
          SatlyPrep has a free plan with daily limits and paid one-time passes (for a number of
          months, or until a chosen SAT test date). The price and currency are shown before you pay.
        </li>
        <li>
          Payments are processed by a third-party payment provider. We don’t see or store your full
          card details. For payment issues, contact {mail}.
        </li>
        <li>
          Passes don’t renew automatically. An exam-date pass ends at the end of the chosen test
          date. Access ends when your pass expires.
        </li>
        <li>
          Refunds: full refund within 3 calendar days of purchase for the 1-month plan, 5 calendar
          days for exam-date passes and 14 calendar days for 3-, 6- and 12-month passes. Billing
          errors are always refunded. See the Refund Policy in Account Settings. This doesn’t limit
          any rights you have under consumer protection law.
        </li>
        <li>
          Discount codes and referral rewards (free premium days) have no cash value, can’t be
          exchanged or transferred, and may be cancelled if obtained by abuse (for example, fake
          accounts).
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
    title: '10. Changes and contact',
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
        about privacy at {mail}.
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
          <li>Google (Firebase Authentication, cloud hosting and database);</li>
          <li>a payment provider (payment processing);</li>
          <li>our email delivery provider (for account and service emails);</li>
        </ul>
        <p>
          We may also share data if the law requires it, or to protect our users or the platform.
          Some providers process data outside your country; we only use providers that protect it.
        </p>
      </>
    ),
  },
  {
    id: 'cookies',
    title: '6. Cookies and local storage',
    body: (
      <p>
        We use a secure sign-in cookie and a security (CSRF) cookie that are needed for the site to
        work, and your browser’s local storage for preferences such as dark mode, dismissed
        announcements and a test break timer. We don’t use advertising or cross-site tracking
        cookies.
      </p>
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
          Security logs (which may include your email and IP address) can be kept after deletion for
          as long as needed to protect the platform and prevent abuse, such as blocked accounts
          signing up again.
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
        <li>Ask us for a copy of your data, or object to how we use it, by emailing {mail}.</li>
        <li>
          If you’re unhappy with how we handled your data, you can complain to your local data protection
          authority.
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
        us at {mail} to see or delete their child’s data.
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

/**
 * A detail nobody has supplied yet (see CONTACT_PHONE and friends in src/lib/legal.ts). Shown as a
 * clearly marked gap so it can't be mistaken for real information.
 */
function ToFill({ what }: { what: string }) {
  return (
    <span className="inline-block rounded-md border border-dashed border-amber-500 bg-amber-50 dark:bg-amber-950/40 px-1.5 py-0.5 text-amber-800 dark:text-amber-300 font-semibold">
      [To fill in: {what}]
    </span>
  );
}

const DocLink = ({ to, label }: { to: LegalDoc; label: string }) => (
  <a href={`#${to}`} className="text-blue-600 dark:text-blue-400 underline">
    {label}
  </a>
);

const REFUND: Section[] = [
  {
    id: 'summary',
    title: '1. Summary',
    body: (
      <ul>
        <li>
          SatlyPrep Premium is sold as one-time passes: for 1, 3, 6 or 12 months, or until a chosen
          SAT test date. The price and currency are shown before you pay.
        </li>
        <li>Passes don’t renew automatically, so you won’t be charged again unless you buy another pass.</li>
        <li>
          The 3-day free trial is free. No payment is taken for it, so there is nothing to refund.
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
          This policy is in addition to, and doesn’t limit, your rights under consumer protection
          law.
        </li>
      </ul>
    ),
  },
  {
    id: 'how',
    title: '4. How to ask for a refund',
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
    title: '5. What happens after a refund',
    body: (
      <ul>
        <li>The Premium access that came with the refunded purchase ends, and your account goes back to the free plan.</li>
        <li>
          Discount codes and referral rewards (free premium days) have no cash value. We refund the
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
          The quickest way to reach SatlyPrep is by email at {mail}. Write to us about your account,
          payments and refunds, privacy requests, or a problem with a question.
        </p>
        <p>
          We usually reply within{' '}
          {SUPPORT_RESPONSE_TIME ?? <ToFill what="how soon you reply, for example 2 working days" />}.
        </p>
      </>
    ),
  },
  {
    id: 'phone',
    title: '2. Phone and address',
    body: (
      <ul>
        <li>
          <strong>Phone:</strong>{' '}
          {CONTACT_PHONE ? (
            <a className="text-blue-600 dark:text-blue-400 underline" href={`tel:${CONTACT_PHONE.replace(/\s+/g, '')}`}>
              {CONTACT_PHONE}
            </a>
          ) : (
            <ToFill what="business phone number" />
          )}
        </li>
        <li>
          <strong>Address:</strong> {BUSINESS_ADDRESS ?? <ToFill what="business address" />}
        </li>
      </ul>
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
  {
    id: 'safety',
    title: '4. Keep your account safe',
    body: (
      <p>
        Never send your password, your full card number or a sign-in code to anyone, including us.
        We only need your account email and order reference to help.
      </p>
    ),
  },
];

type LegalDoc = 'terms' | 'privacy' | 'refund-policy' | 'contact';

const DOCS: Record<LegalDoc, { title: string; label: string; icon: React.ReactNode; sections: Section[] }> = {
  terms: { title: 'Terms & Conditions', label: 'Legal', icon: <FileText className="h-4 w-4" />, sections: TERMS },
  privacy: { title: 'Privacy Policy', label: 'Legal', icon: <ShieldCheck className="h-4 w-4" />, sections: PRIVACY },
  'refund-policy': { title: 'Refund Policy', label: 'Legal', icon: <ReceiptText className="h-4 w-4" />, sections: REFUND },
  contact: { title: 'Contact Us', label: 'Support', icon: <Mail className="h-4 w-4" />, sections: CONTACT },
};

const DOC_ORDER: LegalDoc[] = ['terms', 'privacy', 'refund-policy', 'contact'];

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
                href={`#${d}`}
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
              <a href={`#${doc}`} onClick={(e) => {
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
