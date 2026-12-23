// Gọi API flash sale và quy tắc hiển thị (REQ-MOB-54..57)
import { apiV1 } from './api';

export const fetchFlashSales = async () => (await apiV1('/flash-sales')).items;
export const fetchFlashSale = (id) => apiV1(`/flash-sales/${id}`);

/** Trạng thái theo giờ hiện tại: UPCOMING | LIVE | SOLD_OUT, hoặc null khi không có hay đã kết thúc */
export function flashState(flash, now) {
  if (!flash || now >= Date.parse(flash.endsAt)) return null;
  if (now < Date.parse(flash.startsAt)) return 'UPCOMING';
  return flash.remaining > 0 ? 'LIVE' : 'SOLD_OUT';
}

export const inFlashWindow = (state) => state === 'LIVE' || state === 'SOLD_OUT';

const two = (n) => String(n).padStart(2, '0');

/** ms -> "hh:mm:ss", từ 24 giờ trở lên thêm "N ngày" */
export function formatCountdown(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(s / 86400);
  return `${days ? `${days} ngày ` : ''}${two(Math.floor((s % 86400) / 3600))}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}`;
}

/** Giá của sản phẩm v2 theo trạng thái hiện tại: trong khung giờ thì so giá flash với giá hiện hành như website */
export function currentPricing({ pricing, flashSale }, state) {
  if (!flashSale) return pricing;
  const regular = pricing.salePrice ?? pricing.listPrice;
  return inFlashWindow(state) ? comparePrices(regular, flashSale.flashPrice) : comparePrices(pricing.listPrice, regular);
}

const comparePrices = (listPrice, currentPrice) => ({
  listPrice,
  currentPrice,
  discountPercent: Math.round(((listPrice.amount - currentPrice.amount) / listPrice.amount) * 100),
});
