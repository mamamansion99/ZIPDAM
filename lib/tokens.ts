import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Phone keeps the original single column; iPad widens to 3-up cards, laptops to 4-up. */
export const PAGE_WIDTH = "mx-auto w-full max-w-md md:max-w-3xl lg:max-w-5xl";

export const SHIPPING_FEE = 20;
export const LOW_ORDER_SHIPPING_FEE = 30;
export const SHIPPING_THRESHOLD = 200;

export const getShippingFee = (itemsTotal: number) => {
  if (itemsTotal <= 0) return 0;
  return itemsTotal < SHIPPING_THRESHOLD ? LOW_ORDER_SHIPPING_FEE : SHIPPING_FEE;
};
