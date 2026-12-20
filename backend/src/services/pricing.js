import { config } from '../config.js';

const B = config.business;

export const effectivePrice = (p) => (p.sale_price ?? p.salePrice ?? null) ?? p.price;

/**
 * REQ-PRC-02. opts.noCap: bỏ giới hạn giảm tối đa; opts.round: làm tròn thay vì làm tròn xuống
 */
export function calcDiscount(coupon, subtotal, opts = {}) {
  if (!coupon || subtotal <= 0) return 0;
  if (coupon.type === 'PERCENT') {
    const raw = (subtotal * coupon.value) / 100;
    let d = opts.round ? Math.round(raw) : Math.floor(raw);
    if (coupon.max_discount != null && !opts.noCap) d = Math.min(d, coupon.max_discount);
    return d;
  }
  if (coupon.type === 'FIXED') return Math.min(coupon.value, subtotal);
  return 0;
}

/** REQ-PRC-03. opts.beforeDiscount: tính ngưỡng miễn phí trên tạm tính chưa trừ giảm giá */
export function calcShipping(subtotal, discount, coupon, opts = {}) {
  if (subtotal <= 0) return 0;
  if (coupon && coupon.type === 'FREESHIP') return 0;
  const base = opts.beforeDiscount ? subtotal : subtotal - discount;
  return base >= B.freeShippingThreshold ? 0 : B.shippingFee;
}

/** lines: [{unitPrice, quantity}] */
export function summarize(lines, coupon, opts = {}) {
  const subtotal = lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
  const discount = calcDiscount(coupon, subtotal, opts);
  const shippingFee = calcShipping(subtotal, discount, coupon, opts);
  return { subtotal, discount, shippingFee, total: subtotal - discount + shippingFee };
}
