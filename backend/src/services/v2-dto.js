import { bug } from '../bugs.js';
import { config } from '../config.js';
import { toProductDto } from '../routes/catalog.js';

// Chuyển dữ liệu sang hợp đồng v2 (REQ-APV-07..09). Chỉ trả đúng các trường khai báo trong openapi-v2.yaml.
const money = (amount) => ({ amount, currency: 'VND' });
const moneyOrNull = (amount) => (amount === null || amount === undefined ? null : money(amount));

function stockStatus(quantity) {
  if (quantity === 0) return 'OUT_OF_STOCK';
  return quantity <= config.business.lowStockThreshold ? 'LOW_STOCK' : 'IN_STOCK';
}

export function toProductV2(row) {
  const p = toProductDto(row);
  const f = p.flashSale;
  return {
    id: p.id,
    sku: p.sku,
    name: p.name,
    slug: p.slug,
    description: p.description,
    category: p.category,
    pricing: {
      listPrice: money(p.price),
      salePrice: moneyOrNull(p.salePrice),
      currentPrice: money(p.currentPrice),
      discountPercent: Math.round(((p.price - p.currentPrice) / p.price) * 100),
    },
    inventory: { status: stockStatus(p.stock), quantity: p.stock },
    rating: { average: p.ratingAvg, count: p.ratingCount },
    flashSale: f ? { id: f.id, name: f.name, state: f.state, flashPrice: money(f.flashPrice), remaining: f.remaining, startsAt: f.startsAt, endsAt: f.endsAt } : null,
    imageUrl: p.imageUrl,
    createdAt: p.createdAt,
  };
}

/** o: kết quả của toOrderSummaryDto hoặc loadOrderDetail */
export const toOrderV2 = (o) => ({
  code: o.code,
  status: bug('B64') && o.status === 'CANCELLED' ? 'CANCELED' : o.status,
  payment: { method: o.paymentMethod },
  delivery: { method: o.deliveryMethod },
  amounts: {
    subtotal: money(o.subtotal),
    discount: money(o.discount),
    shippingFee: money(bug('B60') ? String(o.shippingFee) : o.shippingFee),
    total: money(o.total),
    vat: moneyOrNull(o.vatAmount),
  },
  couponCode: o.couponCode,
  groupCode: o.groupCode,
  itemCount: o.itemCount,
  createdAt: o.createdAt,
  updatedAt: o.updatedAt,
});

export const toOrderDetailV2 = (o) => ({
  ...toOrderV2(o),
  note: o.note,
  cancelReason: o.cancelReason,
  shippingAddress: o.shippingAddress,
  items: o.items.map((i) => ({ productId: i.productId, sku: i.sku, name: i.name, quantity: i.quantity, unitPrice: money(i.unitPrice), lineTotal: money(i.lineTotal) })),
  timeline: o.history.map((h) => ({ status: h.toStatus, at: h.createdAt, note: h.note })),
  allowedActions: [...(o.canCancel ? ['CANCEL'] : []), ...(o.canPay ? ['PAY'] : [])],
  ...(bug('B63') ? { customer: o.customer } : {}),
});
