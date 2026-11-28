export function normalizeTargetUserIds(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const out: number[] = [];
  const seen = new Set<number>();
  for (const item of raw) {
    const id = Number(item);
    if (Number.isInteger(id) && id > 0 && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

export function isUserTargetedBySurvey(
  survey: {
    targetAudience: string;
    targetUserIdsJson?: unknown;
  },
  user: { id: number; role: string },
  opts: { forPopup?: boolean } = {}
): boolean {
  if (survey.targetAudience === 'specific_users') {
    const targetIds = normalizeTargetUserIds(survey.targetUserIdsJson);
    return targetIds.includes(user.id);
  }
  if (survey.targetAudience === 'all') {
    return true;
  }
  // 'students'
  if (opts.forPopup) {
    return user.role === 'student';
  }
  return user.role === 'student' || user.role === 'admin';
}

export function isUserTargetedByNews(
  news: {
    targetAudience: string;
    targetUserIdsJson?: unknown;
    showToGuests: boolean;
  },
  user: {
    id: number;
    role: string;
    isNewUser: boolean;
    isPremiumUser: boolean;
  } | null
): boolean {
  if (news.targetAudience === 'specific_users') {
    if (!user) return false;
    const targetIds = normalizeTargetUserIds(news.targetUserIdsJson);
    return targetIds.includes(user.id);
  }

  if (!user) {
    return Boolean(
      news.showToGuests &&
        (news.targetAudience === 'all' ||
          news.targetAudience === 'new_users' ||
          news.targetAudience === 'free_users')
    );
  }

  if (news.targetAudience === 'all') return true;
  if (news.targetAudience === 'new_users') return user.isNewUser || user.role === 'admin';
  if (news.targetAudience === 'free_users') return !user.isPremiumUser || user.role === 'admin';
  if (news.targetAudience === 'premium_users') return user.isPremiumUser || user.role === 'admin';
  return true;
}
