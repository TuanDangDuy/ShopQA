# ShopQA – Đáp án tham khảo bài tập SQL

> Đề bài: [SQL_EXERCISES.md](SQL_EXERCISES.md). Mỗi đáp án có: câu SQL, vì sao viết như vậy, lỗi hay gặp.
> **Mọi khối SQL trong file này đã được chạy thành công trên DB ShopQA (PostgreSQL 16) ngày 19/12/2026.**
> Đáp án không phải cách duy nhất; cách của bạn đúng nếu cho cùng kết quả trên mọi bộ dữ liệu, kể cả ca biên.

Quy ước trong khối SQL:

| Dòng chú thích | Ý nghĩa |
|---|---|
| (không ghi gì) | Chạy bằng user chỉ đọc `qa_readonly` / `Readonly@123` |
| `-- Kết nối: shopqa` | Cần user `shopqa` (ghi dữ liệu hoặc đọc bảng bị chặn). Khối luôn bắt đầu `BEGIN;` và kết thúc `ROLLBACK;` nên không để lại dữ liệu |
| `-- Kỳ vọng: LỖI 42501` | Khối được viết để **phải lỗi** với SQLSTATE đó (test âm) |
| `-- [2 phiên]` | Một bước trong bài 2 phiên: chạy tay theo thứ tự, không chạy cả khối một lần |

Lưu ý chung khi chạy trong Adminer/DBeaver: nếu một lệnh lỗi giữa transaction, các lệnh sau báo `current transaction is aborted`; chạy `ROLLBACK;` rồi làm lại.

---

## Cấp Junior

### SQL-J01 · 10 sản phẩm đắt nhất đang bán

```sql
SELECT sku, name, price, sale_price,
       COALESCE(sale_price, price) AS selling_price
FROM products
WHERE status = 'active'
  AND deleted_at IS NULL
ORDER BY selling_price DESC, sku
LIMIT 10;
```

**Vì sao:** khách trả giá bán (REQ-CAT-03), không phải giá gốc, nên phải sắp theo `COALESCE(sale_price, price)`. Điều kiện hiển thị lấy từ REQ-CAT-02. Thêm `sku` làm tiêu chí phụ để thứ tự luôn xác định (quan trọng khi so sánh với API có phân trang).

**Lỗi hay gặp:**
- `ORDER BY price`: `LT-002` (giá gốc 28.990.000, bán 26.990.000) bị xếp sai chỗ.
- Quên `deleted_at IS NULL`: sản phẩm đã xóa mềm lọt vào kết quả.
- `LIMIT` không có `ORDER BY` xác định: mỗi lần chạy có thể ra thứ tự khác.

### SQL-J02 · Tài khoản test theo trạng thái

```sql
SELECT id, email, full_name, status, email_verified_at, locked_until,
       CASE
         WHEN status = 'blocked'        THEN 'Bị admin khóa'
         WHEN locked_until > now()      THEN 'Tạm khóa do sai mật khẩu'
         WHEN email_verified_at IS NULL THEN 'Chưa xác thực email'
       END AS tinh_trang
FROM users
WHERE status = 'blocked'
   OR email_verified_at IS NULL
   OR locked_until > now()
ORDER BY id;
```

**Vì sao:** chưa xác thực được lưu bằng `email_verified_at` NULL, không có cột boolean riêng. Tạm khóa (REQ-AUTH-13) là `locked_until` ở tương lai; sau 15 phút tự hết, không cần ai mở khóa. `locked_until > now()` với `locked_until` NULL cho kết quả NULL, tức là không thỏa điều kiện: đúng ý muốn.

**Lỗi hay gặp:**
- `WHERE email_verified_at = NULL` luôn ra 0 dòng: so sánh với NULL bằng `=` không bao giờ đúng.
- Lọc tạm khóa bằng `locked_until IS NOT NULL`: lấy cả tài khoản đã hết hạn khóa.
- `SELECT *` bằng `qa_readonly` bị lỗi vì user này không được đọc cột `password_hash` (xem SQL-L06).

### SQL-J03 · Khách hàng chưa có địa chỉ

```sql
SELECT u.id, u.email, u.full_name
FROM users u
LEFT JOIN addresses a ON a.user_id = u.id
WHERE u.role = 'customer'
  AND a.id IS NULL
ORDER BY u.email;
```

**Vì sao:** LEFT JOIN giữ mọi user; user không có địa chỉ có các cột của `a` bằng NULL. Kiểm tra NULL trên khóa chính `a.id` (không bao giờ NULL nếu có dòng thật) là cách an toàn.

**Lỗi hay gặp:**
- Đặt điều kiện của bảng bên phải vào `WHERE` (ví dụ `WHERE a.is_default = true`): biến LEFT JOIN thành INNER JOIN, mất các user cần tìm. Điều kiện đó phải nằm trong `ON`.
- Quên lọc `role = 'customer'`: admin, staff cũng không có địa chỉ.

### SQL-J04 · Sản phẩm khách không mua được

```sql
SELECT sku, name, status, stock, deleted_at,
       CASE
         WHEN deleted_at IS NOT NULL THEN 'Đã xóa mềm'
         WHEN status = 'inactive'    THEN 'Ngừng bán'
         WHEN stock = 0              THEN 'Hết hàng'
       END AS ly_do
FROM products
WHERE deleted_at IS NOT NULL
   OR status = 'inactive'
   OR stock = 0
ORDER BY ly_do, sku;
```

**Vì sao:** `CASE` dừng ở nhánh đúng đầu tiên, nên thứ tự nhánh thể hiện độ ưu tiên của lý do (sản phẩm đã xóa thì không cần nói hết hàng). Đây cũng là thứ tự API kiểm tra (REQ-CART-03: `PRODUCT_UNAVAILABLE` trước `OUT_OF_STOCK`).

**Lỗi hay gặp:** viết `deleted_at != NULL` (luôn NULL, không ra dòng nào); quên sản phẩm `inactive`; dùng `stock <= 0` thì không sai nhưng nên biết DB đã có `CHECK (stock >= 0)`.

**Mở rộng:** sản phẩm tồn kho thấp dùng để test biên `INSUFFICIENT_STOCK`: `WHERE stock BETWEEN 1 AND 3` → `PH-006` (1), `AC-006` (3).

### SQL-J05 · Tìm kiếm không phân biệt hoa thường và dấu

```sql
-- (a) không phân biệt hoa thường
SELECT sku, name
FROM products
WHERE name ILIKE '%laptop%'
ORDER BY sku;
```

```sql
-- (b) ILIKE KHÔNG bỏ dấu: 0 dòng
SELECT count(*) AS ilike_khong_dau
FROM products
WHERE name ILIKE '%dien thoai%';
```

```sql
-- (b) bỏ dấu cả hai vế, giống cách API tìm (REQ-CAT-05)
SELECT sku, name, status, deleted_at
FROM products
WHERE f_unaccent(lower(name)) LIKE '%' || f_unaccent(lower('  Dien Thoai  ')) || '%'
   OR lower(sku) LIKE '%' || lower('dien thoai') || '%'
ORDER BY sku;
```

Bản sửa đúng hơn: cắt khoảng trắng từ khóa như API (`trim`), vì `'%  dien thoai  %'` sẽ không khớp:

```sql
SELECT sku, name
FROM products
WHERE status = 'active' AND deleted_at IS NULL
  AND (f_unaccent(lower(name)) LIKE '%' || f_unaccent(lower(trim('  Dien Thoai  '))) || '%'
       OR lower(sku) LIKE '%' || lower(trim('  Dien Thoai  ')) || '%')
ORDER BY sku;
```

**Vì sao:** `ILIKE` chỉ bỏ qua hoa thường, không bỏ dấu: "Điện" ≠ "Dien". `f_unaccent` (bọc hàm `unaccent` của PostgreSQL, khai báo IMMUTABLE để dùng được trong index) chuyển "Điện thoại" → "Dien thoai", kể cả `Đ/đ` → `D/d`. Phải bỏ dấu **cả hai vế**, nếu không người dùng gõ có dấu sẽ không tìm thấy.

**Lỗi hay gặp:**
- Chỉ `lower(name)` mà quên `lower` từ khóa (hoặc ngược lại).
- Không `trim` từ khóa: REQ-CAT-05 yêu cầu tự cắt khoảng trắng hai đầu. Câu thứ ba ở trên cố ý không trim nên ra 0 dòng; câu thứ tư mới đúng.
- Từ khóa chứa `%` hoặc `_` (ví dụ tìm "100%"): đó là ký tự đại diện của LIKE, cần escape. API escape bằng `ESCAPE '\'`.

### SQL-J06 · Sản phẩm khuyến mãi và phần trăm giảm

```sql
SELECT sku, name, price, sale_price,
       (price - sale_price) * 100 / price          AS sai_chia_so_nguyen,
       round((price - sale_price) * 100.0 / price) AS phan_tram_giam
FROM products
WHERE sale_price IS NOT NULL
ORDER BY phan_tram_giam DESC, sku;
```

```sql
SELECT count(*)                     AS tong,
       count(sale_price)            AS co_gia_km,
       count(*) - count(sale_price) AS khong_km
FROM products;
```

**Vì sao:** `price`, `sale_price` là `integer`, phép chia hai số nguyên trong PostgreSQL **cắt phần thập phân**: `BK-003` (115.000 → 89.000) giảm 22,6% thành 22 thay vì 23. Nhân với `100.0` để chuyển sang `numeric` rồi `round`. `count(cột)` bỏ qua NULL, `count(*)` đếm mọi dòng.

**Lỗi hay gặp:** `round((price - sale_price) / price * 100)` vẫn sai vì phép chia nguyên xảy ra trước (ra 0); `avg`/`count` hiểu sai về NULL.

### SQL-J07 · Số sản phẩm theo danh mục

```sql
SELECT c.name AS category,
       count(p.id) AS tong_san_pham,
       count(p.id) FILTER (WHERE p.status = 'active' AND p.deleted_at IS NULL) AS dang_hien_thi
FROM categories c
LEFT JOIN products p ON p.category_id = c.id
GROUP BY c.id, c.name, c.sort_order
ORDER BY c.sort_order;
```

Cách viết tương đương không dùng `FILTER`: `SUM(CASE WHEN p.status = 'active' AND p.deleted_at IS NULL THEN 1 ELSE 0 END)`.

**Vì sao:** LEFT JOIN từ `categories` để danh mục rỗng vẫn có mặt. `count(p.id)` đếm 0 cho danh mục rỗng vì `p.id` là NULL.

**Lỗi hay gặp:** `count(*)` với LEFT JOIN cho danh mục rỗng ra 1 (đếm dòng NULL); JOIN từ `products` sang `categories` thì mất 4 danh mục cha. Lưu ý sản phẩm chỉ gắn danh mục con; số của danh mục cha "tính cả con" xem SQL-S02.

### SQL-J08 · Khách hàng thân thiết

```sql
SELECT u.email, u.full_name,
       count(*)     AS so_don,
       sum(o.total) AS tong_tien
FROM orders o
JOIN users u ON u.id = o.user_id
WHERE o.status <> 'CANCELLED'
GROUP BY u.id, u.email, u.full_name
HAVING count(*) >= 10
ORDER BY so_don DESC, tong_tien DESC;
```

**Vì sao:** `WHERE` lọc **dòng** trước khi gom nhóm (bỏ đơn hủy), `HAVING` lọc **nhóm** sau khi gom (≥ 10 đơn). Gom theo `u.id` vì email/họ tên có thể trùng hoặc đổi, id thì không.

**Lỗi hay gặp:** `WHERE count(*) >= 10` (lỗi: aggregate không được dùng trong WHERE); đặt `o.status <> 'CANCELLED'` trong `HAVING` (lỗi hoặc sai nghĩa).

### SQL-J09 · Tổng tiền theo trạng thái đơn của một khách

```sql
SELECT o.status,
       count(*)     AS so_don,
       sum(o.total) AS tong_tien
FROM orders o
JOIN users u ON u.id = o.user_id
WHERE u.email = 'customer01@shopqa.test'
GROUP BY o.status
ORDER BY array_position(ARRAY['PENDING_PAYMENT','CONFIRMED','SHIPPING','DELIVERED','CANCELLED']::varchar[], o.status);
```

**Vì sao:** `array_position` sắp trạng thái theo vòng đời đơn thay vì bảng chữ cái. Dữ liệu thay đổi theo thời gian thật: job REQ-ORD-12 hủy đơn chờ thanh toán sau 15 phút, nên kết quả test phải tính tới thời điểm chạy (test phụ thuộc thời gian là nguồn "flaky" kinh điển).

**Lỗi hay gặp:** so sánh email phân biệt hoa thường trong khi app lưu chữ thường: nếu đề cho email người dùng gõ, dùng `lower(u.email) = lower('Customer01@ShopQA.test')`.

### SQL-J10 · Danh sách sản phẩm trong các đơn của một khách

```sql
SELECT o.code,
       to_char(o.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'DD/MM/YYYY HH24:MI') AS ngay_dat_vn,
       o.status, i.sku, i.product_name, i.unit_price, i.quantity, i.line_total
FROM users u
JOIN orders o      ON o.user_id = u.id
JOIN order_items i ON i.order_id = o.id
WHERE u.email = 'customer01@shopqa.test'
ORDER BY o.created_at DESC, i.id;
```

**Vì sao:** `created_at` lưu UTC; `AT TIME ZONE 'Asia/Ho_Chi_Minh'` đổi sang giờ VN trước khi định dạng, khớp với cách giao diện hiển thị (`dd/MM/yyyy HH:mm`). Dùng `product_name`, `unit_price` trong `order_items` (bản chụp lúc đặt), không lấy từ `products`.

**Lỗi hay gặp:** `to_char(o.created_at, …)` cho giờ UTC (lệch 7 tiếng so với UI); `HH` là giờ 12, phải dùng `HH24`; `MM` là tháng, `MI` mới là phút.

### SQL-J11 · Mã giảm giá còn dùng được

```sql
SELECT code, type, value, max_discount, min_order_value,
       usage_limit, used_count, per_user_limit, starts_at, ends_at
FROM coupons
WHERE active
  AND now() BETWEEN starts_at AND ends_at
  AND (usage_limit IS NULL OR used_count < usage_limit)
ORDER BY code;
```

**Vì sao:** `usage_limit` NULL nghĩa là không giới hạn. `used_count < NULL` cho NULL (không đúng), nên thiếu nhánh `IS NULL` sẽ loại mất mọi mã không giới hạn. Câu này chưa xét `per_user_limit` và `min_order_value` vì hai điều kiện đó phụ thuộc người dùng và giỏ hàng (REQ-CPN-03 bước 6, 7).

**Lỗi hay gặp:** chỉ ra `VIP100K` (quên NULL); dùng `current_date BETWEEN starts_at AND ends_at` (so sánh ngày với thời điểm, sai ở ngày bắt đầu/kết thúc).

### SQL-J12 · Thành phố trong sổ địa chỉ

```sql
SELECT city, count(*) AS so_dia_chi
FROM addresses
GROUP BY city
ORDER BY so_dia_chi DESC, city;
```

```sql
SELECT DISTINCT u.email
FROM users u
JOIN addresses a ON a.user_id = u.id
WHERE a.city IN ('Hà Nội', 'Đà Nẵng')
ORDER BY u.email;
```

**Vì sao:** một khách có thể có nhiều địa chỉ ở cùng thành phố, nên cần `DISTINCT` (hoặc `EXISTS`) để mỗi email chỉ xuất hiện một lần.

**Lỗi hay gặp:** `WHERE a.city = 'Hà Nội' OR 'Đà Nẵng'` (sai cú pháp/nghĩa); so sánh chuỗi tiếng Việt khác dạng Unicode (tổ hợp và dựng sẵn) hoặc khác hoa thường: dữ liệu nhập từ người dùng nên chuẩn hóa trước khi so sánh.

### SQL-J13 · Khách đăng ký gần đây

```sql
SELECT email,
       to_char(created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'DD/MM/YYYY HH24:MI') AS ngay_dang_ky_vn,
       date_part('day', now() - created_at)::int AS so_ngay
FROM users
WHERE role = 'customer'
  AND created_at >= now() - interval '30 days'
ORDER BY created_at DESC;
```

**Vì sao:** `now() - interval '30 days'` là mốc thời điểm chính xác (cửa sổ trượt 30 × 24 giờ). Nếu nghiệp vụ là "30 ngày lịch theo giờ VN" (như Dashboard), mốc phải là 0h ngày VN, xem SQL-M05 và SQL-S10.

**Lỗi hay gặp:** dùng `>` thay `>=` hoặc ngược lại mà không xác định yêu cầu ở biên; `customer03` được tạo đúng 30 ngày trước lúc reset nên kết quả thay đổi chỉ sau vài giây: hãy hỏi lại PO quy tắc biên trước khi kết luận là bug.

---

## Cấp Mid

### SQL-M01 · Dòng hàng 7 ngày gần nhất và dữ liệu bản chụp

```sql
SELECT o.code, u.email, c.name AS category, i.sku,
       i.product_name                  AS ten_luc_dat,
       p.name                          AS ten_hien_tai,
       i.unit_price                    AS gia_luc_dat,
       COALESCE(p.sale_price, p.price) AS gia_hien_tai,
       (i.product_name <> p.name OR i.unit_price <> COALESCE(p.sale_price, p.price)) AS da_thay_doi
FROM orders o
JOIN users u       ON u.id = o.user_id
JOIN order_items i ON i.order_id = o.id
JOIN products p    ON p.id = i.product_id
JOIN categories c  ON c.id = p.category_id
WHERE o.created_at >= now() - interval '7 days'
ORDER BY o.created_at DESC, i.id;
```

**Vì sao:** `order_items` giữ bản chụp tên, SKU, đơn giá tại thời điểm đặt (REQ-ORD-05, REQ-ADM-02 "đơn cũ vẫn giữ thông tin"). Khi admin đổi giá hoặc đổi tên, đơn cũ **không được** đổi theo; cột `da_thay_doi` giúp phát hiện cả lỗi ngược lại (UI đơn cũ hiển thị giá mới).

**Lỗi hay gặp:** lấy `p.price` để hiển thị giá trong đơn cũ; JOIN `products` bằng `sku` thay vì `product_id` (SKU có thể bị sửa); quên rằng sản phẩm đã xóa mềm vẫn còn dòng trong `products` nên JOIN không mất dòng.

### SQL-M02 · Sản phẩm chưa từng bán được

```sql
SELECT p.sku, p.name, p.status, p.stock
FROM products p
WHERE NOT EXISTS (SELECT 1 FROM order_items i WHERE i.product_id = p.id)
ORDER BY p.sku;
```

```sql
SELECT p.sku, p.name
FROM products p
LEFT JOIN order_items i ON i.product_id = p.id
WHERE i.id IS NULL
ORDER BY p.sku;
```

Bẫy `NOT IN` với NULL:

```sql
SELECT
  (SELECT count(*) FROM users u
    WHERE u.id NOT IN (SELECT changed_by FROM order_status_history))   AS dung_not_in,
  (SELECT count(*) FROM users u
    WHERE NOT EXISTS (SELECT 1 FROM order_status_history h
                      WHERE h.changed_by = u.id))                       AS dung_not_exists,
  (SELECT count(*) FROM order_status_history WHERE changed_by IS NULL) AS so_dong_changed_by_null;
```

**Vì sao:** `NOT EXISTS` dừng ngay khi tìm thấy một dòng và xử lý NULL đúng. `x NOT IN (danh sách có NULL)` tương đương `x <> a AND x <> NULL …`, mà `x <> NULL` là NULL, nên cả biểu thức không bao giờ TRUE: câu `NOT IN` ra 0 dù thực tế có nhiều user chưa đổi trạng thái đơn nào. `LG-001` nằm trong kết quả vì dòng đơn `LEG0002` của nó đã bị xóa (dữ liệu lỗi, xem SQL-S07).

**Lỗi hay gặp:** dùng `NOT IN` với cột cho phép NULL; dùng `LEFT JOIN` rồi `count(*)` thay vì kiểm tra `IS NULL`.

### SQL-M03 · Sản phẩm khách được phép đánh giá

```sql
SELECT p.sku, p.name
FROM products p
JOIN users u ON u.email = 'customer01@shopqa.test'
WHERE EXISTS (
        SELECT 1
        FROM orders o
        JOIN order_items i ON i.order_id = o.id
        WHERE o.user_id = u.id
          AND o.status = 'DELIVERED'
          AND i.product_id = p.id)
  AND NOT EXISTS (
        SELECT 1 FROM reviews r
        WHERE r.user_id = u.id AND r.product_id = p.id)
ORDER BY p.sku;
```

**Vì sao:** `EXISTS` biểu đạt đúng câu nghiệp vụ "có ít nhất một đơn đã giao chứa sản phẩm" mà không sinh dòng trùng khi khách mua sản phẩm đó nhiều lần (JOIN thẳng sẽ cần `DISTINCT`). Đây cũng chính là điều kiện API kiểm tra (REQ-REV-01) cộng với ràng buộc `UNIQUE (product_id, user_id)` của `reviews` (REQ-REV-02).

**Lỗi hay gặp:** tính cả đơn `SHIPPING`/`CONFIRMED`; quên rằng API còn yêu cầu sản phẩm đang hiển thị (sản phẩm ngừng bán/xóa trả 404 dù khách đã mua): đó là ca test đáng hỏi PO.

### SQL-M04 · Phân nhóm đơn theo giá trị và phương thức thanh toán

```sql
SELECT CASE
         WHEN total < 500000    THEN '1. Dưới 500k'
         WHEN total < 2000000   THEN '2. 500k – dưới 2tr'
         WHEN total <= 20000000 THEN '3. 2tr – 20tr'
         ELSE                        '4. Trên 20tr'
       END AS nhom_gia_tri,
       count(*) FILTER (WHERE payment_method = 'COD')  AS cod,
       count(*) FILTER (WHERE payment_method = 'CARD') AS card,
       count(*)                                        AS tong
FROM orders
GROUP BY 1
ORDER BY 1;
```

**Vì sao:** `CASE` xét từ trên xuống nên mỗi nhánh chỉ cần cận trên. Đặt số thứ tự đầu nhãn để `ORDER BY` theo đúng thứ tự nhóm. `FILTER` (hoặc `SUM(CASE …)`) xoay giá trị `payment_method` thành cột. Ranh giới 20.000.000 thuộc nhóm 3 vì COD cho phép **≤** 20.000.000 (REQ-ORD-04): ca biên `LT-003` đúng 20.000.000.

**Lỗi hay gặp:** điều kiện chồng lấn hoặc hở ở biên (`< 20000000` rồi `> 20000000` làm mất đơn đúng 20.000.000); `ORDER BY nhom_gia_tri` khi nhãn không có số thứ tự sẽ sắp theo chữ cái.

### SQL-M05 · "Đơn hôm nay": giờ Việt Nam hay UTC?

```sql
SELECT
  count(*) FILTER (WHERE (created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
                         = (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date) AS hom_nay_vn,
  count(*) FILTER (WHERE (created_at AT TIME ZONE 'UTC')::date
                         = (now() AT TIME ZONE 'UTC')::date)              AS hom_nay_utc,
  count(*) FILTER (WHERE created_at::date = current_date)                 AS hom_nay_theo_phien,
  current_setting('TimeZone')                                             AS timezone_cua_phien
FROM orders;
```

```sql
-- Đơn có "ngày" khác nhau tùy múi giờ: luôn là đơn đặt từ 00:00 đến 06:59 giờ VN
SELECT code,
       created_at AT TIME ZONE 'UTC'                                  AS created_at_utc,
       to_char(created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'HH24:MI') AS gio_vn,
       (created_at AT TIME ZONE 'UTC')::date                          AS ngay_utc,
       (created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date             AS ngay_vn
FROM orders
WHERE (created_at AT TIME ZONE 'UTC')::date <> (created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
ORDER BY created_at DESC
LIMIT 20;
```

```sql
-- "Hôm nay theo giờ VN" dạng khoảng [00:00 VN, 00:00 VN ngày mai) – dùng được index trên created_at
WITH bien AS (
  SELECT date_trunc('day', now() AT TIME ZONE 'Asia/Ho_Chi_Minh') AS dau_ngay_vn   -- timestamp không múi giờ
)
SELECT o.code, o.status, o.total,
       to_char(o.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'DD/MM/YYYY HH24:MI') AS gio_vn
FROM orders o, bien b
WHERE o.created_at >= (b.dau_ngay_vn AT TIME ZONE 'Asia/Ho_Chi_Minh')
  AND o.created_at <  ((b.dau_ngay_vn + interval '1 day') AT TIME ZONE 'Asia/Ho_Chi_Minh')
ORDER BY o.created_at;
```

```sql
-- Cách khác: đặt múi giờ cho phiên, mọi phép ::date / current_date tính theo giờ VN
SET TIME ZONE 'Asia/Ho_Chi_Minh';
SELECT now()        AS gio_hien_tai,
       current_date AS hom_nay,
       count(*) FILTER (WHERE created_at::date = current_date) AS don_hom_nay
FROM orders;
```

**Vì sao:** Việt Nam là UTC+7. Đơn đặt lúc 06:30 sáng 19/12 giờ VN được lưu là 23:30 ngày **18/12** UTC. Nếu báo cáo/bộ lọc/mã đơn dùng ngày UTC (hoặc múi giờ mặc định của server DB là UTC), mọi đơn từ 0h đến 7h sáng bị tính vào hôm trước: đó là lỗi kinh điển "doanh thu buổi sáng biến mất", "lọc ngày 19 không thấy đơn 6h sáng ngày 19". Ghi nhớ hai chiều của `AT TIME ZONE`:
- `timestamptz AT TIME ZONE 'Asia/Ho_Chi_Minh'` → `timestamp` (giờ đồng hồ treo tường ở VN).
- `timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh'` → `timestamptz` (hiểu giờ đó là giờ VN, đổi ra thời điểm tuyệt đối). Câu 3 dùng chiều này để đổi 00:00 VN thành 17:00 UTC hôm trước.

Câu 3 so sánh trực tiếp cột `created_at` với hai hằng số nên dùng được index `ix_orders_created`; câu 1 bọc cột trong biểu thức nên luôn quét toàn bảng.

**Lỗi hay gặp:** `created_at::date` phụ thuộc `TimeZone` của phiên (Adminer, DBeaver, CI có thể khác nhau → test lúc pass lúc fail); `BETWEEN '2026-12-19' AND '2026-12-19'` chỉ lấy đúng thời điểm 00:00; test chỉ chạy giờ hành chính nên không bao giờ thấy lỗi (hãy cố ý tạo dữ liệu lúc 0h–7h, xem SQL-L01 phần dịch thời gian).

### SQL-M06 · Mã đơn có đúng ngày Việt Nam không?

```sql
-- (1) Sai định dạng SQ + 11 chữ số
SELECT code, created_at
FROM orders
WHERE code !~ '^SQ[0-9]{11}$'
ORDER BY code;
```

```sql
-- (2) Phần yyMMdd khác ngày tạo theo giờ VN
SELECT code,
       substring(code FROM 3 FOR 6)                                  AS ngay_trong_ma,
       to_char(created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYMMDD') AS ngay_vn
FROM orders
WHERE code ~ '^SQ[0-9]{11}$'
  AND substring(code FROM 3 FOR 6) <> to_char(created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYMMDD');
```

```sql
-- (3) Nếu sinh mã theo ngày UTC thì bao nhiêu mã sẽ "sai"?
SELECT count(*) AS so_don_se_sai_neu_dung_utc
FROM orders
WHERE code ~ '^SQ[0-9]{11}$'
  AND substring(code FROM 3 FOR 6) <> to_char(created_at AT TIME ZONE 'UTC', 'YYMMDD');
```

```sql
-- (4) Phần số tăng dần (5 chữ số cuối) không được trùng
SELECT right(code, 5) AS so_thu_tu, count(*) AS so_lan
FROM orders
WHERE code ~ '^SQ[0-9]{11}$'
GROUP BY 1
HAVING count(*) > 1;
```

**Vì sao:** kiểm tra định dạng bằng regex (`~`, `!~`) chính xác hơn `LIKE 'SQ%'`. Đối chiếu ngày trong mã với `created_at` đổi sang giờ VN; câu (3) cho thấy đúng các đơn 0h–7h sáng sẽ lệch nếu lập trình viên dùng UTC. Bốn đơn `LEG…` là định dạng của hệ thống cũ (REQ-DATA-07), không phải lỗi của luồng đặt hàng hiện tại.

**Lỗi hay gặp:** `to_char(created_at, 'YYMMDD')` dùng múi giờ phiên; `substring(code, 2, 6)` (vị trí bắt đầu từ 1, không phải 0).

### SQL-M07 · Doanh thu theo thành phố giao hàng (JSONB)

```sql
SELECT shipping_address->>'city' AS city,
       count(*)                  AS so_don,
       sum(total)                AS doanh_thu
FROM orders
WHERE status IN ('CONFIRMED', 'SHIPPING', 'DELIVERED')
GROUP BY 1
ORDER BY doanh_thu DESC;
```

```sql
SELECT code,
       shipping_address->>'receiverName' AS receiver,
       shipping_address->>'street'       AS street,
       shipping_address->>'city'         AS city
FROM orders
WHERE shipping_address @> '{"city": "Hà Nội"}'
ORDER BY created_at DESC
LIMIT 20;
```

```sql
-- Mở rộng: đơn có địa chỉ giao khác địa chỉ mặc định HIỆN TẠI của khách (bản chụp không đổi theo sổ địa chỉ)
SELECT o.code, u.email,
       o.shipping_address->>'street' AS dia_chi_luc_dat,
       a.street                      AS dia_chi_mac_dinh_hien_tai
FROM orders o
JOIN users u     ON u.id = o.user_id
JOIN addresses a ON a.user_id = o.user_id AND a.is_default
WHERE o.shipping_address->>'street' IS DISTINCT FROM a.street
ORDER BY o.created_at DESC;
```

**Vì sao:** `->` trả `jsonb`, `->>` trả `text`, dùng `->>` khi so sánh/gom nhóm theo chuỗi. Khóa JSON trong ShopQA viết camelCase (`receiverName`), phân biệt hoa thường. `@>` (chứa) dùng được index GIN nếu sau này cần. Câu mở rộng ra 0 dòng trên dữ liệu seed; ra dòng khi khách đổi địa chỉ mặc định sau khi đặt: đơn cũ phải giữ địa chỉ cũ.

**Lỗi hay gặp:** `shipping_address->'city' = 'Hà Nội'` (so sánh jsonb với text: lỗi kiểu dữ liệu); viết sai tên khóa (`receiver_name`) thì nhận NULL chứ không báo lỗi, rất dễ bỏ sót.

### SQL-M08 · Mức sử dụng mã giảm giá theo khách

```sql
SELECT c.code, c.per_user_limit,
       count(cu.id)                 AS so_luot,
       count(DISTINCT cu.user_id)   AS so_khach,
       COALESCE(sum(o.discount), 0) AS tong_giam
FROM coupons c
LEFT JOIN coupon_usages cu ON cu.coupon_id = c.id
LEFT JOIN orders o         ON o.id = cu.order_id
GROUP BY c.id, c.code, c.per_user_limit
ORDER BY so_luot DESC, c.code;
```

```sql
SELECT c.code, u.email, count(*) AS so_lan, c.per_user_limit,
       (c.per_user_limit IS NOT NULL AND count(*) > c.per_user_limit) AS vuot_gioi_han
FROM coupon_usages cu
JOIN coupons c ON c.id = cu.coupon_id
JOIN users u   ON u.id = cu.user_id
GROUP BY c.code, c.per_user_limit, u.email
HAVING count(*) > 1
ORDER BY so_lan DESC, c.code, u.email;
```

**Vì sao:** `count(DISTINCT user_id)` khác `count(*)` khi một khách dùng nhiều lần. Mã `FREESHIP` có `tong_giam = 0` vì lợi ích nằm ở `shipping_fee` chứ không ở `discount` (REQ-PRC-02, 03). Cột `vuot_gioi_han` phải luôn `false`.

**Lỗi hay gặp:** JOIN `orders` theo `coupon_code` thay vì qua `coupon_usages` (đơn đã hủy vẫn giữ `coupon_code` nhưng đã trả lượt); đếm lượt bằng `coupons.used_count` (chỉ là bộ đếm, có thể lệch, xem SQL-S08).

### SQL-M09 · Dòng thời gian trạng thái của một đơn

```sql
SELECT row_number() OVER (ORDER BY h.created_at, h.id) AS buoc,
       h.from_status, h.to_status,
       to_char(h.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'DD/MM/YYYY HH24:MI') AS thoi_diem_vn,
       COALESCE(a.full_name, 'Hệ thống') AS nguoi_thuc_hien,
       COALESCE(a.role, 'system')        AS vai_tro,
       h.note
FROM users u
JOIN orders o               ON o.user_id = u.id
JOIN order_status_history h ON h.order_id = o.id
LEFT JOIN users a           ON a.id = h.changed_by
WHERE u.email = 'customer01@shopqa.test'
  AND o.status = 'SHIPPING'
ORDER BY h.created_at, h.id;
```

**Vì sao:** `changed_by` NULL nghĩa là hệ thống (webhook thanh toán, job hủy đơn quá hạn), nên phải LEFT JOIN và thay NULL bằng "Hệ thống", đúng như API trả `changedBy.name`. Sắp theo `created_at` rồi `id` để thứ tự ổn định khi hai bước cùng thời điểm.

**Lỗi hay gặp:** INNER JOIN `users a` làm mất bước do hệ thống thực hiện; quên `id` khi sắp xếp.

### SQL-M10 · Kiểm chứng một đơn tạo qua API trong DB

Tạo đơn trước (Postman): đăng nhập → `POST /addresses` (nếu chưa có) → `POST /cart/items` → `POST /cart/coupon {"code":"GIAM50K"}` → `POST /orders {"addressId":…, "paymentMethod":"COD"}`. Lấy `code` trong response và chạy:

```sql
WITH o AS (
  SELECT * FROM orders
  WHERE code = 'SQ26121900251'          -- <== thay bằng mã đơn API vừa trả về
),
i AS (
  SELECT i.*, p.name AS p_name, p.sku AS p_sku, COALESCE(p.sale_price, p.price) AS p_price, p.stock AS p_stock
  FROM order_items i
  JOIN o        ON o.id = i.order_id
  JOIN products p ON p.id = i.product_id
),
h1 AS (
  SELECT h.* FROM order_status_history h JOIN o ON o.id = h.order_id
  ORDER BY h.created_at, h.id
  LIMIT 1
),
chk (stt, hang_muc, mong_doi, thuc_te) AS (
  SELECT 1, 'Đơn tồn tại', '1', (SELECT count(*) FROM o)::text
  UNION ALL
  SELECT 2, 'Trạng thái ban đầu theo phương thức thanh toán (REQ-ORD-07)',
         CASE o.payment_method WHEN 'COD' THEN 'CONFIRMED' ELSE 'PENDING_PAYMENT' END,
         (SELECT to_status FROM h1)
  FROM o
  UNION ALL
  SELECT 3, 'total = subtotal − discount + shipping_fee (REQ-PRC-04)',
         (o.subtotal - o.discount + o.shipping_fee)::text, o.total::text
  FROM o
  UNION ALL
  SELECT 4, 'subtotal = Σ line_total (REQ-PRC-01)',
         (SELECT COALESCE(sum(line_total), 0) FROM i)::text, o.subtotal::text
  FROM o
  UNION ALL
  SELECT 5, 'Dòng đơn chụp đúng tên, SKU, đơn giá; line_total = đơn giá × SL (REQ-ORD-05)',
         (SELECT count(*) FROM i) || ' dòng khớp',
         (SELECT count(*) FROM i
           WHERE product_name = p_name AND sku = p_sku AND unit_price = p_price
             AND line_total = unit_price * quantity) || ' dòng khớp'
  FROM o
  UNION ALL
  SELECT 6, 'Mỗi dòng có movement ORDER = −quantity (REQ-ORD-05)',
         (SELECT count(*) FROM i)::text,
         (SELECT count(*) FROM i
           WHERE (SELECT sum(m.change) FROM inventory_movements m
                  WHERE m.ref_order_id = i.order_id AND m.product_id = i.product_id
                    AND m.reason = 'ORDER') = -i.quantity)::text
  FROM o
  UNION ALL
  SELECT 7, 'Tồn kho = Σ movement của sản phẩm trong đơn (REQ-DATA-02)',
         (SELECT count(*) FROM i)::text,
         (SELECT count(*) FROM i
           WHERE p_stock = (SELECT sum(change) FROM inventory_movements m
                            WHERE m.product_id = i.product_id))::text
  FROM o
  UNION ALL
  SELECT 8, 'Ghi đúng 1 lượt dùng mã, đúng user (REQ-CPN-05)',
         CASE WHEN o.coupon_code IS NULL THEN '0' ELSE '1' END,
         (SELECT count(*) FROM coupon_usages cu JOIN coupons c ON c.id = cu.coupon_id
           WHERE cu.order_id = o.id AND cu.user_id = o.user_id AND c.code = o.coupon_code)::text
  FROM o
  UNION ALL
  SELECT 9, 'coupons.used_count = số dòng coupon_usages (REQ-DATA-03)',
         CASE WHEN o.coupon_code IS NULL THEN 'không dùng mã'
              ELSE (SELECT count(*) FROM coupon_usages cu JOIN coupons c ON c.id = cu.coupon_id
                     WHERE c.code = o.coupon_code)::text END,
         CASE WHEN o.coupon_code IS NULL THEN 'không dùng mã'
              ELSE (SELECT used_count FROM coupons c WHERE c.code = o.coupon_code)::text END
  FROM o
  UNION ALL
  SELECT 10, 'Lịch sử: dòng đầu NULL → trạng thái ban đầu, do chính khách (REQ-ORD-10)',
         'NULL → ' || CASE o.payment_method WHEN 'COD' THEN 'CONFIRMED' ELSE 'PENDING_PAYMENT' END
           || ' bởi user ' || o.user_id,
         (SELECT COALESCE(from_status, 'NULL') || ' → ' || to_status || ' bởi user ' || COALESCE(changed_by::text, 'NULL')
            FROM h1)
  FROM o
  UNION ALL
  SELECT 11, 'Địa chỉ giao là bản chụp 1 địa chỉ của khách (REQ-ORD-05)', 'có',
         CASE WHEN EXISTS (
                SELECT 1 FROM addresses a
                WHERE a.user_id = o.user_id
                  AND o.shipping_address = jsonb_build_object(
                        'receiverName', a.receiver_name, 'phone', a.phone, 'street', a.street,
                        'ward', a.ward, 'district', a.district, 'city', a.city))
              THEN 'có' ELSE 'không' END
  FROM o
  UNION ALL
  SELECT 12, 'Giỏ hàng đã được làm trống và bỏ mã (REQ-ORD-05)', '0 dòng, mã NULL',
         (SELECT count(*) FROM carts c JOIN cart_items ci ON ci.cart_id = c.id WHERE c.user_id = o.user_id)
           || ' dòng, mã ' || COALESCE((SELECT coupon_code FROM carts WHERE user_id = o.user_id), 'NULL')
  FROM o
  UNION ALL
  SELECT 13, 'Có thông báo ORDER_PLACED cho khách (REQ-NTF-01)', '1',
         (SELECT count(*) FROM notifications n
           WHERE n.user_id = o.user_id AND n.type = 'ORDER_PLACED' AND n.data->>'orderCode' = o.code)::text
  FROM o
)
SELECT stt, hang_muc, mong_doi, thuc_te,
       CASE WHEN mong_doi IS NOT DISTINCT FROM thuc_te THEN 'PASS' ELSE 'FAIL' END AS ket_qua
FROM chk
ORDER BY stt;
```

**Vì sao:** REQ-ORD-05 yêu cầu một chuỗi thay đổi trên nhiều bảng trong **một** transaction. Kiểm tra API chỉ qua response (HTTP 201) là chưa đủ: response có thể đẹp trong khi tồn kho không bị trừ hoặc lượt mã không được ghi. Viết thành checklist "mong đợi / thực tế / PASS-FAIL" giúp dùng lại cho automation (API test gọi SQL này sau mỗi lần đặt hàng và assert không có `FAIL`). Một số hạng mục chỉ đúng **ngay sau khi đặt** (đơn giá = giá hiện tại, giỏ trống): chạy ngay sau request.

**Lỗi hay gặp:**
- Chỉ kiểm tra bảng `orders`; quên `inventory_movements`, `coupon_usages`, `carts`.
- So sánh tồn kho "trước − sau" bằng số tuyệt đối khi có người khác cùng mua: nên so sánh với movement của **chính đơn đó**.
- Bảng `idempotency_keys` không đọc được bằng `qa_readonly`: kiểm tra phần này ở SQL-S13 bằng user `shopqa`.

### SQL-M11 · Điểm đánh giá trung bình có khớp không?

```sql
SELECT p.sku, p.rating_avg, round(avg(r.rating), 1) AS tinh_lai_avg,
       p.rating_count, count(r.id) AS tinh_lai_count
FROM products p
JOIN reviews r ON r.product_id = p.id
GROUP BY p.id, p.sku, p.rating_avg, p.rating_count
ORDER BY p.sku;
```

```sql
SELECT p.sku, p.rating_avg, s.tinh_lai_avg, p.rating_count, s.tinh_lai_count
FROM products p
LEFT JOIN (SELECT product_id,
                  round(avg(rating), 1) AS tinh_lai_avg,
                  count(*)              AS tinh_lai_count
           FROM reviews
           GROUP BY product_id) s ON s.product_id = p.id
WHERE p.rating_avg   <> COALESCE(s.tinh_lai_avg, 0)
   OR p.rating_count <> COALESCE(s.tinh_lai_count, 0);
```

**Vì sao:** `rating_avg`, `rating_count` là dữ liệu dẫn xuất (denormalized) lưu sẵn để trang sản phẩm đọc nhanh; mọi dữ liệu dẫn xuất đều cần câu đối soát với nguồn. Câu thứ hai dùng LEFT JOIN để bắt cả trường hợp sản phẩm có `rating_count > 0` nhưng không còn đánh giá nào (ví dụ đánh giá bị xóa tay).

**Lỗi hay gặp:** `avg(rating)::int` (cắt mất phần lẻ); so sánh với giá trị làm tròn ở tầng ứng dụng bằng số thực: `round` của PostgreSQL trên `numeric` làm tròn nửa lên (4,35 → 4,4) trong khi `Math.round(4.35 * 10) / 10` của JavaScript ra 4,3 do sai số dấu phẩy động. Đó là ca test biên đáng có: tạo 20 đánh giá có tổng 87 sao.

### SQL-M12 · Tính lại giảm giá và phí vận chuyển

```sql
WITH tinh AS (
  SELECT o.code, o.coupon_code, o.subtotal, o.discount, o.shipping_fee, c.type,
         CASE c.type
           WHEN 'PERCENT' THEN LEAST(floor(o.subtotal::numeric * c.value / 100)::int,
                                     COALESCE(c.max_discount, o.subtotal))
           WHEN 'FIXED'   THEN LEAST(c.value, o.subtotal)
           ELSE 0
         END AS discount_tinh_lai
  FROM orders o
  LEFT JOIN coupons c ON c.code = o.coupon_code
)
SELECT code, coupon_code, subtotal,
       discount, discount_tinh_lai,
       shipping_fee,
       CASE WHEN type = 'FREESHIP' OR subtotal - discount_tinh_lai >= 500000 THEN 0 ELSE 30000 END AS ship_tinh_lai
FROM tinh
WHERE discount <> discount_tinh_lai
   OR shipping_fee <> CASE WHEN type = 'FREESHIP' OR subtotal - discount_tinh_lai >= 500000 THEN 0 ELSE 30000 END;
```

**Vì sao:** tái hiện công thức của REQ-PRC-02/03 độc lập với code ứng dụng (test oracle). Ép `o.subtotal::numeric` **trước** phép nhân: vừa tránh chia số nguyên, vừa tránh **tràn số** `integer`. Viết `o.subtotal * c.value / 100.0` vẫn lỗi `22003 integer out of range` trên dữ liệu ShopQA, vì phép nhân `integer × integer` chạy trước phép chia (đơn 50.000.000 dùng mã 50% → 2,5 tỷ > 2.147.483.647). Ngưỡng miễn phí vận chuyển tính trên `subtotal − discount` (bug B10 tính trên subtotal chưa trừ giảm giá sẽ bị câu này bắt).

**Lỗi hay gặp:** dùng `round` thay `floor` (bug B25); quên trần `max_discount` (bug B09); JOIN mã giảm giá theo `coupon_code` không phân biệt hoa thường (app lưu mã in hoa nên JOIN trực tiếp được). Lưu ý: nếu admin sửa giá trị mã sau khi đơn đã đặt, đơn cũ sẽ "lệch" mà không phải lỗi: đó là lý do đơn lưu sẵn `discount`.

### SQL-M13 · Kiểm tra giỏ hàng của khách

```sql
SELECT p.sku, p.name, ci.quantity,
       COALESCE(p.sale_price, p.price)               AS don_gia_hien_tai,
       COALESCE(p.sale_price, p.price) * ci.quantity AS thanh_tien,
       p.stock,
       CASE
         WHEN p.status <> 'active' OR p.deleted_at IS NOT NULL THEN 'Ngừng kinh doanh'
         WHEN p.stock < ci.quantity                            THEN 'Không đủ hàng'
         ELSE 'OK'
       END AS trang_thai_dong
FROM users u
JOIN carts c       ON c.user_id = u.id
JOIN cart_items ci ON ci.cart_id = c.id
JOIN products p    ON p.id = ci.product_id
WHERE u.email = 'customer01@shopqa.test'
ORDER BY ci.added_at, p.sku;
```

```sql
SELECT count(*)                                           AS so_dong,
       sum(ci.quantity)                                   AS so_tren_icon_gio,
       sum(COALESCE(p.sale_price, p.price) * ci.quantity) AS tam_tinh,
       bool_and(p.status = 'active' AND p.deleted_at IS NULL AND p.stock >= ci.quantity) AS duoc_thanh_toan
FROM users u
JOIN carts c       ON c.user_id = u.id
JOIN cart_items ci ON ci.cart_id = c.id
JOIN products p    ON p.id = ci.product_id
WHERE u.email = 'customer01@shopqa.test';
```

**Vì sao:** giỏ hàng không lưu giá; luôn tính theo giá bán hiện tại (REQ-CART-07). Số trên biểu tượng giỏ là **tổng số lượng** (3), không phải số dòng (2) (REQ-CART-06). `bool_and` trả `true` chỉ khi mọi dòng hợp lệ, tương ứng nút "Thanh toán" được bật.

**Lỗi hay gặp:** lấy `count(*)` cho số trên icon; tính thành tiền bằng `price` thay vì giá bán; quên kiểm tra `deleted_at`.

### SQL-M14 · Khách chưa từng đặt hàng

```sql
SELECT u.email
FROM users u
WHERE u.role = 'customer'
  AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.user_id = u.id)
ORDER BY u.email;
```

```sql
SELECT u.email
FROM users u
LEFT JOIN orders o ON o.user_id = u.id
WHERE u.role = 'customer'
  AND o.id IS NULL
ORDER BY u.email;
```

```sql
SELECT email FROM users WHERE role = 'customer'
EXCEPT
SELECT u.email FROM users u JOIN orders o ON o.user_id = u.id
ORDER BY email;
```

**Vì sao:** ba cách cùng kết quả vì `email` duy nhất. `EXCEPT` so sánh **cả dòng** và tự loại trùng; nếu chọn thêm cột có thể khác nhau giữa hai vế (ví dụ `full_name` đã đổi) thì kết quả sai. `NOT EXISTS` thường là lựa chọn rõ ý và hiệu quả nhất.

**Lỗi hay gặp:** `EXCEPT ALL` / `UNION` nhầm nghĩa; quên `role = 'customer'` (admin, staff không đặt hàng).

---

## Cấp Senior

### SQL-S01 · Giá trị khách hàng bằng CTE

```sql
WITH revenue_orders AS (            -- bước 1: chỉ đơn tính doanh thu (REQ-ADM-10)
  SELECT user_id, total, created_at
  FROM orders
  WHERE status IN ('CONFIRMED', 'SHIPPING', 'DELIVERED')
),
per_customer AS (                   -- bước 2: gom theo khách
  SELECT user_id,
         count(*)        AS so_don,
         sum(total)      AS tong_chi_tieu,
         min(created_at) AS don_dau_tien,
         max(created_at) AS don_gan_nhat
  FROM revenue_orders
  GROUP BY user_id
)
SELECT u.email, pc.so_don, pc.tong_chi_tieu,
       pc.tong_chi_tieu / pc.so_don AS aov,          -- bigint / bigint = chia nguyên = làm tròn xuống
       to_char(pc.don_dau_tien AT TIME ZONE 'Asia/Ho_Chi_Minh', 'DD/MM/YYYY') AS don_dau_tien,
       to_char(pc.don_gan_nhat AT TIME ZONE 'Asia/Ho_Chi_Minh', 'DD/MM/YYYY') AS don_gan_nhat,
       (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
         - (pc.don_gan_nhat AT TIME ZONE 'Asia/Ho_Chi_Minh')::date          AS so_ngay_tu_don_cuoi
FROM per_customer pc
JOIN users u ON u.id = pc.user_id
ORDER BY pc.tong_chi_tieu DESC, u.email
LIMIT 10;
```

**Vì sao:** mỗi CTE là một bước có tên, đọc từ trên xuống như một pipeline, dễ kiểm tra từng bước (chạy riêng `SELECT * FROM revenue_orders`). Ở đây phép chia nguyên được dùng **có chủ đích** vì REQ-ADM-10 yêu cầu làm tròn xuống. Hiệu số hai giá trị `date` là số ngày nguyên.

**Lỗi hay gặp:** tính AOV bằng `avg(total)` rồi `round` (làm tròn lên khi phần lẻ ≥ 0,5); chia cho số đơn tất cả trạng thái thay vì số đơn tính doanh thu; tính "số ngày" bằng `now() - max(created_at)` rồi lấy `.days` theo UTC.

### SQL-S02 · Cây danh mục bằng CTE đệ quy

```sql
WITH RECURSIVE tree AS (
  SELECT id, name, parent_id, 1 AS depth, name::text AS path, ARRAY[sort_order, id] AS sort_key
  FROM categories
  WHERE parent_id IS NULL
  UNION ALL
  SELECT c.id, c.name, c.parent_id, t.depth + 1, t.path || ' > ' || c.name, t.sort_key || ARRAY[c.sort_order, c.id]
  FROM categories c
  JOIN tree t ON c.parent_id = t.id
) CYCLE id SET is_cycle USING visited,          -- chống vòng lặp vô hạn nếu dữ liệu parent_id bị vòng
closure AS (                                     -- mọi cặp (tổ tiên, hậu duệ), kể cả chính nó
  SELECT id AS ancestor_id, id AS descendant_id FROM categories
  UNION ALL
  SELECT cl.ancestor_id, c.id
  FROM closure cl
  JOIN categories c ON c.parent_id = cl.descendant_id
)
SELECT repeat('    ', t.depth - 1) || t.path AS path,
       t.depth,
       count(p.id) FILTER (WHERE p.status = 'active' AND p.deleted_at IS NULL) AS san_pham_hien_thi
FROM tree t
JOIN closure cl      ON cl.ancestor_id = t.id
LEFT JOIN products p ON p.category_id = cl.descendant_id
WHERE NOT t.is_cycle
GROUP BY t.id, t.path, t.depth, t.sort_key
ORDER BY t.sort_key;
```

**Vì sao:** CTE đệ quy gồm phần neo (danh mục gốc) và phần đệ quy (nối con vào cha) lặp tới khi không còn dòng mới. Bảng "closure" (tổ tiên, hậu duệ) giúp đếm sản phẩm của cả cây con với số cấp bất kỳ; cách `COALESCE(parent_id, id)` chỉ đúng khi có đúng 2 cấp. `sort_key` dạng mảng giữ cha ngay trên con. Mệnh đề `CYCLE` (PostgreSQL 14+) chặn vòng lặp khi dữ liệu lỗi (A là cha B, B là cha A).

**Lỗi hay gặp:** quên điều kiện dừng/không chống vòng lặp (truy vấn chạy mãi); dùng `UNION` thay `UNION ALL` làm chậm; `ORDER BY path` theo chữ cái làm cha con lẫn lộn.

### SQL-S03 · Top 3 sản phẩm bán chạy mỗi nhóm hàng (ROW_NUMBER, RANK)

```sql
WITH sold AS (
  SELECT COALESCE(parent.name, c.name) AS nhom, p.sku, p.name, sum(i.quantity) AS so_luong
  FROM order_items i
  JOIN orders o     ON o.id = i.order_id AND o.status <> 'CANCELLED'
  JOIN products p   ON p.id = i.product_id
  JOIN categories c ON c.id = p.category_id
  LEFT JOIN categories parent ON parent.id = c.parent_id
  GROUP BY 1, p.sku, p.name
),
ranked AS (
  SELECT *,
         row_number() OVER (PARTITION BY nhom ORDER BY so_luong DESC, sku) AS rn,
         rank()       OVER (PARTITION BY nhom ORDER BY so_luong DESC)      AS rnk,
         dense_rank() OVER (PARTITION BY nhom ORDER BY so_luong DESC)      AS dense_rnk
  FROM sold
)
SELECT nhom, sku, name, so_luong, rn, rnk, dense_rnk
FROM ranked
WHERE rn <= 3
ORDER BY nhom, rn;
```

**Vì sao:** window function tính trên "cửa sổ" dòng mà không gộp dòng như `GROUP BY`. Khi hai sản phẩm bằng số lượng: `row_number` vẫn đánh 1, 2 (cần tiêu chí phụ `sku` để ổn định); `rank` cho cùng hạng và **nhảy cóc** (1, 1, 3); `dense_rank` không nhảy (1, 1, 2). Muốn "top 3 kể cả đồng hạng" thì lọc `rnk <= 3`. Không lọc được window function trong `WHERE` của cùng câu, nên phải bọc CTE/subquery.

**Lỗi hay gặp:** `WHERE row_number() OVER (…) <= 3` (lỗi cú pháp); `row_number` không có tiêu chí phụ khiến kết quả đổi giữa các lần chạy (test flaky); tính cả đơn hủy (khác Dashboard).

### SQL-S04 · Doanh thu theo ngày, lũy kế và trung bình trượt

```sql
WITH ngay AS (
  SELECT d::date AS ngay
  FROM generate_series((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - 29,
                       (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date,
                       interval '1 day') AS d
)
SELECT n.ngay,
       COALESCE(v.orders, 0)  AS so_don,
       COALESCE(v.revenue, 0) AS doanh_thu,
       sum(COALESCE(v.revenue, 0)) OVER (ORDER BY n.ngay) AS luy_ke,
       round(avg(COALESCE(v.revenue, 0)) OVER (ORDER BY n.ngay ROWS BETWEEN 6 PRECEDING AND CURRENT ROW)) AS tb_7_ngay
FROM ngay n
LEFT JOIN v_daily_revenue v ON v.day_vn = n.ngay
ORDER BY n.ngay;
```

```sql
-- Đối chiếu view với dữ liệu gốc: 0 dòng là khớp
SELECT day_vn, v.revenue AS tu_view, x.revenue AS tu_orders
FROM v_daily_revenue v
FULL JOIN (SELECT (created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS day_vn, sum(total) AS revenue
           FROM orders
           WHERE status IN ('CONFIRMED', 'SHIPPING', 'DELIVERED')
           GROUP BY 1) x USING (day_vn)
WHERE v.revenue IS DISTINCT FROM x.revenue;
```

**Vì sao:** `generate_series` tạo đủ 30 ngày để ngày không có đơn vẫn hiện 0 (biểu đồ Dashboard không được "mất" ngày). `SUM() OVER (ORDER BY ngay)` mặc định cộng từ đầu tới dòng hiện tại (lũy kế). Trung bình trượt dùng khung `ROWS BETWEEN 6 PRECEDING AND CURRENT ROW` (7 dòng); 6 ngày đầu có ít hơn 7 dòng để chia.

**Lỗi hay gặp:** INNER JOIN với view làm mất ngày trống; trung bình trượt dùng `RANGE` với dữ liệu có ngày bị thiếu; quên `COALESCE` nên lũy kế thành NULL ở ngày trống.

### SQL-S05 · Thời gian xử lý đơn (LAG, percentile)

```sql
WITH steps AS (
  SELECT h.order_id, h.from_status, h.to_status, h.created_at,
         lag(h.created_at) OVER (PARTITION BY h.order_id ORDER BY h.created_at, h.id) AS prev_at
  FROM order_status_history h
)
SELECT from_status || ' → ' || to_status AS buoc_chuyen,
       count(*) AS so_lan,
       round(avg(extract(epoch FROM created_at - prev_at)) / 3600, 2) AS tb_gio,
       round((percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM created_at - prev_at)) / 3600)::numeric, 2) AS trung_vi_gio,
       round((percentile_cont(0.9) WITHIN GROUP (ORDER BY extract(epoch FROM created_at - prev_at)) / 3600)::numeric, 2) AS p90_gio
FROM steps
WHERE prev_at IS NOT NULL
GROUP BY from_status, to_status
ORDER BY so_lan DESC;
```

```sql
SELECT count(*) AS so_don_da_giao,
       round(avg(extract(epoch FROM delivered_at - created_at)) / 86400, 2) AS tb_ngay,
       round((percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM delivered_at - created_at)) / 86400)::numeric, 2) AS trung_vi_ngay,
       round((percentile_cont(0.9) WITHIN GROUP (ORDER BY extract(epoch FROM delivered_at - created_at)) / 86400)::numeric, 2) AS p90_ngay
FROM orders
WHERE status = 'DELIVERED';
```

**Vì sao:** `LAG` lấy giá trị của dòng **trước** trong cùng đơn, nên mỗi bước chuyển có thời lượng riêng mà không cần tự JOIN bảng với chính nó. Trung vị và P90 phản ánh trải nghiệm thật tốt hơn trung bình (trung bình bị kéo bởi vài đơn bất thường). `extract(epoch FROM interval)` đổi khoảng thời gian ra giây.

**Lỗi hay gặp:** quên `PARTITION BY order_id` (LAG lấy nhầm dòng của đơn khác); trừ hai `timestamptz` rồi so sánh với số (phải đổi interval ra giây); `percentile_disc` và `percentile_cont` khác nhau (rời rạc/nội suy).

### SQL-S06 · REQ-DATA-01: tổng tiền đơn hàng

```sql
WITH items AS (
  SELECT order_id,
         count(*)        AS so_dong,
         sum(line_total) AS tong_dong,
         count(*) FILTER (WHERE line_total <> unit_price * quantity) AS dong_sai
  FROM order_items
  GROUP BY order_id
)
SELECT o.code, o.subtotal, o.discount, o.shipping_fee, o.total,
       COALESCE(i.tong_dong, 0) AS tong_line_total,
       COALESCE(i.so_dong, 0)   AS so_dong,
       concat_ws('; ',
         CASE WHEN o.total <> o.subtotal - o.discount + o.shipping_fee
              THEN format('total lệch %s', o.total - (o.subtotal - o.discount + o.shipping_fee)) END,
         CASE WHEN i.order_id IS NULL THEN 'không có dòng sản phẩm' END,
         CASE WHEN o.subtotal <> COALESCE(i.tong_dong, 0)
              THEN format('subtotal lệch %s so với Σ line_total', o.subtotal - COALESCE(i.tong_dong, 0)) END,
         CASE WHEN i.dong_sai > 0 THEN format('%s dòng có line_total ≠ unit_price × quantity', i.dong_sai) END
       ) AS vi_pham
FROM orders o
LEFT JOIN items i ON i.order_id = o.id
WHERE o.total <> o.subtotal - o.discount + o.shipping_fee
   OR o.subtotal <> COALESCE(i.tong_dong, 0)
   OR COALESCE(i.dong_sai, 0) > 0
ORDER BY o.code;
```

**Vì sao:** gom `order_items` trước trong CTE rồi mới JOIN để không nhân bản dòng đơn (JOIN thẳng rồi `sum` cũng được, nhưng dễ sai khi thêm bảng thứ ba). LEFT JOIN + `COALESCE(…, 0)` bắt được đơn không có dòng nào (`LEG0002`): INNER JOIN sẽ bỏ sót đúng loại lỗi nghiêm trọng nhất. `concat_ws` bỏ qua NULL nên chỉ in các vi phạm có thật.

**Kết quả trên dữ liệu seed:** `LEG0001` total lệch 10000; `LEG0002` không có dòng sản phẩm, subtotal lệch 59000; `LEG0003` subtotal lệch 1000 và 1 dòng sai.

**Lỗi hay gặp:** INNER JOIN; so sánh `sum(line_total)` (bigint/NULL) với NULL; JOIN `order_items` hai lần (một để sum, một để kiểm tra dòng) làm số bị nhân đôi.

### SQL-S07 · REQ-DATA-02: tồn kho và lịch sử kho

```sql
-- (a) stock ≠ Σ movement
SELECT p.sku, p.stock, COALESCE(m.tong, 0) AS tong_movement, p.stock - COALESCE(m.tong, 0) AS lech
FROM products p
LEFT JOIN (SELECT product_id, sum(change) AS tong FROM inventory_movements GROUP BY product_id) m
       ON m.product_id = p.id
WHERE p.stock <> COALESCE(m.tong, 0);
```

```sql
-- (b) movement ORDER không khớp dòng đơn (hai chiều)
WITH i AS (SELECT order_id, product_id, sum(quantity) AS qty FROM order_items GROUP BY 1, 2),
     m AS (SELECT ref_order_id AS order_id, product_id, sum(change) AS moved
           FROM inventory_movements WHERE reason = 'ORDER' GROUP BY 1, 2)
SELECT o.code, p.sku, i.qty AS so_luong_trong_don, m.moved AS movement_order
FROM i
FULL JOIN m ON m.order_id = i.order_id AND m.product_id = i.product_id
LEFT JOIN orders o   ON o.id = COALESCE(i.order_id, m.order_id)
LEFT JOIN products p ON p.id = COALESCE(i.product_id, m.product_id)
WHERE i.qty IS NULL OR m.moved IS NULL OR m.moved <> -i.qty;
```

```sql
-- (c) tồn kho lũy kế theo thời gian: có lúc nào âm không?
WITH running AS (
  SELECT m.product_id, m.created_at, m.reason, m.change,
         sum(m.change) OVER (PARTITION BY m.product_id ORDER BY m.created_at, m.id) AS ton_luy_ke
  FROM inventory_movements m
)
SELECT p.sku, r.created_at, r.reason, r.change, r.ton_luy_ke
FROM running r
JOIN products p ON p.id = r.product_id
WHERE r.ton_luy_ke < 0
ORDER BY p.sku, r.created_at;
```

```sql
-- Điều tra LG-001: dòng thời gian kho
SELECT m.created_at, m.reason, m.change, o.code AS don, m.note,
       sum(m.change) OVER (ORDER BY m.created_at, m.id) AS ton_luy_ke
FROM inventory_movements m
JOIN products p    ON p.id = m.product_id
LEFT JOIN orders o ON o.id = m.ref_order_id
WHERE p.sku = 'LG-001'
ORDER BY m.created_at, m.id;
```

**Vì sao:** (a) là bất biến chính của REQ-DATA-02. (b) dùng `FULL JOIN` vì lỗi có thể nằm ở **cả hai phía**: có dòng đơn mà thiếu movement (quên trừ kho) hoặc có movement mà không có dòng đơn (`LEG0002`: dòng đơn bị xóa nhưng kho vẫn trừ). (c) dùng window function để "tua lại" tồn kho theo thời gian: ngay cả khi tồn kho cuối đúng, tồn kho từng âm là dấu hiệu bán vượt (race condition). Lịch sử `LG-001`: INITIAL 9, ORDER −1 → tổng 8, trong khi `stock = 5` (nhập ban đầu bị ghi dư 3).

**Lỗi hay gặp:** chỉ kiểm tra (a); `ORDER BY created_at` không kèm `id` khi nhiều movement cùng thời điểm (khung mặc định `RANGE` cộng gộp các dòng trùng thời điểm, lũy kế "nhảy"); so sánh với `ref_order_id` bằng JOIN thường nên bỏ sót movement có `ref_order_id` trỏ tới đơn không tồn tại (xem SQL-L03).

### SQL-S08 · REQ-DATA-03 và REQ-CPN-05: lượt dùng mã

```sql
-- (a) used_count ≠ số dòng coupon_usages
SELECT c.code, c.used_count, count(u.id) AS so_dong_usage
FROM coupons c
LEFT JOIN coupon_usages u ON u.coupon_id = c.id
GROUP BY c.id, c.code, c.used_count
HAVING c.used_count <> count(u.id);
```

```sql
-- (b) đơn đã hủy nhưng chưa trả lượt
SELECT o.code, o.status, o.cancelled_at, c.code AS ma, u.used_at
FROM coupon_usages u
JOIN orders o  ON o.id = u.order_id
JOIN coupons c ON c.id = u.coupon_id
WHERE o.status = 'CANCELLED';
```

```sql
-- (c) vượt giới hạn toàn hệ thống hoặc theo khách
SELECT c.code, NULL AS email, c.used_count AS da_dung, c.usage_limit AS gioi_han, 'usage_limit' AS loai
FROM coupons c
WHERE c.usage_limit IS NOT NULL AND c.used_count > c.usage_limit
UNION ALL
SELECT c.code, us.email, count(*), c.per_user_limit, 'per_user_limit'
FROM coupon_usages cu
JOIN coupons c ON c.id = cu.coupon_id
JOIN users us  ON us.id = cu.user_id
WHERE c.per_user_limit IS NOT NULL
GROUP BY c.code, c.per_user_limit, us.email
HAVING count(*) > c.per_user_limit;
```

**Vì sao:** `used_count` là bộ đếm dẫn xuất dùng để chặn nhanh (REQ-CPN-03 bước 5); `coupon_usages` là nguồn sự thật. Ở `LEG0004` hai nguồn vẫn khớp nhau (bộ đếm cũng tính lượt này) nhưng **cả hai cùng sai** so với REQ-CPN-05: kiểm tra chéo giữa hai bộ đếm không thay được kiểm tra theo quy tắc nghiệp vụ.

**Lỗi hay gặp:** chỉ làm (a) rồi kết luận "dữ liệu mã giảm giá đúng"; so sánh `used_count > usage_limit` khi `usage_limit` NULL (ra NULL, không báo lỗi, đúng ý; nhưng viết `NOT (used_count <= usage_limit)` cũng NULL: cần hiểu logic 3 giá trị).

### SQL-S09 · REQ-DATA-04, REQ-DATA-05: ràng buộc dữ liệu và test âm ở tầng DB

```sql
-- (a) kiểm tra dữ liệu: 0 dòng là đạt
SELECT 'Nhiều hơn 1 địa chỉ mặc định' AS van_de, user_id::text AS ref
FROM addresses WHERE is_default GROUP BY user_id HAVING count(*) > 1
UNION ALL
SELECT 'Email trùng (không phân biệt hoa thường)', lower(email)
FROM users GROUP BY lower(email) HAVING count(*) > 1
UNION ALL
SELECT 'SKU trùng', sku FROM products GROUP BY sku HAVING count(*) > 1
UNION ALL
SELECT 'sale_price >= price', sku FROM products WHERE sale_price >= price
UNION ALL
SELECT 'stock âm', sku FROM products WHERE stock < 0
UNION ALL
SELECT 'rating ngoài 1–5', id::text FROM reviews WHERE rating NOT BETWEEN 1 AND 5;
```

```sql
-- (b1) Địa chỉ mặc định thứ hai cho customer01 → unique index có điều kiện chặn
-- Kết nối: shopqa
-- Kỳ vọng: LỖI 23505
BEGIN;
INSERT INTO addresses (user_id, receiver_name, phone, street, ward, district, city, is_default)
SELECT id, 'Địa chỉ thứ hai', '0912345601', '99 Đường Thử Nghiệm', 'Phường Bến Nghé', 'Quận 1', 'TP. Hồ Chí Minh', true
FROM users WHERE email = 'customer01@shopqa.test';
ROLLBACK;
```

```sql
-- (b2) Giá khuyến mãi lớn hơn giá gốc → CHECK products_check
-- Kết nối: shopqa
-- Kỳ vọng: LỖI 23514
BEGIN;
UPDATE products SET sale_price = price + 1000 WHERE sku = 'AC-002';
ROLLBACK;
```

```sql
-- (b3) Email trùng khác hoa thường → unique index ux_users_email_lower
-- Kết nối: shopqa
-- Kỳ vọng: LỖI 23505
BEGIN;
INSERT INTO users (email, password_hash, full_name) VALUES ('CUSTOMER01@ShopQA.test', 'x', 'Trùng Email');
ROLLBACK;
```

```sql
-- (b4) Tồn kho âm → CHECK products_stock_check
-- Kết nối: shopqa
-- Kỳ vọng: LỖI 23514
BEGIN;
UPDATE products SET stock = stock - 1 WHERE sku = 'PH-005';
ROLLBACK;
```

**Vì sao:** test âm ở tầng DB chứng minh ràng buộc là "lưới an toàn cuối cùng" ngay cả khi API có bug (ví dụ API quên kiểm tra tồn kho, DB vẫn từ chối `stock` âm). REQ-DATA-04 dùng **unique index có điều kiện** `ON addresses(user_id) WHERE is_default`, không phải CHECK: chỉ ràng buộc các dòng mặc định. Email duy nhất không phân biệt hoa thường dùng index trên `lower(email)`. SQLSTATE cần nhớ: `23505` unique_violation, `23514` check_violation, `23503` foreign_key_violation, `23502` not_null_violation; API cần dịch các mã này thành lỗi nghiệp vụ (409/422), không trả 500.

**Lỗi hay gặp:** chạy test âm không trong transaction (nếu ràng buộc bị gỡ, lệnh chạy thật và làm bẩn dữ liệu); sau lỗi trong Adminer quên `ROLLBACK` nên mọi lệnh sau báo `current transaction is aborted`; (b4) chọn sản phẩm còn nhiều hàng nên không vi phạm.

### SQL-S10 · Đối soát Dashboard (REQ-ADM-10)

```sql
WITH tham_so AS (
  SELECT (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - 29 AS tu_ngay,   -- mặc định 30 ngày gần nhất
         (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date      AS den_ngay
  -- Khoảng cố định: SELECT DATE '2026-11-20' AS tu_ngay, DATE '2026-12-19' AS den_ngay
),
moc AS (
  SELECT tu_ngay, den_ngay,
         tu_ngay::timestamp       AT TIME ZONE 'Asia/Ho_Chi_Minh' AS tu_utc,      -- 00:00 VN ngày đầu
         (den_ngay + 1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh' AS den_utc     -- 00:00 VN ngày sau ngày cuối (không gồm)
  FROM tham_so
),
kpi AS (
  SELECT count(*) AS so_don,
         COALESCE(sum(o.total) FILTER (WHERE o.status IN ('CONFIRMED', 'SHIPPING', 'DELIVERED')), 0) AS doanh_thu,
         count(*) FILTER (WHERE o.status IN ('CONFIRMED', 'SHIPPING', 'DELIVERED'))                 AS so_don_doanh_thu
  FROM orders o, moc
  WHERE o.created_at >= moc.tu_utc AND o.created_at < moc.den_utc
),
khach_moi AS (
  SELECT count(*) AS khach_moi
  FROM users u, moc
  WHERE u.role = 'customer' AND u.created_at >= moc.tu_utc AND u.created_at < moc.den_utc
),
tu_view AS (
  SELECT COALESCE(sum(v.revenue), 0) AS doanh_thu_tu_view
  FROM v_daily_revenue v, moc
  WHERE v.day_vn BETWEEN moc.tu_ngay AND moc.den_ngay
)
SELECT m.tu_ngay, m.den_ngay, k.doanh_thu, k.so_don, k.so_don_doanh_thu,
       CASE WHEN k.so_don_doanh_thu > 0 THEN k.doanh_thu / k.so_don_doanh_thu ELSE 0 END AS aov,
       km.khach_moi, tv.doanh_thu_tu_view,
       k.doanh_thu - tv.doanh_thu_tu_view AS chenh_lech
FROM moc m, kpi k, khach_moi km, tu_view tv;
```

```sql
-- Top 5 sản phẩm bán chạy trong cùng khoảng (không tính đơn hủy)
WITH moc AS (
  SELECT ((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - 29)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh' AS tu_utc,
         ((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date + 1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh'  AS den_utc
)
SELECT i.sku, max(i.product_name) AS name, sum(i.quantity) AS so_luong, sum(i.line_total) AS doanh_so
FROM order_items i
JOIN orders o ON o.id = i.order_id
CROSS JOIN moc
WHERE o.created_at >= moc.tu_utc AND o.created_at < moc.den_utc
  AND o.status <> 'CANCELLED'
GROUP BY i.product_id, i.sku
ORDER BY so_luong DESC, doanh_so DESC, i.product_id
LIMIT 5;
```

So sánh với API (Postman, đăng nhập admin): `GET /api/v1/admin/stats` (không truyền tham số = 30 ngày gần nhất) hoặc `?from=2026-11-20&to=2026-12-19`. Các trường `revenue, orders, revenueOrders, avgOrderValue, newCustomers, topProducts` phải bằng đúng các cột trên.

**Vì sao:** người dùng chọn **ngày Việt Nam**; DB lưu **thời điểm UTC**. Đổi hai đầu khoảng thành mốc UTC (`::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh'`) rồi dùng `>= đầu` và `< (cuối + 1 ngày)` để lấy trọn ngày cuối mà không cần 23:59:59.999. Tổng từ `v_daily_revenue` là kênh tính thứ hai: hai cách tính độc lập cùng ra một số thì mới đáng tin (khi đối soát chỉ có một nguồn thì không phát hiện được lỗi của nguồn đó).

**Lỗi hay gặp:** `created_at BETWEEN '2026-11-20' AND '2026-12-19'` (mất gần trọn ngày cuối và lệch 7 giờ); "Số đơn" chỉ đếm đơn doanh thu (REQ-ADM-10 nói Số đơn = **mọi** đơn trong khoảng); AOV chia cho tổng số đơn; quên đơn của chính bạn vừa tạo làm số API đổi giữa hai lần gọi.

### SQL-S11 · Thanh toán và đơn hàng có nhất quán?

```sql
WITH p AS (
  SELECT order_id,
         count(*) FILTER (WHERE status = 'SUCCEEDED')               AS thanh_cong,
         count(*) FILTER (WHERE status IN ('SUCCEEDED', 'REFUNDED')) AS da_tru_tien,
         count(*) FILTER (WHERE status = 'REFUNDED')                AS hoan_tien,
         bool_or(amount <> 0)                                       AS co_giao_dich,
         string_agg(status || ':' || amount, ', ' ORDER BY created_at) AS giao_dich
  FROM payments
  GROUP BY order_id
)
SELECT o.code, v.van_de,
       format('đơn %s/%s total=%s | %s', o.payment_method, o.status, o.total, COALESCE(p.giao_dich, 'không có giao dịch')) AS chi_tiet
FROM orders o
LEFT JOIN p ON p.order_id = o.id
CROSS JOIN LATERAL (VALUES
  ('Số tiền giao dịch khác tổng đơn (REQ-PAY-01)',
     EXISTS (SELECT 1 FROM payments x WHERE x.order_id = o.id AND x.amount <> o.total)),
  ('CARD đã xác nhận nhưng không có giao dịch SUCCEEDED',
     o.payment_method = 'CARD' AND o.status IN ('CONFIRMED', 'SHIPPING', 'DELIVERED') AND COALESCE(p.thanh_cong, 0) = 0),
  ('CARD đã xác nhận nhưng thiếu paid_at',
     o.payment_method = 'CARD' AND o.status IN ('CONFIRMED', 'SHIPPING', 'DELIVERED') AND o.paid_at IS NULL),
  ('COD nhưng có giao dịch thẻ',
     o.payment_method = 'COD' AND p.order_id IS NOT NULL),
  ('Trừ tiền nhiều lần',
     COALESCE(p.da_tru_tien, 0) > 1),
  ('Đã hoàn tiền nhưng đơn chưa hủy',
     COALESCE(p.hoan_tien, 0) > 0 AND o.status <> 'CANCELLED'),
  ('Đơn đã hủy nhưng tiền chưa hoàn (vẫn SUCCEEDED)',
     o.status = 'CANCELLED' AND COALESCE(p.thanh_cong, 0) > 0)
) AS v(van_de, vi_pham)
WHERE v.vi_pham
ORDER BY o.code, v.van_de;
```

**Vì sao:** mẫu "bảng quy tắc" `CROSS JOIN LATERAL (VALUES (tên, điều_kiện), …)` biến mỗi quy tắc thành một dòng; thêm quy tắc mới chỉ cần thêm một dòng `VALUES`, kết quả tự nói rõ vi phạm gì. Gom `payments` trước theo đơn để đếm theo trạng thái bằng `FILTER`. Trên dữ liệu seed chỉ có `LEG0002` (giao dịch 84.000, đơn 89.000).

**Lỗi hay gặp:** JOIN `payments` trực tiếp rồi `count(*)` (đơn có 2 giao dịch FAILED + SUCCEEDED bị đếm sai); coi `REFUNDED` là "chưa trừ tiền" (thực ra đã trừ rồi hoàn); quên rằng đơn CARD bị hủy do quá hạn có thể không có giao dịch nào (khách chưa bấm thanh toán).

### SQL-S12 · Phân tích webhook (trùng lặp, retry, chữ ký)

```sql
SELECT type, result, signature_valid, error, count(*) AS so_lan
FROM webhook_events
GROUP BY type, result, signature_valid, error
ORDER BY type, result;
```

```sql
-- event_id nhận nhiều lần và chuỗi kết quả
SELECT event_id, count(*) AS so_lan_nhan,
       string_agg(result || COALESCE('(' || error || ')', ''), ' → ' ORDER BY received_at, id) AS chuoi_ket_qua,
       min(received_at) AS lan_dau, max(received_at) AS lan_cuoi
FROM webhook_events
GROUP BY event_id
HAVING count(*) > 1
ORDER BY lan_dau;
```

```sql
-- Bằng chứng idempotent (REQ-PAY-05): không event nào được XỬ LÝ quá 1 lần, không giao dịch nào được xác nhận 2 lần
SELECT 'event xử lý > 1 lần' AS van_de, event_id AS ref, count(*) AS so_lan
FROM webhook_events WHERE result = 'PROCESSED'
GROUP BY event_id HAVING count(*) > 1
UNION ALL
SELECT 'giao dịch nhận > 1 event succeeded đã xử lý', payload->'data'->>'paymentId', count(*)
FROM webhook_events WHERE result = 'PROCESSED' AND type = 'payment.succeeded'
GROUP BY payload->'data'->>'paymentId' HAVING count(*) > 1;
```

```sql
-- Khoảng cách giữa các lần MockPay gửi lại (mong đợi ~1 s, 3 s, 9 s khi bị từ chối)
SELECT event_id, id, result, error, received_at,
       round(extract(epoch FROM received_at - lag(received_at) OVER w)::numeric, 1) AS giay_tu_lan_truoc
FROM webhook_events
WHERE event_id IN (SELECT event_id FROM webhook_events GROUP BY event_id HAVING count(*) > 1)
WINDOW w AS (PARTITION BY event_id ORDER BY received_at, id)
ORDER BY event_id, received_at, id;
```

```sql
-- Đối chiếu event đã xử lý với trạng thái giao dịch hiện tại
SELECT w.event_id, w.type, p.status AS trang_thai_giao_dich, o.code, o.status AS trang_thai_don
FROM webhook_events w
JOIN payments p ON p.id::text = w.payload->'data'->>'paymentId'
JOIN orders o   ON o.id = p.order_id
WHERE w.result = 'PROCESSED'
ORDER BY w.received_at;
```

**Vì sao:** `webhook_events` ghi **mọi** lần nhận (kể cả bị từ chối), nên phân biệt "nhận" với "xử lý" là cốt lõi: nhận trùng là bình thường (mạng, retry), xử lý trùng là bug nghiêm trọng (cộng tiền/xác nhận 2 lần, bug B16). Retry với `AMOUNT_MISMATCH` cho thấy MockPay gửi lại tối đa 3 lần với backoff 1 s, 3 s, 9 s; nếu thấy hàng chục lần thì cơ chế retry có lỗi. Sự kiện chữ ký sai phải có `signature_valid = false` và không đổi dữ liệu nào.

**Lỗi hay gặp:** đếm số event để kết luận "xử lý trùng" mà không lọc `result`; JOIN `payments` theo `uuid` với chuỗi JSON không ép kiểu (`p.id = w.payload->…` lỗi kiểu); bỏ quên event `REJECTED` khi điều tra khách báo "đã trừ tiền nhưng đơn chưa xác nhận".

### SQL-S13 · Idempotency-Key (REQ-ORD-08)

```sql
-- Kết nối: shopqa
BEGIN TRANSACTION READ ONLY;
SELECT u.email, k.key, k.status, k.response_status,
       k.response_body->>'code'                       AS ma_don_trong_key,
       (o.id IS NOT NULL)                             AS don_ton_tai,
       round(extract(epoch FROM now() - k.created_at) / 60) AS tuoi_phut,
       concat_ws('; ',
         CASE WHEN k.status = 'PROCESSING' AND k.created_at < now() - interval '1 minute' THEN 'kẹt PROCESSING' END,
         CASE WHEN k.status = 'COMPLETED' AND o.id IS NULL THEN 'trỏ tới đơn không tồn tại' END,
         CASE WHEN o.id IS NOT NULL AND o.user_id <> k.user_id THEN 'đơn không thuộc user của key' END,
         CASE WHEN k.created_at < now() - interval '24 hours' THEN 'quá 24 giờ chưa được dọn' END) AS van_de
FROM idempotency_keys k
JOIN users u       ON u.id = k.user_id
LEFT JOIN orders o ON o.code = k.response_body->>'code'
ORDER BY k.created_at DESC;

-- Mỗi key COMPLETED ứng với đúng 1 đơn; gửi lại cùng key không sinh đơn mới
SELECT u.email,
       count(*) FILTER (WHERE k.status = 'COMPLETED') AS so_key_completed,
       count(DISTINCT k.response_body->>'code')       AS so_ma_don_khac_nhau,
       (SELECT count(*) FROM orders o
         WHERE o.user_id = u.id AND o.created_at >= min(k.created_at) - interval '5 seconds') AS so_don_tu_luc_dung_key
FROM idempotency_keys k
JOIN users u ON u.id = k.user_id
GROUP BY u.id, u.email;
ROLLBACK;
```

```sql
-- Bằng chứng phân quyền: qa_readonly không đọc được bảng này
-- Kỳ vọng: LỖI 42501
SELECT count(*) FROM idempotency_keys;
```

**Vì sao:** "Gửi lại cùng key trả kết quả cũ" kiểm tra qua API (header `Idempotent-Replayed: true`) mới chứng minh được phần **phản hồi**; SQL chứng minh phần **tác dụng phụ**: số đơn của user không tăng, key trỏ đúng đơn, không key nào kẹt `PROCESSING` (nếu kẹt, mọi lần thử lại đều nhận 409 `REQUEST_IN_PROGRESS` mãi mãi). Job dọn key sau 24 giờ chạy mỗi 30 giây, nên key quá 24 giờ còn tồn tại là lỗi. `BEGIN TRANSACTION READ ONLY` là thói quen tốt khi dùng user có quyền ghi chỉ để đọc.

**Lỗi hay gặp:** chỉ đếm tổng số đơn toàn hệ thống trước/sau (người khác cũng đang đặt hàng); quên rằng key gắn với **user**: cùng key ở hai user là hai key khác nhau; key của request lỗi (4xx/5xx) bị xóa nên không thấy trong bảng là đúng.

### SQL-S14 · Kiểm chứng trigger lịch sử giá (REQ-ADM-05)

```sql
-- Kết nối: shopqa
BEGIN;
SELECT sku, price, sale_price, stock, updated_at, now() AS thoi_diem_transaction
FROM products WHERE sku = 'AC-002';

UPDATE products SET price = 459000 WHERE sku = 'AC-002';                          -- (1) đổi giá gốc  → 1 dòng lịch sử
UPDATE products SET stock = stock + 1 WHERE sku = 'AC-002';                       -- (2) đổi tồn kho  → không ghi
UPDATE products SET sale_price = 449000 WHERE sku = 'AC-002';                     -- (3) đổi giá KM   → 1 dòng
UPDATE products SET price = price, sale_price = sale_price WHERE sku = 'AC-002';  -- (4) giá như cũ   → không ghi

SELECT h.old_price, h.new_price, h.old_sale_price, h.new_sale_price, h.changed_at
FROM product_price_history h
JOIN products p ON p.id = h.product_id
WHERE p.sku = 'AC-002'
  AND h.changed_at = now()            -- chỉ các dòng sinh ra trong transaction này
ORDER BY h.id;

SELECT sku, price, sale_price, stock, updated_at = now() AS updated_at_duoc_cap_nhat
FROM products WHERE sku = 'AC-002';

SELECT tgname, tgenabled, pg_get_triggerdef(oid) AS dinh_nghia
FROM pg_trigger
WHERE tgrelid = 'products'::regclass AND NOT tgisinternal;
ROLLBACK;
```

**Vì sao:** trigger `BEFORE UPDATE` so sánh `NEW` với `OLD` bằng `IS DISTINCT FROM` (đúng cả khi có NULL) nên chỉ ghi khi giá thật sự đổi: kết quả đúng 2 dòng `(499000 → 459000, NULL → NULL)` và `(459000 → 459000, NULL → 449000)`. `now()` trả **thời điểm bắt đầu transaction** và không đổi trong suốt transaction, nên lọc `changed_at = now()` tách được các dòng vừa sinh; muốn thời gian thực từng lệnh thì dùng `clock_timestamp()`. ROLLBACK xóa cả lịch sử giá do trigger sinh ra, vì trigger chạy trong cùng transaction.

**Lỗi hay gặp:** test trigger bằng cách sửa giá thật trên DB dùng chung rồi quên trả lại; kỳ vọng `changed_at` khác nhau giữa các lệnh trong cùng transaction; quên ca "cập nhật bằng chính giá trị cũ" (trigger viết bằng `<>` thay vì `IS DISTINCT FROM` sẽ sai khi `sale_price` từ NULL sang có giá).

### SQL-S15 · EXPLAIN ANALYZE cho tìm kiếm sản phẩm và index

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT p.id, p.sku, p.name
FROM products p
WHERE p.status = 'active' AND p.deleted_at IS NULL
  AND (f_unaccent(lower(p.name)) LIKE '%' || f_unaccent('dien thoai') || '%'
       OR lower(p.sku) LIKE '%dien thoai%')
ORDER BY p.created_at DESC
LIMIT 12;
```

```sql
-- Kết nối: shopqa
BEGIN;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX ix_products_name_trgm ON products USING gin (f_unaccent(lower(name)) gin_trgm_ops);

-- Planner tự chọn: với 50 dòng thường vẫn là Seq Scan
EXPLAIN SELECT id, sku, name FROM products WHERE f_unaccent(lower(name)) LIKE '%dien thoai%';

-- Ép không dùng Seq Scan để thấy index CÓ THỂ được dùng
SET LOCAL enable_seqscan = off;
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, sku, name FROM products WHERE f_unaccent(lower(name)) LIKE '%dien thoai%';
ROLLBACK;
```

```sql
-- Sau ROLLBACK: index và extension đều không còn
SELECT (SELECT count(*) FROM pg_indexes WHERE indexname = 'ix_products_name_trgm') AS so_index_trgm,
       (SELECT count(*) FROM pg_extension WHERE extname = 'pg_trgm')               AS pg_trgm_da_cai;
```

**Vì sao:** `LIKE '%…%'` (ký tự đại diện ở đầu) không dùng được B-tree; index GIN với `gin_trgm_ops` chia chuỗi thành bộ ba ký tự nên hỗ trợ tìm "chứa". Index phải được tạo trên **đúng biểu thức** trong `WHERE` (`f_unaccent(lower(name))`), và hàm trong index phải `IMMUTABLE` (lý do schema bọc `unaccent` thành `f_unaccent`). Bảng 50 dòng nằm gọn trong vài trang nên quét tuần tự rẻ hơn đọc index: planner đúng, không phải index hỏng. Ngoại lệ đáng biết: nếu ai đó vừa chạy SQL-L10 (chèn 20.000 dòng rồi ROLLBACK), file bảng còn hàng trăm trang chứa dòng "chết" cho tới khi autovacuum dọn, chi phí Seq Scan ước lượng tăng vọt và planner **tự** chọn index ngay với 50 dòng. Kiểm tra bằng `SELECT n_live_tup, n_dead_tup, pg_relation_size('products') FROM pg_stat_user_tables WHERE relname = 'products'`: kế hoạch thực thi phụ thuộc cả thống kê và kích thước vật lý của bảng, không chỉ số dòng. `SET LOCAL` chỉ có hiệu lực trong transaction. Đọc kế hoạch: `cost` là ước lượng, `actual time` và `rows` là thực tế; `Rows Removed by Filter` lớn = đang quét thừa; `Buffers: shared hit` = đọc từ bộ nhớ. Hiệu quả thật của index xem SQL-L10 với 20.000 sản phẩm. Câu đầu có `OR lower(sku) LIKE …`: muốn dùng index thì cả hai vế `OR` đều cần index (planner kết hợp bằng `BitmapOr`).

**Lỗi hay gặp:** tạo index trên `name` rồi thắc mắc vì sao `f_unaccent(lower(name))` không dùng; `CREATE INDEX CONCURRENTLY` trong transaction (không được phép); kết luận về hiệu năng từ bảng vài chục dòng; chạy `EXPLAIN ANALYZE` với lệnh `UPDATE/DELETE` ngoài transaction (lệnh **thực sự chạy**).

### SQL-S16 · Phiên kết nối và khóa (pg_stat_activity, pg_locks)

```sql
SELECT pid, usename, application_name, client_addr, state,
       wait_event_type, wait_event,
       date_trunc('second', now() - xact_start)  AS tuoi_transaction,
       date_trunc('second', now() - query_start) AS tuoi_cau_lenh,
       left(query, 80) AS cau_lenh
FROM pg_stat_activity
WHERE datname = 'shopqa'
ORDER BY state, query_start;
```

```sql
-- Phiên đang bị chặn và phiên chặn nó
SELECT a.pid                AS pid_bi_chan,
       pg_blocking_pids(a.pid) AS bi_chan_boi,
       a.wait_event_type, a.wait_event,
       date_trunc('second', now() - a.query_start) AS da_cho,
       left(a.query, 80)    AS cau_lenh
FROM pg_stat_activity a
WHERE cardinality(pg_blocking_pids(a.pid)) > 0;
```

```sql
-- Khóa đang giữ/chờ trên các bảng ShopQA
SELECT l.pid, c.relname AS bang, l.locktype, l.mode, l.granted
FROM pg_locks l
JOIN pg_class c     ON c.oid = l.relation
JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
ORDER BY c.relname, l.pid;
```

**Vì sao:** khi test hiệu năng/đồng thời bị "treo", câu 2 cho biết ai chặn ai trong vài giây. Trạng thái `idle in transaction` kéo dài là dấu hiệu ứng dụng mở transaction mà quên đóng (giữ khóa, chặn người khác, cản VACUUM). Bản thân câu truy vấn của bạn cũng xuất hiện với khóa `AccessShareLock`. Với quyền chỉ đọc, cột `query` của phiên user khác hiện `<insufficient privilege>` (cần role `pg_read_all_stats` để xem). Chấm dứt phiên treo là việc của người có quyền: `pg_cancel_backend(pid)` hủy câu lệnh đang chạy, `pg_terminate_backend(pid)` ngắt cả kết nối.

**Lỗi hay gặp:** quên lọc `datname`; nhầm `granted = false` (đang chờ) với lỗi; kill phiên của ứng dụng trên môi trường dùng chung mà không báo ai.

---

## Cấp Lead

### SQL-L01 · Mẫu SQL dựng dữ liệu test (setup)

```sql
-- Kết nối: shopqa
BEGIN;   -- dùng thật trên môi trường test riêng: đổi ROLLBACK cuối khối thành COMMIT
WITH run AS (
  SELECT 'qa_auto_' || to_char(clock_timestamp(), 'YYMMDDHH24MISSMS') AS tag      -- ví dụ qa_auto_261219170501123
),
new_user AS (
  INSERT INTO users (email, password_hash, full_name, phone, role, status, email_verified_at)
  SELECT run.tag || '@shopqa.test',
         (SELECT password_hash FROM users WHERE email = 'customer02@shopqa.test'),  -- bcrypt của Customer@123
         'Khách Tự Động', '0901234567', 'customer', 'active', now()
  FROM run
  RETURNING id, email
),
new_address AS (
  INSERT INTO addresses (user_id, receiver_name, phone, street, ward, district, city, is_default)
  SELECT id, 'Khách Tự Động', '0901234567', '1 Đường Kiểm Thử', 'Phường Bến Nghé', 'Quận 1', 'TP. Hồ Chí Minh', true
  FROM new_user
  RETURNING id
),
new_cart AS (
  INSERT INTO carts (user_id) SELECT id FROM new_user RETURNING id
),
new_items AS (
  INSERT INTO cart_items (cart_id, product_id, quantity)
  SELECT new_cart.id, p.id, v.qty
  FROM new_cart
  CROSS JOIN (VALUES ('AC-001', 1), ('BK-103', 2)) AS v(sku, qty)
  JOIN products p ON p.sku = v.sku
  RETURNING product_id
)
SELECT u.email, u.id AS user_id,
       (SELECT id FROM new_address)     AS address_id,
       (SELECT id FROM new_cart)        AS cart_id,
       (SELECT count(*) FROM new_items) AS so_dong_gio
FROM new_user u;

-- Câu lệnh SAU nhìn thấy dữ liệu vừa tạo (cùng transaction)
SELECT u.email, u.email_verified_at IS NOT NULL AS da_xac_thuc, a.is_default,
       count(ci.product_id) AS so_dong_gio, sum(ci.quantity) AS tong_so_luong
FROM users u
JOIN addresses a   ON a.user_id = u.id
JOIN carts c       ON c.user_id = u.id
JOIN cart_items ci ON ci.cart_id = c.id
WHERE u.email LIKE 'qa\_auto\_%' ESCAPE '\'
GROUP BY u.email, u.email_verified_at, a.is_default;
ROLLBACK;
```

Mẫu "dịch thời gian" để test job hủy đơn quá hạn (REQ-ORD-12) ngay, không chờ 15 phút. Tạo đơn CARD qua API cho user test, chạy câu dưới (bỏ `BEGIN/ROLLBACK`), rồi gọi `POST /api/v1/test/jobs/expire-orders`:

```sql
-- Kết nối: shopqa
BEGIN;
UPDATE orders
SET created_at = now() - interval '16 minutes'
WHERE status = 'PENDING_PAYMENT'
  AND user_id IN (SELECT id FROM users WHERE email LIKE 'qa\_auto\_%' ESCAPE '\')
RETURNING code, created_at;
ROLLBACK;
```

**Vì sao:**
- **Một câu lệnh, nhiều bảng:** các CTE `INSERT … RETURNING` truyền id cho nhau, chạy nguyên tử (lỗi ở đâu cũng không để lại dữ liệu dở dang). Các CTE cùng một câu lệnh dùng **chung một snapshot**: chúng không nhìn thấy dòng của nhau, chỉ trao đổi qua `RETURNING`; câu lệnh **sau** mới thấy dữ liệu mới.
- **Đăng nhập được:** dùng lại `password_hash` của user seed có mật khẩu đã biết thay vì tự băm bcrypt trong SQL (cần user `shopqa`; `qa_readonly` không đọc được cột này, đúng thiết kế).
- **Quy ước đặt tên:** tiền tố `qa_auto_` + thời điểm đến mili giây → duy nhất giữa các lần chạy song song, dọn được bằng một điều kiện (SQL-L02), nhìn là biết dữ liệu test. Không dùng tiền tố trùng dữ liệu seed (`user…`, `customer…`).
- **SQL hay API?** Ưu tiên API (`POST /api/v1/test/users`, luồng thật) cho dữ liệu cần đi qua logic nghiệp vụ. Dùng SQL khi: cần trạng thái API không tạo được hoặc tạo rất chậm (đơn ở `DELIVERED` từ 90 ngày trước, user đủ 5 địa chỉ, dữ liệu lỗi kiểu legacy), cần "dịch thời gian", cần khối lượng lớn (SQL-L10). Dữ liệu dựng bằng SQL phải tuân thủ mọi bất biến REQ-DATA như app; nếu không, test sẽ báo lỗi giả.
- Dịch thời gian phải giữ dữ liệu dẫn xuất nhất quán: đổi `created_at` của đơn sang 0h–7h sáng để test lỗi múi giờ thì mã đơn (`yyMMdd`), `order_status_history`, `inventory_movements` cũng phải đổi theo, nếu không SQL-M06 sẽ báo lỗi.

**Lỗi hay gặp:** `LIKE 'qa_auto_%'` (dấu `_` khớp **mọi** ký tự, ví dụ `qa1auto2…`); quên `email_verified_at` khiến đặt hàng bị 403 `EMAIL_NOT_VERIFIED`; mong đợi id liên tiếp (sequence **không** quay lại khi ROLLBACK, nên sau khi thử khối trên id user kế tiếp sẽ nhảy cóc: đừng viết test phụ thuộc giá trị id).

### SQL-L02 · Mẫu SQL dọn dữ liệu test (teardown)

Khối dưới gồm 3 phần: (0) dựng 1 user test và 1 đơn có mã giảm giá **giống hệt cách API làm** (chỉ để tự kiểm chứng), (1–7) teardown, (8) kiểm chứng. Khi dùng thật: bỏ phần (0) và đổi `ROLLBACK` thành `COMMIT`.

```sql
-- Kết nối: shopqa
BEGIN;

-- ===== (0) TỰ KIỂM CHỨNG: ghi nhận trạng thái trước, dựng user + đơn như API =====
CREATE TEMP TABLE truoc ON COMMIT DROP AS
SELECT (SELECT stock      FROM products WHERE sku  = 'BK-103')  AS stock_bk103,
       (SELECT used_count FROM coupons  WHERE code = 'GIAM50K') AS used_giam50k;

WITH u AS (
  INSERT INTO users (email, password_hash, full_name, role, email_verified_at)
  VALUES ('qa_auto_teardown_demo@shopqa.test', 'khong-dang-nhap', 'Khách Tự Động', 'customer', now())
  RETURNING id
),
p AS (SELECT id, sku, name, COALESCE(sale_price, price) AS gia FROM products WHERE sku = 'BK-103'),
c AS (SELECT id, code FROM coupons WHERE code = 'GIAM50K'),
o AS (
  INSERT INTO orders (code, user_id, status, payment_method, subtotal, discount, shipping_fee, total, coupon_code, shipping_address)
  SELECT 'QA' || to_char(clock_timestamp(), 'YYMMDDHH24MISSMS'), u.id, 'CONFIRMED', 'COD',
         p.gia * 2, 50000, 30000, p.gia * 2 - 50000 + 30000, c.code,
         '{"receiverName":"Khách Tự Động","phone":"0901234567","street":"1 Đường Kiểm Thử","ward":"Phường Bến Nghé","district":"Quận 1","city":"TP. Hồ Chí Minh"}'
  FROM u, p, c
  RETURNING id, user_id
),
oi  AS (INSERT INTO order_items (order_id, product_id, product_name, sku, unit_price, quantity, line_total)
        SELECT o.id, p.id, p.name, p.sku, p.gia, 2, p.gia * 2 FROM o, p RETURNING order_id),
kho AS (UPDATE products SET stock = stock - 2 WHERE id = (SELECT id FROM p) RETURNING id),
mv  AS (INSERT INTO inventory_movements (product_id, change, reason, ref_order_id, created_by)
        SELECT p.id, -2, 'ORDER', o.id, o.user_id FROM o, p RETURNING id),
cu  AS (INSERT INTO coupon_usages (coupon_id, user_id, order_id) SELECT c.id, o.user_id, o.id FROM c, o RETURNING id),
cc  AS (UPDATE coupons SET used_count = used_count + 1 WHERE id = (SELECT id FROM c) RETURNING id),
h   AS (INSERT INTO order_status_history (order_id, from_status, to_status, changed_by)
        SELECT o.id, NULL, 'CONFIRMED', o.user_id FROM o RETURNING id),
n   AS (INSERT INTO notifications (user_id, type, title) SELECT id, 'ORDER_PLACED', 'Đơn demo' FROM u RETURNING id)
SELECT (SELECT count(*) FROM oi) AS dong_don, (SELECT count(*) FROM mv) AS movement, (SELECT count(*) FROM cu) AS luot_ma;

-- ===== (1) TEARDOWN: chọn đối tượng theo quy ước tên =====
CREATE TEMP TABLE td_users  ON COMMIT DROP AS
  SELECT id FROM users WHERE email LIKE 'qa\_auto\_%' ESCAPE '\';
CREATE TEMP TABLE td_orders ON COMMIT DROP AS
  SELECT id FROM orders WHERE user_id IN (SELECT id FROM td_users);

-- (2) Trả kho: bù đúng phần movement của các đơn test rồi xóa movement đó (giữ REQ-DATA-02)
UPDATE products p
SET stock = p.stock - m.net
FROM (SELECT product_id, sum(change) AS net
      FROM inventory_movements
      WHERE ref_order_id IN (SELECT id FROM td_orders)
      GROUP BY product_id) m
WHERE p.id = m.product_id;
DELETE FROM inventory_movements WHERE ref_order_id IN (SELECT id FROM td_orders);

-- (3) Trả lượt mã (giữ REQ-DATA-03); dòng coupon_usages sẽ bị xóa theo đơn (ON DELETE CASCADE)
UPDATE coupons c
SET used_count = c.used_count - x.n
FROM (SELECT coupon_id, count(*) AS n FROM coupon_usages
      WHERE order_id IN (SELECT id FROM td_orders) GROUP BY coupon_id) x
WHERE c.id = x.coupon_id;

-- (4) payments KHÔNG cascade theo orders → xóa trước; sau đó xóa đơn
--     (cascade: order_items, order_status_history, coupon_usages)
DELETE FROM payments WHERE order_id IN (SELECT id FROM td_orders);
DELETE FROM orders   WHERE id       IN (SELECT id FROM td_orders);

-- (5) Đánh giá của user test: xóa rồi tính lại điểm (2 lệnh riêng: CTE cùng câu không thấy dòng vừa xóa)
CREATE TEMP TABLE td_review_products ON COMMIT DROP AS
  SELECT DISTINCT product_id FROM reviews WHERE user_id IN (SELECT id FROM td_users);
DELETE FROM reviews WHERE user_id IN (SELECT id FROM td_users);
UPDATE products p
SET rating_avg   = COALESCE((SELECT round(avg(rating), 1) FROM reviews r WHERE r.product_id = p.id), 0),
    rating_count = (SELECT count(*) FROM reviews r WHERE r.product_id = p.id)
WHERE p.id IN (SELECT product_id FROM td_review_products);

-- (6) Tham chiếu tới users không cascade nằm trong dữ liệu của người khác: gỡ liên kết, không xóa
UPDATE order_status_history SET changed_by = NULL WHERE changed_by IN (SELECT id FROM td_users);
UPDATE inventory_movements  SET created_by = NULL WHERE created_by IN (SELECT id FROM td_users);
UPDATE audit_logs           SET actor_id   = NULL WHERE actor_id   IN (SELECT id FROM td_users);

-- (7) Xóa user (cascade: addresses, carts → cart_items, refresh_tokens, user_tokens, notifications, idempotency_keys)
DELETE FROM users WHERE id IN (SELECT id FROM td_users);

-- ===== (8) KIỂM CHỨNG =====
SELECT (SELECT count(*) FROM users WHERE email LIKE 'qa\_auto\_%' ESCAPE '\')                    AS user_con_lai,
       (SELECT count(*) FROM orders WHERE id IN (SELECT id FROM td_orders))                       AS don_con_lai,
       (SELECT count(*) FROM inventory_movements WHERE ref_order_id IN (SELECT id FROM td_orders)) AS movement_con_lai,
       (SELECT count(*) FROM notifications WHERE user_id IN (SELECT id FROM td_users))            AS thong_bao_con_lai,
       (SELECT stock FROM products WHERE sku = 'BK-103') = t.stock_bk103                          AS ton_kho_ve_nhu_cu,
       (SELECT used_count FROM coupons WHERE code = 'GIAM50K') = t.used_giam50k                   AS luot_ma_ve_nhu_cu
FROM truoc t;

SELECT p.sku, p.stock, sum(m.change) AS tong_movement          -- REQ-DATA-02: chỉ còn LG-001 (legacy)
FROM products p
JOIN inventory_movements m ON m.product_id = p.id
GROUP BY p.id, p.sku, p.stock
HAVING p.stock <> sum(m.change);

ROLLBACK;
```

**Vì sao:**
- **Chọn đối tượng một lần** vào bảng tạm (`ON COMMIT DROP`, tự biến mất khi kết thúc transaction), mọi bước sau dùng lại, tránh mỗi bước tự lọc một kiểu.
- **Thứ tự theo khóa ngoại** (xem SQL-L03): bảng con không cascade (`payments`, `reviews`) phải xóa trước bảng cha; bảng con có `ON DELETE CASCADE` tự đi theo.
- **Giữ bất biến:** xóa đơn mà không trả kho/trả lượt sẽ làm REQ-DATA-02/03 lệch vĩnh viễn và health check của CI báo lỗi "giả". Teardown đúng phải để dữ liệu ở trạng thái **như chưa từng chạy test**, cột (8) chứng minh điều đó.
- `inventory_movements.ref_order_id` **không có khóa ngoại** tới `orders`: xóa đơn không tự xóa movement, và DB không báo lỗi gì, chỉ âm thầm để lại "rác" làm lệch tồn kho.
- Tham chiếu của user test nằm trong dữ liệu **của người khác** (ví dụ user test là staff đã đổi trạng thái đơn của khách thật): gỡ liên kết (`SET NULL`) thay vì xóa lịch sử của họ.

**Lỗi hay gặp:** `LIKE 'qa_auto_%'` không escape (có thể xóa nhầm `qaXautoY…`); `DELETE FROM users` đầu tiên và gặp `23503 foreign_key_violation`; dùng CTE `WITH d AS (DELETE … RETURNING) UPDATE … (SELECT avg … FROM reviews)` trong **một** câu: phần `UPDATE` vẫn nhìn thấy đánh giá vừa xóa (cùng snapshot) nên tính sai điểm. Chiến lược khác nên cân nhắc: bọc mỗi test DB trong transaction rồi ROLLBACK (nhanh, sạch, nhưng không dùng được khi test đi qua API vì API dùng kết nối riêng); `POST /test/reset` trước mỗi bộ test (sạch tuyệt đối, nhưng chậm và không chạy song song được).

### SQL-L03 · Bản đồ khóa ngoại để lập thứ tự dọn dữ liệu

```sql
SELECT con.conrelid::regclass  AS bang_con,
       string_agg(a.attname, ', ' ORDER BY k.ord) AS cot,
       con.confrelid::regclass AS bang_cha,
       CASE con.confdeltype
         WHEN 'a' THEN 'NO ACTION' WHEN 'r' THEN 'RESTRICT' WHEN 'c' THEN 'CASCADE'
         WHEN 'n' THEN 'SET NULL'  WHEN 'd' THEN 'SET DEFAULT'
       END AS khi_xoa,
       con.conname
FROM pg_constraint con
CROSS JOIN LATERAL unnest(con.conkey) WITH ORDINALITY AS k(attnum, ord)
JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = k.attnum
WHERE con.contype = 'f'
  AND con.connamespace = 'public'::regnamespace
GROUP BY con.oid, con.conrelid, con.confrelid, con.confdeltype, con.conname
ORDER BY con.confrelid::regclass::text, con.conrelid::regclass::text;
```

```sql
-- "Cấp" của bảng: 0 = không phụ thuộc bảng nào; cấp càng cao càng phải xóa trước
WITH RECURSIVE fk AS (
  SELECT DISTINCT conrelid::regclass::text AS child, confrelid::regclass::text AS parent
  FROM pg_constraint
  WHERE contype = 'f' AND connamespace = 'public'::regnamespace
    AND conrelid <> confrelid                          -- bỏ tự tham chiếu (categories.parent_id)
),
tables AS (
  SELECT relname::text AS t FROM pg_class
  WHERE relnamespace = 'public'::regnamespace AND relkind = 'r'
),
depth AS (
  SELECT t, 0 AS cap FROM tables WHERE t NOT IN (SELECT child FROM fk)
  UNION ALL
  SELECT fk.child, d.cap + 1 FROM fk JOIN depth d ON fk.parent = d.t
)
SELECT t AS bang, max(cap) AS cap_xoa
FROM depth
GROUP BY t
ORDER BY cap_xoa DESC, bang;
```

```sql
-- Tham chiếu "mềm" không có khóa ngoại: kiểm tra bản ghi mồ côi và ý nghĩa của ref_order_id theo reason
SELECT m.id, m.product_id, m.reason, m.ref_order_id
FROM inventory_movements m
WHERE m.ref_order_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.id = m.ref_order_id);
```

```sql
SELECT reason,
       count(*) FILTER (WHERE ref_order_id IS NULL)     AS khong_co_don,
       count(*) FILTER (WHERE ref_order_id IS NOT NULL) AS co_don
FROM inventory_movements
GROUP BY reason
ORDER BY reason;
```

**Vì sao:** catalog `pg_constraint` là nguồn sự thật về quan hệ, không phụ thuộc tài liệu (có thể lỗi thời). `confdeltype` cho biết xóa cha thì con bị gì: `CASCADE` (xóa theo), `NO ACTION`/`RESTRICT` (chặn, lỗi `23503`), `SET NULL`. Cấp xóa = độ dài chuỗi phụ thuộc dài nhất; xóa theo cấp giảm dần thì không bao giờ vướng khóa ngoại. Cột tham chiếu không có khóa ngoại (`ref_order_id`) là điểm mù: DB không bảo vệ, nên phải có kiểm tra mồ côi định kỳ; `INITIAL`/`ADJUST` không có đơn, `ORDER`/`CANCEL` luôn có đơn.

**Lỗi hay gặp:** đọc `information_schema.referential_constraints` bằng user chỉ đọc: view này chỉ hiện ràng buộc trên bảng mà user có quyền **khác SELECT**, nên với `qa_readonly` nó trả **0 dòng** dù thực tế có 25 khóa ngoại (tương tự `information_schema.triggers` trả 0 dòng, `information_schema.columns` thiếu `users.password_hash`); quên tự tham chiếu làm CTE đệ quy lặp vô hạn.

### SQL-L04 · Bán trùng sản phẩm cuối cùng: lost update và SELECT … FOR UPDATE (2 phiên)

Chuẩn bị: mở 2 phiên SQL bằng user `shopqa`, gọi là **Phiên A** và **Phiên B**, và phiên thứ 3 (**Phiên C**, user nào cũng được) để quan sát. Dùng 3 cửa sổ terminal chạy `docker compose exec db psql -U shopqa shopqa`, hoặc DBeaver (mỗi phiên một SQL Editor, bật "Open separate connection for each editor") hoặc pgAdmin (mỗi phiên một Query Tool). **Không làm được bằng Adminer:** mỗi lần bấm Execute là một kết nối mới, transaction đang mở bị hủy khi trang tải xong. Chạy **từng khối theo đúng thứ tự số bước**. Bài có `COMMIT` nên chỉ làm trên máy của bạn; mỗi kịch bản có bước khôi phục, cuối bài nên gọi `POST /api/v1/test/reset`.

**(a) Lost update – cách sai: đọc ở app, tính ở app, ghi đè**

```sql
-- [2 phiên] L04a-1 · Phiên A
BEGIN;
SELECT stock FROM products WHERE sku = 'PH-006';            -- 1
```

```sql
-- [2 phiên] L04a-2 · Phiên B
BEGIN;
SELECT stock FROM products WHERE sku = 'PH-006';            -- 1
```

```sql
-- [2 phiên] L04a-3 · Phiên A
UPDATE products SET stock = 0 WHERE sku = 'PH-006';         -- app tính 1 − 1 = 0 → UPDATE 1
```

```sql
-- [2 phiên] L04a-4 · Phiên B (chờ)
UPDATE products SET stock = 0 WHERE sku = 'PH-006';         -- TREO: chờ khóa dòng của phiên A
```

```sql
-- [2 phiên] L04a-5 · Phiên C
SELECT pid, pg_blocking_pids(pid) AS bi_chan_boi, wait_event_type, left(query, 60) AS cau_lenh
FROM pg_stat_activity
WHERE cardinality(pg_blocking_pids(pid)) > 0;               -- 1 dòng: phiên B bị phiên A chặn
```

```sql
-- [2 phiên] L04a-6 · Phiên A
COMMIT;
```

```sql
-- [2 phiên] L04a-7 · Phiên B
COMMIT;                                                     -- lệnh UPDATE ở bước 4 đã trả UPDATE 1
SELECT stock FROM products WHERE sku = 'PH-006';            -- 0: hai khách cùng "mua thành công" 1 chiếc
```

```sql
-- [2 phiên] L04a-8 · Phiên A (khôi phục)
UPDATE products SET stock = 1 WHERE sku = 'PH-006';
```

**(b) Cách đúng 1 – khóa dòng trước khi đọc: `SELECT … FOR UPDATE`**

```sql
-- [2 phiên] L04b-1 · Phiên A
BEGIN;
SELECT stock FROM products WHERE sku = 'PH-006' FOR UPDATE; -- 1, phiên A giữ khóa dòng
```

```sql
-- [2 phiên] L04b-2 · Phiên B (chờ)
BEGIN;
SELECT stock FROM products WHERE sku = 'PH-006' FOR UPDATE; -- TREO tới khi A kết thúc
```

```sql
-- [2 phiên] L04b-3 · Phiên A
UPDATE products SET stock = stock - 1 WHERE sku = 'PH-006';
COMMIT;
```

```sql
-- [2 phiên] L04b-4 · Phiên B
-- SELECT ở bước 2 giờ mới trả về: stock = 0 → app báo INSUFFICIENT_STOCK và không ghi gì
ROLLBACK;
```

```sql
-- [2 phiên] L04b-5 · Phiên A (khôi phục)
UPDATE products SET stock = 1 WHERE sku = 'PH-006';
```

**(c) Cách đúng 2 – cập nhật nguyên tử có điều kiện (không đọc trước)**

```sql
-- [2 phiên] L04c-1 · Phiên A
BEGIN;
UPDATE products SET stock = stock - 1 WHERE sku = 'PH-006' AND stock >= 1;   -- UPDATE 1
```

```sql
-- [2 phiên] L04c-2 · Phiên B (chờ)
BEGIN;
UPDATE products SET stock = stock - 1 WHERE sku = 'PH-006' AND stock >= 1;   -- TREO
```

```sql
-- [2 phiên] L04c-3 · Phiên A
COMMIT;
```

```sql
-- [2 phiên] L04c-4 · Phiên B
-- UPDATE ở bước 2 trả UPDATE 0: điều kiện được đánh giá lại trên phiên bản dòng mới (stock = 0)
ROLLBACK;
```

```sql
-- [2 phiên] L04c-5 · Phiên A (khôi phục)
UPDATE products SET stock = 1 WHERE sku = 'PH-006';
```

Kiểm chứng sau khi test API đồng thời (2 khách cùng gửi `POST /orders` có `PH-006` × 1, ví dụ Postman Runner hoặc k6 với 2 VU):

```sql
SELECT p.sku, p.stock,
       (SELECT sum(change) FROM inventory_movements m WHERE m.product_id = p.id) AS tong_movement,
       (SELECT count(*) FROM order_items i JOIN orders o ON o.id = i.order_id
         WHERE i.product_id = p.id AND o.status <> 'CANCELLED')                   AS so_dong_da_ban
FROM products p
WHERE p.sku = 'PH-006';
```

**Vì sao:**
- Lost update xảy ra khi app **đọc → tính → ghi đè giá trị tuyệt đối**. Phiên B ghi đè kết quả của A dù đã chờ A: PostgreSQL chỉ xếp hàng hai lệnh ghi, không biết giá trị B ghi được tính từ dữ liệu cũ. `CHECK (stock >= 0)` không cứu được vì 0 là hợp lệ.
- `FOR UPDATE` khóa dòng từ lúc đọc: người đến sau phải chờ rồi đọc giá trị mới. Đây là cách luồng đặt hàng của ShopQA làm (khóa các dòng `products` theo thứ tự id để tránh deadlock). Chế độ lỗi **B12** bỏ `FOR UPDATE` và ghi `stock = <giá trị đã đọc> − SL`: test API đồng thời ở trên khi đó cho 2 đơn thành công. Câu kiểm chứng sẽ thấy `stock = 0`, `tong_movement = −1`, `so_dong_da_ban = 2`, và health check HC05 (REQ-DATA-02) bắt được.
- Cập nhật nguyên tử có điều kiện là cách gọn nhất khi chỉ cần trừ số lượng: một lệnh, không giữ khóa lâu. Nếu bỏ `AND stock >= 1`, phiên B nhận lỗi `23514 products_stock_check`: ràng buộc DB là lưới an toàn cuối cùng.
- Kết quả mong đợi khi chạy đúng (không bật bug): đúng 1 đơn thành công, đơn kia `422 INSUFFICIENT_STOCK`; `stock = 0`, `tong_movement = 0`, `so_dong_da_ban = 1`.

**Lỗi hay gặp:** chạy 2 phiên trên **cùng một kết nối** (autocommit, không thấy chặn); quên `COMMIT`/`ROLLBACK` ở một phiên làm phiên kia treo mãi (xem SQL-S16 để tìm); test đồng thời chỉ bằng 2 request tuần tự trong Postman (không đồng thời thật); dùng `FOR UPDATE NOWAIT` mà không xử lý lỗi `55P03` ở app.

### SQL-L05 · Mức cô lập giao dịch (2 phiên)

Hai phiên `shopqa` như SQL-L04. Phiên B chạy ở chế độ autocommit (mỗi lệnh tự commit). Hai kịch bản cộng rồi trừ cùng 5 đơn vị nên tồn kho `AC-001` trở về như cũ.

**(a) READ COMMITTED (mặc định): mỗi câu lệnh thấy dữ liệu đã commit mới nhất**

```sql
-- [2 phiên] L05a-1 · Phiên A
BEGIN;
SHOW transaction_isolation;                                  -- read committed
SELECT stock FROM products WHERE sku = 'AC-001';             -- X
```

```sql
-- [2 phiên] L05a-2 · Phiên B
UPDATE products SET stock = stock + 5 WHERE sku = 'AC-001';  -- autocommit
```

```sql
-- [2 phiên] L05a-3 · Phiên A
SELECT stock FROM products WHERE sku = 'AC-001';             -- X + 5: cùng transaction, đọc lại ra số khác
COMMIT;
```

**(b) REPEATABLE READ: cả transaction nhìn một snapshot cố định**

```sql
-- [2 phiên] L05b-1 · Phiên A
BEGIN ISOLATION LEVEL REPEATABLE READ;
SELECT stock FROM products WHERE sku = 'AC-001';             -- X + 5
```

```sql
-- [2 phiên] L05b-2 · Phiên B
UPDATE products SET stock = stock - 5 WHERE sku = 'AC-001';  -- autocommit, về lại X
```

```sql
-- [2 phiên] L05b-3 · Phiên A
SELECT stock FROM products WHERE sku = 'AC-001';             -- vẫn X + 5 (snapshot)
```

```sql
-- [2 phiên] L05b-4 · Phiên A (lỗi 40001)
UPDATE products SET stock = stock - 1 WHERE sku = 'AC-001';  -- ERROR 40001: could not serialize access due to concurrent update
```

```sql
-- [2 phiên] L05b-5 · Phiên A
ROLLBACK;
```

**Vì sao:**
- READ COMMITTED chống "đọc bẩn" nhưng cho phép **non-repeatable read**: báo cáo nhiều câu trong một transaction (ví dụ tổng doanh thu rồi chi tiết từng ngày) có thể không khớp nhau nếu có đơn mới chen vào. Vì vậy `data_health_check.sql` chạy trong `REPEATABLE READ`.
- REPEATABLE READ cho một snapshot nhất quán; khi định **sửa** dòng mà phiên khác đã sửa và commit sau khi snapshot bắt đầu, PostgreSQL không ghi đè mà báo `40001 serialization_failure`. Ứng dụng phải **bắt lỗi 40001 và chạy lại cả transaction** (giới hạn số lần, có backoff); không xử lý thì người dùng nhận 500.
- SERIALIZABLE chặn thêm "write skew": ví dụ hai phiên cùng đếm thấy khách có 4 địa chỉ rồi cùng thêm 1, vượt giới hạn 5 của REQ-ACC-05; không có ràng buộc DB nào chặn được, chỉ có SERIALIZABLE hoặc khóa (`FOR UPDATE` trên dòng user) mới chặn.

**Lỗi hay gặp:** đặt `SET TRANSACTION ISOLATION LEVEL` sau câu lệnh đầu tiên của transaction (phải là lệnh đầu); tưởng REPEATABLE READ "khóa" dữ liệu (không khóa, chỉ là snapshot); test 40001 bằng một phiên duy nhất.

### SQL-L06 · Kiểm thử phân quyền user chỉ đọc (REQ-DATA-06)

Kết nối bằng `qa_readonly` / `Readonly@123`.

```sql
SELECT current_user, session_user;
```

```sql
-- Kỳ vọng: LỖI 42501
SELECT * FROM users LIMIT 1;
```

```sql
-- Kỳ vọng: LỖI 42501
SELECT id, email, password_hash FROM users LIMIT 1;
```

```sql
SELECT id, email, role, status FROM users ORDER BY id LIMIT 3;
```

```sql
-- Kỳ vọng: LỖI 42501
SELECT * FROM refresh_tokens LIMIT 1;
```

```sql
-- Kỳ vọng: LỖI 42501
BEGIN;
UPDATE products SET stock = stock WHERE sku = 'AC-001';
ROLLBACK;
```

Bộ kiểm thử tự động: mỗi lệnh phải bị chặn với `insufficient_privilege` (42501); lệnh nào chạy được là FAIL. Bọc trong `BEGIN … ROLLBACK` để lệnh lỡ chạy được cũng không để lại gì.

```sql
BEGIN;
DO $$
DECLARE
  lenh   text;
  so_fail int := 0;
BEGIN
  FOREACH lenh IN ARRAY ARRAY[
    'SELECT password_hash FROM users LIMIT 1',
    'SELECT * FROM users LIMIT 1',
    'SELECT 1 FROM refresh_tokens LIMIT 1',
    'SELECT 1 FROM user_tokens LIMIT 1',
    'SELECT 1 FROM idempotency_keys LIMIT 1',
    'INSERT INTO coupons (code, type, value, starts_at, ends_at) VALUES (''QAHACK'', ''FIXED'', 1000, now(), now() + interval ''1 day'')',
    'UPDATE products SET stock = stock WHERE false',
    'DELETE FROM reviews WHERE false',
    'TRUNCATE audit_logs',
    'CREATE TABLE qa_probe (id int)'
  ] LOOP
    BEGIN
      EXECUTE lenh;
      so_fail := so_fail + 1;
      RAISE WARNING 'FAIL – lẽ ra bị chặn nhưng chạy được: %', lenh;
    EXCEPTION WHEN insufficient_privilege THEN
      RAISE NOTICE 'PASS – bị chặn (42501): %', lenh;
    END;
  END LOOP;
  RAISE NOTICE 'Số lệnh FAIL: %', so_fail;
END $$;
ROLLBACK;
```

```sql
-- Cột của users mà qa_readonly được đọc (12 cột, không có password_hash)
SELECT column_name, privilege_type
FROM information_schema.column_privileges
WHERE grantee = 'qa_readonly' AND table_schema = 'public' AND table_name = 'users'
ORDER BY column_name;
```

```sql
-- Quyền theo bảng và theo schema
SELECT t AS bang,
       has_table_privilege('qa_readonly', t, 'SELECT')          AS select_ca_bang,
       has_any_column_privilege('qa_readonly', t, 'SELECT')     AS select_mot_so_cot,
       has_table_privilege('qa_readonly', t, 'INSERT,UPDATE,DELETE,TRUNCATE') AS co_quyen_ghi
FROM unnest(ARRAY['users', 'refresh_tokens', 'user_tokens', 'idempotency_keys', 'orders', 'products']) AS t;
```

```sql
SELECT has_schema_privilege('qa_readonly', 'public', 'CREATE')                 AS tao_doi_tuong_trong_public,
       has_database_privilege('qa_readonly', current_database(), 'TEMPORARY') AS tao_bang_tam,
       has_database_privilege('qa_readonly', current_database(), 'CREATE')    AS tao_schema;
```

**Vì sao:** test phân quyền phải chứng minh cả **được phép** (đọc cột thường) lẫn **bị cấm** (đọc hash, đọc token, ghi). `SELECT *` bị từ chối vì quyền trên `users` được cấp **theo cột**: `*` bao gồm `password_hash`. Khối `DO` biến danh sách kiểm tra thành bộ test tự động dùng được trong CI (đổi `RAISE WARNING` thành `RAISE EXCEPTION` để pipeline fail). Các hàm `has_*_privilege` kiểm tra quyền mà không cần thử lệnh thật.

**Điểm dễ bỏ sót:** quyền ở mức **schema**. Kết quả đúng là khối `DO` không báo FAIL ở lệnh `CREATE TABLE qa_probe` và `tao_doi_tuong_trong_public = false`. Nếu ra `true`, user "chỉ đọc" tạo được bảng, view, hàm trong schema `public`: vượt REQ-DATA-06 và có thể tạo đối tượng mạo danh, che hàm trong `search_path` (lớp lỗ hổng CVE-2018-1058). Từ PostgreSQL 15, `PUBLIC` mặc định không còn quyền CREATE trên `public`, nhưng một script dựng lại DB chạy `GRANT ALL ON SCHEMA public TO public` sẽ âm thầm trả lại quyền này. Cách sửa: `REVOKE CREATE ON SCHEMA public FROM PUBLIC;` ngay sau khi tạo schema (ShopQA đã làm trong `backend/src/db/reset.js`). Quyền tạo bảng tạm (`TEMPORARY`) là mặc định, chấp nhận được.

**Lỗi hay gặp:** chỉ test các lệnh bị cấm mà quên test lệnh được phép (user bị khóa hết quyền cũng "pass"); test bằng user `shopqa` rồi kết luận về `qa_readonly`; quên quyền ở mức schema/database.

### SQL-L07 · Che dữ liệu cá nhân khi chia sẻ dữ liệu (PII masking)

```sql
SELECT left(md5('shopqa-2026-salt-bi-mat:' || u.id), 10)                     AS ma_khach,
       regexp_replace(u.email, '^(.)[^@]*(@.*)$', '\1***\2')                   AS email_che,
       split_part(u.full_name, ' ', 1) || ' '
         || left(split_part(u.full_name, ' ', 2), 1) || '***'                   AS ten_che,
       CASE WHEN u.phone IS NULL THEN NULL
            ELSE left(u.phone, 3) || repeat('*', length(u.phone) - 5) || right(u.phone, 2) END AS sdt_che,
       o.code, o.status, o.payment_method, o.total,
       to_char(o.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD')      AS ngay_dat_vn,
       o.shipping_address - 'receiverName' - 'phone' - 'street' - 'ward'        AS dia_chi_giao
FROM orders o
JOIN users u ON u.id = o.user_id
ORDER BY o.created_at DESC
LIMIT 50;
```

```sql
-- Tự kiểm tra trước khi gửi: không dòng nào còn email/sđt/số nhà thật
WITH xuat AS (
  SELECT regexp_replace(u.email, '^(.)[^@]*(@.*)$', '\1***\2') AS email_che,
         left(u.phone, 3) || repeat('*', length(u.phone) - 5) || right(u.phone, 2) AS sdt_che,
         o.shipping_address - 'receiverName' - 'phone' - 'street' - 'ward' AS dia_chi_giao,
         u.email, u.phone, o.shipping_address->>'street' AS street
  FROM orders o JOIN users u ON u.id = o.user_id
)
SELECT count(*) FILTER (WHERE email_che = email)                      AS email_lo,
       count(*) FILTER (WHERE sdt_che = phone)                        AS sdt_lo,
       count(*) FILTER (WHERE dia_chi_giao::text LIKE '%' || street || '%') AS so_nha_lo
FROM xuat;
```

**Vì sao:**
- **Giả danh ổn định (pseudonymization):** cùng khách luôn ra cùng `ma_khach`, nên bên nhận vẫn phân tích được hành vi theo khách (đếm đơn/khách) mà không biết là ai. "Muối" (salt) phải bí mật và không gửi kèm, nếu không người nhận băm lại danh sách id/email để dò ngược. `md5` đủ cho mục đích đổi tên; với yêu cầu cao hơn dùng HMAC (`pgcrypto`).
- **Che một phần** giữ được định dạng để kiểm tra hiển thị (UI, CSV) nhưng không lộ dữ liệu. Họ tên che theo đúng quy tắc hiển thị đánh giá REQ-REV-05 (`Nguyễn V***`).
- **Giảm độ chi tiết (generalization):** chỉ giữ quận/thành phố, ngày thay vì giờ phút. Toán tử `jsonb - 'khóa'` bỏ khóa khỏi JSON.
- Không bao giờ xuất `password_hash`, token, `idempotency_keys.response_body` (chứa dữ liệu đơn); `qa_readonly` đã bị chặn đọc các cột/bảng này.
- Ghi chú pháp lý: dữ liệu cá nhân của khách hàng Việt Nam thuộc phạm vi Nghị định 13/2023/NĐ-CP và Luật Bảo vệ dữ liệu cá nhân; chia sẻ dữ liệu thật cho bên thứ ba (kể cả "chỉ để test") cần cơ sở pháp lý, tốt nhất là không chia sẻ dữ liệu thật.

**Lỗi hay gặp:** chỉ che cột chính mà quên dữ liệu cá nhân trong JSONB (`shipping_address`, `notifications.data`, `audit_logs.before/after`); băm không có salt; giữ quá nhiều thuộc tính hiếm (thành phố nhỏ + ngày + tổng tiền lẻ) khiến vẫn nhận diện được người (cần đánh giá k-anonymity).

### SQL-L08 · Bộ "data health check" chạy trong CI

Chạy toàn bộ file [data_health_check.sql](data_health_check.sql):

```bash
# Trong container DB (kết nối qua socket nội bộ, không cần mật khẩu)
docker compose exec -T db psql -U qa_readonly -d shopqa -f - < docs/sql/data_health_check.sql

# Cổng CI: chỉ in các dòng vi phạm; có dòng = fail
out=$(docker compose exec -T db psql -U qa_readonly -d shopqa -qAt -v ON_ERROR_STOP=1 -f - < docs/sql/data_health_check.sql)
if [ -n "$out" ]; then echo "$out"; exit 1; fi

# Từ máy host (cần psql): PGPASSWORD='Readonly@123' psql -h localhost -U qa_readonly -d shopqa -qAt -v ON_ERROR_STOP=1 -f docs/sql/data_health_check.sql
```

Trên dữ liệu seed, file trả 9 dòng, tất cả thuộc dữ liệu legacy (REQ-DATA-07). Một pipeline không thể "luôn đỏ", nên cổng CI cần **danh sách lỗi đã biết** (known issues) và chỉ fail khi có vi phạm **mới**:

```sql
DO $$
DECLARE
  -- Known issues: dữ liệu legacy cố ý lỗi (REQ-DATA-07). Mỗi mục nên gắn mã ticket và ngày hết hạn.
  da_biet  text[] := ARRAY['LEG0001', 'LEG0002', 'LEG0003', 'LEG0004', 'LG-001'];
  so_moi   int;
  chi_tiet text;
BEGIN
  WITH vi_pham AS (
    SELECT 'REQ-DATA-01' AS rule, o.code AS ref FROM orders o
    WHERE o.total <> o.subtotal - o.discount + o.shipping_fee
    UNION ALL
    SELECT 'REQ-DATA-01', o.code FROM orders o LEFT JOIN order_items i ON i.order_id = o.id
    GROUP BY o.id, o.code, o.subtotal HAVING o.subtotal <> COALESCE(sum(i.line_total), 0)
    UNION ALL
    SELECT 'REQ-DATA-01', o.code FROM order_items i JOIN orders o ON o.id = i.order_id
    WHERE i.line_total <> i.unit_price * i.quantity
    UNION ALL
    SELECT 'REQ-DATA-02', p.sku FROM products p
    LEFT JOIN (SELECT product_id, sum(change) AS s FROM inventory_movements GROUP BY 1) m ON m.product_id = p.id
    WHERE p.stock <> COALESCE(m.s, 0)
    UNION ALL
    SELECT 'REQ-DATA-03', c.code FROM coupons c LEFT JOIN coupon_usages u ON u.coupon_id = c.id
    GROUP BY c.id, c.code, c.used_count HAVING c.used_count <> count(u.id)
    UNION ALL
    SELECT 'REQ-CPN-05', o.code FROM coupon_usages u JOIN orders o ON o.id = u.order_id
    WHERE o.status = 'CANCELLED'
    UNION ALL
    SELECT 'REQ-PAY-01', o.code FROM payments p JOIN orders o ON o.id = p.order_id
    WHERE p.amount <> o.total
  )
  SELECT count(*), string_agg(rule || ':' || ref, ', ')
  INTO so_moi, chi_tiet
  FROM vi_pham
  WHERE ref <> ALL (da_biet);

  IF so_moi > 0 THEN
    RAISE EXCEPTION 'DATA HEALTH CHECK FAILED: % vi phạm mới: %', so_moi, chi_tiet;
  END IF;
  RAISE NOTICE 'DATA HEALTH CHECK PASSED (bỏ qua % known issue)', cardinality(da_biet);
END $$;
```

**Vì sao (thiết kế của data_health_check.sql):**
- **Mỗi check trả 0 dòng khi lành**, cùng 4 cột `check_id, rule, ref, detail`: đọc kết quả không cần hiểu SQL; dòng nào xuất hiện là một vi phạm cụ thể, có mã requirement để truy vết.
- **Một snapshot** (`REPEATABLE READ READ ONLY`): các check nhìn cùng một thời điểm dù app đang ghi; `READ ONLY` đảm bảo script không thể sửa dữ liệu.
- **Chạy bằng user chỉ đọc**: đúng nguyên tắc quyền tối thiểu; nếu cần bảng bị chặn (`idempotency_keys`) thì tách thành bộ riêng chạy bằng user khác.
- **Tránh check phụ thuộc thời gian thực** (ví dụ "đơn chờ thanh toán quá 15 phút") trong bộ chính: job chạy mỗi 30 giây nên kết quả dao động, gây fail ngẫu nhiên; đưa chúng vào bộ giám sát riêng có ngưỡng chịu đựng.
- **Khi nào chạy:** sau mỗi lượt E2E/API test (bắt bug làm hỏng dữ liệu mà response vẫn "đẹp"), sau mỗi migration, và hằng đêm trên môi trường staging. Kết quả nên xuất thành báo cáo (JUnit/HTML) để theo dõi xu hướng.
- **Known issues** phải dựa trên định danh ổn định (mã đơn, SKU), có người chịu trách nhiệm và hạn xử lý; danh sách chỉ được phép **ngắn lại**.

**Lỗi hay gặp:** CI fail vĩnh viễn vì dữ liệu legacy nên cả nhóm tắt luôn check; check viết bằng user có quyền ghi và lỡ chứa lệnh sửa dữ liệu; known issue theo `id` tự tăng (đổi sau mỗi lần reset).

### SQL-L09 · Kiểm tra hồi quy schema sau migration

```sql
SELECT conrelid::regclass AS bang, conname AS ten,
       CASE contype WHEN 'p' THEN 'PRIMARY KEY' WHEN 'f' THEN 'FOREIGN KEY' WHEN 'u' THEN 'UNIQUE'
                    WHEN 'c' THEN 'CHECK' WHEN 'x' THEN 'EXCLUDE' END AS loai,
       pg_get_constraintdef(oid) AS dinh_nghia
FROM pg_constraint
WHERE connamespace = 'public'::regnamespace
ORDER BY conrelid::regclass::text, loai, ten;
```

```sql
-- "Dấu vân tay" schema: chạy trước và sau migration, so sánh 4 mã
SELECT
  (SELECT md5(string_agg(conrelid::regclass::text || '|' || conname || '|' || pg_get_constraintdef(oid), E'\n'
                         ORDER BY conrelid::regclass::text, conname))
     FROM pg_constraint WHERE connamespace = 'public'::regnamespace)                          AS md5_constraint,
  (SELECT md5(string_agg(c.relname || '.' || a.attname || ':' || format_type(a.atttypid, a.atttypmod)
                         || ':' || CASE WHEN a.attnotnull THEN 'NOT NULL' ELSE 'NULL' END, E'\n'
                         ORDER BY c.relname, a.attnum))
     FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
     WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
       AND a.attnum > 0 AND NOT a.attisdropped)                                               AS md5_cot,
  (SELECT md5(string_agg(indexdef, E'\n' ORDER BY indexname))
     FROM pg_indexes WHERE schemaname = 'public')                                            AS md5_index,
  (SELECT md5(string_agg(pg_get_triggerdef(t.oid), E'\n' ORDER BY t.tgname))
     FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
     WHERE c.relnamespace = 'public'::regnamespace AND NOT t.tgisinternal)                    AS md5_trigger;
```

```sql
-- Hồi quy 1: cột tiền không được là số thực (float làm sai từng đồng)
SELECT c.relname AS bang, a.attname AS cot, format_type(a.atttypid, a.atttypmod) AS kieu
FROM pg_attribute a
JOIN pg_class c ON c.oid = a.attrelid
WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
  AND a.attnum > 0 AND NOT a.attisdropped
  AND a.attname ~ '(price|total|amount|discount|fee)'
  AND format_type(a.atttypid, a.atttypmod) NOT IN ('integer', 'bigint');
```

```sql
-- Hồi quy 2: khóa ngoại không có index hỗ trợ (JOIN/xóa cha sẽ quét toàn bảng con)
SELECT con.conrelid::regclass AS bang, a.attname AS cot_fk, con.confrelid::regclass AS bang_cha
FROM pg_constraint con
JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = con.conkey[1]
WHERE con.contype = 'f'
  AND con.connamespace = 'public'::regnamespace
  AND NOT EXISTS (SELECT 1 FROM pg_index i
                  WHERE i.indrelid = con.conrelid
                    AND i.indkey[0] = con.conkey[1])        -- cột FK đứng đầu một index nào đó
ORDER BY con.conrelid::regclass::text, a.attname;
```

**Vì sao:** migration hỏng thường không làm app lỗi ngay: một CHECK bị gỡ, một cột đổi từ `NOT NULL` sang `NULL`, một index biến mất chỉ lộ ra sau vài tuần. So sánh "dấu vân tay" trước/sau là cách rẻ để phát hiện **mọi** thay đổi schema; khi mã khác nhau mới chạy các câu chi tiết để xem khác ở đâu (lưu kết quả câu 1 thành file và `diff`). Dùng catalog `pg_catalog` (`pg_attribute`, `pg_trigger`) thay vì `information_schema.columns/triggers` vì các view `information_schema` **lọc theo quyền** của user đang chạy: với `qa_readonly` sẽ thiếu cột `password_hash` và thiếu toàn bộ trigger, làm dấu vân tay khác nhau chỉ vì đổi user. Câu "khóa ngoại thiếu index" là đầu vào để thảo luận với dev (không phải FK nào cũng cần index: bảng nhỏ, ít xóa cha).

**Lỗi hay gặp:** `string_agg` không có `ORDER BY` (thứ tự ngẫu nhiên → mã đổi dù schema không đổi); so sánh tên constraint tự sinh giữa hai DB tạo theo cách khác nhau; chỉ kiểm tra bảng mà quên view/trigger/function.

### SQL-L10 · Dữ liệu giống production: khối lượng lớn và ẩn danh

```sql
-- Kết nối: shopqa
BEGIN;
SELECT setseed(0.42);   -- random() cho cùng dãy số mỗi lần chạy → dữ liệu lặp lại được

INSERT INTO products (id, sku, name, slug, description, category_id, price, stock, status, created_at, updated_at)
SELECT 1000000 + g,                                                     -- id tường minh: không tiêu hao sequence
       'PERF-' || lpad(g::text, 5, '0'),
       (ARRAY['Điện thoại', 'Laptop', 'Tai nghe', 'Áo thun', 'Nồi chiên', 'Sách'])[1 + floor(random() * 6)::int]
         || ' giả lập ' || (ARRAY['Nova', 'Lumi', 'Orion', 'Zeta'])[1 + floor(random() * 4)::int] || ' ' || g,
       'perf-' || g,
       'Dữ liệu sinh tự động cho test hiệu năng',
       (ARRAY[2, 3, 4, 6, 7, 9, 10, 12, 13])[1 + floor(random() * 9)::int],
       (1 + floor(random() * 500)::int) * 10000,
       floor(random() * 200)::int,
       'active',
       now() - random() * interval '365 days',
       now()
FROM generate_series(1, 20000) AS g;

SELECT count(*) AS so_san_pham FROM products;

EXPLAIN (ANALYZE, BUFFERS)
SELECT id, sku, name FROM products
WHERE f_unaccent(lower(name)) LIKE '%dien thoai gia lap nova 1999%';

CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX ix_products_name_trgm ON products USING gin (f_unaccent(lower(name)) gin_trgm_ops);

EXPLAIN (ANALYZE, BUFFERS)
SELECT id, sku, name FROM products
WHERE f_unaccent(lower(name)) LIKE '%dien thoai gia lap nova 1999%';
ROLLBACK;
```

**Vì sao (thực hành):** với 20.050 dòng, lần EXPLAIN đầu là `Seq Scan` gọi `f_unaccent` trên từng dòng (`Rows Removed by Filter` ≈ 20.000). Sau khi tạo index, planner **tự** chọn `Bitmap Index Scan on ix_products_name_trgm` mà không cần tắt seqscan như SQL-S15, thời gian thực thi giảm rõ: index chỉ đáng giá khi dữ liệu đủ lớn, nên test hiệu năng (REQ-NFR-01) trên DB 50 sản phẩm không chứng minh được gì. `setseed` giúp hai lần chạy sinh cùng bộ dữ liệu (so sánh trước/sau được); chèn `id` tường minh để ROLLBACK không để lại "lỗ" trong sequence của bảng dùng chung.

**Thảo luận: chiến lược dữ liệu giống production**

| Cách | Ưu | Nhược / rủi ro | Dùng khi |
|---|---|---|---|
| Sinh dữ liệu tổng hợp (như trên) | Không có dữ liệu thật; lặp lại được; tùy ý khối lượng | Phân bố không giống thật (sản phẩm bán chạy, giờ cao điểm) nếu không mô phỏng có chủ đích | Test hiệu năng, test tải, CI |
| Lấy tập con production + che dữ liệu (SQL-L07) | Phân bố, ca lạ, dữ liệu bẩn giống thật | Phải giữ toàn vẹn tham chiếu khi cắt tập con; rủi ro lộ dữ liệu nếu che thiếu; cần phê duyệt pháp lý | Tái hiện bug production, test migration |
| Bản sao production đầy đủ | Giống thật nhất | Rủi ro bảo mật/pháp lý cao nhất, tốn chi phí | Hầu như không nên cho môi trường test |

Nguyên tắc: (1) không bao giờ đưa `password_hash`, token, dữ liệu thẻ vào môi trường test; (2) che dữ liệu **tất định** (cùng đầu vào → cùng đầu ra) để giữ quan hệ giữa các bảng; (3) mô phỏng phân bố quan trọng (ví dụ 20% sản phẩm chiếm 80% đơn, giờ cao điểm tối) vì hiệu năng phụ thuộc phân bố chứ không chỉ khối lượng; (4) giữ nguyên ca biên đã biết (tên dài 200 ký tự, emoji, ký tự HTML, giá lẻ như `AC-009`); (5) chạy `data_health_check.sql` trên bộ dữ liệu sinh ra: dữ liệu test vi phạm bất biến sẽ tạo bug giả; (6) quy trình làm mới định kỳ, có người phê duyệt, có nhật ký truy cập.

**Lỗi hay gặp:** sinh dữ liệu bằng vòng lặp INSERT từng dòng (chậm hơn `generate_series` hàng trăm lần); dùng `random()` không `setseed` nên mỗi lần đo một bộ dữ liệu khác; quên `ANALYZE` sau khi nạp dữ liệu thật (thống kê cũ làm planner chọn sai kế hoạch); `ANALYZE` trên DB dùng chung trong transaction rồi ROLLBACK vẫn để lại số ước lượng `reltuples` mới, vì phần này PostgreSQL ghi tại chỗ, không theo transaction. Tương tự, ROLLBACK không "trả lại" dung lượng: 20.000 dòng đã chèn thành dòng chết, file bảng `products` phình (~8 MB thay vì vài trang) cho tới khi autovacuum dọn, và trong lúc đó kế hoạch thực thi của mọi người trên DB dùng chung thay đổi (xem SQL-S15). Thí nghiệm khối lượng lớn nên làm trên DB riêng; nếu buộc phải làm trên DB dùng chung thì chạy `VACUUM (ANALYZE) products;` (user chủ bảng) ngay sau đó.
