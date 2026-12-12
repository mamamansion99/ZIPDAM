import React, { useState, useMemo, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { containerVariants, tapScale } from '../lib/motion';
import { ProductCard } from './ProductCard';
import { cn } from '../lib/tokens';
import { TH } from '../lib/i18n';
import { sizeLabel } from '../lib/product';
import { Product } from '../types';
import { ProductDetailModal } from './ProductDetailModal';

interface BrowseViewProps {
  products: Product[];
}

const BRAND_ORDER = ['Onetouch', 'Okamoto', 'Durex'];
const ALL = 'all';
const GEL = 'gel';
const ALL_SIZES = 'ALL';

const sizeNumber = (size: string) => {
  const m = size.match(/([0-9]+(?:\.[0-9]+)?)/);
  return m ? parseFloat(m[1]) : Number.POSITIVE_INFINITY;
};

export const BrowseView: React.FC<BrowseViewProps> = ({ products }) => {
  // One row of chips: every product, a brand, or gels. Gels used to sit behind
  // a condom/gel toggle that defaulted to condoms, so most customers never saw them.
  const [category, setCategory] = useState(ALL);
  const [selectedSize, setSelectedSize] = useState(ALL_SIZES);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);

  const categories = useMemo(() => {
    const present = new Set<string>(products.map(p => p.brand));
    const brands = [
      ...BRAND_ORDER.filter(b => present.has(b)),
      ...Array.from(present).filter(b => !BRAND_ORDER.includes(b)).sort(),
    ];
    return [
      { id: ALL, label: TH.filterAll },
      ...brands.map(b => ({ id: b, label: b })),
      ...(products.some(p => p.type === 'Gel') ? [{ id: GEL, label: TH.filterGel }] : []),
    ];
  }, [products]);

  const scopedProducts = useMemo(() => products.filter(p => {
    if (category === ALL) return true;
    if (category === GEL) return p.type === 'Gel';
    return p.brand === category;
  }), [products, category]);

  const sizeOptions = useMemo(() => Array.from(
    new Set<string>(scopedProducts.map(p => sizeLabel(p)).filter(Boolean))
  ).sort((a, b) => sizeNumber(a) - sizeNumber(b)), [scopedProducts]);

  const showSizeFilter = category !== GEL && sizeOptions.length > 1;

  useEffect(() => {
    if (selectedSize !== ALL_SIZES && (!showSizeFilter || !sizeOptions.includes(selectedSize))) {
      setSelectedSize(ALL_SIZES);
    }
  }, [showSizeFilter, sizeOptions, selectedSize]);

  // Best sellers first, everything else keeps the sheet's order.
  const filteredProducts = useMemo(() => scopedProducts
    .filter(p => selectedSize === ALL_SIZES || sizeLabel(p) === selectedSize)
    .map((product, index) => ({ product, index }))
    .sort((a, b) =>
      Number(!!a.product.soldOut) - Number(!!b.product.soldOut) ||
      (a.product.bestSellerRank ?? Infinity) - (b.product.bestSellerRank ?? Infinity) ||
      a.index - b.index)
    .map(({ product }) => product), [scopedProducts, selectedSize]);

  return (
    <motion.div
      variants={containerVariants}
      initial="hidden"
      animate="show"
      className="space-y-3 pb-24"
    >
      <div className="px-4 overflow-x-auto no-scrollbar py-1">
        <div className="flex gap-2">
          {categories.map(c => (
             <motion.button
               key={c.id}
               whileTap={tapScale}
               onClick={() => setCategory(c.id)}
               aria-pressed={category === c.id}
               className={cn(
                 "px-4 py-2 rounded-full text-sm font-semibold whitespace-nowrap transition-all border shadow-sm",
                 category === c.id
                   ? "bg-zipdam-gradient text-white border-transparent shadow-zipdam-gold/30"
                   : "bg-white text-zipdam-muted border-zipdam-border hover:border-zipdam-gold/50"
               )}
             >
               {c.label}
             </motion.button>
          ))}
        </div>
      </div>

      <div className="px-4 flex items-center justify-between gap-3 text-xs text-zipdam-muted">
        <span className="tabular-nums">{filteredProducts.length} {TH.items}</span>
        {showSizeFilter && (
          <label className="flex items-center gap-2">
            {TH.filterSize}
            <select
              value={selectedSize}
              onChange={e => setSelectedSize(e.target.value)}
              className="h-9 rounded-lg border border-zipdam-border bg-white px-2 text-sm text-zipdam-text focus:outline-none focus:ring-1 focus:ring-zipdam-gold"
            >
              <option value={ALL_SIZES}>{TH.filterSizeAll}</option>
              {sizeOptions.map(size => (
                <option key={size} value={size}>{size}</option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className="px-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
         {filteredProducts.map(p => (
            <ProductCard key={p.id} product={p} onSelect={setSelectedProduct} />
         ))}
         {filteredProducts.length === 0 && (
            <div className="col-span-full py-10 text-center text-zipdam-muted text-sm">
               {TH.emptyBrowse}
            </div>
         )}
      </div>

      <AnimatePresence>
        {selectedProduct && (
          <ProductDetailModal
            product={selectedProduct}
            onClose={() => setSelectedProduct(null)}
          />
        )}
      </AnimatePresence>
    </motion.div>
  );
};
