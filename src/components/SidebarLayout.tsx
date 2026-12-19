import React, { useEffect, useRef, useState } from 'react';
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
  Languages,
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
import { useEscapeToClose } from '../hooks/useEscapeToClose.ts';
import type { PageRoute } from '../lib/siteRoutes.ts';

// Every screen the app can show (see src/lib/siteRoutes.ts), plus the "page not found" screen.
export type NavRoute = PageRoute | 'not-found';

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
  const drawerRef = useRef<HTMLDivElement>(null);

  // Escape closes the mobile menu and the legal info window; opening the menu moves keyboard
  // focus into it so screen reader and keyboard users land on the links they asked for.
  useEscapeToClose(mobileOpen, () => setMobileOpen(false));
  useEscapeToClose(legalModalOpen, () => setLegalModalOpen(false));
  useEffect(() => {
    if (mobileOpen) drawerRef.current?.querySelector<HTMLElement>('a[href], button')?.focus();
  }, [mobileOpen]);

  type NavItem = {
    id: NavRoute;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    matchRoutes?: NavRoute[];
  };

  // Grouped so students see a few short lists instead of one long one.
  const navGroups: Array<{ title: string; items: NavItem[] }> = [
    {
      title: 'Study',
      items: [
        { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
        {
          id: 'question-bank',
          label: 'Practice questions',
          icon: BookOpen,
          matchRoutes: ['question-bank', 'question-bank-rw', 'question-bank-math'],
        },
        {
          id: 'vocabulary',
          label: 'Vocabulary',
          icon: Languages,
          matchRoutes: [
            'vocabulary',
            'vocabulary/dashboard',
            'vocabulary/learn',
            'vocabulary/practice',
            'vocabulary/flashcards',
            'vocabulary/matching',
            'vocabulary/my-words',
            'vocabulary/progress',
          ],
        },
        { id: 'rush', label: 'FLASH (timed)', icon: Zap },
        { id: 'tests', label: 'Practice tests', icon: FileCheck2 },
      ],
    },
    {
      title: 'Track',
      items: [
        { id: 'progress', label: 'My progress', icon: BarChart3 },
        { id: 'saved', label: 'Saved questions', icon: Bookmark },
        { id: 'planner', label: 'Study plan', icon: Calendar },
        { id: 'student-grades', label: 'Student scores', icon: Award },
      ],
    },
    {
      title: 'Account',
      items: [
        { id: 'referral', label: 'Invite friends', icon: Gift },
        { id: 'subscribe', label: 'Upgrade', icon: Crown },
        { id: 'settings', label: 'Settings', icon: Settings },
      ],
    },
  ];

  const isItemActive = (item: NavItem) =>
    item.matchRoutes ? item.matchRoutes.includes(activeRoute) : activeRoute === item.id;

  // The four places students use most, plus "More" for everything else (phones only).
  const allItems = navGroups.flatMap((g) => g.items);
  const findItem = (id: NavRoute) => allItems.find((i) => i.id === id);
  const mobileTabs: Array<{
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    item?: NavItem;
  }> = [
    ...(['dashboard', 'question-bank', 'vocabulary', 'tests'] as NavRoute[])
      .map((id) => findItem(id))
      .filter((item): item is NavItem => !!item && !isRouteHidden(item.id, hiddenTabs))
      .slice(0, 4)
      .map((item) => ({
        label:
          item.id === 'dashboard'
            ? 'Home'
            : item.id === 'question-bank'
            ? 'Practice'
            : item.id === 'vocabulary'
            ? 'Words'
            : 'Tests',
        icon: item.icon,
        item,
      })),
    { label: 'More', icon: Menu },
  ];

  const handleNav = (route: NavRoute) => {
    onNavigate(route);
    setMobileOpen(false);
  };

  const sidebarContent = (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto overflow-x-hidden overscroll-contain bg-brand-mist dark:bg-slate-900 border-r border-brand-mist-border dark:border-white/10 text-slate-900 dark:text-slate-100 px-3 py-5 transition-colors">
      <div className="shrink-0">
        {/* Brand Wordmark */}
        <div className="flex items-center justify-between px-2.5 mb-6 gap-2">
          <a
            href="#dashboard"
            onClick={(e) => navLinkClick(e, () => handleNav('dashboard'))}
            className="flex items-center gap-2.5 text-left min-w-0 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:focus-visible:outline-blue-400"
          >
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-blue-600 text-white font-display font-bold text-sm">
              S
            </div>
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
              SatlyPrep
            </span>
          </a>
          <button
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10"
            aria-label="Close menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Main Navigation */}
        <nav className="space-y-0.5" aria-label="Main navigation">
          {navGroups.map((group, groupIndex) => {
            const visible = group.items.filter((item) => !isRouteHidden(item.id, hiddenTabs));
            if (visible.length === 0) return null;
            return (
              <div key={group.title} className={groupIndex === 0 ? '' : 'pt-4'}>
                <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {group.title}
                </p>
                <div className="space-y-0.5">
          {visible.map((item) => {
            const Icon = item.icon;
            const isActive = isItemActive(item);
            const isUpgradeTab = item.id === 'subscribe';
            return (
              <a
                key={item.id}
                href={`#${item.id}`}
                aria-current={isActive ? 'page' : undefined}
                onClick={(e) => navLinkClick(e, () => handleNav(item.id))}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-900/80 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/8'
                } focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:focus-visible:outline-blue-400`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    isActive
                      ? 'text-white'
                      : isUpgradeTab
                      ? 'text-amber-600 dark:text-amber-500'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                />
                <span className="truncate">{item.label}</span>
                {isUpgradeTab && (
                  <span
                    className={`ml-auto text-[11px] font-semibold tabular-nums ${
                      isActive
                        ? 'text-blue-100'
                        : isPremium
                        ? 'text-emerald-700 dark:text-emerald-500'
                        : 'text-amber-700 dark:text-amber-500'
                    }`}
                  >
                    {isPremium ? 'Active' : activePromo ? `${activePromo.discountPercent}% off` : 'Pro'}
                  </span>
                )}
              </a>
            );
          })}
                </div>
              </div>
            );
          })}

          {profile?.role === 'admin' && (
            <div className="pt-3 mt-3 border-t border-brand-mist-border dark:border-white/10 space-y-0.5">
              <a
                href="#admin"
                onClick={(e) => navLinkClick(e, () => handleNav('admin'))}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeRoute === 'admin'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-900/80 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/8'
                } focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:focus-visible:outline-blue-400`}
              >
                <ShieldCheck
                  className={`h-4 w-4 shrink-0 ${
                    activeRoute === 'admin' ? 'text-white' : 'text-violet-600 dark:text-violet-500'
                  }`}
                />
                <span className="truncate">Admin Dashboard</span>
              </a>

              <a
                href="#review-bank"
                onClick={(e) => navLinkClick(e, () => handleNav('review-bank'))}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeRoute === 'review-bank' ||
                  activeRoute === 'review-bank-rw' ||
                  activeRoute === 'review-bank-math'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-900/80 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/8'
                } focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:focus-visible:outline-blue-400`}
              >
                <ClipboardCheck
                  className={`h-4 w-4 shrink-0 ${
                    activeRoute === 'review-bank' ||
                    activeRoute === 'review-bank-rw' ||
                    activeRoute === 'review-bank-math'
                      ? 'text-white'
                      : 'text-violet-600 dark:text-violet-500'
                  }`}
                />
                <span className="truncate">Review Bank</span>
              </a>
            </div>
          )}
        </nav>
      </div>

      {/* Bottom Controls: Theme, Subscription, Profile */}
      <div className="mt-auto shrink-0 space-y-2 pt-4 border-t border-brand-mist-border dark:border-white/10">
        {!isPremium && profile?.role !== 'admin' && (
          <div className="px-2 pb-2 space-y-2">
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Get unlimited questions, FLASH and practice tests.
            </p>
            <a
              href="#subscribe"
              onClick={(e) => navLinkClick(e, () => handleNav('subscribe'))}
              className="inline-block w-full py-2 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:focus-visible:outline-blue-400 text-center"
            >
              Upgrade to Pro
            </a>
          </div>
        )}

        <button
          onClick={toggleTheme}
          className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-slate-900/80 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/8 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2.5">
            {theme === 'dark' ? (
              <Moon className="h-4 w-4 text-blue-400" />
            ) : (
              <Sun className="h-4 w-4 text-slate-600" />
            )}
            <span>{theme === 'dark' ? 'Dark mode' : 'Light mode'}</span>
          </span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">Switch</span>
        </button>

        {loading ? (
          <div className="px-3 py-2 text-xs text-slate-500 dark:text-slate-400">Loading...</div>
        ) : profile ? (
          <a
            href="#settings"
            onClick={(e) => navLinkClick(e, () => handleNav('settings'))}
            className="w-full text-left flex items-center gap-2.5 px-2.5 py-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/8 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:focus-visible:outline-blue-400"
          >
            {profile.photoUrl ? (
              <img
                src={profile.photoUrl}
                alt={profile.displayName}
                referrerPolicy="no-referrer"
                className="h-8 w-8 rounded-full object-cover shrink-0"
              />
            ) : (
              <div className="h-8 w-8 rounded-full bg-blue-600/15 dark:bg-blue-600/30 text-blue-600 dark:text-blue-400 flex items-center justify-center text-xs font-bold shrink-0">
                {profile.displayName.slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                {profile.displayName}
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 truncate tabular-nums">
                {profile.role === 'admin'
                  ? 'Admin · Unlimited'
                  : isPremium
                  ? subscription?.status === 'trialing'
                    ? 'Free trial (3 days)'
                    : 'SatlyPrep Pro'
                  : 'Free plan'}
              </p>
            </div>
          </a>
        ) : (
          <button
            onClick={() => openAuthModal('signin')}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <LogIn className="h-4 w-4" />
            <span>Sign in or sign up</span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Keyboard users can jump past the menu straight to the page (hidden until focused). */}
      <a
        href="#main-content"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('main-content')?.focus();
        }}
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:rounded-lg focus:bg-blue-600 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Skip to main content
      </a>
      {/* Desktop Sidebar */}
      {!focusMode && (
        <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-dvh overflow-hidden">
          {sidebarContent}
        </aside>
      )}

      {/* Mobile Drawer Overlay */}
      {!focusMode && mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Menu"
        >
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs"
            aria-hidden="true"
            onClick={() => setMobileOpen(false)}
          />
          <div ref={drawerRef} className="relative w-72 max-w-[85vw] h-full overflow-hidden z-10">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Announcement Bar */}
        {!focusMode && <TopPromoBanner onNavigate={onNavigate} />}

        {/* Mobile Header Bar */}
        {!focusMode && (
          <header className="lg:hidden sticky top-0 z-30 flex items-center justify-between px-4 py-3 bg-brand-mist dark:bg-slate-900 text-slate-900 dark:text-white border-b border-brand-mist-border dark:border-white/10 transition-colors">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setMobileOpen(true)}
                className="p-2 -ml-2 rounded-lg text-slate-900 dark:text-slate-200 hover:bg-black/5 dark:hover:bg-white/10"
                aria-label="Open menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <span className="font-display font-bold text-lg text-slate-900 dark:text-white whitespace-nowrap shrink-0">
                SatlyPrep
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={toggleTheme}
                className="p-2 rounded-lg text-slate-900 dark:text-slate-200 hover:bg-black/5 dark:hover:bg-white/10"
                aria-label="Switch light or dark mode"
              >
                {theme === 'dark' ? (
                  <Sun className="h-4 w-4 text-amber-500" />
                ) : (
                  <Moon className="h-4 w-4 text-slate-600" />
                )}
              </button>
              {!profile && (
                <button
                  onClick={() => openAuthModal('signin')}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap"
                >
                  Sign in
                </button>
              )}
            </div>
          </header>
        )}

        <main
          id="main-content"
          tabIndex={-1}
          className={
            focusMode
              ? 'flex-1 w-full max-w-none px-4 sm:px-6 lg:px-10 py-6'
              : 'flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8'
          }
        >
          {authError && (
            <div className="mb-5 rounded-xl border border-red-500/40 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300">
              {authError}
            </div>
          )}
          {children}
        </main>

        {/* Site-Wide Legal & Independence Footer */}
        {!focusMode && (
          <footer className="w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-24 lg:pb-5 border-t border-slate-200/80 dark:border-slate-800/80">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
              <p className="leading-relaxed">
                <span className="font-semibold text-slate-700 dark:text-slate-300">Legal Notice:</span>{' '}
                SatlyPrep is a standalone, independent website and is not affiliated with, endorsed by, or connected to any other websites, the SAT®, or the College Board. SAT® is a registered trademark of the College Board.
              </p>
              <div className="flex flex-wrap items-center gap-3 self-start sm:self-center shrink-0">
              <a
                href="/terms"
                onClick={(e) => navLinkClick(e, () => onNavigate('terms'))}
                className="font-semibold text-slate-700 dark:text-slate-200 hover:underline"
              >
                Terms
              </a>
              <a
                href="/privacy"
                onClick={(e) => navLinkClick(e, () => onNavigate('privacy'))}
                className="font-semibold text-slate-700 dark:text-slate-200 hover:underline"
              >
                Privacy
              </a>
              <a
                href="/refund-policy"
                onClick={(e) => navLinkClick(e, () => onNavigate('refund-policy'))}
                className="font-semibold text-slate-700 dark:text-slate-200 hover:underline"
              >
                Refunds
              </a>
              <a
                href="/contact"
                onClick={(e) => navLinkClick(e, () => onNavigate('contact'))}
                className="font-semibold text-slate-700 dark:text-slate-200 hover:underline"
              >
                Contact
              </a>
              <button
                type="button"
                onClick={() => setLegalModalOpen(true)}
                className="inline-flex items-center gap-1.5 self-start sm:self-center shrink-0 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                <Scale className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                <span>Legal info</span>
              </button>
              </div>
            </div>
          </footer>
        )}
      </div>

      {/* Mobile bottom bar: the main places, one tap away */}
      {!focusMode && (
        <nav
          aria-label="Quick links"
          className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-brand-mist-border dark:border-white/10 bg-brand-mist/95 dark:bg-slate-900/95 backdrop-blur-sm pb-[env(safe-area-inset-bottom)]"
        >
          <div className="grid grid-cols-5">
            {mobileTabs.map((tab) => {
              const Icon = tab.icon;
              const active = tab.item ? isItemActive(tab.item) : mobileOpen;
              return (
                <a
                  key={tab.label}
                  href={tab.item ? `#${tab.item.id}` : '#menu'}
                  aria-current={tab.item && active ? 'page' : undefined}
                  onClick={(e) => {
                    if (tab.item) {
                      const id = tab.item.id;
                      navLinkClick(e, () => handleNav(id));
                    } else {
                      e.preventDefault();
                      setMobileOpen(true);
                    }
                  }}
                  className={`flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium transition-colors ${
                    active
                      ? 'text-blue-600 dark:text-blue-400'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="h-5 w-5" />
                  <span className="truncate max-w-full px-1">{tab.label}</span>
                </a>
              );
            })}
          </div>
        </nav>
      )}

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
                className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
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
