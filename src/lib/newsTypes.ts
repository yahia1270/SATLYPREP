import type { TargetUserSummaryDTO } from './surveyTypes.ts';

export type NewsCategory = 'promo' | 'news' | 'update' | 'alert';

export type NewsTargetAudience =
  | 'all'
  | 'new_users'
  | 'free_users'
  | 'premium_users'
  | 'specific_users';

export type NewsCtaRoute =
  | 'none'
  | 'subscribe'
  | 'settings'
  | 'question-bank'
  | 'rush'
  | 'tests'
  | 'referral'
  | 'planner';

export interface NewsAnnouncementDTO {
  id: number;
  title: string;
  body: string;
  badgeLabel: string;
  category: NewsCategory;
  promoCode: string | null;
  ctaLabel: string | null;
  ctaRoute: NewsCtaRoute;
  targetAudience: NewsTargetAudience;
  targetUserIds?: number[];
  targetUsers?: TargetUserSummaryDTO[];
  showToGuests: boolean;
  showAsPopup: boolean;
  showOnce: boolean;
  isActive: boolean;
  startsAt: string | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
  dismissed?: boolean;
  dismissalCount?: number;
}

export interface SessionPolicyDTO {
  studentIdleTimeoutMinutes: number;
  adminIdleTimeoutMinutes: number;
  idleWarningSeconds: number;
}
