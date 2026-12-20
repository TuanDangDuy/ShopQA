-- =====================================================================
-- ShopQA – Bộ kiểm tra "sức khỏe dữ liệu" (data health check)
-- PostgreSQL 16 · chỉ ĐỌC dữ liệu · chạy được bằng user qa_readonly
--
-- Quy ước: MỖI câu SELECT là một check, trả 0 dòng khi dữ liệu lành.
-- Mọi check trả cùng 4 cột: check_id | rule | ref | detail
--   check_id : mã check (HC01..HC22)
--   rule     : mã requirement bị vi phạm (xem docs/SPEC.md)
--   ref      : đối tượng lỗi (mã đơn, SKU, mã coupon, email...)
--   detail   : mô tả ngắn giá trị thực tế / mong đợi
--
-- Trên dữ liệu seed mới (sau POST /api/v1/test/reset) script CHỈ trả dòng
-- cho dữ liệu cũ cố ý lỗi của legacy@shopqa.test (REQ-DATA-07):
--   HC01 LEG0001 · HC02 LEG0002, LEG0003 · HC03 LEG0003 · HC04 LEG0002
--   HC05 LG-001  · HC06 LEG0002 · HC09 LEG0004 · HC16 LEG0002
--
-- Cách chạy:
--   psql   : docker compose exec -T db psql -U qa_readonly -d shopqa -f - < docs/sql/data_health_check.sql
--   CI     : out=$(docker compose exec -T db psql -U qa_readonly -d shopqa -qAt -v ON_ERROR_STOP=1 -f - < docs/sql/data_health_check.sql)
--            [ -z "$out" ] || { echo "$out"; exit 1; }      # có dòng = có lỗi dữ liệu
--   Adminer/DBeaver: dán toàn bộ và chạy (mỗi check hiện 1 bảng kết quả)
--   (Với qa_readonly qua psql trong container cần đặt PGPASSWORD=Readonly@123
--    hoặc dùng -U shopqa.)
-- =====================================================================

-- Mọi check nhìn cùng một snapshot, không ghi được gì
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;

-- ---------------------------------------------------------------------
-- HC01 · REQ-DATA-01 / REQ-PRC-04: total = subtotal − discount + shipping_fee
-- ---------------------------------------------------------------------
SELECT 'HC01' AS check_id, 'REQ-DATA-01' AS rule, o.code AS ref,
       format('total=%s, mong đợi %s (subtotal %s − discount %s + ship %s)',
              o.total, o.subtotal - o.discount + o.shipping_fee, o.subtotal, o.discount, o.shipping_fee) AS detail
FROM orders o
WHERE o.total <> o.subtotal - o.discount + o.shipping_fee;

-- ---------------------------------------------------------------------
-- HC02 · REQ-DATA-01 / REQ-PRC-01: subtotal = Σ order_items.line_total
--        (LEFT JOIN để bắt cả đơn không có dòng nào: Σ = 0)
-- ---------------------------------------------------------------------
SELECT 'HC02' AS check_id, 'REQ-DATA-01' AS rule, o.code AS ref,
       format('subtotal=%s, Σ line_total=%s', o.subtotal, COALESCE(sum(i.line_total), 0)) AS detail
FROM orders o
LEFT JOIN order_items i ON i.order_id = o.id
GROUP BY o.id, o.code, o.subtotal
HAVING o.subtotal <> COALESCE(sum(i.line_total), 0);

-- ---------------------------------------------------------------------
-- HC03 · REQ-DATA-01: line_total = unit_price × quantity
-- ---------------------------------------------------------------------
SELECT 'HC03' AS check_id, 'REQ-DATA-01' AS rule, o.code || ' / ' || i.sku AS ref,
       format('line_total=%s, mong đợi %s × %s = %s', i.line_total, i.unit_price, i.quantity, i.unit_price * i.quantity) AS detail
FROM order_items i
JOIN orders o ON o.id = i.order_id
WHERE i.line_total <> i.unit_price * i.quantity;

-- ---------------------------------------------------------------------
-- HC04 · REQ-ORD-05 / REQ-DATA-01: mọi đơn phải có ít nhất 1 dòng sản phẩm
-- ---------------------------------------------------------------------
SELECT 'HC04' AS check_id, 'REQ-ORD-05' AS rule, o.code AS ref, format('đơn %s không có order_items', o.status) AS detail
FROM orders o
WHERE NOT EXISTS (SELECT 1 FROM order_items i WHERE i.order_id = o.id);

-- ---------------------------------------------------------------------
-- HC05 · REQ-DATA-02: products.stock = Σ inventory_movements.change
-- ---------------------------------------------------------------------
SELECT 'HC05' AS check_id, 'REQ-DATA-02' AS rule, p.sku AS ref,
       format('stock=%s, Σ movements=%s, lệch %s', p.stock, COALESCE(m.total, 0), p.stock - COALESCE(m.total, 0)) AS detail
FROM products p
LEFT JOIN (SELECT product_id, sum(change) AS total FROM inventory_movements GROUP BY product_id) m
       ON m.product_id = p.id
WHERE p.stock <> COALESCE(m.total, 0);

-- ---------------------------------------------------------------------
-- HC06 · REQ-ORD-05 / REQ-DATA-02: movement ORDER phải khớp order_items
--        (mỗi dòng đơn có đúng 1 movement ORDER = −quantity và ngược lại)
-- ---------------------------------------------------------------------
SELECT 'HC06' AS check_id, 'REQ-ORD-05' AS rule, COALESCE(o.code, '#' || x.order_id) || ' / ' || COALESCE(p.sku, '#' || x.product_id) AS ref,
       format('order_items.quantity=%s, movement ORDER=%s', COALESCE(x.qty::text, 'không có'), COALESCE(x.moved::text, 'không có')) AS detail
FROM (
  SELECT COALESCE(i.order_id, m.order_id) AS order_id, COALESCE(i.product_id, m.product_id) AS product_id,
         i.qty, m.moved
  FROM (SELECT order_id, product_id, sum(quantity) AS qty FROM order_items GROUP BY 1, 2) i
  FULL JOIN (SELECT ref_order_id AS order_id, product_id, sum(change) AS moved
             FROM inventory_movements WHERE reason = 'ORDER' GROUP BY 1, 2) m
         ON m.order_id = i.order_id AND m.product_id = i.product_id
) x
LEFT JOIN orders o   ON o.id = x.order_id
LEFT JOIN products p ON p.id = x.product_id
WHERE x.qty IS NULL OR x.moved IS NULL OR x.moved <> -x.qty;

-- ---------------------------------------------------------------------
-- HC07 · REQ-ORD-11: đơn đã hủy phải hoàn kho (movement CANCEL = +quantity)
-- ---------------------------------------------------------------------
SELECT 'HC07' AS check_id, 'REQ-ORD-11' AS rule, o.code || ' / ' || i.sku AS ref,
       format('quantity=%s, đã hoàn (CANCEL)=%s', i.quantity, COALESCE(m.back, 0)) AS detail
FROM orders o
JOIN order_items i ON i.order_id = o.id
LEFT JOIN (SELECT ref_order_id, product_id, sum(change) AS back
           FROM inventory_movements WHERE reason = 'CANCEL' GROUP BY 1, 2) m
       ON m.ref_order_id = o.id AND m.product_id = i.product_id
WHERE o.status = 'CANCELLED'
  AND COALESCE(m.back, 0) <> i.quantity;

-- ---------------------------------------------------------------------
-- HC08 · REQ-DATA-03: coupons.used_count = số dòng coupon_usages
-- ---------------------------------------------------------------------
SELECT 'HC08' AS check_id, 'REQ-DATA-03' AS rule, c.code AS ref,
       format('used_count=%s, số dòng coupon_usages=%s', c.used_count, count(u.id)) AS detail
FROM coupons c
LEFT JOIN coupon_usages u ON u.coupon_id = c.id
GROUP BY c.id, c.code, c.used_count
HAVING c.used_count <> count(u.id);

-- ---------------------------------------------------------------------
-- HC09 · REQ-CPN-05: đơn bị hủy phải được trả lượt (không còn coupon_usages)
-- ---------------------------------------------------------------------
SELECT 'HC09' AS check_id, 'REQ-CPN-05' AS rule, o.code AS ref, format('đơn CANCELLED vẫn giữ lượt dùng mã %s', c.code) AS detail
FROM coupon_usages u
JOIN orders o  ON o.id = u.order_id
JOIN coupons c ON c.id = u.coupon_id
WHERE o.status = 'CANCELLED';

-- ---------------------------------------------------------------------
-- HC10 · REQ-CPN-03 (5, 6): không vượt usage_limit và per_user_limit
-- ---------------------------------------------------------------------
SELECT 'HC10' AS check_id, 'REQ-CPN-03' AS rule, c.code AS ref, format('used_count=%s > usage_limit=%s', c.used_count, c.usage_limit) AS detail
FROM coupons c
WHERE c.usage_limit IS NOT NULL AND c.used_count > c.usage_limit
UNION ALL
SELECT 'HC10', 'REQ-CPN-03', c.code || ' / ' || u.email, format('user dùng %s lần > per_user_limit=%s', count(*), c.per_user_limit)
FROM coupon_usages cu
JOIN coupons c ON c.id = cu.coupon_id
JOIN users u   ON u.id = cu.user_id
WHERE c.per_user_limit IS NOT NULL
GROUP BY c.code, c.per_user_limit, u.email
HAVING count(*) > c.per_user_limit;

-- ---------------------------------------------------------------------
-- HC11 · REQ-ORD-05 / REQ-CPN-05: đơn có coupon_code (chưa hủy) phải có đúng
--        1 dòng coupon_usages cùng mã, cùng user; và ngược lại
-- ---------------------------------------------------------------------
SELECT 'HC11' AS check_id, 'REQ-ORD-05' AS rule, o.code AS ref,
       format('orders.coupon_code=%s, coupon_usages=%s', COALESCE(o.coupon_code, 'NULL'), COALESCE(string_agg(c.code, ','), 'không có')) AS detail
FROM orders o
LEFT JOIN coupon_usages u ON u.order_id = o.id
LEFT JOIN coupons c       ON c.id = u.coupon_id
WHERE o.status <> 'CANCELLED'
GROUP BY o.id, o.code, o.coupon_code, o.user_id
HAVING (o.coupon_code IS NULL AND count(u.id) > 0)
    OR (o.coupon_code IS NOT NULL AND (count(u.id) <> 1
        OR max(c.code) <> upper(o.coupon_code)
        OR max(u.user_id) <> o.user_id));

-- ---------------------------------------------------------------------
-- HC12 · REQ-DATA-04 / REQ-ACC-06: tối đa 1 địa chỉ mặc định; có địa chỉ thì
--        phải có đúng 1 mặc định; tối đa 5 địa chỉ (REQ-ACC-05)
-- ---------------------------------------------------------------------
SELECT 'HC12' AS check_id, 'REQ-DATA-04' AS rule, u.email AS ref,
       format('%s địa chỉ, %s mặc định', count(*), count(*) FILTER (WHERE a.is_default)) AS detail
FROM addresses a
JOIN users u ON u.id = a.user_id
GROUP BY u.email
HAVING count(*) FILTER (WHERE a.is_default) <> 1 OR count(*) > 5;

-- ---------------------------------------------------------------------
-- HC13 · REQ-DATA-05: dữ liệu vi phạm ràng buộc (phòng khi constraint bị gỡ)
-- ---------------------------------------------------------------------
SELECT 'HC13' AS check_id, 'REQ-DATA-05' AS rule, sku AS ref, format('stock=%s, price=%s, sale_price=%s', stock, price, sale_price) AS detail
FROM products
WHERE stock < 0 OR price <= 0 OR (sale_price IS NOT NULL AND (sale_price <= 0 OR sale_price >= price))
UNION ALL
SELECT 'HC13', 'REQ-DATA-05', 'review #' || id, format('rating=%s', rating)
FROM reviews WHERE rating NOT BETWEEN 1 AND 5
UNION ALL
SELECT 'HC13', 'REQ-DATA-05', lower(email), format('email trùng %s lần (không phân biệt hoa thường)', count(*))
FROM users GROUP BY lower(email) HAVING count(*) > 1
UNION ALL
SELECT 'HC13', 'REQ-DATA-05', sku, format('SKU trùng %s lần', count(*))
FROM products GROUP BY sku HAVING count(*) > 1
UNION ALL
SELECT 'HC13', 'REQ-DATA-05', code, format('mã đơn trùng %s lần', count(*))
FROM orders GROUP BY code HAVING count(*) > 1;

-- ---------------------------------------------------------------------
-- HC14 · REQ-DATA-05 (regression migration): các constraint / unique index
--        bắt buộc phải còn tồn tại trong schema
-- ---------------------------------------------------------------------
SELECT 'HC14' AS check_id, 'REQ-DATA-05' AS rule, e.tbl || '.' || e.def_like AS ref, 'thiếu ràng buộc: ' || e.descr AS detail
FROM (VALUES
  ('products',  'CHECK%stock >= 0%',           'products.stock >= 0'),
  ('products',  'CHECK%sale_price < price%',   'sale_price < price'),
  ('reviews',   'CHECK%rating >= 1%rating <= 5%', 'reviews.rating 1–5'),
  ('products',  'UNIQUE (sku)',                'SKU duy nhất'),
  ('orders',    'UNIQUE (code)',               'mã đơn duy nhất'),
  ('reviews',   'UNIQUE (product_id, user_id)','1 user đánh giá 1 sản phẩm 1 lần')
) AS e(tbl, def_like, descr)
WHERE NOT EXISTS (
  SELECT 1 FROM pg_constraint k
  WHERE k.conrelid = ('public.' || e.tbl)::regclass
    AND pg_get_constraintdef(k.oid) LIKE e.def_like)
UNION ALL
SELECT 'HC14', 'REQ-DATA-05', e.idx, 'thiếu unique index: ' || e.descr
FROM (VALUES
  ('ux_users_email_lower',      'email duy nhất không phân biệt hoa thường'),
  ('ux_addresses_one_default',  'tối đa 1 địa chỉ mặc định / user (REQ-DATA-04)')
) AS e(idx, descr)
WHERE NOT EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = e.idx
                  AND indexdef LIKE 'CREATE UNIQUE INDEX%')
UNION ALL
SELECT 'HC14', 'REQ-ADM-05', 'products_price_history', 'thiếu trigger ghi lịch sử giá'
WHERE NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'products_price_history' AND NOT tgisinternal);

-- ---------------------------------------------------------------------
-- HC15 · REQ-DATA-06: qa_readonly chỉ SELECT, không đọc password_hash / bảng token
--   và không tạo được đối tượng trong schema public (xem SQL-L06 trong SQL_ANSWERS.md).
-- ---------------------------------------------------------------------
SELECT 'HC15' AS check_id, 'REQ-DATA-06' AS rule, 'qa_readonly' AS ref, 'đọc được users.password_hash' AS detail
WHERE has_column_privilege('qa_readonly', 'public.users', 'password_hash', 'SELECT')
UNION ALL
SELECT 'HC15', 'REQ-DATA-06', 'qa_readonly', 'đọc được bảng ' || t
FROM unnest(ARRAY['refresh_tokens', 'user_tokens', 'idempotency_keys']) AS t
WHERE has_table_privilege('qa_readonly', 'public.' || t, 'SELECT')
UNION ALL
SELECT 'HC15', 'REQ-DATA-06', 'qa_readonly', format('có quyền %s trên %s', privilege_type, table_name)
FROM information_schema.role_table_grants
WHERE grantee = 'qa_readonly' AND table_schema = 'public' AND privilege_type <> 'SELECT'
UNION ALL
SELECT 'HC15', 'REQ-DATA-06', 'qa_readonly', 'tạo được bảng/view/hàm trong schema public'
WHERE has_schema_privilege('qa_readonly', 'public', 'CREATE');

-- ---------------------------------------------------------------------
-- HC16 · REQ-PAY-01 / REQ-PRC-05: số tiền giao dịch = tổng đơn
-- ---------------------------------------------------------------------
SELECT 'HC16' AS check_id, 'REQ-PAY-01' AS rule, o.code AS ref,
       format('payment %s amount=%s, orders.total=%s, lệch %s', p.status, p.amount, o.total, p.amount - o.total) AS detail
FROM payments p
JOIN orders o ON o.id = p.order_id
WHERE p.amount <> o.total;

-- ---------------------------------------------------------------------
-- HC17 · REQ-PAY-05 / REQ-ORD-07: trạng thái đơn khớp thanh toán
--   - Đơn CARD đã CONFIRMED/SHIPPING/DELIVERED phải có giao dịch SUCCEEDED và paid_at
--   - Đơn COD không có giao dịch, không có paid_at
--   - Không đơn nào có > 1 giao dịch SUCCEEDED/REFUNDED (trừ tiền 2 lần)
-- ---------------------------------------------------------------------
SELECT 'HC17' AS check_id, 'REQ-PAY-05' AS rule, o.code AS ref,
       format('%s/%s, paid_at=%s, giao dịch=%s', o.payment_method, o.status, COALESCE(o.paid_at::text, 'NULL'),
              COALESCE(string_agg(p.status, ',' ORDER BY p.created_at), 'không có')) AS detail
FROM orders o
LEFT JOIN payments p ON p.order_id = o.id
GROUP BY o.id, o.code, o.payment_method, o.status, o.paid_at
HAVING (o.payment_method = 'CARD' AND o.status IN ('CONFIRMED', 'SHIPPING', 'DELIVERED')
        AND (count(*) FILTER (WHERE p.status = 'SUCCEEDED') <> 1 OR o.paid_at IS NULL))
    OR (o.payment_method = 'COD' AND (count(p.id) > 0 OR o.paid_at IS NOT NULL))
    OR count(*) FILTER (WHERE p.status IN ('SUCCEEDED', 'REFUNDED')) > 1;

-- ---------------------------------------------------------------------
-- HC18 · REQ-ORD-10: trạng thái hiện tại = to_status cuối cùng trong lịch sử
-- ---------------------------------------------------------------------
SELECT 'HC18' AS check_id, 'REQ-ORD-10' AS rule, o.code AS ref, format('orders.status=%s, lịch sử cuối=%s', o.status, COALESCE(h.to_status, 'không có lịch sử')) AS detail
FROM orders o
LEFT JOIN LATERAL (SELECT to_status FROM order_status_history
                   WHERE order_id = o.id ORDER BY created_at DESC, id DESC LIMIT 1) h ON true
WHERE h.to_status IS DISTINCT FROM o.status;

-- ---------------------------------------------------------------------
-- HC19 · REQ-ORD-10: mọi bước chuyển trong lịch sử phải hợp lệ và nối tiếp nhau
-- ---------------------------------------------------------------------
SELECT 'HC19' AS check_id, 'REQ-ORD-10' AS rule, o.code AS ref,
       format('bước %s: %s → %s (bước trước kết thúc ở %s)', h.rn, COALESCE(h.from_status, 'NULL'), h.to_status, COALESCE(h.prev_to, 'NULL')) AS detail
FROM (
  SELECT order_id, from_status, to_status,
         row_number() OVER w AS rn,
         lag(to_status) OVER w AS prev_to
  FROM order_status_history
  WINDOW w AS (PARTITION BY order_id ORDER BY created_at, id)
) h
JOIN orders o ON o.id = h.order_id
WHERE h.from_status IS DISTINCT FROM h.prev_to
   OR (h.from_status IS NULL AND h.to_status NOT IN ('PENDING_PAYMENT', 'CONFIRMED'))
   OR (h.from_status IS NOT NULL AND (h.from_status, h.to_status) NOT IN (
        ('PENDING_PAYMENT', 'CONFIRMED'), ('PENDING_PAYMENT', 'CANCELLED'),
        ('CONFIRMED', 'SHIPPING'), ('CONFIRMED', 'CANCELLED'), ('SHIPPING', 'DELIVERED')));

-- ---------------------------------------------------------------------
-- HC20 · REQ-ORD-10/11: mốc thời gian khớp trạng thái
--   delivered_at chỉ có khi DELIVERED; cancelled_at + cancel_reason chỉ có khi CANCELLED
-- ---------------------------------------------------------------------
SELECT 'HC20' AS check_id, 'REQ-ORD-11' AS rule, o.code AS ref,
       format('status=%s, delivered_at=%s, cancelled_at=%s, cancel_reason=%s', o.status,
              (o.delivered_at IS NOT NULL), (o.cancelled_at IS NOT NULL), (o.cancel_reason IS NOT NULL)) AS detail
FROM orders o
WHERE (o.status = 'DELIVERED') <> (o.delivered_at IS NOT NULL)
   OR (o.status = 'CANCELLED') <> (o.cancelled_at IS NOT NULL)
   OR (o.status = 'CANCELLED') <> (o.cancel_reason IS NOT NULL);

-- ---------------------------------------------------------------------
-- HC21 · REQ-ORD-04 / REQ-PRC-03: hạn mức COD và phí vận chuyển
-- ---------------------------------------------------------------------
SELECT 'HC21' AS check_id, 'REQ-ORD-04' AS rule, o.code AS ref, format('COD nhưng total=%s > 20.000.000', o.total) AS detail
FROM orders o
WHERE o.payment_method = 'COD' AND o.total > 20000000
UNION ALL
SELECT 'HC21', 'REQ-PRC-03', o.code,
       format('shipping_fee=%s, mong đợi %s (subtotal−discount=%s, coupon=%s)', o.shipping_fee, e.fee,
              o.subtotal - o.discount, COALESCE(o.coupon_code, '—'))
FROM orders o
LEFT JOIN coupons c ON c.code = o.coupon_code
CROSS JOIN LATERAL (SELECT CASE WHEN c.type = 'FREESHIP' OR o.subtotal - o.discount >= 500000 THEN 0 ELSE 30000 END AS fee) e
WHERE o.shipping_fee <> e.fee;

-- ---------------------------------------------------------------------
-- HC22 · REQ-REV-01, REQ-REV-04: đánh giá hợp lệ và điểm trung bình đúng
-- ---------------------------------------------------------------------
SELECT 'HC22' AS check_id, 'REQ-REV-04' AS rule, p.sku AS ref,
       format('rating_avg=%s/rating_count=%s, thực tế %s/%s', p.rating_avg, p.rating_count,
              COALESCE(round(avg(r.rating), 1), 0), count(r.id)) AS detail
FROM products p
LEFT JOIN reviews r ON r.product_id = p.id
GROUP BY p.id, p.sku, p.rating_avg, p.rating_count
HAVING p.rating_avg <> COALESCE(round(avg(r.rating), 1), 0) OR p.rating_count <> count(r.id)
UNION ALL
SELECT 'HC22', 'REQ-REV-01', 'review #' || r.id, format('%s đánh giá %s nhưng chưa có đơn DELIVERED chứa sản phẩm', u.email, p.sku)
FROM reviews r
JOIN users u    ON u.id = r.user_id
JOIN products p ON p.id = r.product_id
WHERE NOT EXISTS (SELECT 1 FROM orders o JOIN order_items i ON i.order_id = o.id
                  WHERE o.user_id = r.user_id AND i.product_id = r.product_id AND o.status = 'DELIVERED');

COMMIT;
