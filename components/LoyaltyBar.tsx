import React from 'react';
import { TH, formatTHB } from '../lib/i18n';
import { LoyaltyProgress } from '../lib/loyalty';

interface LoyaltyBarProps {
  loyalty: LoyaltyProgress;
  title: string;
  /** Spend not yet counted by the backend, such as the cart being checked out. */
  addAmount?: number;
}

export const LoyaltyBar: React.FC<LoyaltyBarProps> = ({ loyalty, title, addAmount = 0 }) => {
  const target = loyalty.targetSpend || 0;
  if (!target) return null;

  const counted = loyalty.cycleSpend || 0;
  const next = counted + addAmount;
  const reached = Boolean(loyalty.rewardEarned) || next >= target;
  const shown = Math.min(next, target);
  const countedPercent = Math.min(100, (counted / target) * 100);
  const nextPercent = Math.min(100, (next / target) * 100);

  return (
    <div className="rounded-2xl border border-zipdam-gold/30 bg-zipdam-gold/5 px-3 py-2.5 text-left">
      <div className="flex items-baseline justify-between gap-2 text-xs text-zipdam-muted">
        <span>{title}</span>
        <span className="font-bold text-zipdam-text tabular-nums">
          {formatTHB(shown)} / {formatTHB(target)}
        </span>
      </div>
      <div
        className="relative mt-1.5 h-2 w-full overflow-hidden rounded-full bg-white"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={target}
        aria-valuenow={shown}
      >
        <div
          className="absolute inset-y-0 left-0 rounded-full bg-zipdam-gold/35"
          style={{ width: `${nextPercent}%` }}
        />
        <div
          className="absolute inset-y-0 left-0 rounded-full bg-zipdam-gradient"
          style={{ width: `${countedPercent}%` }}
        />
      </div>
      <p className="mt-1.5 text-xs text-zipdam-text">
        {reached ? (
          <>
            <b className="text-zipdam-gold">{TH.loyaltyReached}</b> {TH.profileLoyaltyReceive}{' '}
            {loyalty.rewardValue}
          </>
        ) : (
          <>
            {TH.profileLoyaltyRemaining}{' '}
            <b className="text-zipdam-gold tabular-nums">{formatTHB(target - next)}</b>{' '}
            {TH.profileLoyaltyReceive} {loyalty.rewardValue}
          </>
        )}
      </p>
    </div>
  );
};
