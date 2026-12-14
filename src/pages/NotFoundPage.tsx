import React, { useEffect, useRef } from 'react';
import { BookOpen, ClipboardCheck, Compass, LayoutDashboard } from 'lucide-react';
import type { NavRoute } from '../components/SidebarLayout.tsx';
import { navLinkClick } from '../lib/navLink.ts';

const DEFAULT_TITLE = 'SatlyPrep — Digital SAT Learning Platform';

/**
 * Shown for an address that isn't a SatlyPrep page (an old or mistyped link). The server sends
 * the same app with a 404 status for such paths, so search engines and link checkers see a
 * real "not found" while students see a page with a way back.
 */
export function NotFoundPage({ onNavigate }: { onNavigate: (route: NavRoute) => void }) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const previous = document.title;
    document.title = 'Page not found · SatlyPrep';
    // Move focus to the heading so screen readers announce the page instead of staying silent.
    headingRef.current?.focus();
    return () => {
      document.title = previous || DEFAULT_TITLE;
    };
  }, []);

  const links: Array<{ route: NavRoute; label: string; icon: typeof LayoutDashboard }> = [
    { route: 'question-bank', label: 'Practice questions', icon: BookOpen },
    { route: 'tests', label: 'Full-length tests', icon: ClipboardCheck },
  ];

  return (
    <section
      aria-labelledby="not-found-title"
      className="max-w-xl mx-auto mt-6 sm:mt-12 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-10 text-center"
    >
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 dark:bg-blue-950/40">
        <Compass className="h-7 w-7 text-blue-600 dark:text-blue-400" aria-hidden="true" />
      </div>
      <p className="mt-5 text-sm font-semibold text-blue-700 dark:text-blue-300 tabular-nums">404</p>
      <h1
        id="not-found-title"
        ref={headingRef}
        tabIndex={-1}
        className="mt-1 text-2xl sm:text-3xl font-display font-bold text-slate-900 dark:text-white focus:outline-none"
      >
        We can't find that page
      </h1>
      <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
        The link may be old or mistyped. You can head back to your dashboard or go straight to
        practice.
      </p>
      <a
        href="#dashboard"
        onClick={(e) => navLinkClick(e, () => onNavigate('dashboard'))}
        className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white"
      >
        <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
        Go to your dashboard
      </a>
      <nav aria-label="Other places to go" className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
        {links.map(({ route, label, icon: Icon }) => (
          <a
            key={route}
            href={`#${route}`}
            onClick={(e) => navLinkClick(e, () => onNavigate(route))}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 dark:text-blue-300 hover:underline"
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
            {label}
          </a>
        ))}
      </nav>
    </section>
  );
}
