-- Flash sale và tồn kho giới hạn (SPEC mục 21). Chạy lại nhiều lần được: DB cũ tự nhận bảng/cột mới khi khởi động.

CREATE TABLE IF NOT EXISTS flash_sales (
  id              SERIAL PRIMARY KEY,
  product_id      INT NOT NULL REFERENCES products(id),
  name            VARCHAR(100) NOT NULL,
  flash_price     INT NOT NULL CHECK (flash_price > 0),
  quota           INT NOT NULL CHECK (quota > 0),
  sold            INT NOT NULL DEFAULT 0 CHECK (sold >= 0),
  per_user_limit  INT NOT NULL DEFAULT 1 CHECK (per_user_limit BETWEEN 1 AND 10),
  starts_at       TIMESTAMPTZ NOT NULL,
  ends_at         TIMESTAMPTZ NOT NULL,
  status          VARCHAR(10) NOT NULL DEFAULT 'active' CHECK (status IN ('active','cancelled')),
  created_by      INT REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);
-- Lưu ý: cố ý KHÔNG có CHECK (sold <= quota) để chương trình kiểm thử phải tự phát hiện bán quá suất bằng SQL.
CREATE INDEX IF NOT EXISTS ix_flash_sales_product ON flash_sales(product_id, starts_at);

ALTER TABLE order_items ADD COLUMN IF NOT EXISTS flash_sale_id INT REFERENCES flash_sales(id);
CREATE INDEX IF NOT EXISTS ix_order_items_flash ON order_items(flash_sale_id) WHERE flash_sale_id IS NOT NULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'qa_readonly') THEN
    GRANT SELECT ON flash_sales TO qa_readonly;
  END IF;
END $$;
