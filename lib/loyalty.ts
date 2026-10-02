import { useEffect, useState } from 'react';
import { getLiffAuth } from './liffAuth';

export interface LoyaltyProgress {
  eligible?: boolean;
  rewardValue?: string;
  totalSpend?: number;
  targetSpend?: number;
  cycleSpend?: number;
  remainingSpend?: number;
  progressPercent?: number;
  nextCycle?: number;
  rewardEarned?: boolean;
}

let pending: Promise<LoyaltyProgress | null> | null = null;

/**
 * One customer_summary call per visit. Placing an order clears it, so the
 * next cart starts from the new total.
 */
export function loadLoyalty(): Promise<LoyaltyProgress | null> {
  const auth = getLiffAuth();
  if (!auth.idToken && !auth.lineUserId) return Promise.resolve(null);

  if (!pending) {
    pending = fetch('/api/customer-profile', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        action: 'customer_summary',
        idToken: auth.idToken || '',
        lineUserId: auth.lineUserId || '',
      }),
    })
      .then(res => res.json())
      .then(data => {
        const loyalty = data?.summary?.loyalty;
        return loyalty?.eligible && loyalty.targetSpend ? loyalty : null;
      })
      .catch(err => {
        console.error('customer_summary failed', err);
        pending = null;
        return null;
      });
  }
  return pending;
}

export const forgetLoyalty = () => {
  pending = null;
};

export function useLoyalty(enabled: boolean) {
  const [loyalty, setLoyalty] = useState<LoyaltyProgress | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    loadLoyalty().then(result => {
      if (!cancelled) setLoyalty(result);
    });
    return () => { cancelled = true; };
  }, [enabled]);

  return loyalty;
}
