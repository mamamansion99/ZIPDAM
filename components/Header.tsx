import React from 'react';
import { TH } from '../lib/i18n';
import { PAGE_WIDTH, cn } from '../lib/tokens';

type HeaderProps = {
  displayName?: string;
  pictureUrl?: string;
  onProfileClick?: () => void;
};

export const Header = ({ displayName, pictureUrl, onProfileClick }: HeaderProps) => {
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
      </div>
    </header>
  );
};
