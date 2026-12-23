-- =====================================================================
-- Trả hàng & hoàn tiền (REQ-RET-*). File này idempotent: chạy sau schema.sql khi reset,
-- và tự chạy khi khởi động nếu DB cũ chưa có bảng `returns`.
-- =====================================================================

ALTER TABLE orders   ADD COLUMN IF NOT EXISTS refunded_amount INT NOT NULL DEFAULT 0;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS refunded_amount INT NOT NULL DEFAULT 0;

ALTER TABLE payments ALTER COLUMN status TYPE VARCHAR(20); -- thêm trạng thái PARTIALLY_REFUNDED (18 ký tự)
ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_status_check;
ALTER TABLE payments ADD CONSTRAINT payments_status_check
  CHECK (status IN ('PENDING','SUCCEEDED','FAILED','REFUNDED','PARTIALLY_REFUNDED'));

ALTER TABLE inventory_movements DROP CONSTRAINT IF EXISTS inventory_movements_reason_check;
ALTER TABLE inventory_movements ADD CONSTRAINT inventory_movements_reason_check
  CHECK (reason IN ('INITIAL','ORDER','CANCEL','ADJUST','RETURN'));

CREATE SEQUENCE IF NOT EXISTS return_code_seq START 1;

CREATE TABLE IF NOT EXISTS returns (
  id             SERIAL PRIMARY KEY,
  code           VARCHAR(20) NOT NULL UNIQUE,
  order_id       INT NOT NULL REFERENCES orders(id),
  user_id        INT NOT NULL REFERENCES users(id),
  status         VARCHAR(20) NOT NULL CHECK (status IN ('REQUESTED','APPROVED','REJECTED','CANCELLED','REFUNDING','REFUNDED','REFUND_FAILED')),
  reason         VARCHAR(20) NOT NULL CHECK (reason IN ('DEFECTIVE','WRONG_ITEM','NOT_AS_DESCRIBED','CHANGED_MIND')),
  note           VARCHAR(500),
  reject_reason  VARCHAR(200),
  items_value    INT NOT NULL,
  discount_share INT NOT NULL DEFAULT 0,
  refund_amount  INT NOT NULL,
  received_at    TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE returns ADD COLUMN IF NOT EXISTS shipping_refund INT NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS ix_returns_order  ON returns(order_id);
CREATE INDEX IF NOT EXISTS ix_returns_user   ON returns(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_returns_status ON returns(status);

CREATE TABLE IF NOT EXISTS return_items (
  id             SERIAL PRIMARY KEY,
  return_id      INT NOT NULL REFERENCES returns(id) ON DELETE CASCADE,
  order_item_id  INT NOT NULL REFERENCES order_items(id),
  quantity       INT NOT NULL CHECK (quantity > 0),
  restock        BOOLEAN
);
CREATE INDEX IF NOT EXISTS ix_return_items_return ON return_items(return_id);
CREATE INDEX IF NOT EXISTS ix_return_items_oi     ON return_items(order_item_id);

CREATE TABLE IF NOT EXISTS refunds (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  return_id       INT NOT NULL REFERENCES returns(id),
  payment_id      UUID REFERENCES payments(id),
  amount          INT NOT NULL CHECK (amount >= 0),
  method          VARCHAR(10) NOT NULL CHECK (method IN ('CARD','MANUAL')),
  status          VARCHAR(10) NOT NULL CHECK (status IN ('PENDING','SUCCEEDED','FAILED')),
  failure_reason  VARCHAR(50),
  provider_ref    VARCHAR(40),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_refunds_return ON refunds(return_id);

CREATE TABLE IF NOT EXISTS return_status_history (
  id           SERIAL PRIMARY KEY,
  return_id    INT NOT NULL REFERENCES returns(id) ON DELETE CASCADE,
  from_status  VARCHAR(20),
  to_status    VARCHAR(20) NOT NULL,
  changed_by   INT REFERENCES users(id),
  note         VARCHAR(200),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_return_history_return ON return_status_history(return_id);

-- Ảnh khách gửi kèm yêu cầu (REQ-RET-16). File nằm trong thư mục private/, không công khai
CREATE TABLE IF NOT EXISTS return_photos (
  id          SERIAL PRIMARY KEY,
  return_id   INT NOT NULL REFERENCES returns(id) ON DELETE CASCADE,
  filename    VARCHAR(80) NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_return_photos_return ON return_photos(return_id);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'qa_readonly') THEN
    GRANT SELECT ON returns, return_items, refunds, return_status_history, return_photos TO qa_readonly;
  END IF;
END $$;
