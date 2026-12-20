-- =====================================================================
-- ShopQA database schema (PostgreSQL 16)
-- Toàn bộ thời gian lưu dạng timestamptz (UTC). Tiền: integer VND.
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS unaccent;

-- Hàm bỏ dấu dùng được trong index (unaccent mặc định không IMMUTABLE)
CREATE OR REPLACE FUNCTION f_unaccent(text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT AS
$$ SELECT public.unaccent('public.unaccent'::regdictionary, $1) $$;

-- ---------------------------------------------------------------------
-- Người dùng & xác thực
-- ---------------------------------------------------------------------
CREATE TABLE users (
  id                  SERIAL PRIMARY KEY,
  email               VARCHAR(100) NOT NULL,
  password_hash       TEXT         NOT NULL,
  full_name           VARCHAR(50)  NOT NULL,
  phone               VARCHAR(15),
  role                VARCHAR(10)  NOT NULL DEFAULT 'customer' CHECK (role IN ('customer','staff','admin')),
  status              VARCHAR(10)  NOT NULL DEFAULT 'active'   CHECK (status IN ('active','blocked')),
  email_verified_at   TIMESTAMPTZ,
  failed_login_count  INT          NOT NULL DEFAULT 0,
  locked_until        TIMESTAMPTZ,
  last_login_at       TIMESTAMPTZ,
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ux_users_email_lower ON users (lower(email));

CREATE TABLE refresh_tokens (
  id          SERIAL PRIMARY KEY,
  user_id     INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  CHAR(64) NOT NULL UNIQUE,
  family_id   UUID NOT NULL,
  expires_at  TIMESTAMPTZ NOT NULL,
  revoked_at  TIMESTAMPTZ,
  user_agent  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_refresh_tokens_user ON refresh_tokens(user_id);

CREATE TABLE user_tokens (
  id          SERIAL PRIMARY KEY,
  user_id     INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type        VARCHAR(20) NOT NULL CHECK (type IN ('VERIFY_EMAIL','RESET_PASSWORD')),
  token_hash  CHAR(64) NOT NULL UNIQUE,
  expires_at  TIMESTAMPTZ NOT NULL,
  used_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE addresses (
  id             SERIAL PRIMARY KEY,
  user_id        INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  receiver_name  VARCHAR(50)  NOT NULL,
  phone          VARCHAR(15)  NOT NULL,
  street         VARCHAR(200) NOT NULL,
  ward           VARCHAR(100) NOT NULL,
  district       VARCHAR(100) NOT NULL,
  city           VARCHAR(100) NOT NULL,
  is_default     BOOLEAN NOT NULL DEFAULT false,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_addresses_user ON addresses(user_id);
CREATE UNIQUE INDEX ux_addresses_one_default ON addresses(user_id) WHERE is_default;

-- ---------------------------------------------------------------------
-- Danh mục & sản phẩm
-- ---------------------------------------------------------------------
CREATE TABLE categories (
  id          SERIAL PRIMARY KEY,
  name        VARCHAR(100) NOT NULL,
  slug        VARCHAR(120) NOT NULL UNIQUE,
  parent_id   INT REFERENCES categories(id),
  sort_order  INT NOT NULL DEFAULT 0
);

CREATE TABLE products (
  id            SERIAL PRIMARY KEY,
  sku           VARCHAR(20)  NOT NULL UNIQUE,
  name          VARCHAR(200) NOT NULL,
  slug          VARCHAR(240) NOT NULL UNIQUE,
  description   TEXT,
  category_id   INT NOT NULL REFERENCES categories(id),
  price         INT NOT NULL CHECK (price > 0),
  sale_price    INT CHECK (sale_price IS NULL OR (sale_price > 0 AND sale_price < price)),
  stock         INT NOT NULL DEFAULT 0 CHECK (stock >= 0),
  status        VARCHAR(10) NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  image_url     TEXT,
  rating_avg    NUMERIC(2,1) NOT NULL DEFAULT 0,
  rating_count  INT NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at    TIMESTAMPTZ
);
CREATE INDEX ix_products_category ON products(category_id);
CREATE INDEX ix_products_created ON products(created_at DESC);
-- Lưu ý: chưa có index cho tìm kiếm theo tên -> bài tập EXPLAIN / index trong docs/sql

CREATE TABLE product_price_history (
  id              SERIAL PRIMARY KEY,
  product_id      INT NOT NULL REFERENCES products(id),
  old_price       INT,
  new_price       INT,
  old_sale_price  INT,
  new_sale_price  INT,
  changed_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION trg_product_price_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.price IS DISTINCT FROM OLD.price OR NEW.sale_price IS DISTINCT FROM OLD.sale_price THEN
    INSERT INTO product_price_history(product_id, old_price, new_price, old_sale_price, new_sale_price)
    VALUES (NEW.id, OLD.price, NEW.price, OLD.sale_price, NEW.sale_price);
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;

CREATE TRIGGER products_price_history
BEFORE UPDATE ON products
FOR EACH ROW EXECUTE FUNCTION trg_product_price_history();

CREATE TABLE inventory_movements (
  id            SERIAL PRIMARY KEY,
  product_id    INT NOT NULL REFERENCES products(id),
  change        INT NOT NULL,
  reason        VARCHAR(10) NOT NULL CHECK (reason IN ('INITIAL','ORDER','CANCEL','ADJUST')),
  ref_order_id  INT,
  note          VARCHAR(200),
  created_by    INT REFERENCES users(id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_inventory_product ON inventory_movements(product_id);

-- ---------------------------------------------------------------------
-- Giỏ hàng & mã giảm giá
-- ---------------------------------------------------------------------
CREATE TABLE carts (
  id           SERIAL PRIMARY KEY,
  user_id      INT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  coupon_code  VARCHAR(20),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE cart_items (
  cart_id     INT NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
  product_id  INT NOT NULL REFERENCES products(id),
  quantity    INT NOT NULL CHECK (quantity > 0),
  added_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (cart_id, product_id)
);

CREATE TABLE coupons (
  id               SERIAL PRIMARY KEY,
  code             VARCHAR(20) NOT NULL UNIQUE,
  description      VARCHAR(200),
  type             VARCHAR(10) NOT NULL CHECK (type IN ('PERCENT','FIXED','FREESHIP')),
  value            INT NOT NULL DEFAULT 0,
  max_discount     INT,
  min_order_value  INT NOT NULL DEFAULT 0,
  starts_at        TIMESTAMPTZ NOT NULL,
  ends_at          TIMESTAMPTZ NOT NULL,
  usage_limit      INT,
  used_count       INT NOT NULL DEFAULT 0,
  per_user_limit   INT,
  active           BOOLEAN NOT NULL DEFAULT true,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);

-- ---------------------------------------------------------------------
-- Đơn hàng & thanh toán
-- ---------------------------------------------------------------------
CREATE SEQUENCE order_code_seq START 1;

CREATE TABLE orders (
  id                SERIAL PRIMARY KEY,
  code              VARCHAR(20) NOT NULL UNIQUE,
  user_id           INT NOT NULL REFERENCES users(id),
  status            VARCHAR(20) NOT NULL CHECK (status IN ('PENDING_PAYMENT','CONFIRMED','SHIPPING','DELIVERED','CANCELLED')),
  payment_method    VARCHAR(10) NOT NULL CHECK (payment_method IN ('COD','CARD')),
  subtotal          INT NOT NULL,
  discount          INT NOT NULL DEFAULT 0,
  shipping_fee      INT NOT NULL DEFAULT 0,
  total             INT NOT NULL,
  coupon_code       VARCHAR(20),
  shipping_address  JSONB NOT NULL,
  note              VARCHAR(500),
  cancel_reason     VARCHAR(200),
  paid_at           TIMESTAMPTZ,
  delivered_at      TIMESTAMPTZ,
  cancelled_at      TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_orders_user ON orders(user_id, created_at DESC);
CREATE INDEX ix_orders_status ON orders(status);
CREATE INDEX ix_orders_created ON orders(created_at);

CREATE TABLE order_items (
  id            SERIAL PRIMARY KEY,
  order_id      INT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id    INT NOT NULL REFERENCES products(id),
  product_name  VARCHAR(200) NOT NULL,
  sku           VARCHAR(20) NOT NULL,
  unit_price    INT NOT NULL,
  quantity      INT NOT NULL CHECK (quantity > 0),
  line_total    INT NOT NULL
);
CREATE INDEX ix_order_items_order ON order_items(order_id);
CREATE INDEX ix_order_items_product ON order_items(product_id);

CREATE TABLE order_status_history (
  id           SERIAL PRIMARY KEY,
  order_id     INT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  from_status  VARCHAR(20),
  to_status    VARCHAR(20) NOT NULL,
  changed_by   INT REFERENCES users(id),
  note         VARCHAR(200),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_status_history_order ON order_status_history(order_id);

CREATE TABLE coupon_usages (
  id         SERIAL PRIMARY KEY,
  coupon_id  INT NOT NULL REFERENCES coupons(id),
  user_id    INT NOT NULL REFERENCES users(id),
  order_id   INT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  used_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_coupon_usages_coupon_user ON coupon_usages(coupon_id, user_id);

CREATE TABLE payments (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id        INT NOT NULL REFERENCES orders(id),
  amount          INT NOT NULL,
  status          VARCHAR(10) NOT NULL CHECK (status IN ('PENDING','SUCCEEDED','FAILED','REFUNDED')),
  failure_reason  VARCHAR(50),
  card_last4      CHAR(4),
  provider_ref    VARCHAR(40),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_payments_order ON payments(order_id);

CREATE TABLE webhook_events (
  id               SERIAL PRIMARY KEY,
  event_id         VARCHAR(64) NOT NULL,
  type             VARCHAR(40),
  payload          JSONB,
  signature_valid  BOOLEAN NOT NULL,
  result           VARCHAR(20) NOT NULL,
  error            VARCHAR(200),
  received_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_webhook_events_event ON webhook_events(event_id);

CREATE TABLE idempotency_keys (
  user_id          INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key              VARCHAR(100) NOT NULL,
  request_hash     CHAR(64) NOT NULL,
  status           VARCHAR(12) NOT NULL CHECK (status IN ('PROCESSING','COMPLETED')),
  response_status  INT,
  response_body    JSONB,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, key)
);

-- ---------------------------------------------------------------------
-- Đánh giá, thông báo, nhật ký
-- ---------------------------------------------------------------------
CREATE TABLE reviews (
  id          SERIAL PRIMARY KEY,
  product_id  INT NOT NULL REFERENCES products(id),
  user_id     INT NOT NULL REFERENCES users(id),
  rating      SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment     VARCHAR(1000) NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (product_id, user_id)
);

CREATE TABLE notifications (
  id          SERIAL PRIMARY KEY,
  user_id     INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type        VARCHAR(40) NOT NULL,
  title       VARCHAR(200) NOT NULL,
  body        VARCHAR(500),
  data        JSONB,
  read_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_notifications_user ON notifications(user_id, created_at DESC);

CREATE TABLE audit_logs (
  id          SERIAL PRIMARY KEY,
  actor_id    INT REFERENCES users(id),
  action      VARCHAR(40) NOT NULL,
  entity      VARCHAR(30) NOT NULL,
  entity_id   VARCHAR(40),
  before      JSONB,
  after       JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- View tiện cho báo cáo
-- ---------------------------------------------------------------------
CREATE VIEW v_daily_revenue AS
SELECT (o.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS day_vn,
       count(*)                                            AS orders,
       sum(o.total)                                        AS revenue
FROM orders o
WHERE o.status IN ('CONFIRMED','SHIPPING','DELIVERED')
GROUP BY 1;

-- ---------------------------------------------------------------------
-- User chỉ đọc cho QA (không xem được mật khẩu & token)
-- ---------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'qa_readonly') THEN
    CREATE ROLE qa_readonly LOGIN PASSWORD 'Readonly@123';
  END IF;
END $$;
GRANT CONNECT ON DATABASE shopqa TO qa_readonly;
GRANT USAGE ON SCHEMA public TO qa_readonly;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO qa_readonly;
REVOKE SELECT ON users, refresh_tokens, user_tokens, idempotency_keys FROM qa_readonly;
GRANT SELECT (id, email, full_name, phone, role, status, email_verified_at, failed_login_count,
              locked_until, last_login_at, created_at, updated_at) ON users TO qa_readonly;
