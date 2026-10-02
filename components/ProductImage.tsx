import React, { useEffect, useState } from 'react';
import { Product } from '../types';
import { cn } from '../lib/tokens';

interface ProductImageProps {
  product: Pick<Product, 'brand' | 'name' | 'imageKey'>;
  className?: string;
}

/**
 * A missing or broken image shows the brand name rather than a stock photo,
 * so the customer never sees a picture of the wrong product.
 */
export const ProductImage: React.FC<ProductImageProps> = ({ product, className }) => {
  const src = (product.imageKey || '').trim();
  const [failed, setFailed] = useState(false);

  useEffect(() => setFailed(false), [src]);

  return (
    <div
      className={cn(
        'bg-gray-50 border border-gray-100 overflow-hidden flex items-center justify-center',
        className,
      )}
    >
      {src.startsWith('http') && !failed ? (
        <img
          src={src}
          alt={product.name}
          loading="lazy"
          onError={() => setFailed(true)}
          className="w-full h-full object-contain mix-blend-multiply"
        />
      ) : (
        <span className="px-1 text-center text-[11px] font-semibold text-zipdam-muted">
          {product.brand}
        </span>
      )}
    </div>
  );
};
