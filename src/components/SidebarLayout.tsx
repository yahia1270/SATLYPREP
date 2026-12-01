import React, { useState } from 'react';
import { navLinkClick } from '../lib/navLink.ts';
import {
  Award,
  BarChart3,
  Bookmark,
  BookOpen,
  Calendar,
  ClipboardCheck,
  Crown,
  FileCheck2,
  Gift,
  LayoutDashboard,
  LogIn,
  Menu,
  Moon,
  Scale,
  Settings,
  ShieldCheck,
  Sun,
  X,
  Zap,
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { isRouteHidden } from '../lib/uiSettings.ts';
import { TopPromoBanner } from './TopPromoBanner.tsx';

export type NavRoute =
  | 'dashboard'
  | 'question-bank'
  | 'question-bank-rw'
  | 'question-bank-math'
  | 'rush'
  | 'tests'
  | 'progress'
  | 'saved'
  | 'planner'
  | 'student-grades'
  | 'referral'
  | 'settings'
  | 'subscribe'
  | 'payment-result'
  | 'admin'
  | 'review-bank'
  | 'review-bank-rw'
  | 'review-bank-math'
  | 'terms'
  | 'privacy';

interface SidebarLayoutProps {
  activeRoute: NavRoute;
  onNavigate: (route: NavRoute) => void;
  focusMode?: boolean;
  children: React.ReactNode;
}

export function SidebarLayout({
  activeRoute,
  onNavigate,
  focusMode = false,
  children,
}: SidebarLayoutProps) {
  const { theme, toggleTheme } = useTheme();
  const { profile, subscription, isPremium, openAuthModal, loading, authError, hiddenTabs, activePromo } =
    useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [legalModalOpen, setLegalModalOpen] = useState(false);

  const navItems: Array<{
    id: NavRoute;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    matchRoutes?: NavRoute[];
  }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    {
      id: 'question-bank',
      label: 'Question Bank',
      icon: BookOpen,
      matchRoutes: ['question-bank', 'question-bank-rw', 'question-bank-math'],
    },
    { id: 'rush', label: 'FLASH', icon: Zap },
    { id: 'tests', label: 'Full-Length Tests', icon: FileCheck2 },
    { id: 'progress', label: 'My Progress', icon: BarChart3 },
    { id: 'saved', label: 'Saved Questions', icon: Bookmark },
    { id: 'planner', label: 'Study Planner', icon: Calendar },
    { id: 'student-grades', label: 'Student Results', icon: Award },
    { id: 'referral', label: 'Referral', icon: Gift },
    { id: 'subscribe', label: 'Upgrade', icon: Crown },
    {
      id: 'settings',
      label: 'Account Settings',
      icon: Settings,
    },
  ];

  const handleNav = (route: NavRoute) => {
    onNavigate(route);
    setMobileOpen(false);
  };

  const sidebarContent = (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto overflow-x-hidden overscroll-contain bg-slate-50/80 dark:bg-[#0F172A] border-r border-slate-200 dark:border-slate-800 px-3 py-5">
      <div className="shrink-0">
        {/* Brand Wordmark */}
        <div className="flex items-center justify-between px-2 mb-6 gap-2">
          <a
            href="#dashboard"
            onClick={(e) => navLinkClick(e, () => handleNav('dashboard'))}
            className="flex items-center gap-2 text-left min-w-0 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white font-display font-bold text-base">
              S
            </div>
            <div className="flex items-center gap-1.5 flex-wrap min-w-0">
              <span className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
                SatlyPrep
              </span>
              {profile?.role === 'admin' && (
                <span
                  title="SatlyPrep Administrator"
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-purple-100 text-purple-800 dark:bg-purple-950/70 dark:text-purple-300 border border-purple-200 dark:border-purple-800/70 text-[10px] font-display font-bold uppercase tracking-wider leading-none shrink-0"
                >
                  <ShieldCheck className="h-2.5 w-2.5 text-purple-600 dark:text-purple-400 shrink-0" />
                  ADMIN
                </span>
              )}
              {isPremium && (
                <span
                  title={
                    subscription?.status === 'trialing'
                      ? 'SatlyPrep Pro (3-Day Free Trial)'
                      : 'SatlyPrep Pro'
                  }
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70 text-[10px] font-display font-bold uppercase tracking-wider leading-none shrink-0"
                >
                  <Crown className="h-2.5 w-2.5 text-amber-500 shrink-0" />
                  PRO
                </span>
              )}
            </div>
          </a>
          <button
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-slate-800"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Main Navigation */}
        <nav className="space-y-1" aria-label="Main navigation">
          {navItems
            .filter((item) => !isRouteHidden(item.id, hiddenTabs))
            .map((item) => {
            const Icon = item.icon;
            const isActive = item.matchRoutes
              ? item.matchRoutes.includes(activeRoute)
              : activeRoute === item.id;
            const isUpgradeTab = item.id === 'subscribe';
            return (
              <a
                key={item.id}
                href={`#${item.id}`}
                aria-current={isActive ? 'page' : undefined}
                onClick={(e) => navLinkClick(e, () => handleNav(item.id))}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                    : isUpgradeTab
                    ? 'text-slate-700 hover:text-slate-900 hover:bg-slate-200/60 dark:text-slate-200 dark:hover:text-white dark:hover:bg-slate-800/70'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:text-white dark:hover:bg-slate-800/70'
                } focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    isUpgradeTab && !isActive
                      ? 'text-amber-500 dark:text-amber-400'
                      : ''
                  }`}
                />
                <span className="truncate">{item.label}</span>
                {isUpgradeTab && (
                  <span
                    className={`ml-auto px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                      isPremium
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                        : activePromo
                        ? 'bg-amber-400 text-slate-950 px-2 py-0.5 rounded-full text-[10px] font-bold shadow-xs animate-pulse'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                    }`}
                  >
                    {isPremium ? 'Active' : activePromo ? '50% Off' : 'Pro'}
                  </span>
                )}
              </a>
            );
          })}

          {profile?.role === 'admin' && (
            <a
              href="#admin"
            onClick={(e) => navLinkClick(e, () => handleNav('admin'))}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 mt-2 ${
                activeRoute === 'admin'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:text-white dark:hover:bg-slate-800/70'
              } focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600`}
            >
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span className="truncate">Admin Dashboard</span>
            </a>
          )}

          {profile?.role === 'admin' && (
            <a
              href="#review-bank"
              onClick={(e) => navLinkClick(e, () => handleNav('review-bank'))}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                activeRoute === 'review-bank' ||
                activeRoute === 'review-bank-rw' ||
                activeRoute === 'review-bank-math'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:text-white dark:hover:bg-slate-800/70'
              } focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600`}
            >
              <ClipboardCheck className="h-4 w-4 shrink-0" />
              <span className="truncate">Review Bank</span>
            </a>
          )}
        </nav>
      </div>

      {/* Bottom Controls: Theme, Subscription, Profile */}
      <div className="mt-auto shrink-0 space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
        {!isPremium && profile?.role !== 'admin' && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-3">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-900 dark:text-slate-100 mb-1">
              <span>{profile ? 'Free Plan' : 'SatlyPrep Freemium'}</span>
              <Crown className="h-3.5 w-3.5 text-amber-500" />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-2.5 leading-relaxed">
              Unlock unlimited questions, Timed Questions (FLASH), and all practice tests.
            </p>
            <a
              href="#subscribe"
            onClick={(e) => navLinkClick(e, () => handleNav('subscribe'))}
              className="inline-block w-full py-1.5 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 text-center"
            >
              Upgrade to Premium
            </a>
          </div>
        )}

        <button
          onClick={toggleTheme}
          className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800/70 transition-colors"
        >
          <span className="flex items-center gap-2">
            {theme === 'dark' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            <span>{theme === 'dark' ? 'Dark Mode' : 'Light Mode'}</span>
          </span>
          <span className="text-[11px] text-slate-400 dark:text-slate-500">Switch</span>
        </button>

        {loading ? (
          <div className="px-3 py-2 text-xs text-slate-400">Checking session...</div>
        ) : profile ? (
          <a
            href="#settings"
            onClick={(e) => navLinkClick(e, () => handleNav('settings'))}
            className="w-full text-left flex items-center gap-2.5 px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            {profile.photoUrl ? (
              <img
                src={profile.photoUrl}
                alt={profile.displayName}
                referrerPolicy="no-referrer"
                className="h-8 w-8 rounded-full object-cover shrink-0"
              />
            ) : (
              <div className="h-8 w-8 rounded-full bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 flex items-center justify-center text-xs font-bold shrink-0">
                {profile.displayName.slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                {profile.displayName}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
                {profile.role === 'admin'
                  ? 'Admin · Unlimited'
                  : isPremium
                  ? subscription?.status === 'trialing'
                    ? '3-Day Trial'
                    : 'Premium'
                  : 'Free'}
              </p>
            </div>
          </a>
        ) : (
          <button
            onClick={() => openAuthModal('signin')}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100 text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <LogIn className="h-4 w-4" />
            <span>Sign In / Register</span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      {!focusMode && (
        <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-dvh overflow-hidden">
          {sidebarContent}
        </aside>
      )}

      {/* Mobile Drawer Overlay */}
      {!focusMode && mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] h-full overflow-hidden z-10">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Floating Promo Banner */}
        {!focusMode && <TopPromoBanner onNavigate={onNavigate} />}

        {/* Mobile Header Bar */}
        {!focusMode && (
          <header className="lg:hidden sticky top-0 z-30 flex items-center justify-between px-4 py-3 bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setMobileOpen(true)}
                className="p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Open menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-display font-bold text-lg text-slate-900 dark:text-white">
                  SatlyPrep
                </span>
                {profile?.role === 'admin' && (
                  <span
                    title="SatlyPrep Administrator"
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-purple-100 text-purple-800 dark:bg-purple-950/70 dark:text-purple-300 border border-purple-200 dark:border-purple-800/70 text-[10px] font-display font-bold uppercase tracking-wider leading-none shrink-0"
                  >
                    <ShieldCheck className="h-2.5 w-2.5 text-purple-600 dark:text-purple-400 shrink-0" />
                    ADMIN
                  </span>
                )}
                {isPremium && (
                  <span
                    title={
                      subscription?.status === 'trialing'
                        ? 'SatlyPrep Pro (3-Day Free Trial)'
                        : 'SatlyPrep Pro'
                    }
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70 text-[10px] font-display font-bold uppercase tracking-wider leading-none shrink-0"
                  >
                    <Crown className="h-2.5 w-2.5 text-amber-500 shrink-0" />
                    PRO
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={toggleTheme}
                className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Toggle theme"
              >
                {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
              {!profile && (
                <button
                  onClick={() => openAuthModal('signin')}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold whitespace-nowrap"
                >
                  Sign in
                </button>
              )}
            </div>
          </header>
        )}

        <main
          className={
            focusMode
              ? 'flex-1 w-full max-w-none px-4 sm:px-6 lg:px-10 py-6'
              : 'flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8'
          }
        >
          {authError && (
            <div className="mb-5 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
              {authError}
            </div>
          )}
          {children}
        </main>

        {/* Site-Wide Legal & Independence Footer */}
        {!focusMode && (
          <footer className="w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-5 border-t border-slate-200/80 dark:border-slate-800/80">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
              <p className="leading-relaxed">
                <span className="font-semibold text-slate-700 dark:text-slate-300">Legal Notice:</span>{' '}
                SatlyPrep is a standalone, independent website and is not affiliated with, endorsed by, or connected to any other websites, the SAT®, or the College Board. SAT® is a registered trademark of the College Board.
              </p>
              <div className="flex flex-wrap items-center gap-3 self-start sm:self-center shrink-0">
              <a
                href="#terms"
                onClick={(e) => navLinkClick(e, () => onNavigate('terms'))}
                className="font-semibold text-slate-700 dark:text-slate-200 hover:underline"
              >
                Terms
              </a>
              <a
                href="#privacy"
                onClick={(e) => navLinkClick(e, () => onNavigate('privacy'))}
                className="font-semibold text-slate-700 dark:text-slate-200 hover:underline"
              >
                Privacy
              </a>
              <button
                type="button"
                onClick={() => setLegalModalOpen(true)}
                className="inline-flex items-center gap-1.5 self-start sm:self-center shrink-0 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                <Scale className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                <span>Legal Info</span>
              </button>
              </div>
            </div>
          </footer>
        )}
      </div>

      {/* Legal Information Modal */}
      {legalModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
          onClick={() => setLegalModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="satly-legal-title"
            className="modal-panel w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200">
                  <Scale className="h-4 w-4" />
                </div>
                <div>
                  <h2
                    id="satly-legal-title"
                    className="text-base font-display font-bold text-slate-900 dark:text-white"
                  >
                    Legal Information &amp; Non-Affiliation Notice
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Independent educational platform disclaimer
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLegalModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close legal notice"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5">
                <p className="font-semibold text-slate-900 dark:text-white mb-1">
                  1. Standalone &amp; Independent Website
                </p>
                <p>
                  SatlyPrep is an independent, standalone web application. It is not owned by, operated by, partnered with, or related to any other websites, companies, or third-party test-preparation platforms.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5">
                <p className="font-semibold text-slate-900 dark:text-white mb-1">
                  2. No Affiliation with the SAT® or College Board
                </p>
                <p>
                  SatlyPrep is not affiliated with, endorsed by, sponsored by, authorized by, or in any way officially connected with the College Board or the SAT®. SAT® is a registered trademark of the College Board, which was not involved in the production of, and does not endorse, this website.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5">
                <p className="font-semibold text-slate-900 dark:text-white mb-1">
                  3. Practice Content &amp; Estimated Scores
                </p>
                <p>
                  All questions, FLASH drills, explanations, and practice test score estimates are intended solely for independent educational study and do not constitute official College Board test materials or official scaled SAT® scores.
                </p>
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setLegalModalOpen(false)}
                className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
