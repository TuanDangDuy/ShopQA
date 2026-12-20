# Luyện SQL với ShopQA

Tài liệu dành cho QA (Junior → Senior → Lead) luyện kiểm thử cơ sở dữ liệu trên ShopQA. CSDL: **PostgreSQL 16**, DB `shopqa`.

| File | Nội dung |
|---|---|
| [SQL_EXERCISES.md](SQL_EXERCISES.md) | 53 bài tập: Junior `SQL-J01…J13`, Mid `SQL-M01…M14`, Senior `SQL-S01…S16`, Lead `SQL-L01…L10` |
| [SQL_ANSWERS.md](SQL_ANSWERS.md) | Đáp án tham khảo theo mã bài, kèm giải thích và lỗi hay gặp |
| [data_health_check.sql](data_health_check.sql) | Bộ kiểm tra toàn vẹn dữ liệu (22 check, mỗi check gắn mã REQ-DATA/REQ-…) chạy được trong CI |
| README.md (file này) | Cách kết nối, sơ đồ ERD, từ điển dữ liệu |

Đặc tả nghiệp vụ (các mã `REQ-…`): [../SPEC.md](../SPEC.md), mục 14 "Dữ liệu và toàn vẹn".

---

## 1. Kết nối

### 1.1 Tài khoản DB

| User | Mật khẩu | Quyền | Dùng khi |
|---|---|---|---|
| `qa_readonly` | `Readonly@123` | Chỉ `SELECT`; **không** đọc được `users.password_hash`, `refresh_tokens`, `user_tokens`, `idempotency_keys` | **Mặc định cho mọi bài tập** |
| `shopqa` | `shopqa` | Toàn quyền (user của ứng dụng) | Chỉ các khối đáp án có dòng `-- Kết nối: shopqa`, luôn bọc `BEGIN; … ROLLBACK;` |

DB: `shopqa` · Host từ máy bạn: `localhost` · Cổng: `5432`.

### 1.2 Adminer (trình duyệt, không cần cài gì)

1. Mở http://localhost:8080
2. Điền:
   - **Hệ quản trị (System):** `PostgreSQL`
   - **Máy chủ (Server):** `db` (tên service trong `docker-compose.yml`; Adminer chạy trong mạng Docker nên **không** dùng `localhost`)
   - **Người dùng / Mật khẩu:** `qa_readonly` / `Readonly@123` (hoặc `shopqa` / `shopqa`)
   - **Cơ sở dữ liệu:** `shopqa`
3. Chọn **Lệnh SQL (SQL command)**, dán câu lệnh, bấm **Execute**.

Lưu ý với Adminer:
- Mọi câu lệnh trong một lần bấm Execute chạy trên cùng một kết nối, nên một khối `BEGIN; … ROLLBACK;` dán trọn vẹn sẽ chạy đúng.
- Mỗi lần bấm Execute là một **kết nối mới**, và transaction còn mở bị hủy khi trang tải xong. Vì vậy không làm được các bài 2 phiên (SQL-L04, SQL-L05) bằng Adminer; dùng `psql` hoặc DBeaver/pgAdmin.

### 1.3 DBeaver / pgAdmin

| Trường | Giá trị |
|---|---|
| Host | `localhost` |
| Port | `5432` |
| Database | `shopqa` |
| Username / Password | `qa_readonly` / `Readonly@123` (hoặc `shopqa` / `shopqa`) |

- **DBeaver:** *Database → New Database Connection → PostgreSQL*. Muốn mỗi tab SQL là một phiên riêng (bài 2 phiên), bật *Connection settings → Initialization → Open separate connection for each editor*. Chạy cả khối `BEGIN … ROLLBACK` bằng *Execute SQL Script* (Alt+X).
- **pgAdmin:** *Register → Server*: tab *Connection* điền như bảng trên. Mỗi *Query Tool* là một phiên riêng.

### 1.4 psql

```bash
# Trong container DB (không cần cài psql trên máy; kết nối qua socket nội bộ nên không hỏi mật khẩu)
docker compose exec db psql -U shopqa shopqa
docker compose exec db psql -U qa_readonly shopqa

# Chạy file health check
docker compose exec -T db psql -U qa_readonly -d shopqa -f - < docs/sql/data_health_check.sql

# Từ máy host nếu đã cài psql (hoặc PostgreSQL chạy trực tiếp trên máy, không qua Docker)
psql "postgres://qa_readonly:Readonly%40123@localhost:5432/shopqa"
```

Lệnh psql hay dùng: `\dt` (danh sách bảng), `\d orders` (cấu trúc bảng), `\x` (hiển thị dọc), `\timing` (đo thời gian), `\q` (thoát).

### 1.5 Chuỗi kết nối cho code tự động hóa

| Ngôn ngữ / công cụ | Chuỗi kết nối |
|---|---|
| Node (`pg`), Python (`psycopg`), Playwright… | `postgres://qa_readonly:Readonly%40123@localhost:5432/shopqa` (ký tự `@` trong mật khẩu phải viết `%40`) |
| Java (JDBC), JMeter | `jdbc:postgresql://localhost:5432/shopqa`, user/password điền riêng |

### 1.6 Quy tắc an toàn

1. Mặc định dùng `qa_readonly`. Chỉ đổi sang `shopqa` khi bài yêu cầu.
2. Mọi lệnh ghi (`INSERT/UPDATE/DELETE/CREATE`) bằng `shopqa` đặt trong `BEGIN; … ROLLBACK;`. Kiểm tra bằng `SELECT` **trước** `ROLLBACK`.
3. Lệnh lỗi giữa transaction làm mọi lệnh sau báo `current transaction is aborted`: chạy `ROLLBACK;` rồi làm lại.
4. Sequence (id tự tăng, `order_code_seq`) **không** lùi khi ROLLBACK. Đừng viết test phụ thuộc giá trị id.
5. Muốn đưa dữ liệu về ban đầu, gọi `POST http://localhost:4000/api/v1/test/reset` với header `X-Test-Key: qa-secret-key`. Schema bị xóa và tạo lại trong vài giây, nên các kết nối đang mở sẽ gặp lỗi; hãy kết nối lại.
6. Hiển thị thời gian phụ thuộc `TimeZone` của phiên. Kiểm tra bằng `SHOW TimeZone;`:
   - DB trong Docker mặc định là `UTC`;
   - DBeaver thường đặt theo giờ máy (`+07`);
   - PostgreSQL cài thẳng trên máy thì theo máy.

   Luôn viết rõ `created_at AT TIME ZONE 'Asia/Ho_Chi_Minh'` khi cần "ngày Việt Nam".

---

## 2. Sơ đồ quan hệ (ERD)

Đường liền là khóa ngoại thật. Đường đứt là tham chiếu "mềm" **không có khóa ngoại**: DB không bảo vệ, nên cần kiểm tra mồ côi (SQL-L03). Cột `PK` là khóa chính, `FK` là khóa ngoại, `UK` là duy nhất. Sơ đồ chỉ liệt kê các cột chính; đầy đủ xem `backend/src/db/schema.sql` hoặc câu truy vấn ở mục 4.

```mermaid
erDiagram
    users {
        int id PK
        varchar email UK "duy nhất theo lower(email)"
        text password_hash "qa_readonly không đọc được"
        varchar full_name
        varchar phone
        varchar role "customer, staff, admin"
        varchar status "active, blocked"
        timestamptz email_verified_at "NULL = chưa xác thực"
        int failed_login_count
        timestamptz locked_until
        timestamptz last_login_at
        timestamptz created_at
    }
    refresh_tokens {
        int id PK
        int user_id FK
        char token_hash UK "SHA-256, không lưu token gốc"
        uuid family_id "phát hiện dùng lại token"
        timestamptz expires_at
        timestamptz revoked_at
    }
    user_tokens {
        int id PK
        int user_id FK
        varchar type "VERIFY_EMAIL, RESET_PASSWORD"
        char token_hash UK
        timestamptz expires_at
        timestamptz used_at
    }
    addresses {
        int id PK
        int user_id FK
        varchar receiver_name
        varchar phone
        varchar street
        varchar ward
        varchar district
        varchar city
        boolean is_default "tối đa 1 dòng true mỗi user"
    }
    categories {
        int id PK
        varchar name
        varchar slug UK
        int parent_id FK "NULL = danh mục gốc"
        int sort_order
    }
    products {
        int id PK
        varchar sku UK
        varchar name
        varchar slug UK
        int category_id FK
        int price "VND, lớn hơn 0"
        int sale_price "NULL hoặc nhỏ hơn price"
        int stock "không âm"
        varchar status "active, inactive"
        numeric rating_avg
        int rating_count
        timestamptz created_at
        timestamptz deleted_at "khác NULL = xóa mềm"
    }
    product_price_history {
        int id PK
        int product_id FK
        int old_price
        int new_price
        int old_sale_price
        int new_sale_price
        timestamptz changed_at
    }
    inventory_movements {
        int id PK
        int product_id FK
        int change "dương = nhập, âm = xuất"
        varchar reason "INITIAL, ORDER, CANCEL, ADJUST"
        int ref_order_id "không có FK"
        int created_by FK
        timestamptz created_at
    }
    carts {
        int id PK
        int user_id FK, UK
        varchar coupon_code "không có FK"
        timestamptz updated_at
    }
    cart_items {
        int cart_id PK, FK
        int product_id PK, FK
        int quantity "lớn hơn 0"
        timestamptz added_at
    }
    coupons {
        int id PK
        varchar code UK
        varchar type "PERCENT, FIXED, FREESHIP"
        int value
        int max_discount
        int min_order_value
        timestamptz starts_at
        timestamptz ends_at
        int usage_limit "NULL = không giới hạn"
        int used_count
        int per_user_limit
        boolean active
    }
    orders {
        int id PK
        varchar code UK "SQ + yyMMdd giờ VN + 5 số"
        int user_id FK
        varchar status "PENDING_PAYMENT, CONFIRMED, SHIPPING, DELIVERED, CANCELLED"
        varchar payment_method "COD, CARD"
        int subtotal
        int discount
        int shipping_fee
        int total "subtotal - discount + shipping_fee"
        varchar coupon_code "không có FK"
        jsonb shipping_address "ảnh chụp lúc đặt"
        timestamptz paid_at
        timestamptz delivered_at
        timestamptz cancelled_at
        varchar cancel_reason
        timestamptz created_at
    }
    order_items {
        int id PK
        int order_id FK
        int product_id FK
        varchar product_name "ảnh chụp lúc đặt"
        varchar sku "ảnh chụp lúc đặt"
        int unit_price "giá lúc đặt"
        int quantity
        int line_total "unit_price x quantity"
    }
    order_status_history {
        int id PK
        int order_id FK
        varchar from_status "NULL ở dòng đầu tiên"
        varchar to_status
        int changed_by FK
        varchar note
        timestamptz created_at
    }
    coupon_usages {
        int id PK
        int coupon_id FK
        int user_id FK
        int order_id FK
        timestamptz used_at
    }
    payments {
        uuid id PK
        int order_id FK
        int amount
        varchar status "PENDING, SUCCEEDED, FAILED, REFUNDED"
        varchar failure_reason
        char card_last4
        varchar provider_ref
        timestamptz created_at
    }
    webhook_events {
        int id PK
        varchar event_id "không unique: mỗi lần nhận 1 dòng"
        varchar type
        jsonb payload "data.paymentId trỏ tới payments.id"
        boolean signature_valid
        varchar result "PROCESSED, DUPLICATE, REJECTED, IGNORED"
        varchar error
        timestamptz received_at
    }
    idempotency_keys {
        int user_id PK, FK
        varchar key PK
        char request_hash
        varchar status "PROCESSING, COMPLETED"
        int response_status
        jsonb response_body
        timestamptz created_at
    }
    reviews {
        int id PK
        int product_id FK "UNIQUE cùng user_id"
        int user_id FK
        smallint rating "1 đến 5"
        varchar comment
        timestamptz created_at
    }
    notifications {
        int id PK
        int user_id FK
        varchar type
        varchar title
        varchar body
        jsonb data "orderCode, ..."
        timestamptz read_at "NULL = chưa đọc"
        timestamptz created_at
    }
    audit_logs {
        int id PK
        int actor_id FK
        varchar action
        varchar entity
        varchar entity_id
        jsonb before
        jsonb after
        timestamptz created_at
    }

    users ||--o{ refresh_tokens : "user_id CASCADE"
    users ||--o{ user_tokens : "user_id CASCADE"
    users ||--o{ addresses : "user_id CASCADE"
    users ||--o| carts : "user_id CASCADE"
    carts ||--o{ cart_items : "cart_id CASCADE"
    products ||--o{ cart_items : "product_id"
    categories |o--o{ categories : "parent_id"
    categories ||--o{ products : "category_id"
    products ||--o{ product_price_history : "product_id"
    products ||--o{ inventory_movements : "product_id"
    users |o--o{ inventory_movements : "created_by"
    users ||--o{ orders : "user_id"
    orders ||--o{ order_items : "order_id CASCADE"
    products ||--o{ order_items : "product_id"
    orders ||--o{ order_status_history : "order_id CASCADE"
    users |o--o{ order_status_history : "changed_by"
    coupons ||--o{ coupon_usages : "coupon_id"
    users ||--o{ coupon_usages : "user_id"
    orders ||--o{ coupon_usages : "order_id CASCADE"
    orders ||--o{ payments : "order_id"
    users ||--o{ idempotency_keys : "user_id CASCADE"
    products ||--o{ reviews : "product_id"
    users ||--o{ reviews : "user_id"
    users ||--o{ notifications : "user_id CASCADE"
    users |o--o{ audit_logs : "actor_id"

    orders |o..o{ inventory_movements : "ref_order_id, không FK"
    coupons |o..o{ orders : "coupon_code = code, không FK"
    coupons |o..o{ carts : "coupon_code = code, không FK"
    payments |o..o{ webhook_events : "payload paymentId, không FK"
```

Tổng: 21 bảng, 25 khóa ngoại (`CASCADE` = xóa cha thì xóa luôn con; không ghi gì = `NO ACTION`, tức là xóa cha khi còn con sẽ bị chặn với lỗi `23503`). Thứ tự xóa an toàn khi dọn dữ liệu test: xem SQL-L02 và SQL-L03.

---

## 3. Từ điển dữ liệu

Quy ước chung:
- Tiền là `integer` VND (không có số lẻ, không dùng số thực).
- Thời gian là `timestamptz`, lưu theo UTC.
- "Số dòng" là số dòng ngay sau `POST /test/reset`. Dữ liệu sinh bằng bộ sinh số cố định nên các con số này ổn định, còn ngày giờ được tính lùi từ lúc reset.

### 3.1 Người dùng và xác thực

**`users`**: tài khoản khách hàng (`customer`), nhân viên (`staff`) và quản trị (`admin`). Số dòng: 40 (1 admin, 1 staff, 38 customer).
- **Cột chính:**
  - `email` là duy nhất không phân biệt hoa thường (unique index `ux_users_email_lower` trên `lower(email)`).
  - `password_hash` là bcrypt.
  - `status` có giá trị `active` hoặc `blocked`.
  - `email_verified_at` là NULL khi chưa xác thực; khi đó không đặt hàng được.
  - `failed_login_count` và `locked_until` dùng để tạm khóa khi đăng nhập sai nhiều lần.
- **REQ:** AUTH, ACC, DATA-05/06.
- **Lưu ý:**
  - `qa_readonly` được cấp quyền **theo cột** (12/13 cột, trừ `password_hash`), nên `SELECT *` báo lỗi `42501`; hãy liệt kê cột cụ thể.
  - Tài khoản đặc biệt: `unverified@` (chưa xác thực), `blocked@` (bị khóa), `legacy@` (dữ liệu cũ cố ý sai).
  - Khách chưa có địa chỉ: `customer03`, `blocked`.

**`refresh_tokens`**: refresh token đang hiệu lực / đã thu hồi. Số dòng: 0.
- **Cột chính:** `token_hash` (SHA-256 của token, không lưu token gốc), `family_id` (chuỗi token sinh ra từ cùng một lần đăng nhập; dùng lại token cũ thì thu hồi cả họ), `expires_at`, `revoked_at`.
- **REQ:** AUTH (token).
- **Lưu ý:** `qa_readonly` không đọc được.

**`user_tokens`**: token xác thực email và đặt lại mật khẩu. Số dòng: 0.
- **Cột chính:** `type` (`VERIFY_EMAIL`, `RESET_PASSWORD`), `token_hash`, `expires_at`, `used_at` (dùng 1 lần).
- **REQ:** AUTH (đăng ký, quên mật khẩu).
- **Lưu ý:** `qa_readonly` không đọc được.

**`addresses`**: sổ địa chỉ giao hàng của khách. Số dòng: 37.
- **Cột chính:** `receiver_name`, `phone`, `street`, `ward`, `district`, `city`, `is_default`.
- **REQ:** ACC-05 (tối đa 5 địa chỉ, ràng buộc ở tầng ứng dụng), DATA-04.
- **Lưu ý:** unique index có điều kiện `ux_addresses_one_default` chặn địa chỉ mặc định thứ 2 (lỗi `23505`).

### 3.2 Danh mục, sản phẩm, kho

**`categories`**: cây danh mục 2 cấp. Số dòng: 13 (4 gốc, 9 con).
- **Cột chính:** `parent_id` (tự tham chiếu; NULL = gốc), `slug` (duy nhất), `sort_order`.
- **REQ:** CAT.
- **Lưu ý:** Duyệt cây bằng CTE đệ quy (SQL-S02).

**`products`**: sản phẩm. Số dòng: 50.
- **Cột chính:**
  - `sku` và `slug` là duy nhất.
  - `price` > 0; `sale_price` là NULL hoặc < `price` (CHECK `products_check`).
  - `stock` ≥ 0 (`products_stock_check`).
  - `status` có giá trị `active` hoặc `inactive`.
  - `deleted_at` khác NULL nghĩa là đã xóa mềm.
  - `rating_avg` và `rating_count` được tính lại sau mỗi đánh giá.
- **REQ:** CAT, ADM, DATA-02/05.
- **Lưu ý:**
  - "Đang hiển thị" = `status = 'active' AND deleted_at IS NULL`.
  - Ca biên: hết hàng `PH-005`, `FM-005`, `DC-004`; ngừng bán `AC-008`, `LG-001`; đã xóa mềm `DC-005`; `PH-006` chỉ còn 1 chiếc.
  - Tìm kiếm không dấu dùng `f_unaccent(lower(name))`.
  - Trigger `products_price_history` (BEFORE UPDATE) ghi lịch sử giá và cập nhật `updated_at`.

**`product_price_history`**: lịch sử đổi giá, do trigger ghi. Số dòng: 0.
- **Cột chính:** `old_price`/`new_price`, `old_sale_price`/`new_sale_price`, `changed_at`.
- **REQ:** ADM-05.
- **Lưu ý:** Chỉ ghi khi giá thật sự đổi (`IS DISTINCT FROM`); đổi tồn kho hay tên thì không ghi.

**`inventory_movements`**: sổ kho, mỗi lần tăng/giảm tồn là một dòng. Số dòng: 608.
- **Cột chính:**
  - `change` dương = nhập, âm = xuất.
  - `reason` có giá trị `INITIAL` (nhập đầu kỳ), `ORDER` (đặt hàng), `CANCEL` (hủy, trả kho) hoặc `ADJUST` (admin điều chỉnh).
  - `ref_order_id` là đơn liên quan.
  - `created_by` là người thao tác.
- **REQ:** DATA-02 (`stock = Σ change`).
- **Lưu ý:** `ref_order_id` **không có khóa ngoại**. Dữ liệu legacy: `LG-001` lệch (stock 5, Σ = 8) và `LEG0002` còn movement `ORDER` mà không có dòng đơn.

### 3.3 Giỏ hàng và mã giảm giá

**`carts`**: mỗi user tối đa 1 giỏ. Số dòng: 1.
- **Cột chính:** `user_id` (duy nhất), `coupon_code` (mã đang áp, không có FK).
- **REQ:** CART.
- **Lưu ý:** Sau reset chỉ `customer01` có giỏ: `FM-001` × 2, `AC-004` × 1.

**`cart_items`**: dòng trong giỏ. Số dòng: 2.
- **Cột chính:** khóa chính ghép (`cart_id`, `product_id`); `quantity` > 0.
- **REQ:** CART.
- **Lưu ý:** Cùng sản phẩm thêm 2 lần thì cộng dồn số lượng, không tạo dòng mới.

**`coupons`**: mã giảm giá. Số dòng: 10.
- **Cột chính:**
  - `code` là duy nhất, in hoa.
  - `type` có giá trị `PERCENT`, `FIXED` hoặc `FREESHIP`.
  - `value` (phần trăm hoặc số tiền), `max_discount` (trần giảm của mã %), `min_order_value`.
  - `starts_at` và `ends_at` là thời hạn.
  - `usage_limit` và `used_count` là giới hạn và số lượt đã dùng toàn hệ thống; `per_user_limit` là giới hạn mỗi khách; `active` cho biết mã còn hoạt động.
- **REQ:** CPN, PRC, DATA-03.
- **Lưu ý:**
  - Mã còn dùng được: `FREESHIP`, `GIAM50K`, `MOTLAN`, `SALE50`, `VIP100K`, `WELCOME10`.
  - Mã cố ý không hợp lệ: `HETHAN`, `SAPTOI`, `NGUNG`, `HETLUOT`.

**`coupon_usages`**: mỗi lần một đơn dùng mã. Số dòng: 76.
- **Cột chính:** `coupon_id`, `user_id`, `order_id`, `used_at`.
- **REQ:** CPN-05, DATA-03 (`used_count` = số dòng).
- **Lưu ý:** Hủy đơn phải xóa dòng và trả lượt. Legacy `LEG0004` đã hủy nhưng vẫn giữ lượt.

### 3.4 Đơn hàng và thanh toán

**`orders`**: đơn hàng. Số dòng: 254.
- **Cột chính:**
  - `code` gồm `SQ` + `yyMMdd` (ngày VN) + 5 số; dữ liệu legacy dùng `LEG0001…LEG0004`.
  - `status`; `payment_method` (`COD` hoặc `CARD`).
  - `subtotal`, `discount`, `shipping_fee`, `total`.
  - `coupon_code` (không có FK).
  - `shipping_address` (JSONB, **ảnh chụp** địa chỉ lúc đặt).
  - `paid_at`, `delivered_at`, `cancelled_at`, `cancel_reason`.
- **REQ:** ORD, PRC, PAY, DATA-01.
- **Lưu ý:**
  - Doanh thu chỉ tính `CONFIRMED`, `SHIPPING`, `DELIVERED` (ADM-10).
  - Luồng trạng thái: `PENDING_PAYMENT → CONFIRMED → SHIPPING → DELIVERED`; có thể hủy từ `PENDING_PAYMENT` hoặc `CONFIRMED`. Đơn COD tạo ra ở `CONFIRMED`.
  - Đơn CARD chưa thanh toán bị hủy sau 15 phút.

**`order_items`**: dòng sản phẩm của đơn. Số dòng: 499.
- **Cột chính:** `product_name`, `sku`, `unit_price` (**ảnh chụp** lúc đặt; admin đổi giá sau đó không ảnh hưởng), `quantity`, `line_total`.
- **REQ:** DATA-01.
- **Lưu ý:** Legacy: `LEG0002` không có dòng nào, `LEG0003` có `line_total` sai 1.000.

**`order_status_history`**: nhật ký chuyển trạng thái đơn. Số dòng: 855.
- **Cột chính:** `from_status` (NULL ở dòng tạo đơn), `to_status`, `changed_by` (NULL = hệ thống), `note`, `created_at`.
- **REQ:** ORD.
- **Lưu ý:** Dòng cuối của mỗi đơn phải có `to_status` = `orders.status` (health check HC18, HC19).

**`payments`**: giao dịch thẻ qua MockPay; đơn COD không có dòng nào. Số dòng: 148.
- **Cột chính:** `id` (UUID), `amount` (phải bằng `orders.total`), `status` (`PENDING`, `SUCCEEDED`, `FAILED` hoặc `REFUNDED`), `failure_reason`, `card_last4`, `provider_ref`.
- **REQ:** PAY.
- **Lưu ý:**
  - Một đơn có thể có nhiều giao dịch (thất bại rồi thử lại).
  - Không lưu số thẻ đầy đủ.
  - Legacy `LEG0002`: giao dịch 84.000 nhưng đơn 89.000.

**`webhook_events`**: mọi lần nhận webhook từ MockPay, kể cả bị từ chối. Số dòng: 0.
- **Cột chính:**
  - `event_id` **không** duy nhất: nhận lại thì thêm dòng.
  - `signature_valid`.
  - `result` có giá trị `PROCESSED`, `DUPLICATE`, `REJECTED` (kèm `error`, ví dụ `INVALID_SIGNATURE`, `AMOUNT_MISMATCH`) hoặc `IGNORED` (loại sự kiện không hỗ trợ).
  - `payload` (JSONB).
- **REQ:** PAY-05 (idempotent).
- **Lưu ý:** Mỗi `event_id` chỉ được `PROCESSED` tối đa 1 lần (SQL-S12).

**`idempotency_keys`**: chống tạo đơn trùng khi gửi lại cùng header `Idempotency-Key`. Số dòng: 0.
- **Cột chính:** khóa chính (`user_id`, `key`); `request_hash`; `status` (`PROCESSING` hoặc `COMPLETED`); `response_status` và `response_body` (phản hồi được trả lại khi gửi lặp).
- **REQ:** ORD-08.
- **Lưu ý:** `qa_readonly` không đọc được. Key hết hạn sau 24 giờ.

### 3.5 Đánh giá, thông báo, nhật ký

**`reviews`**: đánh giá sản phẩm. Số dòng: 159.
- **Cột chính:** `rating` (1–5, CHECK `reviews_rating_check`), `comment`; mỗi khách đánh giá một sản phẩm tối đa 1 lần (UNIQUE `product_id, user_id`).
- **REQ:** REV.
- **Lưu ý:** Chỉ khách đã có đơn `DELIVERED` chứa sản phẩm mới được đánh giá (HC22).

**`notifications`**: thông báo trong ứng dụng (biểu tượng chuông). Số dòng: 5.
- **Cột chính:** `type` (`ORDER_PLACED`, `ORDER_STATUS`, `PAYMENT_SUCCEEDED`, `REFUND`, …), `title`, `body`, `data` (JSONB, ví dụ `data->>'orderCode'`), `read_at` (NULL = chưa đọc).
- **REQ:** NTF.

**`audit_logs`**: nhật ký thao tác quản trị. Số dòng: 0.
- **Cột chính:**
  - `actor_id` là người thao tác.
  - `action` ví dụ `PRODUCT_CREATE`, `PRODUCT_UPDATE`, `PRODUCT_DELETE`, `PRODUCT_STOCK_ADJUST`, `PRODUCT_IMAGE`, `COUPON_CREATE`, `COUPON_UPDATE`, `COUPON_DEACTIVATE`, `ORDER_STATUS`, `USER_BLOCK`, `USER_UNBLOCK`.
  - `entity` và `entity_id`; `before` và `after` (JSONB, ảnh chụp trước/sau).
- **REQ:** ADM.
- **Lưu ý:** `before`/`after` có thể chứa dữ liệu cá nhân, nên cần che khi chia sẻ (SQL-L07).

### 3.6 Đối tượng khác trong DB

| Đối tượng | Loại | Ghi chú |
|---|---|---|
| `v_daily_revenue` | View | Doanh thu theo **ngày Việt Nam**: `day_vn`, `orders` (số đơn), `revenue` (tổng `total`); chỉ đơn `CONFIRMED/SHIPPING/DELIVERED`. Dùng đối soát Dashboard (SQL-S04, SQL-S10). |
| `f_unaccent(text)` | Hàm `IMMUTABLE` | Bọc `unaccent` (extension `unaccent`) để dùng được trong index; tìm kiếm không dấu: `f_unaccent(lower(name)) LIKE '%' || f_unaccent('dien thoai') || '%'`. |
| `products_price_history` | Trigger `BEFORE UPDATE ON products` | Gọi `trg_product_price_history()`: ghi `product_price_history` khi `price`/`sale_price` đổi, cập nhật `updated_at`. |
| `order_code_seq` | Sequence | Phần số của mã đơn. |
| Index đáng chú ý | Index | `ux_users_email_lower` (unique trên `lower(email)`), `ux_addresses_one_default` (unique có điều kiện `WHERE is_default`); **chưa** có index cho tìm kiếm theo tên sản phẩm (bài SQL-S15, SQL-L10). |
| `qa_readonly` | Role | `SELECT` trên mọi bảng trừ `refresh_tokens`, `user_tokens`, `idempotency_keys`; trên `users` chỉ 12 cột (không có `password_hash`). |

---

## 4. Tra cứu nhanh

```sql
-- Toàn bộ cột của mọi bảng/view (chạy được bằng qa_readonly; information_schema.columns sẽ thiếu cột bị chặn)
SELECT c.relname AS bang, a.attnum AS stt, a.attname AS cot,
       format_type(a.atttypid, a.atttypmod) AS kieu, a.attnotnull AS not_null
FROM pg_attribute a
JOIN pg_class c ON c.oid = a.attrelid
WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'v')
  AND a.attnum > 0 AND NOT a.attisdropped
ORDER BY c.relname, a.attnum;

-- Số dòng từng bảng (ước lượng nhanh từ thống kê)
SELECT relname AS bang, n_live_tup AS so_dong_uoc_luong
FROM pg_stat_user_tables
ORDER BY relname;
```

Những "bẫy" thường gặp khi truy vấn ShopQA:
- **Ngày Việt Nam.** Đơn tạo lúc 0h–7h sáng giờ VN thuộc ngày hôm trước theo UTC. Dùng `AT TIME ZONE 'Asia/Ho_Chi_Minh'` (SQL-J, SQL-M06, SQL-S10).
- **Tràn số nguyên.** `integer × integer` có thể vượt 2.147.483.647, và chia hai `integer` thì mất phần lẻ. Ép kiểu `::numeric` hoặc `::bigint` trước khi tính (SQL-M12).
- **`NOT IN` với danh sách có NULL** trả về 0 dòng. Dùng `NOT EXISTS`.
- **Dấu `_` trong `LIKE`** khớp mọi ký tự. Viết `LIKE 'qa\_auto\_%' ESCAPE '\'`.
- **Dữ liệu "ảnh chụp".** `orders.shipping_address` và `order_items.product_name/sku/unit_price` không đổi khi khách sửa địa chỉ hay admin đổi giá. Đó là đúng thiết kế, không phải lỗi.
- **`information_schema` lọc theo quyền.** Với `qa_readonly`, `information_schema.referential_constraints` và `information_schema.triggers` trả 0 dòng. Dùng `pg_catalog` (`pg_constraint`, `pg_trigger`, `pg_attribute`).
- **Dữ liệu legacy cố ý sai** (REQ-DATA-07): đơn `LEG0001…LEG0004` và sản phẩm `LG-001`. Đây là các dòng duy nhất mà `data_health_check.sql` báo trên dữ liệu vừa reset.
