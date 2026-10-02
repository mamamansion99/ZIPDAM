import { Product } from '../types';

export const currentPrice = (product: Pick<Product, 'price' | 'promoPrice'>) =>
  product.promoPrice && product.promoPrice > 0 ? product.promoPrice : product.price;

/** Gels keep their volume in the pack column, so 75 means 75 ml, not 75 pieces. */
export const packLabel = (product: Pick<Product, 'type' | 'packSize'>) => {
  if (!product.packSize) return '';
  return product.type === 'Gel' ? `${product.packSize} ml` : `${product.packSize} ชิ้น`;
};

/** Every gel's size is just "Gel", which repeats the type, so gels show none. */
export const sizeLabel = (product: Pick<Product, 'type' | 'size'>) =>
  product.type === 'Gel' ? '' : (product.size || '').trim();

const norm = (value: unknown) => String(value ?? '').trim().toLowerCase();

export interface OrderedItem {
  SKU?: string;
  Brand?: string;
  Name?: string;
}

/**
 * Order rows store Big/Small/Gel as the size while the catalog uses
 * millimetres, so match on SKU first and fall back to brand + name.
 */
export const findProduct = (products: Product[], item: OrderedItem) =>
  (item.SKU ? products.find(p => p.id === item.SKU) : undefined) ||
  products.find(p => norm(p.brand) === norm(item.Brand) && norm(p.name) === norm(item.Name));
