/**
 * The citation guard. Every observation the model returns is checked against
 * the context pack: cited references must exist, and any naira amount quoted
 * in the claim must be an amount that appears in the pack. Claims about
 * specific activity must cite a row; a trend or risk may instead rest on
 * figures from the pack. Observations that fail are dropped (and counted),
 * never shown. Low confidence or thin citations escalate the whole insight
 * to "needs human review".
 */

import type { InsightContent, InsightObservation } from '@/lib/domain/types';
import type { ContextPack } from './context';
import type { InsightOutput } from './schema';

export interface GuardResult {
  content: InsightContent;
  dropped: { claim: string; reason: string }[];
}

const AMOUNT = /₦\s?[-−]?\s?([0-9][0-9,]*)(?:\.(\d{1,2}))?\s*(m|million|k|bn|billion)?\b/gi;
const ABBREVIATED = /₦\s?[-−]?\s?[0-9.,]+\s*(m|k|bn|million|billion)\b/i;

/** Whole-naira amounts the claim quotes (absolute), expanded for m/k/bn suffixes. */
export function quotedAmounts(claim: string): number[] {
  const out: number[] = [];
  for (const m of claim.matchAll(AMOUNT)) {
    const base = Number.parseFloat(`${m[1].replace(/,/g, '')}${m[2] ? `.${m[2]}` : ''}`);
    const suffix = (m[3] ?? '').toLowerCase();
    const mult = suffix === 'm' || suffix === 'million' ? 1_000_000 : suffix === 'k' ? 1_000 : suffix === 'bn' || suffix === 'billion' ? 1_000_000_000 : 1;
    out.push(Math.round(base * mult));
  }
  return out;
}

/** An amount "matches" when it equals a pack amount exactly, or within 1% when the claim used an abbreviated form. */
function amountKnown(amount: number, pack: ContextPack, abbreviated: boolean): boolean {
  if (pack.amounts.has(amount)) return true;
  if (!abbreviated) return false;
  for (const a of pack.amounts) if (a !== 0 && Math.abs(a - amount) / a <= 0.01) return true;
  return false;
}

export function guardInsight(output: InsightOutput, pack: ContextPack, options: { requireCitations?: boolean } = {}): GuardResult {
  const dropped: GuardResult['dropped'] = [];
  const kept: InsightObservation[] = [];
  for (const o of output.observations) {
    const refs = [...new Set(o.transaction_refs.map((r) => r.trim().toUpperCase()))];
    const unknown = refs.filter((r) => !pack.refs.has(r));
    if (unknown.length > 0) {
      dropped.push({ claim: o.claim, reason: `cites unknown reference(s) ${unknown.join(', ')}` });
      continue;
    }
    const amounts = quotedAmounts(o.claim);
    const badAmount = amounts.find((a) => !amountKnown(a, pack, ABBREVIATED.test(o.claim)));
    if (badAmount !== undefined) {
      dropped.push({ claim: o.claim, reason: `quotes ₦${badAmount.toLocaleString('en-US')}, which is not in the data` });
      continue;
    }
    const grounded = refs.length > 0 || amounts.length > 0 || o.kind === 'recommendation' || o.kind === 'summary';
    if (options.requireCitations !== false && (!grounded || (o.kind === 'anomaly' && refs.length === 0))) {
      dropped.push({ claim: o.claim, reason: 'no supporting transaction cited' });
      continue;
    }
    kept.push({ kind: o.kind, severity: o.severity, claim: o.claim, transactionRefs: refs, confidence: Math.max(0, Math.min(1, o.confidence)) });
  }
  const lowConfidence = kept.some((o) => o.confidence < 0.5);
  const needsHumanReview = kept.length === 0 || lowConfidence || dropped.length > output.observations.length * 0.3;
  return { content: { headline: output.headline.trim(), observations: kept, needsHumanReview }, dropped };
}
