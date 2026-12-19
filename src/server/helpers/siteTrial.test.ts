import test from 'node:test';
import assert from 'node:assert/strict';
import { isSiteTrialEnabled } from './siteTrial.ts';

test('the no-card site trial is off unless SITE_TRIAL_ENABLED=true', () => {
  assert.equal(isSiteTrialEnabled({}), false);
  assert.equal(isSiteTrialEnabled({ SITE_TRIAL_ENABLED: 'false' }), false);
  assert.equal(isSiteTrialEnabled({ SITE_TRIAL_ENABLED: '1' }), false);
  assert.equal(isSiteTrialEnabled({ SITE_TRIAL_ENABLED: 'true' }), true);
  assert.equal(isSiteTrialEnabled({ SITE_TRIAL_ENABLED: ' TRUE ' }), true);
});
