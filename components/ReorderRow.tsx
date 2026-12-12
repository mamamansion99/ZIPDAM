"use client";

import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { tapScale } from '../lib/motion';
import { useCart } from './CartContext';
import { useFavorites } from './FavoritesContext';
import { ProductImage } from './ProductImage';
import { soldOutLabel, TH, formatTHB } from '../lib/i18n';
import { getLiffAuth } from '../lib/liffAuth';
import { currentPrice, findProduct, OrderedItem, packLabel, sizeLabel } from '../lib/product';
import { Product } from '../types';

interface ReorderRowProps {
  products: Product[];
}

interface FrequentItem extends OrderedItem {
  count?: number;
}

interface LastOrder {
  orderId?: string;
  createdAt?: string;
  items?: (OrderedItem & { qty?: number })[];
}

const formatOrderDate = (value?: string) => {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short' }).format(date);
};

export const ReorderRow: React.FC<ReorderRowProps> = ({ products }) => {
  const { addToCart, items, setCartOpen } = useCart();
  const { isFavorite } = useFavorites();
  const [frequent, setFrequent] = useState<FrequentItem[]>([]);
  const [lastOrder, setLastOrder] = useState<LastOrder | null>(null);

  useEffect(() => {
    const auth = getLiffAuth();
    if (!auth.idToken && !auth.lineUserId) return;

    let cancelled = false;
    fetch('/api/frequent', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        idToken: auth.idToken || '',
        lineUserId: auth.lineUserId || '',
        limit: 8,
      }),
    })
      .then(res => res.json())
      .then(data => {
        if (cancelled) return;
        if (Array.isArray(data?.frequent)) setFrequent(data.frequent);
        if (data?.lastOrder) setLastOrder(data.lastOrder);
      })
      .catch(err => console.error('frequent_get failed', err));

    return () => { cancelled = true; };
  }, []);

  // Products that left the catalog since the order are skipped; repeats merge.
  const lastOrderLines = useMemo(() => {
    const lines: { product: Product; qty: number }[] = [];
    (lastOrder?.items || []).forEach(item => {
      const product = findProduct(products, item);
      const qty = Math.floor(Number(item.qty) || 0);
      if (!product || qty <= 0) return;
      const existing = lines.find(line => line.product.id === product.id);
      if (existing) existing.qty += qty;
      else lines.push({ product, qty });
    });
    return lines;
  }, [lastOrder, products]);

  // Previously ordered items lead, favourites the user has never bought follow.
  const reorderProducts = useMemo(() => {
    const ordered: Product[] = [];
    frequent.forEach(item => {
      const match = findProduct(products, item);
      if (match && !ordered.some(p => p.id === match.id)) ordered.push(match);
    });

    products.forEach(p => {
      if (isFavorite(p) && !ordered.some(o => o.id === p.id)) ordered.push(p);
    });

    return ordered.slice(0, 10).sort((a, b) => Number(!!a.soldOut) - Number(!!b.soldOut));
  }, [frequent, products, isFavorite]);

  const qtyInCart = (product: Product) => items.find(i => i.id === product.id)?.qty || 0;
  const lastOrderSoldOut = lastOrderLines.some(line => line.product.soldOut);
  const lastOrderTotal = lastOrderLines.reduce((sum, line) => sum + currentPrice(line.product) * line.qty, 0);
  const lastOrderPieces = lastOrderLines.reduce((sum, line) => sum + line.qty, 0);
  const lastOrderInCart = lastOrderLines.length > 0 &&
    lastOrderLines.every(line => qtyInCart(line.product) >= line.qty);

  // Tops each line up to the old quantity, so tapping twice never doubles it.
  const addLastOrder = () => {
    lastOrderLines.forEach(line => {
      const missing = line.qty - qtyInCart(line.product);
      if (missing > 0) addToCart(line.product, missing);
    });
    setCartOpen(true);
  };

  if (lastOrderLines.length === 0 && reorderProducts.length === 0) return null;

  const orderDate = formatOrderDate(lastOrder?.createdAt);

  return (
    <div className="space-y-4">
      {lastOrderLines.length > 0 && (
        <section
          className="mx-4 bg-white rounded-2xl border border-zipdam-border shadow-sm p-4 md:flex md:items-center md:justify-between md:gap-6"
          aria-label={TH.lastOrderTitle}
        >
          <div className="min-w-0">
            <h2 className="text-base font-bold text-zipdam-text">{TH.lastOrderTitle}</h2>
            <div className="mt-2 flex items-center gap-3">
              <div className="flex shrink-0">
                {lastOrderLines.slice(0, 4).map((line, i) => (
                  <ProductImage
                    key={line.product.id}
                    product={line.product}
                    className={`w-10 h-10 rounded-xl bg-white ring-2 ring-white ${i ? '-ml-2' : ''}`}
                  />
                ))}
              </div>
              <p className="text-xs text-zipdam-muted leading-snug min-w-0">
                <span className="block text-sm font-bold text-zipdam-text tabular-nums">
                  {lastOrderLines.length} {TH.items} · {lastOrderPieces} {TH.pieces} · {formatTHB(lastOrderTotal)}
                </span>
                {orderDate && `${TH.lastOrderDate} ${orderDate}`}
              </p>
            </div>
          </div>
          {lastOrderInCart ? (
            <motion.button
              whileTap={tapScale}
              onClick={() => setCartOpen(true)}
              className="mt-3 md:mt-0 w-full md:w-auto md:shrink-0 md:px-6 h-12 rounded-xl border border-zipdam-gold text-zipdam-gold font-bold text-sm bg-white"
            >
              {TH.lastOrderInCart}
            </motion.button>
          ) : (
            <motion.button
              whileTap={tapScale}
              disabled={lastOrderSoldOut}
              onClick={addLastOrder}
              className="mt-3 md:mt-0 w-full md:w-auto md:shrink-0 md:px-8 h-12 rounded-xl bg-zipdam-gradient text-white font-bold shadow-md shadow-zipdam-gold/30 flex items-center justify-center gap-2"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 2l4 4-4 4M3 11v-1a4 4 0 014-4h14M7 22l-4-4 4-4m14-5v1a4 4 0 01-4 4H3" />
              </svg>
              {lastOrderSoldOut ? soldOutLabel() : TH.lastOrderAddAll}
            </motion.button>
          )}
        </section>
      )}

      {reorderProducts.length > 0 && (
        <section className="space-y-2" aria-label={TH.sectionFrequent}>
          <div className="px-4 flex items-baseline justify-between">
            <h2 className="text-base font-bold text-zipdam-text">{TH.sectionFrequent}</h2>
            <span className="text-[11px] text-zipdam-muted">{TH.sectionReorderHint}</span>
          </div>

          <div className="flex gap-3 overflow-x-auto no-scrollbar px-4 pb-1">
            {reorderProducts.map(product => {
              const inCartQty = qtyInCart(product);
              return (
                <div
                  key={product.id}
                  className={`${product.soldOut ? "grayscale opacity-60" : ""} shrink-0 w-[128px] bg-white rounded-2xl border border-zipdam-border shadow-sm p-2 flex flex-col`}
                >
                  <ProductImage product={product} className="aspect-square w-full rounded-xl mb-2" />

                  <p className="text-[11px] font-semibold text-zipdam-text leading-tight line-clamp-2 min-h-[2.4em]">
                    {product.name} {product.soldOut && soldOutLabel()}
                  </p>
                  <p className="text-[10px] text-zipdam-muted mb-2">{sizeLabel(product) || packLabel(product)}</p>

                  <div className="mt-auto flex items-center justify-between gap-1">
                    <span className="text-sm font-bold text-zipdam-gold">
                      {formatTHB(currentPrice(product))}
                    </span>
                    <motion.button
                      whileTap={tapScale}
                      disabled={product.soldOut}
                      onClick={() => addToCart(product)}
                      aria-label={`${TH.add} ${product.name}`}
                      className={
                        "h-11 w-11 shrink-0 rounded-full flex items-center justify-center border shadow-sm transition-all " +
                        (inCartQty > 0
                          ? "bg-zipdam-gradient text-white border-transparent"
                          : "bg-white text-zipdam-text border-zipdam-border hover:border-zipdam-gold")
                      }
                    >
                      {inCartQty > 0 ? (
                        <span className="font-bold text-sm drop-shadow-sm">{inCartQty}</span>
                      ) : (
                        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                        </svg>
                      )}
                    </motion.button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
