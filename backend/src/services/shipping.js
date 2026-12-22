import { bug } from '../bugs.js';
import { config } from '../config.js';

const B = config.business;

export const ZONE_LABELS = { INNER: 'Nội thành (5 thành phố trực thuộc trung ương)', PROVINCE: 'Tỉnh/thành khác', REMOTE: 'Vùng xa' };
export const METHOD_LABELS = { STANDARD: 'Giao tiêu chuẩn', EXPRESS: 'Giao nhanh' };

/** Bỏ dấu, chữ thường, bỏ tiền tố "TP."/"Thành phố"/"Tỉnh", gộp khoảng trắng. */
export function normalizeCity(city) {
  return String(city ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[.,]/g, ' ')
    .replace(/^\s*(tp|thanh pho|tinh)\s+/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// REQ-SHP-01
export function zoneOf(city) {
  const n = normalizeCity(city);
  if (n === 'tphcm' || n === 'hcm') return 'INNER';
  if (B.innerCities.includes(n)) return 'INNER';
  if (B.remoteCities.includes(n)) return 'REMOTE';
  return 'PROVINCE';
}

export const baseFeeOfZone = (zone) => B.zoneFees[zone];

export function validateDeliveryMethod(zone, method) {
  if (method === 'EXPRESS' && zone === 'REMOTE') return false;
  return true;
}

/**
 * REQ-SHP-02, 03. Trả { baseFee, expressFee, shippingFee }.
 * - Phí cơ bản miễn khi dùng FREESHIP hoặc (tạm tính − giảm giá) >= ngưỡng (opts.beforeDiscount: B10 tính trước giảm giá).
 * - Phụ phí giao nhanh KHÔNG được miễn (B54: bị miễn khi dùng FREESHIP).
 */
export function shippingFor({ zone, deliveryMethod = 'STANDARD', subtotal, discount, coupon, beforeDiscount = false }) {
  if (subtotal <= 0) return { baseFee: 0, expressFee: 0, shippingFee: 0 };
  const free = (coupon && coupon.type === 'FREESHIP') || (beforeDiscount ? subtotal : subtotal - discount) >= B.freeShippingThreshold;
  const baseFee = free ? 0 : baseFeeOfZone(zone);
  let expressFee = deliveryMethod === 'EXPRESS' ? B.expressFee : 0;
  if (bug('B54') && coupon && coupon.type === 'FREESHIP') expressFee = 0;
  return { baseFee, expressFee, shippingFee: baseFee + expressFee };
}

/**
 * Chia `total` đồng theo tỷ lệ `weights` bằng phương pháp phần dư lớn nhất: tổng các phần luôn bằng `total`.
 * Phần dư bằng nhau thì dòng đứng trước được trước. (B53: chỉ làm tròn từng phần, tổng có thể lệch 1-2 đồng.)
 */
export function allocate(total, weights) {
  const sum = weights.reduce((s, w) => s + w, 0);
  if (sum <= 0 || total <= 0) return weights.map(() => 0);
  if (bug('B53')) return weights.map((w) => Math.round((total * w) / sum));
  const exact = weights.map((w) => (total * w) / sum);
  const parts = exact.map(Math.floor);
  let left = total - parts.reduce((s, p) => s + p, 0);
  const order = exact.map((e, i) => ({ i, frac: e - Math.floor(e) })).sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (const o of order) {
    if (left <= 0) break;
    parts[o.i] += 1;
    left -= 1;
  }
  return parts;
}

// ---------------- VAT đã gồm trong giá (REQ-SHP-04..06) ----------------
export function vatRateForSlugs(rootSlug) {
  return rootSlug === 'sach' ? B.vatRateBooks : B.vatRateDefault;
}

/** VAT nằm trong số tiền đã gồm thuế `gross` với thuế suất `rate` %, làm tròn nửa lên về đồng (B52: làm tròn xuống). */
export function vatIncluded(gross, rate) {
  if (gross <= 0) return 0;
  const num = gross * rate;
  const den = 100 + rate;
  return bug('B52') ? Math.floor(num / den) : Math.floor((2 * num + den) / (2 * den));
}

/**
 * lines: [{ lineTotal, rate }]; discount: giảm giá cả đơn; shippingFee: phí vận chuyển (chịu VAT 10%).
 * Giảm giá được phân bổ cho các dòng theo tỷ lệ thành tiền (phần dư lớn nhất), VAT tính trên số tiền sau giảm.
 */
export function computeVat(lines, discount, shippingFee) {
  const shares = allocate(discount, lines.map((l) => l.lineTotal));
  const out = lines.map((l, i) => ({ discountShare: shares[i], vatRate: l.rate, vatAmount: vatIncluded(l.lineTotal - shares[i], l.rate) }));
  const shippingVat = vatIncluded(shippingFee, B.vatRateShipping);
  return { lines: out, shippingVat, vatAmount: out.reduce((s, l) => s + l.vatAmount, 0) + shippingVat };
}

export const zoneInfo = (city) => {
  const zone = zoneOf(city);
  return { zone, zoneLabel: ZONE_LABELS[zone], baseFee: baseFeeOfZone(zone), expressAvailable: zone !== 'REMOTE', expressFee: B.expressFee };
};
