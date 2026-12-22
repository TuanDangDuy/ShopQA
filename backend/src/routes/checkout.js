import { z } from 'zod';
import { query } from '../db/pool.js';
import { requireAuth } from '../middleware/auth.js';
import { config } from '../config.js';
import { E, asyncRouter } from '../utils/errors.js';
import { rules, validate } from '../utils/validate.js';
import { zoneInfo, METHOD_LABELS } from '../services/shipping.js';
import { loadGroup, placeSplit, previewCheckout } from '../services/checkout.js';

const r = asyncRouter();

const METHODS = z.enum(['STANDARD', 'EXPRESS'], { errorMap: () => ({ message: 'Phương thức giao hàng chỉ nhận STANDARD hoặc EXPRESS' }) });

// ---- Báo giá vận chuyển theo tỉnh/thành (công khai, REQ-SHP-01..03) ----
r.get('/shipping/options', validate(z.object({ city: z.string({ required_error: 'city là bắt buộc' }).trim().min(1, 'city là bắt buộc').max(100, 'Tối đa 100 ký tự') }), 'query'), (req, res) => {
  const z0 = zoneInfo(req.query.city);
  res.json({
    city: req.query.city,
    zone: z0.zone,
    zoneLabel: z0.zoneLabel,
    freeShippingThreshold: config.business.freeShippingThreshold,
    options: [
      { method: 'STANDARD', label: METHOD_LABELS.STANDARD, baseFee: z0.baseFee, surcharge: 0, available: true },
      { method: 'EXPRESS', label: METHOD_LABELS.EXPRESS, baseFee: z0.baseFee, surcharge: z0.expressFee, available: z0.expressAvailable },
    ],
  });
});

const itemSchema = z.object({ productId: rules.id, quantity: z.number({ required_error: 'Số lượng là bắt buộc', invalid_type_error: 'Số lượng phải là số nguyên' }).int('Số lượng phải là số nguyên').min(1, 'Số lượng tối thiểu là 1').max(config.business.maxQtyPerItem, `Số lượng tối đa là ${config.business.maxQtyPerItem}`) });
const shipmentSchema = z.object({
  addressId: rules.id,
  deliveryMethod: METHODS.optional(),
  items: z.array(itemSchema).min(1, 'Mỗi đơn giao cần ít nhất 1 sản phẩm').max(config.business.maxCartLines, 'Quá nhiều sản phẩm'),
});
const splitBody = z.object({
  shipments: z.array(shipmentSchema, { required_error: 'shipments là bắt buộc' }).min(2, 'Cần ít nhất 2 đơn giao, đơn giao một địa chỉ dùng POST /orders').max(config.business.maxShipments, `Tối đa ${config.business.maxShipments} đơn giao`),
});

r.use('/checkout', requireAuth);

r.post('/checkout/preview', validate(z.object({ addressId: rules.id, deliveryMethod: METHODS.optional() })), async (req, res) => {
  const out = await previewCheckout(req.user, [{ addressId: req.body.addressId, deliveryMethod: req.body.deliveryMethod, items: await cartItemsOf(req.user.id) }], true);
  res.json(out);
});

r.post('/checkout/split/preview', validate(splitBody), async (req, res) => {
  res.json(await previewCheckout(req.user, req.body.shipments, false));
});

r.post(
  '/checkout/split',
  validate(splitBody.extend({ paymentMethod: z.enum(['COD', 'CARD'], { required_error: 'Phương thức thanh toán là bắt buộc' }), note: z.string().max(500, 'Ghi chú tối đa 500 ký tự').optional().nullable() })),
  async (req, res) => {
    res.status(201).json(await placeSplit(req.user, req.body));
  }
);

r.get('/checkout/groups/:code', async (req, res) => {
  if (!/^GR\d{6}\d{5}$/.test(req.params.code)) throw E.notFound('Không tìm thấy nhóm đơn hàng');
  res.json(await loadGroup(req.user.id, req.params.code));
});

async function cartItemsOf(userId) {
  const { rows } = await query('SELECT ci.product_id AS "productId", ci.quantity FROM cart_items ci JOIN carts c ON c.id=ci.cart_id WHERE c.user_id=$1 ORDER BY ci.product_id', [userId]);
  return rows;
}

export default r;
