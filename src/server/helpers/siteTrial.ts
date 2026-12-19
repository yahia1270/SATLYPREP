/**
 * The site's own 72-hour trial (POST /api/account/trial/start) gives Pro with no card. It is off
 * unless SITE_TRIAL_ENABLED=true: the free trial now starts at Paddle checkout, where a card is
 * required (see docs/PADDLE.md). The eligibility checks in trialService.ts still decide who may
 * get Paddle's trial, so they stay in use either way.
 */
export function isSiteTrialEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return String(env.SITE_TRIAL_ENABLED || '').trim().toLowerCase() === 'true';
}

export const SITE_TRIAL_DISABLED_MESSAGE =
  'The free trial now starts at checkout on the Subscribe page. A card is required, and you pay nothing if you cancel before the trial ends.';
