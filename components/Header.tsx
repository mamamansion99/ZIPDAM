import React from 'react';
import { TH } from '../lib/i18n';
import { PAGE_WIDTH, cn } from '../lib/tokens';

type HeaderProps = {
  displayName?: string;
  pictureUrl?: string;
  onProfileClick?: () => void;
  /** แอดมินเท่านั้น: เปิดหน้าแจกของฟรี */
  onGiveawayClick?: () => void;
};

export const Header = ({ displayName, pictureUrl, onProfileClick, onGiveawayClick }: HeaderProps) => {
  const name = displayName || TH.guestName;
  return (
    <header className="sticky top-0 z-30 bg-white/80 backdrop-blur-md pt-4 pb-2 transition-all border-b border-zipdam-border/50">
      <div className={cn(PAGE_WIDTH, "px-4 flex items-center justify-between")}>
        <button
          type="button"
          onClick={onProfileClick}
          aria-label={TH.profileTitle}
          className="flex items-center gap-3 rounded-full pr-3 -ml-1 pl-1 py-1 hover:bg-zipdam-surface2 transition-colors text-left"
        >
          <div className="relative">
            {pictureUrl ? (
              <img
                src={pictureUrl}
                alt=""
                className="w-9 h-9 rounded-full border border-zipdam-border object-cover"
              />
            ) : (
              <div className="w-9 h-9 rounded-full border border-zipdam-border bg-zipdam-gold/10 text-zipdam-gold font-bold flex items-center justify-center">
                {name.trim().charAt(0)}
              </div>
            )}
            <div className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-zipdam-success rounded-full border-2 border-white"></div>
          </div>
          <div className="flex flex-col">
             <span className="text-[10px] text-zipdam-muted font-medium uppercase tracking-wider">{TH.greeting}</span>
             <span className="text-sm font-bold text-zipdam-text -mt-0.5">{name}</span>
          </div>
        </button>
        {onGiveawayClick && (
          <button
            type="button"
            onClick={onGiveawayClick}
            className="flex items-center gap-1.5 rounded-full border border-zipdam-border bg-white px-3 py-1.5 text-xs font-semibold text-zipdam-text shadow-sm hover:border-zipdam-gold/50"
          >
            <svg className="h-4 w-4 text-zipdam-gold" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 12v9H4v-9M2 7h20v5H2zM12 21V7M12 7H7.5a2.5 2.5 0 010-5C11 2 12 7 12 7zm0 0h4.5a2.5 2.5 0 000-5C13 2 12 7 12 7z" />
            </svg>
            แจกของ
          </button>
        )}
      </div>
    </header>
  );
};
