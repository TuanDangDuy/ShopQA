import { z } from 'zod';
import { query } from '../../db/pool.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { asyncRouter } from '../../utils/errors.js';
import { rules, validate } from '../../utils/validate.js';
import { vnDate } from '../../utils/helpers.js';

const r = asyncRouter();

const schema = z
  .object({ from: rules.date.optional(), to: rules.date.optional() })
  .refine((v) => !v.from || !v.to || v.from <= v.to, { message: 'Ngày bắt đầu không được sau ngày kết thúc', path: ['from'] });

// REQ-ADM-10
r.get('/admin/stats', requireAuth, requireRole('staff', 'admin'), validate(schema, 'query'), async (req, res) => {
  const to = req.query.to ?? vnDate();
  const from = req.query.from ?? vnDate(new Date(new Date(`${to}T00:00:00+07:00`).getTime() - 29 * 86400000));
  const range = `o.created_at >= ($1::date::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh') AND o.created_at < (($2::date + 1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')`;
  const REV = "o.status IN ('CONFIRMED','SHIPPING','DELIVERED')";
  const [kpi, byDay, byStatus, top, newCustomers] = await Promise.all([
    query(
      `SELECT count(*) AS orders, COALESCE(sum(o.total) FILTER (WHERE ${REV}), 0) AS revenue, count(*) FILTER (WHERE ${REV}) AS revenue_orders
       FROM orders o WHERE ${range}`,
      [from, to]
    ),
    query(
      `SELECT to_char(d, 'YYYY-MM-DD') AS day, COALESCE(sum(o.total) FILTER (WHERE ${REV}), 0) AS revenue, count(o.id) AS orders
       FROM generate_series($1::date, $2::date, interval '1 day') d
       LEFT JOIN orders o ON (o.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date = d::date
       GROUP BY d ORDER BY d`,
      [from, to]
    ),
    query(`SELECT o.status, count(*) AS n FROM orders o WHERE ${range} GROUP BY o.status ORDER BY o.status`, [from, to]),
    query(
      `SELECT i.product_id, i.sku, max(i.product_name) AS name, sum(i.quantity) AS quantity, sum(i.line_total) AS revenue
       FROM order_items i JOIN orders o ON o.id=i.order_id WHERE ${range} AND o.status <> 'CANCELLED'
       GROUP BY i.product_id, i.sku ORDER BY quantity DESC, revenue DESC, i.product_id LIMIT 5`,
      [from, to]
    ),
    query(
      `SELECT count(*) AS n FROM users u WHERE u.role='customer'
       AND u.created_at >= ($1::date::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh') AND u.created_at < (($2::date + 1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')`,
      [from, to]
    ),
  ]);
  const k = kpi.rows[0];
  res.json({
    from,
    to,
    revenue: k.revenue,
    orders: k.orders,
    revenueOrders: k.revenue_orders,
    avgOrderValue: k.revenue_orders ? Math.floor(k.revenue / k.revenue_orders) : 0,
    newCustomers: newCustomers.rows[0].n,
    revenueByDay: byDay.rows,
    ordersByStatus: Object.fromEntries(byStatus.rows.map((s) => [s.status, s.n])),
    topProducts: top.rows.map((t) => ({ productId: t.product_id, sku: t.sku, name: t.name, quantity: t.quantity, revenue: t.revenue })),
  });
});

export default r;
