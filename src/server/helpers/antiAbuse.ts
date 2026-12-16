import crypto from 'crypto';
import { isDisposableEmailDomain } from '../../lib/emailCanonical.ts';

let ephemeralAbuseSecret: Buffer | null = null;

function getAbuseHashKey(): Buffer {
  const configured =
    process.env.ANTI_ABUSE_HASH_SECRET?.trim() ||
    process.env.TWO_FACTOR_ENCRYPTION_KEY?.trim() ||
    '';
  if (configured.length >= 16) {
    return crypto.createHash('sha256').update(`satly-antiabuse:${configured}`).digest();
  }
  if (!ephemeralAbuseSecret) {
    ephemeralAbuseSecret = crypto.randomBytes(32);
  }
  return ephemeralAbuseSecret;
}

export function hashAntiAbuseSignal(
  kind: 'ip' | 'device' | 'device_id' | 'email',
  rawValue?: string | null): string | null {
  const clean = typeof rawValue === 'string' ? rawValue.trim() : '';
  if (!clean || clean === 'unknown' || clean.length > 256) {
    return null;
  }
  return crypto
    .createHmac('sha256', getAbuseHashKey())
    .update(`${kind}:${clean}`)
    .digest('hex');
}

export interface RiskEvaluationInput {
  email: string;
  recentSameIpClaims: number;
  recentSameDeviceClaims: number;
  hasDeviceFingerprint: boolean;
}

export interface RiskEvaluationResult {
  riskScore: number;
  riskLevel: 'low' | 'elevated' | 'high';
  riskReasons: string[];
  disposableEmail: boolean;
  /** Device fingerprint is strictly supplementary and must NEVER alone block an account or trial. */
  blockedSolelyByDeviceFingerprint: false;
}

export function evaluateAbuseRiskScore(input: RiskEvaluationInput): RiskEvaluationResult {
  let score = 0;
  const reasons: string[] = [];

  const disposableEmail = isDisposableEmailDomain(input.email);
  if (disposableEmail) {
    score += 50;
    reasons.push('disposable_email_domain');
  }

  if (input.recentSameIpClaims >= 4) {
    score += 30;
    reasons.push('high_ip_velocity');
  } else if (input.recentSameIpClaims >= 2) {
    score += 15;
    reasons.push('shared_ip_velocity');
  }

  // Device fingerprint contributes supplementary risk score ONLY; it never sole-blocks accounts.
  if (input.hasDeviceFingerprint) {
    if (input.recentSameDeviceClaims >= 3) {
      score += 35;
      reasons.push('shared_device_frequent_supplementary');
    } else if (input.recentSameDeviceClaims >= 1) {
      score += 15;
      reasons.push('shared_device_supplementary');
    }
  }

  const clampedScore = Math.min(100, Math.max(0, score));
  const riskLevel: RiskEvaluationResult['riskLevel'] =
    clampedScore >= 50 ? 'high' : clampedScore >= 25 ? 'elevated' : 'low';

  return {
    riskScore: clampedScore,
    riskLevel,
    riskReasons: reasons,
    disposableEmail,
    blockedSolelyByDeviceFingerprint: false,
  };
}
