import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useCart } from './CartContext';
import { slideUpSheet, tapScale } from '../lib/motion';
import { TH, formatTHB } from '../lib/i18n';
import { SHIPPING_FEE, SHIPPING_THRESHOLD } from '../lib/tokens';

export const StickyCartBar = () => {
  const { itemsCount, itemsTotal, grandTotal, setCartOpen } = useCart();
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
