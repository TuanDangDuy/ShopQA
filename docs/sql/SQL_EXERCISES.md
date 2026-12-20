# ShopQA – Bài tập SQL cho QA (Junior → Senior → Lead)

> Bộ 53 bài luyện kiểm thử cơ sở dữ liệu trên dữ liệu thật của ShopQA (PostgreSQL 16).
> Đáp án tham khảo: [SQL_ANSWERS.md](SQL_ANSWERS.md) · Cách kết nối, ERD, từ điển dữ liệu: [README.md](README.md) · Bộ kiểm tra toàn vẹn dùng cho CI: [data_health_check.sql](data_health_check.sql)
> Requirement được tham chiếu bằng mã `REQ-...` trong [../SPEC.md](../SPEC.md).

## Cách dùng

1. Reset dữ liệu trước khi làm để kết quả giống mô tả: `POST http://localhost:4000/api/v1/test/reset` với header `X-Test-Key: qa-secret-key`.
2. Kết nối bằng user **chỉ đọc** `qa_readonly` / `Readonly@123` (xem README). Chỉ dùng user `shopqa` khi đề ghi rõ (bài cần ghi dữ liệu); khi đó luôn bọc trong `BEGIN; … ROLLBACK;`.
3. Tự viết câu truy vấn, so sánh "hình dạng" kết quả với mô tả, rồi mới xem đáp án.

Quy ước dữ liệu cần nhớ:

| Quy ước | Ý nghĩa với người viết SQL |
|---|---|
| Thời gian lưu `timestamptz` theo UTC | "Hôm nay", "theo ngày" phải quy về giờ Việt Nam: `created_at AT TIME ZONE 'Asia/Ho_Chi_Minh'` |
| Ngày tạo dữ liệu seed tính **tương đối** từ lúc reset | Số liệu theo ngày thay đổi mỗi lần reset; số lượng user, sản phẩm, danh mục, mã giảm giá thì cố định |
| Tiền là số nguyên VND | Không có số lẻ; cẩn thận phép chia số nguyên |
| Giá bán = `COALESCE(sale_price, price)` | REQ-CAT-03 |
| Doanh thu = tổng `total` của đơn `CONFIRMED`, `SHIPPING`, `DELIVERED` | REQ-ADM-10 |
| Đơn, dòng đơn lưu **bản chụp** (tên, SKU, đơn giá, địa chỉ) | So sánh với bảng `products`, `addresses` hiện tại có thể khác |
| Dữ liệu cố ý lỗi | Thuộc `legacy@shopqa.test`: đơn `LEG0001`–`LEG0004`, sản phẩm `LG-001` (REQ-DATA-07) |

Số liệu cố định của dữ liệu seed: **40** user (1 admin, 1 staff, 38 customer), **50** sản phẩm, **13** danh mục (4 cha, 9 con), **10** mã giảm giá, **254** đơn hàng, **37** địa chỉ.

| Cấp | Mã bài | Số bài | Trọng tâm |
|---|---|---|---|
| Junior | SQL-J01 … SQL-J13 | 13 | SELECT, WHERE, ORDER BY, LIMIT, LIKE/ILIKE, `f_unaccent`, NULL, JOIN cơ bản, COUNT/SUM, GROUP BY/HAVING, tìm dữ liệu test theo trạng thái |
| Mid | SQL-M01 … SQL-M14 | 14 | JOIN nhiều bảng, subquery, EXISTS/NOT EXISTS, CASE, múi giờ, JSONB, kiểm chứng API trong DB |
| Senior | SQL-S01 … SQL-S16 | 16 | CTE, CTE đệ quy, window function, kiểm tra toàn vẹn theo REQ-DATA, đối soát dashboard, webhook, idempotency, trigger, EXPLAIN/index, khóa |
| Lead | SQL-L01 … SQL-L10 | 10 | Chiến lược dữ liệu test, đồng thời (concurrency), mức cô lập, phân quyền, che dữ liệu cá nhân, health check cho CI, kiểm tra migration, dữ liệu giống production |

---

## Cấp Junior

### SQL-J01 · 10 sản phẩm đắt nhất đang bán
**Câu hỏi:** Trang chủ cần khối "Sản phẩm cao cấp". Liệt kê 10 sản phẩm khách đang nhìn thấy (đang bán, chưa bị xóa) có **giá bán** cao nhất.
**Gợi ý:** `products`; giá bán = `COALESCE(sale_price, price)`; khách chỉ thấy `status = 'active'` và `deleted_at IS NULL` (REQ-CAT-02).
**Kết quả đúng:** 10 dòng, cột `sku, name, price, sale_price, selling_price`, sắp xếp giảm dần theo `selling_price`. Dòng đầu là `LT-005` (35.990.000). `LT-002` phải đứng **sau** `LT-005` vì giá bán của nó là giá khuyến mãi 26.990.000.

### SQL-J02 · Tài khoản test theo trạng thái
**Câu hỏi:** Trước khi test đăng nhập (REQ-AUTH-13, 14, 15), tìm các tài khoản đang ở trạng thái đặc biệt: chưa xác thực email, bị admin khóa, hoặc đang bị tạm khóa do sai mật khẩu. Thêm cột mô tả tình trạng bằng tiếng Việt.
**Gợi ý:** `users` (`email_verified_at`, `status`, `locked_until`). So sánh với NULL phải dùng `IS NULL`.
**Kết quả đúng:** cột `id, email, full_name, status, email_verified_at, locked_until, tinh_trang`. Trên dữ liệu seed mới: 2 dòng `unverified@shopqa.test` (Chưa xác thực email) và `blocked@shopqa.test` (Bị admin khóa). Nếu bạn vừa nhập sai mật khẩu 5 lần, tài khoản đó xuất hiện thêm.

### SQL-J03 · Khách hàng chưa có địa chỉ
**Câu hỏi:** Cần một tài khoản chưa có địa chỉ để test REQ-ORD-02 ("Không tìm thấy địa chỉ") và REQ-ACC-06 (địa chỉ đầu tiên tự thành mặc định). Liệt kê khách hàng (role `customer`) chưa có địa chỉ nào.
**Gợi ý:** `users` LEFT JOIN `addresses`.
**Kết quả đúng:** cột `id, email, full_name`. Dữ liệu seed: 2 dòng `blocked@shopqa.test`, `customer03@shopqa.test`.

### SQL-J04 · Sản phẩm khách không mua được
**Câu hỏi:** Liệt kê sản phẩm không thể thêm vào giỏ: hết hàng, ngừng bán hoặc đã xóa mềm, kèm cột lý do (REQ-CART-03, REQ-CAT-04).
**Gợi ý:** `products` (`stock`, `status`, `deleted_at`), `CASE`.
**Kết quả đúng:** 6 dòng, cột `sku, name, status, stock, deleted_at, ly_do`: `DC-005` (Đã xóa mềm); `AC-008`, `LG-001` (Ngừng bán); `PH-005`, `FM-005`, `DC-004` (Hết hàng).

### SQL-J05 · Tìm kiếm không phân biệt hoa thường và dấu
**Câu hỏi:** Kiểm tra REQ-CAT-05 bằng SQL: (a) tìm sản phẩm có tên chứa "laptop" không phân biệt hoa thường; (b) tìm "dien thoai" (gõ không dấu) phải ra các sản phẩm "Điện thoại". So sánh với kết quả API `GET /products?q=dien thoai`.
**Gợi ý:** `ILIKE`; hàm `f_unaccent(text)` có sẵn trong DB (bỏ dấu tiếng Việt, kể cả `đ` → `d`).
**Kết quả đúng:** (a) 5 dòng `LT-001`…`LT-005`. (b) `ILIKE '%dien thoai%'` ra 0 dòng; dùng `f_unaccent(lower(name))` ra 7 dòng: 6 điện thoại `PH-001`…`PH-006` và `AC-010` ("Giá đỡ điện thoại…"). API chỉ trả 7 sản phẩm này nếu chúng đang hiển thị.

### SQL-J06 · Sản phẩm khuyến mãi và phần trăm giảm
**Câu hỏi:** Liệt kê sản phẩm đang có giá khuyến mãi kèm nhãn giảm `-NN%` theo REQ-CAT-03 (NN = làm tròn). Đếm có bao nhiêu sản phẩm có / không có giá khuyến mãi.
**Gợi ý:** `sale_price IS NOT NULL`; `count(*)` khác `count(sale_price)`; cẩn thận phép chia số nguyên.
**Kết quả đúng:** 9 dòng, cột `sku, price, sale_price, phan_tram_giam`. Ví dụ `BK-003` giảm 23%, `LT-002` giảm 7%, `FM-002` giảm 13% (nếu ra 22%, 6%, 12% là bạn đang chia số nguyên). Câu đếm: `tong = 50`, `co_gia_km = 9`, `khong_km = 41`.

### SQL-J07 · Số sản phẩm theo danh mục
**Câu hỏi:** Đếm số sản phẩm của từng danh mục và số sản phẩm đang hiển thị cho khách. Danh mục không có sản phẩm vẫn phải xuất hiện với số 0.
**Gợi ý:** `categories` LEFT JOIN `products`, `GROUP BY`, `count(p.id)`, `SUM(CASE …)` hoặc `FILTER`.
**Kết quả đúng:** 13 dòng, cột `category, tong_san_pham, dang_hien_thi`. 4 danh mục cha (Điện tử, Thời trang, Nhà cửa, Sách) = 0. Phụ kiện: 11 / 9; Trang trí: 5 / 4; Điện thoại: 6 / 6; tổng cột `tong_san_pham` = 50.

### SQL-J08 · Khách hàng thân thiết
**Câu hỏi:** Tìm khách có từ 10 đơn **không bị hủy** trở lên, kèm tổng tiền các đơn đó.
**Gợi ý:** `orders` JOIN `users`; lọc đơn trước bằng `WHERE`, lọc nhóm bằng `HAVING`.
**Kết quả đúng:** cột `email, full_name, so_don, tong_tien`, sắp xếp giảm dần theo `so_don`; khoảng 10 khách, tất cả thuộc nhóm `user01`…`user30`.

### SQL-J09 · Tổng tiền theo trạng thái đơn của một khách
**Câu hỏi:** Màn hình "Đơn hàng của tôi" của `customer01@shopqa.test` có đơn ở mọi trạng thái. Đếm số đơn và tổng tiền theo từng trạng thái.
**Gợi ý:** `orders` JOIN `users`, `GROUP BY status`.
**Kết quả đúng:** cột `status, so_don, tong_tien`. Ngay sau reset có 5 trạng thái, mỗi trạng thái 1 đơn; sau 15 phút đơn `PENDING_PAYMENT` bị job hủy (REQ-ORD-12) nên còn 4 trạng thái, `CANCELLED` có 2 đơn.

### SQL-J10 · Danh sách sản phẩm trong các đơn của một khách
**Câu hỏi:** Liệt kê từng dòng sản phẩm trong các đơn của `customer01@shopqa.test`, hiển thị ngày đặt theo giờ Việt Nam dạng `dd/MM/yyyy HH:mm`.
**Gợi ý:** `users` → `orders` → `order_items`; `to_char(created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'DD/MM/YYYY HH24:MI')`.
**Kết quả đúng:** 7 dòng (5 đơn), cột `code, ngay_dat_vn, status, sku, product_name, unit_price, quantity, line_total`, đơn mới nhất trước.

### SQL-J11 · Mã giảm giá còn dùng được
**Câu hỏi:** Liệt kê mã giảm giá khách có thể áp dụng lúc này: đang bật, trong thời gian hiệu lực, chưa hết lượt toàn hệ thống (REQ-CPN-03).
**Gợi ý:** `coupons`; `usage_limit` NULL nghĩa là không giới hạn.
**Kết quả đúng:** 6 dòng: `FREESHIP, GIAM50K, MOTLAN, SALE50, VIP100K, WELCOME10`. Nếu chỉ ra `VIP100K` là bạn quên xử lý NULL. `HETHAN, SAPTOI, HETLUOT, NGUNG` không được xuất hiện.

### SQL-J12 · Thành phố trong sổ địa chỉ
**Câu hỏi:** (a) Có bao nhiêu thành phố khác nhau trong sổ địa chỉ, mỗi thành phố bao nhiêu địa chỉ? (b) Liệt kê email khách có ít nhất một địa chỉ ở Hà Nội hoặc Đà Nẵng (mỗi email một lần).
**Gợi ý:** `addresses`, `DISTINCT`, `IN`.
**Kết quả đúng:** (a) 5 dòng `city, so_dia_chi`, tổng 37 trên dữ liệu seed. (b) cột `email`, không trùng lặp, có `customer01@shopqa.test` (địa chỉ công ty ở Hà Nội) và `legacy@shopqa.test`.

### SQL-J13 · Khách đăng ký gần đây
**Câu hỏi:** Liệt kê khách hàng đăng ký trong 30 ngày gần nhất, hiện ngày đăng ký theo giờ Việt Nam và số ngày đã đăng ký.
**Gợi ý:** `users`, `now() - interval '30 days'`, `age()` hoặc phép trừ ngày.
**Kết quả đúng:** cột `email, ngay_dang_ky_vn, so_ngay`. Có `customer04`, `customer05`, `unverified` và một số `userNN`. `customer03` được tạo **đúng 30 ngày** trước lúc reset nên chỉ xuất hiện nếu bạn chạy ngay sau reset; đây là ca biên (boundary) điển hình.

---

## Cấp Mid

### SQL-M01 · Dòng hàng 7 ngày gần nhất và dữ liệu bản chụp
**Câu hỏi:** Báo cáo các dòng hàng của đơn tạo trong 7 ngày gần nhất: mã đơn, email khách, danh mục, SKU, tên lúc đặt và tên hiện tại, đơn giá lúc đặt và giá bán hiện tại. Đánh dấu dòng có tên hoặc giá đã thay đổi so với hiện tại.
**Gợi ý:** `orders`, `users`, `order_items`, `products`, `categories` (5 bảng). Tên/giá trong `order_items` là bản chụp (REQ-ORD-05).
**Kết quả đúng:** cột `code, email, category, sku, ten_luc_dat, ten_hien_tai, gia_luc_dat, gia_hien_tai, da_thay_doi`; mỗi dòng đơn một dòng; trên dữ liệu seed `da_thay_doi = false` hết. Sửa giá một sản phẩm trên trang admin rồi chạy lại để thấy `true`.

### SQL-M02 · Sản phẩm chưa từng bán được
**Câu hỏi:** Tìm sản phẩm chưa xuất hiện trong bất kỳ đơn hàng nào. Viết bằng `NOT EXISTS`, sau đó bằng `LEFT JOIN … IS NULL`, cả hai phải ra cùng kết quả. Phần mở rộng: giải thích vì sao "user chưa từng đổi trạng thái đơn nào" viết bằng `NOT IN (SELECT changed_by FROM order_status_history)` lại ra 0 dòng.
**Gợi ý:** `products`, `order_items`; cột `order_status_history.changed_by` có giá trị NULL (hệ thống).
**Kết quả đúng:** 10 dòng trên dữ liệu seed: `AC-006, AC-008, AC-009, BK-105, DC-004, DC-005, FM-005, LG-001, PH-005, PH-006`. `LG-001` có mặt dù đã từng được đặt: đây là gợi ý cho bài SQL-S07.

### SQL-M03 · Sản phẩm khách được phép đánh giá
**Câu hỏi:** REQ-REV-01/02: khách chỉ được đánh giá sản phẩm đã nhận (đơn `DELIVERED`) và mỗi sản phẩm một lần. Liệt kê các sản phẩm `customer01@shopqa.test` **được phép nhưng chưa** đánh giá.
**Gợi ý:** `EXISTS` / `NOT EXISTS` trên `orders`, `order_items`, `reviews`.
**Kết quả đúng:** 1 dòng `BK-101` "Sách Kiểm thử phần mềm từ A đến Z" (đúng như SPEC mục 1). `AC-001` không xuất hiện vì đã đánh giá.

### SQL-M04 · Phân nhóm đơn theo giá trị và phương thức thanh toán
**Câu hỏi:** Chia đơn thành 4 nhóm theo `total`: dưới 500.000; 500.000 đến dưới 2.000.000; 2.000.000 đến 20.000.000; trên 20.000.000. Mỗi nhóm đếm số đơn COD và CARD trên cùng một dòng.
**Gợi ý:** `CASE` tạo nhóm; `count(*) FILTER (WHERE …)` hoặc `SUM(CASE …)` để xoay cột.
**Kết quả đúng:** tối đa 4 dòng, cột `nhom_gia_tri, cod, card, tong`, sắp theo thứ tự nhóm (không theo bảng chữ cái). Nhóm "> 20tr" có `cod = 0` (REQ-ORD-04).

### SQL-M05 · "Đơn hôm nay": giờ Việt Nam hay UTC?
**Câu hỏi:** Đếm số đơn "hôm nay" theo ba cách: theo ngày Việt Nam, theo ngày UTC, theo `current_date` của phiên. Sau đó liệt kê các đơn có ngày Việt Nam khác ngày UTC và giải thích lỗi kinh điển "đơn đặt lúc 0h–7h sáng bị tính vào hôm trước". Cuối cùng viết câu lọc "hôm nay theo giờ VN" dùng được index trên `created_at`.
**Gợi ý:** `orders.created_at`; `AT TIME ZONE 'Asia/Ho_Chi_Minh'`; `date_trunc`.
**Kết quả đúng:** câu 1: 1 dòng 3 cột `hom_nay_vn, hom_nay_utc, hom_nay_theo_phien` (có thể khác nhau tùy giờ chạy). Câu 2: cột `code, created_at_utc, gio_vn, ngay_utc, ngay_vn`; mọi dòng đều có `gio_vn` từ 00:00 đến 06:59. Câu 3: danh sách đơn hôm nay theo giờ VN.

### SQL-M06 · Mã đơn có đúng ngày Việt Nam không?
**Câu hỏi:** REQ-ORD-06: mã đơn `SQ` + `yyMMdd` (ngày giờ Việt Nam) + 5 chữ số. Tìm đơn có mã sai định dạng hoặc phần ngày trong mã khác ngày tạo theo giờ VN. Nếu lập trình viên dùng ngày UTC thì bao nhiêu đơn sẽ bị sai?
**Gợi ý:** regex `~ '^SQ[0-9]{11}$'`, `substring`, `to_char(… , 'YYMMDD')`.
**Kết quả đúng:** câu kiểm tra định dạng ra 4 dòng `LEG0001`…`LEG0004` (dữ liệu cũ); câu kiểm tra ngày ra 0 dòng; câu "nếu dùng UTC" ra 1 số > 0 bằng đúng số đơn có ngày VN khác ngày UTC ở SQL-M05.

### SQL-M07 · Doanh thu theo thành phố giao hàng (JSONB)
**Câu hỏi:** Từ bản chụp địa chỉ giao hàng trong đơn, tính số đơn và doanh thu theo thành phố. Thêm: liệt kê đơn giao tới Hà Nội bằng toán tử chứa `@>`.
**Gợi ý:** `orders.shipping_address->>'city'`, `@> '{"city": "Hà Nội"}'`.
**Kết quả đúng:** câu 1: 5 dòng (thêm dòng nếu bạn tạo địa chỉ mới), cột `city, so_don, doanh_thu`, chỉ tính đơn doanh thu. Câu 2: cột `code, receiver, street, city`, mọi dòng `city = 'Hà Nội'`.

### SQL-M08 · Mức sử dụng mã giảm giá theo khách
**Câu hỏi:** Với mỗi mã: số lượt dùng, số khách khác nhau, tổng tiền đã giảm. Sau đó tìm khách dùng cùng một mã nhiều hơn 1 lần và kiểm tra các mã có `per_user_limit` không bị vượt.
**Gợi ý:** `coupon_usages`, `coupons`, `orders.discount`, `users`.
**Kết quả đúng:** câu 1: cột `code, per_user_limit, so_luot, so_khach, tong_giam`; `WELCOME10` và `MOTLAN` có `so_luot = so_khach`. Câu 2: cột `code, email, so_lan`; chỉ có mã không giới hạn mỗi khách (thường là `GIAM50K`, `FREESHIP`, `SALE50`).

### SQL-M09 · Dòng thời gian trạng thái của một đơn
**Câu hỏi:** Hiển thị dòng thời gian (REQ-ORD-14) của đơn đang giao của `customer01@shopqa.test`: từ trạng thái, sang trạng thái, thời điểm giờ VN, người thực hiện (không có người thực hiện thì hiện "Hệ thống"), ghi chú.
**Gợi ý:** `order_status_history` LEFT JOIN `users` (`changed_by` NULL = hệ thống/webhook).
**Kết quả đúng:** 3 dòng theo thứ tự thời gian: `NULL → PENDING_PAYMENT` (Nguyễn Văn An), `PENDING_PAYMENT → CONFIRMED` (Hệ thống), `CONFIRMED → SHIPPING` (Quản Trị Viên hoặc Nhân Viên Kho).

### SQL-M10 · Kiểm chứng một đơn tạo qua API trong DB
**Câu hỏi:** Dùng Postman/UI đặt một đơn COD có mã giảm giá (ví dụ `GIAM50K`, giỏ ≥ 300.000). Viết **một** câu SQL dạng checklist xác nhận mọi thay đổi mà REQ-ORD-05 yêu cầu đã xảy ra trong cùng transaction: đơn, dòng đơn (bản chụp), trừ tồn kho/lịch sử kho, lượt dùng mã, lịch sử trạng thái, giỏ hàng trống, thông báo.
**Gợi ý:** `orders`, `order_items`, `products`, `inventory_movements`, `coupon_usages`, `coupons`, `order_status_history`, `carts`, `cart_items`, `addresses`, `notifications`.
**Kết quả đúng:** mỗi hạng mục một dòng, cột `hang_muc, mong_doi, thuc_te, ket_qua` với `ket_qua` là `PASS`/`FAIL`; một đơn tạo đúng phải PASS toàn bộ (khoảng 10 dòng).

### SQL-M11 · Điểm đánh giá trung bình có khớp không?
**Câu hỏi:** REQ-REV-04: so sánh `products.rating_avg`, `rating_count` với giá trị tính lại từ bảng `reviews`. Liệt kê toàn bộ sản phẩm có đánh giá kèm hai giá trị, và một câu chỉ trả các sản phẩm lệch.
**Gợi ý:** `reviews` GROUP BY `product_id`; `round(avg(rating), 1)`.
**Kết quả đúng:** câu 1: cột `sku, rating_avg, tinh_lai_avg, rating_count, tinh_lai_count`; câu 2: 0 dòng trên dữ liệu seed. Sau khi đánh giá qua API, chạy lại vẫn phải 0 dòng.

### SQL-M12 · Tính lại giảm giá và phí vận chuyển
**Câu hỏi:** Với mọi đơn, tính lại `discount` theo REQ-PRC-02 và `shipping_fee` theo REQ-PRC-03 từ `subtotal` và mã giảm giá, rồi tìm đơn có giá trị lưu khác giá trị tính lại.
**Gợi ý:** `orders` LEFT JOIN `coupons` theo `code`; PERCENT = `floor(subtotal × value / 100)` có trần `max_discount`; FIXED = `LEAST(value, subtotal)`; FREESHIP = 0.
**Kết quả đúng:** cột `code, coupon_code, subtotal, discount, discount_tinh_lai, shipping_fee, ship_tinh_lai`; 0 dòng trên dữ liệu seed.

### SQL-M13 · Kiểm tra giỏ hàng của khách
**Câu hỏi:** Giỏ của `customer01@shopqa.test` có sẵn sản phẩm. Hiển thị từng dòng giỏ với giá bán hiện tại, thành tiền, trạng thái dòng theo REQ-CART-07 (`OK`, `Không đủ hàng`, `Ngừng kinh doanh`), và một dòng tổng: tổng số lượng (số trên biểu tượng giỏ, REQ-CART-06) và tạm tính.
**Gợi ý:** `carts`, `cart_items`, `products`; `GROUP BY ROLLUP` hoặc `UNION ALL` cho dòng tổng.
**Kết quả đúng:** trên dữ liệu seed: `FM-001` × 2 và `AC-004` × 1, cả hai `OK`; dòng tổng: số lượng 3, tạm tính 597.000.

### SQL-M14 · Khách chưa từng đặt hàng
**Câu hỏi:** Liệt kê khách hàng chưa đặt đơn nào bằng 3 cách: `NOT EXISTS`, `LEFT JOIN`, `EXCEPT`. Ba cách phải cho cùng kết quả.
**Gợi ý:** `users`, `orders`.
**Kết quả đúng:** 8 dòng trên dữ liệu seed: `blocked`, `customer02`…`customer05`, `unverified`, `user09`, `user14` (@shopqa.test).

---

## Cấp Senior

### SQL-S01 · Giá trị khách hàng bằng CTE
**Câu hỏi:** Xây báo cáo top 10 khách theo tổng chi tiêu (chỉ đơn tính doanh thu): số đơn, tổng chi tiêu, giá trị đơn trung bình (làm tròn xuống), ngày đơn đầu tiên và gần nhất (giờ VN), số ngày từ đơn gần nhất. Viết bằng nhiều CTE nối tiếp, mỗi CTE một bước.
**Gợi ý:** `WITH revenue_orders AS (…), per_customer AS (…)`.
**Kết quả đúng:** 10 dòng, cột `email, so_don, tong_chi_tieu, aov, don_dau_tien, don_gan_nhat, so_ngay_tu_don_cuoi`; `aov = floor(tong_chi_tieu / so_don)`.

### SQL-S02 · Cây danh mục bằng CTE đệ quy
**Câu hỏi:** In cây danh mục dạng đường dẫn ("Điện tử > Điện thoại") kèm độ sâu, và số sản phẩm đang hiển thị **tính cả danh mục con** (REQ-CAT-01: lọc theo danh mục cha bao gồm danh mục con). Viết sao cho vẫn đúng nếu sau này có cấp 3.
**Gợi ý:** `WITH RECURSIVE` trên `categories.parent_id`; một CTE đệ quy thứ hai tạo cặp (tổ tiên, hậu duệ).
**Kết quả đúng:** 13 dòng, cột `path, depth, san_pham_hien_thi`, cha nằm ngay trên các con. "Điện tử" = 20, "Thời trang" = 10, "Nhà cửa" = 9, "Sách" = 8 (sản phẩm hết hàng vẫn hiển thị, sản phẩm ngừng bán/đã xóa thì không).

### SQL-S03 · Top 3 sản phẩm bán chạy mỗi nhóm hàng (ROW_NUMBER, RANK)
**Câu hỏi:** Với mỗi danh mục cha, lấy 3 sản phẩm bán nhiều nhất theo số lượng (không tính đơn hủy, như REQ-ADM-10). Hiển thị đồng thời `ROW_NUMBER`, `RANK`, `DENSE_RANK` để thấy khác biệt khi bằng nhau.
**Gợi ý:** `order_items`, `orders`, `products`, `categories`; window function `PARTITION BY` danh mục cha.
**Kết quả đúng:** tối đa 12 dòng, cột `nhom, sku, name, so_luong, rn, rnk, dense_rnk`; mỗi nhóm `rn` = 1, 2, 3.

### SQL-S04 · Doanh thu theo ngày, lũy kế và trung bình trượt
**Câu hỏi:** Doanh thu 30 ngày gần nhất theo ngày Việt Nam (ngày không có đơn vẫn hiện 0), cộng dồn lũy kế và trung bình trượt 7 ngày. Đối chiếu với view `v_daily_revenue`.
**Gợi ý:** `generate_series` cho dãy ngày, LEFT JOIN `v_daily_revenue` hoặc `orders`; `SUM() OVER (ORDER BY …)`, `AVG() OVER (ROWS BETWEEN 6 PRECEDING AND CURRENT ROW)`.
**Kết quả đúng:** đúng 30 dòng, cột `ngay, so_don, doanh_thu, luy_ke, tb_7_ngay`; `luy_ke` của dòng cuối = tổng `doanh_thu`.

### SQL-S05 · Thời gian xử lý đơn (LAG, percentile)
**Câu hỏi:** Từ lịch sử trạng thái, tính thời gian giữa hai bước liên tiếp; thống kê trung bình, trung vị, P90 cho từng loại chuyển trạng thái, và thời gian từ lúc đặt tới lúc giao (time-to-deliver).
**Gợi ý:** `LAG(created_at) OVER (PARTITION BY order_id ORDER BY created_at, id)`, `percentile_cont(…) WITHIN GROUP (ORDER BY …)`.
**Kết quả đúng:** câu 1: cột `buoc_chuyen, so_lan, tb_gio, trung_vi_gio, p90_gio`; `PENDING_PAYMENT → CONFIRMED` tính bằng phút, các bước giao hàng tính bằng giờ. Câu 2: 1 dòng `so_don_da_giao, tb_ngay, trung_vi_ngay, p90_ngay`.

### SQL-S06 · REQ-DATA-01: tổng tiền đơn hàng
**Câu hỏi:** Trong một câu truy vấn, tìm mọi đơn vi phạm ít nhất một quy tắc của REQ-DATA-01: `total = subtotal − discount + shipping_fee`; `subtotal = Σ line_total`; `line_total = unit_price × quantity`. Ghi rõ quy tắc nào bị vi phạm.
**Gợi ý:** `orders`, `order_items`; chú ý đơn **không có dòng nào**.
**Kết quả đúng:** đúng 3 đơn (dữ liệu cố ý lỗi): `LEG0001` (total sai, lệch +10.000), `LEG0002` (không có dòng sản phẩm, Σ = 0), `LEG0003` (một dòng `line_total` thiếu 1.000 nên subtotal cũng lệch).

### SQL-S07 · REQ-DATA-02: tồn kho và lịch sử kho
**Câu hỏi:** (a) Sản phẩm có `stock ≠ Σ inventory_movements.change`. (b) Movement `ORDER` không khớp với dòng đơn tương ứng. (c) Dùng window function tính tồn kho lũy kế theo thời gian, tìm thời điểm tồn kho âm.
**Gợi ý:** `products`, `inventory_movements`, `order_items`; `FULL JOIN`; `SUM(change) OVER (PARTITION BY product_id ORDER BY created_at, id)`.
**Kết quả đúng:** (a) 1 dòng `LG-001`: stock 5, tổng movement 8. (b) 1 dòng `LEG0002 / LG-001`: có movement −1 nhưng không có dòng đơn. (c) 0 dòng.

### SQL-S08 · REQ-DATA-03 và REQ-CPN-05: lượt dùng mã
**Câu hỏi:** (a) Mã có `used_count` khác số dòng `coupon_usages`. (b) Đơn đã hủy nhưng vẫn giữ lượt dùng mã. (c) Mã vượt `usage_limit` hoặc khách vượt `per_user_limit`.
**Gợi ý:** `coupons`, `coupon_usages`, `orders`.
**Kết quả đúng:** (a) 0 dòng. (b) 1 dòng `LEG0004` (FREESHIP). (c) 0 dòng; `HETLUOT` đúng 2/2, `VIP100K` 3/5.

### SQL-S09 · REQ-DATA-04, REQ-DATA-05: ràng buộc dữ liệu và test âm ở tầng DB
**Câu hỏi:** (a) Viết truy vấn tìm user có nhiều hơn 1 địa chỉ mặc định, email trùng (không phân biệt hoa thường), SKU trùng, sản phẩm `sale_price >= price`, `stock < 0`. (b) Chứng minh DB **chặn** dữ liệu sai: trong transaction, thử thêm địa chỉ mặc định thứ hai cho `customer01`, thử đặt `sale_price` lớn hơn `price`, thử tạo email trùng khác hoa thường. Ghi lại SQLSTATE.
**Gợi ý:** `addresses`, `users`, `products`; dùng user `shopqa` trong `BEGIN … ROLLBACK`.
**Kết quả đúng:** (a) 0 dòng. (b) mỗi lệnh lỗi đúng mã: `23505` (unique_violation, index `ux_addresses_one_default` / `ux_users_email_lower`), `23514` (check_violation, `products_check`).

### SQL-S10 · Đối soát Dashboard (REQ-ADM-10)
**Câu hỏi:** Tính bằng SQL các chỉ số Dashboard cho một khoảng ngày Việt Nam (mặc định 30 ngày gần nhất): Doanh thu, Số đơn, Số đơn tính doanh thu, Giá trị đơn trung bình (làm tròn xuống), Khách hàng mới. So với `GET /api/v1/admin/stats?from=…&to=…` và với tổng từ `v_daily_revenue`.
**Gợi ý:** chuyển ngày VN sang mốc UTC: `(ngày::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')`; điều kiện `>= from` và `< to + 1 ngày`.
**Kết quả đúng:** 1 dòng, cột `tu_ngay, den_ngay, doanh_thu, so_don, so_don_doanh_thu, aov, khach_moi, doanh_thu_tu_view, chenh_lech`; khớp từng số với API; `chenh_lech = 0`.

### SQL-S11 · Thanh toán và đơn hàng có nhất quán?
**Câu hỏi:** Tìm mọi bất thường giữa `payments` và `orders`: số tiền giao dịch khác tổng đơn (REQ-PAY-01); đơn CARD đã xác nhận nhưng không có giao dịch `SUCCEEDED` hoặc thiếu `paid_at`; đơn COD lại có giao dịch; một đơn có hơn 1 giao dịch thành công (trừ tiền 2 lần); giao dịch `REFUNDED` nhưng đơn chưa hủy.
**Gợi ý:** `payments`, `orders`, `GROUP BY` + `FILTER`.
**Kết quả đúng:** cột `code, van_de, chi_tiet`; trên dữ liệu seed chỉ 1 dòng `LEG0002` (giao dịch 84.000, đơn 89.000).

### SQL-S12 · Phân tích webhook (trùng lặp, retry, chữ ký)
**Câu hỏi:** Sau khi giả lập vài webhook (thẻ `4000 0000 0000 0119` hoặc `POST /test/payments/{id}/simulate` với `duplicate: true`, sai `amount`, sai chữ ký), phân tích `webhook_events`: thống kê theo `type`, `result`; liệt kê `event_id` nhận nhiều lần kèm chuỗi kết quả; chứng minh không event nào được **xử lý** quá 1 lần (REQ-PAY-05); đo khoảng cách giữa các lần MockPay gửi lại.
**Gợi ý:** `webhook_events` (`event_id`, `result`, `error`, `signature_valid`, `payload`), `LAG`.
**Kết quả đúng:** dữ liệu seed không có webhook (0 dòng). Sau khi giả lập: event trùng có chuỗi `PROCESSED → DUPLICATE`; câu "xử lý quá 1 lần" luôn 0 dòng; event bị từ chối do `AMOUNT_MISMATCH` có 4 lần nhận, cách nhau khoảng 1 s, 3 s, 9 s.

### SQL-S13 · Idempotency-Key (REQ-ORD-08)
**Câu hỏi:** Gửi `POST /orders` hai lần với cùng `Idempotency-Key`. Bằng SQL (user `shopqa`, vì `qa_readonly` không đọc được bảng này) chứng minh: chỉ một đơn được tạo; key ở trạng thái `COMPLETED` và trỏ đúng đơn; không có key kẹt ở `PROCESSING`, không có key quá 24 giờ.
**Gợi ý:** `idempotency_keys` (`response_body->>'code'`), `orders`.
**Kết quả đúng:** cột `email, key, status, response_status, ma_don_trong_key, don_ton_tai, tuoi_phut, van_de`; key của bạn có `van_de` rỗng. Dữ liệu seed không có key nào.

### SQL-S14 · Kiểm chứng trigger lịch sử giá (REQ-ADM-05)
**Câu hỏi:** Trong một transaction rồi ROLLBACK: đổi giá gốc, đổi tồn kho, đổi giá khuyến mãi, cập nhật giá bằng chính nó. Kiểm tra `product_price_history` ghi đúng số dòng và đúng giá trị cũ/mới; `updated_at` được trigger cập nhật.
**Gợi ý:** trigger `products_price_history` (BEFORE UPDATE); `pg_trigger`; `now()` không đổi trong một transaction.
**Kết quả đúng:** đúng 2 dòng lịch sử mới (đổi giá gốc, đổi giá KM); đổi tồn kho và cập nhật giá bằng chính nó không sinh dòng. Sau ROLLBACK không còn dấu vết.

### SQL-S15 · EXPLAIN ANALYZE cho tìm kiếm sản phẩm và index
**Câu hỏi:** Xem kế hoạch thực thi của câu tìm kiếm sản phẩm (REQ-CAT-05). Trong transaction, tạo index trigram hỗ trợ `LIKE '%…%'` trên tên đã bỏ dấu, xem planner có dùng không, rồi ROLLBACK. Giải thích vì sao với 50 dòng planner thường vẫn chọn Seq Scan, và vì sao đôi khi (ngay sau SQL-L10) nó lại tự chọn index.
**Gợi ý:** `EXPLAIN (ANALYZE, BUFFERS)`, `CREATE EXTENSION pg_trgm`, `gin_trgm_ops`, `SET LOCAL enable_seqscan = off`.
**Kết quả đúng:** trước: `Seq Scan on products` có `Filter: … f_unaccent …`. Sau khi tạo index và tắt seqscan: `Bitmap Index Scan on ix_products_name_trgm`. Sau ROLLBACK index biến mất.

### SQL-S16 · Phiên kết nối và khóa (pg_stat_activity, pg_locks)
**Câu hỏi:** Liệt kê các phiên đang kết nối DB `shopqa` (user, ứng dụng, trạng thái, đang chờ gì, câu lệnh), các phiên đang bị chặn và phiên chặn chúng, và các khóa đang giữ trên bảng của ShopQA.
**Gợi ý:** `pg_stat_activity`, `pg_blocking_pids()`, `pg_locks` JOIN `pg_class`.
**Kết quả đúng:** câu 1 có ít nhất phiên của bạn và các kết nối `idle` của backend. Câu 2 bình thường 0 dòng; khi làm SQL-L04 sẽ thấy 1 dòng. Với `qa_readonly`, cột câu lệnh của phiên user khác hiện `<insufficient privilege>`.

---

## Cấp Lead

### SQL-L01 · Mẫu SQL dựng dữ liệu test (setup)
**Câu hỏi:** Viết mẫu setup tạo nhanh trong **một câu lệnh** (data-modifying CTE): 1 khách hàng đã xác thực, đăng nhập được bằng `Customer@123`, 1 địa chỉ mặc định, 1 giỏ có 2 sản phẩm. Áp dụng quy ước đặt tên để dọn dẹp được (`qa_auto_<thời điểm>@shopqa.test`). Thêm mẫu "dịch thời gian" để test job hủy đơn quá hạn (REQ-ORD-12) mà không phải chờ 15 phút. Nêu khi nào nên dựng dữ liệu bằng SQL, khi nào bằng API.
**Gợi ý:** `INSERT … RETURNING` trong CTE; dùng lại `password_hash` của một user seed; user `shopqa`, `BEGIN … ROLLBACK` khi thử.
**Kết quả đúng:** 1 dòng `email, user_id, address_id, cart_id, so_dong_gio = 2`; câu kiểm tra sau đó thấy user, địa chỉ mặc định, giỏ 2 dòng.

### SQL-L02 · Mẫu SQL dọn dữ liệu test (teardown)
**Câu hỏi:** Viết mẫu teardown xóa toàn bộ dữ liệu của user test theo tiền tố tên, **giữ nguyên các bất biến** REQ-DATA-02 (tồn kho = Σ movement) và REQ-DATA-03 (used_count = số lượt), xóa theo đúng thứ tự khóa ngoại. Tự kiểm chứng: trong cùng transaction dựng user + 1 đơn có mã giảm giá, chạy teardown, kiểm tra không còn dấu vết và các bất biến vẫn đúng, rồi ROLLBACK.
**Gợi ý:** bảng tạm `ON COMMIT DROP`; `LIKE 'qa\_auto\_%'` (dấu `_` là ký tự đại diện!); `payments` không cascade; `inventory_movements.ref_order_id` không có khóa ngoại.
**Kết quả đúng:** sau teardown: số dòng còn sót = 0 ở mọi bảng; tồn kho sản phẩm test quay về giá trị ban đầu; `used_count` của mã quay về giá trị ban đầu; kiểm tra REQ-DATA-02 chỉ còn `LG-001`.

### SQL-L03 · Bản đồ khóa ngoại để lập thứ tự dọn dữ liệu
**Câu hỏi:** Từ catalog của PostgreSQL, liệt kê mọi khóa ngoại: bảng con, cột, bảng cha, hành vi khi xóa (CASCADE, NO ACTION…). Tính "cấp" của từng bảng (bảng phải xóa trước có cấp cao hơn). Tìm cột tham chiếu **không có khóa ngoại** (`inventory_movements.ref_order_id`) và kiểm tra bản ghi mồ côi.
**Gợi ý:** `pg_constraint` (`contype = 'f'`, `confdeltype`), `WITH RECURSIVE`.
**Kết quả đúng:** câu 1: khoảng 20 dòng `bang_con, cot, bang_cha, khi_xoa`. Câu 2: cột `bang, cap_xoa`, `users`/`categories` cấp thấp nhất. Câu 3: 0 dòng mồ côi.

### SQL-L04 · Bán trùng sản phẩm cuối cùng: lost update và SELECT … FOR UPDATE (2 phiên)
**Câu hỏi:** `PH-006` chỉ còn 1 chiếc (SPEC mục 18). Mở 2 phiên SQL (2 cửa sổ `psql` hoặc 2 SQL Editor của DBeaver/pgAdmin; Adminer không giữ được transaction giữa các lần bấm Execute) và tái hiện: (a) **lost update**: hai phiên cùng đọc `stock = 1`, cùng tính `1 − 1 = 0` rồi ghi, cả hai "bán thành công"; (b) cách đúng với `SELECT … FOR UPDATE`; (c) cách đúng với cập nhật nguyên tử có điều kiện. Liên hệ với test API gửi đồng thời 2 đơn `PH-006` và chế độ lỗi B12.
**Gợi ý:** user `shopqa`; làm trên môi trường của bạn và reset sau khi xong (bài có COMMIT). Phiên thứ 3 quan sát `pg_blocking_pids` (SQL-S16).
**Kết quả đúng:** (a) cả 2 UPDATE báo `UPDATE 1`, tồn kho cuối 0 dù bán 2 chiếc; (b) phiên 2 bị chặn tới khi phiên 1 kết thúc, sau đó đọc được `stock = 0` và từ chối; (c) phiên 2 nhận `UPDATE 0`.

### SQL-L05 · Mức cô lập giao dịch (2 phiên)
**Câu hỏi:** Minh họa khác biệt giữa `READ COMMITTED` (mặc định) và `REPEATABLE READ`: đọc lặp lại không nhất quán (non-repeatable read), và lỗi `40001 could not serialize access due to concurrent update` khi cập nhật dòng đã bị phiên khác sửa. Ứng dụng cần làm gì với lỗi 40001?
**Gợi ý:** `BEGIN ISOLATION LEVEL REPEATABLE READ`, `SHOW transaction_isolation`.
**Kết quả đúng:** READ COMMITTED: lần đọc thứ 2 thấy giá trị mới. REPEATABLE READ: lần đọc thứ 2 vẫn thấy giá trị cũ; UPDATE dòng đó báo lỗi SQLSTATE `40001`.

### SQL-L06 · Kiểm thử phân quyền user chỉ đọc (REQ-DATA-06)
**Câu hỏi:** Đăng nhập bằng `qa_readonly` và chứng minh: đọc được các cột thường của `users`; **không** đọc được `password_hash`; `SELECT * FROM users` bị từ chối; không đọc được `refresh_tokens`, `user_tokens`, `idempotency_keys`; không `INSERT/UPDATE/DELETE` được. Viết thành một khối kiểm thử tự động báo PASS/FAIL cho từng lệnh. Có phát hiện gì vượt ngoài REQ-DATA-06 không?
**Gợi ý:** `has_table_privilege`, `has_column_privilege`, `has_schema_privilege`, `information_schema.column_privileges`; khối `DO` với `EXCEPTION WHEN insufficient_privilege`.
**Kết quả đúng:** các lệnh bị chặn với SQLSTATE `42501`; danh sách 12 cột `users` được phép đọc (không có `password_hash`). Hãy để ý kết quả kiểm tra quyền `CREATE` trên schema `public`.

### SQL-L07 · Che dữ liệu cá nhân khi chia sẻ dữ liệu (PII masking)
**Câu hỏi:** Cần gửi cho đối tác/nhóm khác danh sách đơn hàng để phân tích mà không lộ dữ liệu cá nhân. Viết truy vấn xuất: mã khách giả danh ổn định (cùng khách luôn ra cùng mã), email che (`c***@shopqa.test`), họ tên che theo REQ-REV-05 (`Nguyễn V***`), số điện thoại che giữa, địa chỉ giao hàng chỉ giữ quận/thành phố; giữ nguyên số tiền, trạng thái, ngày.
**Gợi ý:** `regexp_replace`, `split_part`, `left/right/repeat`, `md5`, toán tử JSONB `-` và `jsonb_build_object`.
**Kết quả đúng:** cột `ma_khach, email_che, ten_che, sdt_che, code, status, total, ngay_dat_vn, dia_chi_giao`; không cột nào chứa email/sđt/số nhà thật.

### SQL-L08 · Bộ "data health check" chạy trong CI
**Câu hỏi:** Dùng [data_health_check.sql](data_health_check.sql): giải thích thiết kế (mỗi check trả 0 dòng khi lành, cùng 4 cột, một snapshot, chạy bằng user chỉ đọc), cách tích hợp vào pipeline. Sau đó viết một **cổng CI** dạng khối `DO` chỉ fail khi có vi phạm **mới** ngoài danh sách lỗi đã biết (known issues của dữ liệu legacy).
**Gợi ý:** `psql -qAt -v ON_ERROR_STOP=1`; `RAISE EXCEPTION`; danh sách cho phép (allowlist) theo mã đơn/SKU.
**Kết quả đúng:** chạy file trên dữ liệu seed chỉ ra dòng của `LEG0001`–`LEG0004`, `LG-001`; khối `DO` in `NOTICE … PASSED` (và `RAISE EXCEPTION` khi có lỗi mới).

### SQL-L09 · Kiểm tra hồi quy schema sau migration
**Câu hỏi:** Viết bộ truy vấn chụp "dấu vân tay" schema để so sánh trước/sau migration: danh sách constraint (`pg_constraint`), cột kiểu dữ liệu/NULL (`information_schema.columns`), index, trigger; một mã băm (`md5`) tổng hợp. Thêm 2 kiểm tra hồi quy: cột tiền không được là số thực; khóa ngoại không có index hỗ trợ.
**Gợi ý:** `pg_get_constraintdef`, `pg_indexes`, `information_schema.triggers`, `string_agg … ORDER BY`.
**Kết quả đúng:** câu constraint: cột `bang, ten, loai, dinh_nghia`; câu fingerprint: 1 dòng 4 mã md5 ổn định giữa 2 lần reset; câu tiền: 0 dòng; câu khóa ngoại thiếu index: danh sách (ví dụ `order_status_history.changed_by`, `reviews.user_id`) để thảo luận.

### SQL-L10 · Dữ liệu giống production: khối lượng lớn và ẩn danh
**Câu hỏi:** Thảo luận chiến lược có dữ liệu "giống production" cho test hiệu năng/hồi quy mà không dùng dữ liệu thật. Thực hành: trong transaction, sinh 20.000 sản phẩm giả lập có tính lặp lại (`setseed`), đo lại câu tìm kiếm ở SQL-S15 trước và sau khi tạo index trigram, rồi ROLLBACK.
**Gợi ý:** `generate_series`, `setseed`, `random()`; chèn `id` tường minh để không tiêu hao sequence.
**Kết quả đúng:** sau khi sinh dữ liệu: `Seq Scan` lọc khoảng 20.000 dòng; sau khi tạo index: planner **tự** chọn `Bitmap Index Scan` (không cần tắt seqscan), thời gian thực thi giảm rõ. Sau ROLLBACK bảng về 50 dòng.
