import React from 'react';
import { motion } from 'framer-motion';
import { Product } from '../types';
import { cn } from '../lib/tokens';
import { itemFadeUp, tapScale } from '../lib/motion';
import { useCart } from './CartContext';
import { TH, soldOutLabel, formatTHB } from '../lib/i18n';
import { useFavorites } from './FavoritesContext';
import { ProductImage } from './ProductImage';
import { currentPrice as priceOf, packLabel, sizeLabel } from '../lib/product';

interface ProductCardProps {
  product: Product;
  onSelect?: (product: Product) => void;
}

export const ProductCard: React.FC<ProductCardProps> = ({ product, onSelect }) => {
  const { addToCart, items } = useCart();
  const inCartQty = items.find(i => i.id === product.id)?.qty || 0;
  const { isFavorite, toggleFavorite } = useFavorites();
  const favoriteActive = isFavorite(product);

  const currentPrice = priceOf(product);
  const isPromo = currentPrice < product.price;
  const size = sizeLabel(product);
  const pack = packLabel(product);

  return (
    <motion.div
      variants={itemFadeUp}
      onClick={() => onSelect?.(product)}
      className={cn(product.soldOut && "grayscale opacity-60", "bg-white rounded-2xl p-3 shadow-sm border border-zipdam-border hover:border-zipdam-gold/40 hover:-translate-y-1 hover:shadow-lg hover:shadow-zipdam-gold/10 transition-all duration-300 flex flex-col h-full relative overflow-hidden group cursor-pointer")}
    >
      {product.soldOut ? (
        <span className="absolute top-3 left-3 z-10 rounded-full bg-gray-700 px-2 py-1 text-xs font-bold text-white">{soldOutLabel()}</span>
      ) : (isPromo || product.bestSellerRank) && (
        <div className="absolute top-3 left-3 z-10 flex flex-col items-start gap-1">
          {isPromo && (
            <span className="bg-zipdam-danger text-white text-[10px] font-bold px-2 py-0.5 rounded-full shadow-sm">
              {TH.promoSave} {formatTHB(product.price - currentPrice)}
            </span>
          )}
          {product.bestSellerRank && (
            <span className="bg-white text-zipdam-gold border border-zipdam-gold/60 text-[10px] font-bold px-2 py-0.5 rounded-full shadow-sm">
              {TH.bestSeller}
            </span>
          )}
        </div>
      )}
      {/* Favorite toggle */}
      <motion.button
        type="button"
        aria-label="Toggle favorite"
        onClick={(e) => {
          e.stopPropagation();
          toggleFavorite(product);
        }}
        whileTap={{ scale: 0.9 }}
        animate={favoriteActive ? { scale: [1, 1.15, 1] } : { scale: 1 }}
        transition={{ duration: 0.22, ease: 'easeOut' }}
        className={cn(
          "relative absolute top-3 right-3 z-10 w-9 h-9 rounded-full border flex items-center justify-center bg-white/95 backdrop-blur shadow-sm transition-colors",
          favoriteActive ? "text-zipdam-gold border-zipdam-gold/50" : "text-zipdam-muted border-zipdam-border hover:text-zipdam-gold"
        )}
      >
        {favoriteActive && (
          <motion.span
            aria-hidden="true"
            className="absolute inset-0 rounded-full border border-zipdam-gold/60"
            initial={{ scale: 0.7, opacity: 0.8 }}
            animate={{ scale: 1.45, opacity: 0 }}
            transition={{ duration: 0.35, ease: 'easeOut' }}
          />
        )}
        {favoriteActive ? (
          <motion.svg
            key="heart-on"
            initial={{ scale: 0.75, opacity: 0.6 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="w-[18px] h-[18px] fill-current"
            viewBox="0 0 24 24"
            aria-hidden="true"
            preserveAspectRatio="xMidYMid meet"
          >
            <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5A5.5 5.5 0 0 1 7.5 3c1.74 0 3.41.81 4.5 2.09A5.97 5.97 0 0 1 16.5 3 5.5 5.5 0 0 1 22 8.5c0 3.78-3.4 6.86-8.55 11.54z" />
          </motion.svg>
        ) : (
          <motion.svg
            key="heart-off"
            initial={{ scale: 0.75, opacity: 0.6 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="w-[18px] h-[18px]"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            aria-hidden="true"
            preserveAspectRatio="xMidYMid meet"
          >
            <path strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5A5.5 5.5 0 0 1 7.5 3c1.74 0 3.41.81 4.5 2.09A5.97 5.97 0 0 1 16.5 3 5.5 5.5 0 0 1 22 8.5c0 3.78-3.4 6.86-8.55 11.54z" />
          </motion.svg>
        )}
      </motion.button>
      
      <ProductImage product={product} className="aspect-square w-full rounded-xl p-2 mb-3" />

      {/* Content */}
      <div className="flex-1 flex flex-col">
        <h3 className="font-semibold text-zipdam-text text-sm leading-tight mb-2 line-clamp-2 min-h-[2.5em]">
          {product.name}
        </h3>

        {(size || pack) && (
          <div className="flex flex-wrap gap-1 mb-3">
            {size && (
              <span className="text-[10px] text-zipdam-muted bg-zipdam-surface2 px-1.5 rounded border border-zipdam-border">
                {size}
              </span>
            )}
            {pack && (
              <span className="text-[10px] font-medium text-zipdam-muted bg-zipdam-surface2 px-1.5 rounded border border-zipdam-border">
                {pack}
              </span>
            )}
          </div>
        )}

        <div className="mt-auto flex items-end justify-between">
          <div className="flex flex-col">
            {isPromo && (
               <span className="text-[11px] text-zipdam-muted line-through">{formatTHB(product.price)}</span>
            )}
            <span className={cn("font-bold text-lg", isPromo ? "text-zipdam-danger" : "text-zipdam-gold")}>
              {formatTHB(currentPrice)}
            </span>
          </div>

          <motion.button
            whileTap={tapScale}
            disabled={product.soldOut}
            onClick={(e) => {
              e.stopPropagation();
              addToCart(product);
            }}
            aria-label={`${TH.add} ${product.name}`}
            className={cn(
              "h-10 w-10 shrink-0 rounded-full flex items-center justify-center transition-all border shadow-sm",
              inCartQty > 0 
                ? "bg-zipdam-gradient text-white border-transparent" 
                : "bg-white text-zipdam-text border-zipdam-border hover:border-zipdam-gold"
            )}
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
    </motion.div>
  );
};
