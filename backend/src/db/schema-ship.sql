-- Phí vận chuyển theo vùng, VAT đã gồm trong giá, giao nhiều địa chỉ / tách đơn (SPEC mục 23). Chạy lại nhiều lần được.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_method VARCHAR(10) NOT NULL DEFAULT 'STANDARD';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS shipping_zone VARCHAR(10) NOT NULL DEFAULT 'INNER';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS base_shipping_fee INT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS express_fee INT NOT NULL DEFAULT 0;
-- NULL với đơn tạo trước khi có tính năng VAT
ALTER TABLE orders ADD COLUMN IF NOT EXISTS vat_amount INT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS group_code VARCHAR(20);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS group_index INT;
CREATE INDEX IF NOT EXISTS ix_orders_group ON orders(group_code) WHERE group_code IS NOT NULL;
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS vat_rate INT;
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS vat_amount INT;
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS discount_share INT;
