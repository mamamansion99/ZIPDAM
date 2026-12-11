import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence, useMotionValue } from 'framer-motion';
import { useCart } from './CartContext';
import { slideUpSheet, tapScale } from '../lib/motion';
import { TH, formatTHB } from '../lib/i18n';
import { SHIPPING_FEE, SHIPPING_THRESHOLD } from '../lib/tokens';
import {
  checkAdminStatus,
  getKnownAdminStatus,
  readCachedAdminStatus,
} from '../lib/adminStatus';

const DOT_POS_KEY = 'zipdam_cart_dot_pos';
const DOT_SIZE = 60;
const EDGE = 16;

/** Admin-only: a small round cart button the admin can drag to any spot. Tap opens the full cart page. */
const CartDot = () => {
  const { itemsCount, grandTotal, setCartOpen } = useCart();
  const boundsRef = useRef<HTMLDivElement>(null);
  const dragged = useRef(false);
  const x = useMotionValue(0);
  const y = useMotionValue(0);

  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(DOT_POS_KEY) || 'null');
      if (saved && typeof saved.x === 'number' && typeof saved.y === 'number') {
        // Offsets are from the bottom-right corner; keep them on screen if the window got smaller.
        const maxX = window.innerWidth - DOT_SIZE - EDGE * 2;
        const maxY = window.innerHeight - DOT_SIZE - EDGE * 2;
        x.set(Math.max(-maxX, Math.min(0, saved.x)));
        y.set(Math.max(-maxY, Math.min(0, saved.y)));
      }
    } catch (_) {
      // ignore a broken saved position
    }
  }, [x, y]);

  return (
    <div ref={boundsRef} className="pointer-events-none fixed inset-4 z-40">
      <motion.button
        drag
        dragConstraints={boundsRef}
        dragElastic={0.05}
        dragMomentum={false}
        style={{ x, y, width: DOT_SIZE, height: DOT_SIZE }}
        initial={{ scale: 0, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0, opacity: 0 }}
        whileTap={{ scale: 0.92 }}
        onDragStart={() => {
          dragged.current = true;
        }}
        onDragEnd={() => {
          window.localStorage.setItem(DOT_POS_KEY, JSON.stringify({ x: x.get(), y: y.get() }));
          // Let the click that ends a drag pass without opening the cart.
          setTimeout(() => {
            dragged.current = false;
          }, 0);
        }}
        onClick={() => {
          if (dragged.current) return;
          setCartOpen(true);
        }}
        aria-label={`${TH.viewCart} ${itemsCount} ${TH.items} ${formatTHB(grandTotal)}`}
        className="pointer-events-auto absolute bottom-0 right-0 flex touch-none items-center justify-center rounded-full bg-zipdam-gradient text-white shadow-lg shadow-zipdam-gold/40"
      >
        <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3h2l.4 2M7 13h10l3-8H5.4M7 13L5.4 5M7 13l-2 5h13M9 21a1 1 0 100-2 1 1 0 000 2zm8 0a1 1 0 100-2 1 1 0 000 2z" />
        </svg>
        <span className="absolute -right-1 -top-1 min-w-[22px] rounded-full bg-zipdam-text px-1.5 py-0.5 text-center text-[11px] font-bold leading-4 text-white tabular-nums">
          {itemsCount}
        </span>
      </motion.button>
    </div>
  );
};

export const StickyCartBar = () => {
  const { itemsCount, itemsTotal, grandTotal, setCartOpen } = useCart();
  const [isAdmin, setIsAdmin] = useState(readCachedAdminStatus);
  const [adminChecking, setAdminChecking] = useState(() => getKnownAdminStatus() === null);
  useEffect(() => {
    let cancelled = false;
    const sync = () => setIsAdmin(readCachedAdminStatus());
    window.addEventListener('zipdam-admin-change', sync);
    window.addEventListener('storage', sync);
    void checkAdminStatus()
      .catch(() => {
        // Keep the cached hint on a transient network failure; the backend still checks every action.
      })
      .finally(() => {
        if (!cancelled) setAdminChecking(false);
      });
    return () => {
      cancelled = true;
      window.removeEventListener('zipdam-admin-change', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  // Do not briefly show the customer bar to a first-time admin while the initial check is pending.
  if (adminChecking && !isAdmin) return null;
  if (isAdmin) {
    return <AnimatePresence>{itemsCount > 0 && <CartDot />}</AnimatePresence>;
  }
  // Tell the customer about the cheaper shipping while they can still act on it.
  const shippingGap = SHIPPING_THRESHOLD - itemsTotal;

  return (
    <AnimatePresence>
      {itemsCount > 0 && (
        <motion.div
          variants={slideUpSheet}
          initial="hidden"
          animate="show"
          exit="exit"
          className="fixed bottom-0 left-0 right-0 p-4 z-40 bg-gradient-to-t from-zipdam-bg via-zipdam-bg/95 to-transparent pt-8 pb-safe-bottom"
        >
          <div className="max-w-md mx-auto">
             {shippingGap > 0 && (
               <div className="mb-2 flex items-center gap-3 rounded-xl border border-zipdam-border bg-white px-3 py-2 text-xs text-zipdam-text shadow-sm">
                 <span className="whitespace-nowrap">
                   {TH.shippingRemaining} <b className="text-zipdam-gold tabular-nums">{formatTHB(shippingGap)}</b>{' '}
                   {TH.shippingDropsTo} {formatTHB(SHIPPING_FEE)}
                 </span>
                 <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-zipdam-surface2">
                   <div
                     className="h-full rounded-full bg-zipdam-gradient"
                     style={{ width: `${Math.max(4, (itemsTotal / SHIPPING_THRESHOLD) * 100)}%` }}
                   />
                 </div>
               </div>
             )}
             <motion.button
                whileTap={tapScale}
                onClick={() => setCartOpen(true)}
                className="w-full bg-zipdam-gradient text-white rounded-2xl h-14 px-5 flex items-center justify-between shadow-lg shadow-zipdam-gold/40 hover:shadow-xl hover:shadow-zipdam-gold/50 transition-all duration-300"
             >
                <div className="flex items-center gap-3">
                   <div className="bg-white/25 px-2.5 py-1 rounded-lg text-sm font-bold backdrop-blur-md border border-white/10">
                      {itemsCount} {TH.items}
                   </div>
                   <div className="flex flex-col items-start">
                      <span className="text-[10px] text-white/90 uppercase tracking-wider font-medium">{TH.total}</span>
                      <span className="font-bold leading-none text-white drop-shadow-sm">{formatTHB(grandTotal)}</span>
                   </div>
                </div>

                <div className="flex items-center gap-2 font-bold text-lg text-white drop-shadow-sm">
                   {TH.viewCart}
                   <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                   </svg>
                </div>
             </motion.button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
