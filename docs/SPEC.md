# ShopQA – Đặc tả nghiệp vụ (Requirement)

> Tài liệu này đóng vai trò **PRD/SRS** của dự án luyện tập. Mỗi quy tắc có mã `REQ-<MODULE>-NN` để truy vết sang test case.
> Phiên bản: 1.0 · Ngày: 19/12/2026

## 0. Tổng quan

ShopQA là website bán hàng trực tuyến dùng để luyện kiểm thử thủ công, kiểm thử API, kiểm thử database và tự động hóa.

| Thành phần | Công nghệ | Địa chỉ (máy local) |
|---|---|---|
| Frontend (FE) | React 18 + Vite, phục vụ bằng Nginx | http://localhost:3000 |
| App mobile (đang phát triển) | React Native + Expo | `mobile/`, iOS và Android |
| Backend (BE) / REST API | Node.js 22 + Express | http://localhost:4000/api/v1 |
| Tài liệu API (Swagger) | OpenAPI 3.0 | http://localhost:4000/api-docs |
| Cổng thanh toán giả lập MockPay | Chạy trong BE | http://localhost:4000/mockpay/... |
| WebSocket realtime | ws | ws://localhost:4000/ws?token=... |
| Database | PostgreSQL 16 | localhost:5432, DB `shopqa` |
| Hộp thư giả lập | Mailpit | http://localhost:8025 |
| Giao diện SQL trên web | Adminer | http://localhost:8080 |

Quy ước chung:
- Tiền tệ: VND, số nguyên. Hiển thị trên giao diện dạng `1.250.000 ₫` (dấu chấm phân cách hàng nghìn, khoảng trắng, ký hiệu ₫).
- Thời gian lưu trong DB theo UTC (`timestamptz`), hiển thị trên giao diện theo giờ Việt Nam (Asia/Ho_Chi_Minh) dạng `dd/MM/yyyy HH:mm`.
- Mọi API trả JSON dạng camelCase. Lỗi trả theo định dạng ở mục 13.
- Mã module: AUTH, ACC, CAT, CART, CPN, PRC, ORD, PAY, RET, FLS, MFA, SHP, APV, MOB, REV, NTF, ADM, RBAC, SEC, PG, TST, DATA, NFR.

## 1. Vai trò và tài khoản mẫu

| Vai trò | Mô tả |
|---|---|
| Khách (chưa đăng nhập) | Xem trang chủ, danh sách, chi tiết sản phẩm, đánh giá; đăng ký, đăng nhập |
| customer | Khách hàng đã đăng nhập: giỏ hàng, đặt hàng, thanh toán, đánh giá, quản lý tài khoản |
| staff | Nhân viên: xem dashboard, xem sản phẩm, xem và cập nhật trạng thái đơn hàng |
| admin | Quản trị: toàn quyền trang quản trị |

Tài khoản mẫu (mật khẩu chung cho khách hàng: `Customer@123`):

| Email | Mật khẩu | Vai trò | Trạng thái dữ liệu |
|---|---|---|---|
| admin@shopqa.test | Admin@123 | admin | — |
| staff@shopqa.test | Staff@123 | staff | — |
| customer01@shopqa.test | Customer@123 | customer | Đã xác thực email; có 2 địa chỉ; có sẵn đơn ở mọi trạng thái (đơn Chờ thanh toán sẽ bị hủy sau 15 phút kể từ lúc reset); giỏ hàng có sẵn 2 sản phẩm; đã dùng mã `MOTLAN`; đã đánh giá "Tai nghe Bluetooth Sóng Âm X5", **chưa** đánh giá "Sách Kiểm thử phần mềm từ A đến Z" (đã giao); có thông báo chưa đọc |
| customer02@shopqa.test | Customer@123 | customer | Đã xác thực; 1 địa chỉ; chưa có đơn; giỏ trống |
| customer03@shopqa.test | Customer@123 | customer | Đã xác thực; **chưa có địa chỉ** |
| customer04@shopqa.test, customer05@shopqa.test | Customer@123 | customer | Đã xác thực; 1 địa chỉ; dùng tự do |
| unverified@shopqa.test | Customer@123 | customer | **Chưa xác thực email** |
| blocked@shopqa.test | Customer@123 | customer | **Bị admin khóa** (status = blocked) |
| legacy@shopqa.test | Customer@123 | customer | Có dữ liệu cũ bị lỗi (dùng cho bài tập SQL) |
| user01..user30@shopqa.test | Customer@123 | customer | Khách hàng có lịch sử mua hàng (dữ liệu thống kê) |

## 2. Đăng ký, đăng nhập, phiên làm việc (AUTH)

### 2.1 Quy tắc dữ liệu
- **REQ-AUTH-01 – Email:** bắt buộc, đúng định dạng email, tối đa 100 ký tự, được cắt khoảng trắng hai đầu và lưu chữ thường. Không phân biệt hoa thường khi kiểm tra trùng và khi đăng nhập.
- **REQ-AUTH-02 – Mật khẩu:** 8–32 ký tự, có ít nhất 1 chữ hoa, 1 chữ thường, 1 chữ số, 1 ký tự đặc biệt trong `!@#$%^&*()_+-=`, không chứa khoảng trắng. Thông báo lỗi: `Mật khẩu phải từ 8–32 ký tự, gồm chữ hoa, chữ thường, số và ký tự đặc biệt`.
- **REQ-AUTH-03 – Họ tên:** bắt buộc, 2–50 ký tự sau khi cắt khoảng trắng, chỉ gồm chữ cái (có dấu tiếng Việt) và khoảng trắng. Lỗi: `Họ tên từ 2–50 ký tự, chỉ gồm chữ cái và khoảng trắng`.
- **REQ-AUTH-04 – Số điện thoại:** không bắt buộc khi đăng ký; nếu nhập phải là số di động Việt Nam 10 chữ số, bắt đầu bằng 03, 05, 07, 08 hoặc 09. Lỗi: `Số điện thoại không hợp lệ`.

### 2.2 Đăng ký
- **REQ-AUTH-05:** Form "Đăng ký" gồm: Họ tên, Email, Số điện thoại, Mật khẩu, Nhập lại mật khẩu, ô "Tôi đồng ý với Điều khoản sử dụng". Nút "Đăng ký" chỉ bật khi đã tích ô đồng ý.
- **REQ-AUTH-06:** "Nhập lại mật khẩu" phải trùng "Mật khẩu" (kiểm tra ở FE). Lỗi: `Mật khẩu nhập lại không khớp`.
- **REQ-AUTH-07:** Email đã tồn tại → HTTP 409, mã `EMAIL_EXISTS`, thông báo `Email đã được sử dụng`.
- **REQ-AUTH-08:** Đăng ký thành công → HTTP 201; tài khoản vai trò customer, chưa xác thực email; hệ thống gửi email tiêu đề `[ShopQA] Xác thực email của bạn` chứa liên kết `http://localhost:3000/verify-email?token=...` có hiệu lực **24 giờ**. FE chuyển sang trang "Đăng nhập" và hiện thông báo `Đăng ký thành công. Vui lòng kiểm tra email để xác thực tài khoản`.
- **REQ-AUTH-09:** Mở liên kết xác thực hợp lệ → hiện `Xác thực email thành công`. Token sai, hết hạn hoặc đã dùng → `Liên kết xác thực không hợp lệ hoặc đã hết hạn`.
- **REQ-AUTH-10:** "Gửi lại email xác thực" luôn trả HTTP 200 với cùng một thông báo, kể cả email không tồn tại (chống dò tài khoản). Gửi lại sẽ vô hiệu hóa token xác thực cũ.

### 2.3 Đăng nhập
- **REQ-AUTH-11:** Đăng nhập đúng → HTTP 200 trả `accessToken` (JWT, hiệu lực 15 phút), `refreshToken` (hiệu lực 7 ngày), `expiresIn` (giây) và thông tin user. FE chuyển về trang trước đó (tham số `redirect`) hoặc trang chủ.
- **REQ-AUTH-12:** Sai email hoặc sai mật khẩu → HTTP 401, mã `INVALID_CREDENTIALS`, thông báo chung `Email hoặc mật khẩu không đúng` (không tiết lộ email có tồn tại hay không).
- **REQ-AUTH-13:** Sai mật khẩu **5 lần liên tiếp** → tài khoản bị tạm khóa **15 phút**. Lần sai thứ 1–4 trả 401; lần sai thứ 5 trả HTTP 423, mã `ACCOUNT_TEMP_LOCKED`, thông báo `Tài khoản tạm khóa do đăng nhập sai nhiều lần. Vui lòng thử lại sau 15 phút`. Trong thời gian khóa, kể cả đúng mật khẩu cũng trả 423. Đăng nhập thành công sẽ đưa bộ đếm về 0.
- **REQ-AUTH-14:** Tài khoản bị admin khóa (blocked) đăng nhập đúng mật khẩu → HTTP 403, mã `ACCOUNT_BLOCKED`, thông báo `Tài khoản đã bị khóa. Vui lòng liên hệ hỗ trợ`.
- **REQ-AUTH-15:** Tài khoản chưa xác thực email vẫn đăng nhập được; FE hiện dải thông báo `Email của bạn chưa được xác thực.` kèm nút "Gửi lại email xác thực".

### 2.4 Token và đăng xuất
- **REQ-AUTH-16:** Gọi API cần đăng nhập mà không có token, token sai chữ ký hoặc hết hạn → HTTP 401, mã `UNAUTHORIZED`, thông báo `Vui lòng đăng nhập`.
- **REQ-AUTH-17:** `POST /auth/refresh` với refresh token hợp lệ → cấp cặp token mới, refresh token cũ bị thu hồi (rotation). Dùng lại refresh token đã bị thu hồi → HTTP 401 `INVALID_REFRESH_TOKEN` và **thu hồi toàn bộ phiên của user đó** (phát hiện token bị đánh cắp).
- **REQ-AUTH-18:** FE tự gọi refresh khi nhận 401 và thử lại yêu cầu một lần; refresh thất bại → đăng xuất và chuyển về trang "Đăng nhập".
- **REQ-AUTH-19:** Đăng xuất → thu hồi refresh token hiện tại, HTTP 204; FE xóa token khỏi localStorage.

### 2.5 Quên và đặt lại mật khẩu
- **REQ-AUTH-20:** "Quên mật khẩu" luôn trả HTTP 200 và FE hiện `Nếu email tồn tại trong hệ thống, chúng tôi đã gửi hướng dẫn đặt lại mật khẩu`.
- **REQ-AUTH-21:** Email đặt lại có tiêu đề `[ShopQA] Đặt lại mật khẩu`, chứa liên kết `http://localhost:3000/reset-password?token=...`, hiệu lực **30 phút**, **dùng một lần**. Yêu cầu mới **có gửi email** làm vô hiệu hóa các token đặt lại cũ; yêu cầu bị bỏ qua vì vượt giới hạn ở REQ-AUTH-22 không làm thay đổi token cũ.
- **REQ-AUTH-22:** Mỗi email nhận tối đa **3** email đặt lại mật khẩu trong 1 giờ; từ yêu cầu thứ 4 API vẫn trả 200 nhưng không gửi email.
- **REQ-AUTH-23:** Đặt lại mật khẩu: mật khẩu mới theo REQ-AUTH-02 và không được trùng mật khẩu hiện tại (HTTP 422 `SAME_PASSWORD`, `Mật khẩu mới không được trùng mật khẩu hiện tại`). Thành công → thu hồi mọi phiên đăng nhập, xóa trạng thái tạm khóa; FE hiện `Đặt lại mật khẩu thành công. Vui lòng đăng nhập`. Token không hợp lệ → HTTP 400 `INVALID_TOKEN`, `Liên kết không hợp lệ hoặc đã hết hạn`.

## 3. Tài khoản và địa chỉ (ACC)

- **REQ-ACC-01:** Trang "Tài khoản" > tab "Hồ sơ": xem và sửa Họ tên, Số điện thoại (theo REQ-AUTH-03, 04). Email chỉ đọc. Lưu thành công hiện `Cập nhật hồ sơ thành công`.
- **REQ-ACC-02:** API `PATCH /users/me` chỉ cập nhật `fullName`, `phone`; mọi trường khác trong body (role, email, status...) bị bỏ qua.
- **REQ-ACC-03:** Tab "Đổi mật khẩu": Mật khẩu hiện tại, Mật khẩu mới, Nhập lại mật khẩu mới. Sai mật khẩu hiện tại → HTTP 400 `WRONG_PASSWORD`, `Mật khẩu hiện tại không đúng`. Trùng mật khẩu cũ → 422 `SAME_PASSWORD`. Thành công → thu hồi mọi refresh token của user (không phiên nào gia hạn được nữa), FE đăng xuất và hiện `Đổi mật khẩu thành công. Vui lòng đăng nhập lại`. Access token đã cấp trước đó vẫn dùng được tới khi hết hạn (tối đa 15 phút): đây là đánh đổi đã chấp nhận của JWT không trạng thái.
- **REQ-ACC-04:** Tab "Sổ địa chỉ": thêm, sửa, xóa, đặt mặc định. Trường: Tên người nhận (2–50 ký tự), Số điện thoại (REQ-AUTH-04, bắt buộc), Địa chỉ (số nhà, đường: 5–200 ký tự), Phường/Xã, Quận/Huyện, Tỉnh/Thành phố (bắt buộc, 2–100 ký tự).
- **REQ-ACC-05:** Mỗi tài khoản tối đa **5** địa chỉ. Thêm địa chỉ thứ 6 → HTTP 422 `ADDRESS_LIMIT`, `Bạn chỉ được lưu tối đa 5 địa chỉ`.
- **REQ-ACC-06:** Địa chỉ đầu tiên tự động là mặc định. Mỗi tài khoản luôn có đúng 1 địa chỉ mặc định (nếu có địa chỉ). Xóa địa chỉ mặc định → địa chỉ được tạo gần nhất còn lại trở thành mặc định.
- **REQ-ACC-07:** User chỉ xem, sửa, xóa địa chỉ của chính mình; địa chỉ của người khác trả HTTP 404 `Không tìm thấy địa chỉ`.

## 4. Danh mục, sản phẩm, tìm kiếm (CAT)

- **REQ-CAT-01:** Danh mục có 2 cấp (danh mục cha, danh mục con). Lọc theo danh mục cha bao gồm sản phẩm của các danh mục con.
- **REQ-CAT-02:** Khách hàng chỉ thấy sản phẩm `status = active` và chưa bị xóa. Truy cập chi tiết sản phẩm không tồn tại, ngừng bán hoặc đã xóa → HTTP 404 `Không tìm thấy sản phẩm`; FE hiện trang "Không tìm thấy sản phẩm".
- **REQ-CAT-03:** Giá bán = Giá khuyến mãi nếu có, ngược lại = Giá gốc. Khi có giá khuyến mãi, thẻ sản phẩm hiện giá gốc gạch ngang và nhãn giảm `-NN%` với NN = làm tròn((giá gốc − giá KM) / giá gốc × 100).
- **REQ-CAT-04:** Sản phẩm tồn kho = 0 hiện nhãn `Hết hàng`, nút "Thêm vào giỏ" bị vô hiệu hóa.
- **REQ-CAT-05 – Tìm kiếm:** theo tên và SKU, **không phân biệt hoa thường, không phân biệt dấu tiếng Việt** (gõ "dien thoai" tìm được "Điện thoại"), tự cắt khoảng trắng hai đầu. Từ khóa tối đa 100 ký tự (vượt → HTTP 400). Không có kết quả → FE hiện `Không tìm thấy sản phẩm phù hợp`.
- **REQ-CAT-06 – Lọc giá:** `minPrice`, `maxPrice` là số nguyên ≥ 0, áp dụng trên giá bán, bao gồm cả hai đầu. `minPrice > maxPrice` → HTTP 400 `Giá tối thiểu không được lớn hơn giá tối đa`.
- **REQ-CAT-07 – Sắp xếp:** `newest` (mặc định, mới nhất trước), `price_asc`, `price_desc` (theo giá bán, so sánh số), `name_asc`, `rating_desc`. Giá trị khác → HTTP 400.
- **REQ-CAT-08 – Phân trang:** `page` ≥ 1 (mặc định 1), `limit` 1–100 (mặc định 12). Trả `meta: {page, limit, total, totalPages}`. Trang vượt quá số trang → danh sách rỗng, `total` giữ nguyên. Trên FE nút "Trang sau" bị vô hiệu hóa ở trang cuối, "Trang trước" bị vô hiệu hóa ở trang 1.
- **REQ-CAT-09:** Lọc `inStock=true` chỉ trả sản phẩm còn hàng.
- **REQ-CAT-10:** Trang chi tiết: tên, SKU, giá, tồn kho (`Còn N sản phẩm`), mô tả, điểm đánh giá trung bình (1 chữ số thập phân) và số lượt đánh giá, ô chọn số lượng (1 đến min(10, tồn kho)), nút "Thêm vào giỏ", danh sách đánh giá.

## 5. Giỏ hàng (CART)

- **REQ-CART-01:** Chỉ user đã đăng nhập mới có giỏ hàng. Khách chọn "Thêm vào giỏ" → chuyển tới "Đăng nhập" kèm `redirect` về trang sản phẩm.
- **REQ-CART-02:** Số lượng mỗi dòng là số nguyên **1–10**. Thêm sản phẩm đã có trong giỏ sẽ cộng dồn số lượng; tổng vượt 10 → HTTP 422 `MAX_QTY_PER_ITEM`, `Mỗi sản phẩm chỉ được mua tối đa 10`.
- **REQ-CART-03:** Số lượng không được vượt tồn kho → HTTP 422 `INSUFFICIENT_STOCK`, `Số lượng vượt quá tồn kho (còn N)`. Sản phẩm hết hàng → 422 `OUT_OF_STOCK`, `Sản phẩm đã hết hàng`. Sản phẩm ngừng bán hoặc đã xóa → 422 `PRODUCT_UNAVAILABLE`, `Sản phẩm không còn kinh doanh`.
- **REQ-CART-04:** Giỏ hàng tối đa **20 sản phẩm khác nhau** → thêm sản phẩm thứ 21 trả 422 `CART_LIMIT`, `Giỏ hàng tối đa 20 sản phẩm khác nhau`.
- **REQ-CART-05:** Cập nhật số lượng phải trong 1–10 và ≤ tồn kho (quy tắc như REQ-CART-02, 03). Muốn bỏ sản phẩm thì dùng nút "Xóa".
- **REQ-CART-06:** Biểu tượng giỏ hàng trên thanh điều hướng hiển thị **tổng số lượng** các sản phẩm trong giỏ (ví dụ 2 dòng, số lượng 3 và 2 → hiện 5).
- **REQ-CART-07:** Giỏ hàng luôn tính theo giá bán **hiện tại**. Nếu sản phẩm trong giỏ bị ngừng bán/xóa hoặc tồn kho < số lượng, dòng đó được đánh dấu `Không đủ hàng` hoặc `Ngừng kinh doanh` và nút "Thanh toán" bị vô hiệu hóa kèm thông báo `Một số sản phẩm trong giỏ không còn đủ hàng. Vui lòng cập nhật giỏ hàng`.

## 6. Mã giảm giá (CPN)

- **REQ-CPN-01:** Mã không phân biệt hoa thường, tự cắt khoảng trắng. Mỗi giỏ/đơn dùng tối đa 1 mã.
- **REQ-CPN-02 – Loại mã:** `PERCENT` (giảm %; có thể có mức giảm tối đa), `FIXED` (giảm số tiền cố định), `FREESHIP` (miễn phí vận chuyển).
- **REQ-CPN-03 – Điều kiện và thông báo lỗi** (HTTP 422), kiểm tra theo thứ tự:

| Thứ tự | Điều kiện | Mã lỗi | Thông báo |
|---|---|---|---|
| 1 | Mã không tồn tại | COUPON_NOT_FOUND | `Mã giảm giá không tồn tại` |
| 2 | Mã bị ngừng (active = false) | COUPON_INACTIVE | `Mã giảm giá đã ngừng áp dụng` |
| 3 | Chưa tới thời gian bắt đầu (`now < startsAt`) | COUPON_NOT_STARTED | `Mã giảm giá chưa đến thời gian áp dụng` |
| 4 | Đã hết hạn (`now > endsAt`) | COUPON_EXPIRED | `Mã giảm giá đã hết hạn` |
| 5 | Hết lượt toàn hệ thống (`usedCount >= usageLimit`) | COUPON_USAGE_LIMIT | `Mã giảm giá đã hết lượt sử dụng` |
| 6 | User đã dùng đủ số lượt cho phép (`perUserLimit`) | COUPON_USER_LIMIT | `Bạn đã dùng hết lượt cho mã giảm giá này` |
| 7 | Tạm tính < giá trị đơn tối thiểu (`subtotal < minOrderValue`) | COUPON_MIN_ORDER | `Đơn hàng chưa đạt giá trị tối thiểu X để dùng mã này` (X định dạng tiền) |

- **REQ-CPN-04:** Mã được kiểm tra lại khi xem giỏ và khi đặt hàng. Khi xem giỏ mà mã không còn hợp lệ, giỏ trả `coupon.valid = false` kèm thông báo và giảm giá = 0. Đặt hàng với mã không hợp lệ → 422 theo bảng trên.
- **REQ-CPN-05:** Lượt dùng được tính khi **đặt hàng** (không phải khi thanh toán). Đơn bị hủy → trả lại lượt dùng (giảm `usedCount`, xóa bản ghi sử dụng).

Mã mẫu có sẵn (thời gian tính tương đối theo lúc seed dữ liệu):

| Mã | Loại | Giá trị | Giảm tối đa | Đơn tối thiểu | Ghi chú |
|---|---|---|---|---|---|
| WELCOME10 | PERCENT | 10% | 50.000 ₫ | 200.000 ₫ | Mỗi user 1 lần |
| GIAM50K | FIXED | 50.000 ₫ | — | 300.000 ₫ | |
| FREESHIP | FREESHIP | — | — | 150.000 ₫ | |
| SALE50 | PERCENT | 50% | 200.000 ₫ | 500.000 ₫ | |
| VIP100K | FIXED | 100.000 ₫ | — | 1.000.000 ₫ | Tổng 5 lượt |
| HETHAN | PERCENT | 20% | — | 0 | Đã hết hạn |
| SAPTOI | PERCENT | 15% | — | 0 | Chưa đến ngày áp dụng |
| HETLUOT | FIXED | 30.000 ₫ | — | 0 | Đã dùng hết 2/2 lượt |
| NGUNG | FIXED | 20.000 ₫ | — | 0 | Đã ngừng áp dụng |
| MOTLAN | FIXED | 25.000 ₫ | — | 0 | Mỗi user 1 lần; customer01 đã dùng |

## 7. Tính tiền (PRC)

- **REQ-PRC-01 – Tạm tính (subtotal)** = Σ (giá bán × số lượng).
- **REQ-PRC-02 – Giảm giá (discount):**
  - PERCENT: `floor(subtotal × value / 100)`, sau đó giới hạn bởi mức giảm tối đa (nếu có).
  - FIXED: `min(value, subtotal)`.
  - FREESHIP: discount = 0.
- **REQ-PRC-03 – Phí vận chuyển:** phí giao tiêu chuẩn **30.000 ₫** (nội thành, xem vùng khác và giao nhanh ở REQ-SHP-01..03). Miễn phí phần phí cơ bản (0 ₫) khi dùng mã FREESHIP **hoặc** khi `subtotal − discount ≥ 500.000 ₫`. Giỏ hàng chưa biết địa chỉ nên luôn hiện mức nội thành; phí chính xác hiện ở bước thanh toán.
- **REQ-PRC-04 – Tổng thanh toán** = subtotal − discount + phí vận chuyển.
- **REQ-PRC-05:** Số tiền hiển thị ở giỏ hàng, trang thanh toán, đơn hàng, email và trong DB phải trùng khớp nhau đến từng đồng.

## 8. Đặt hàng và quản lý đơn (ORD)

- **REQ-ORD-01:** Chỉ user đã xác thực email mới đặt hàng được; chưa xác thực → HTTP 403 `EMAIL_NOT_VERIFIED`, `Vui lòng xác thực email trước khi đặt hàng`.
- **REQ-ORD-02:** Đặt hàng cần: giỏ không rỗng (`CART_EMPTY`, `Giỏ hàng đang trống`), địa chỉ giao hàng thuộc user (`Không tìm thấy địa chỉ`), phương thức thanh toán `COD` hoặc `CARD`, ghi chú tối đa 500 ký tự.
- **REQ-ORD-03:** Kiểm tra lại tồn kho và trạng thái sản phẩm ngay lúc đặt. Không đủ hàng → HTTP 422 `INSUFFICIENT_STOCK`, `Sản phẩm "<tên>" chỉ còn N sản phẩm`. Sản phẩm ngừng bán → 422 `PRODUCT_UNAVAILABLE`.
- **REQ-ORD-04:** COD chỉ áp dụng cho đơn có tổng thanh toán **≤ 20.000.000 ₫** → vượt trả 422 `COD_LIMIT`, `Đơn hàng trên 20.000.000 ₫ không hỗ trợ thanh toán khi nhận hàng`.
- **REQ-ORD-05:** Đặt hàng thành công (HTTP 201) trong **một transaction**: tạo đơn và chi tiết đơn (lưu bản chụp tên, SKU, đơn giá, địa chỉ), trừ tồn kho, ghi lịch sử kho (`inventory_movements`, reason ORDER), ghi lượt dùng mã, ghi lịch sử trạng thái, làm trống giỏ. Có lỗi ở bất kỳ bước nào thì không thay đổi dữ liệu nào.
- **REQ-ORD-06:** Mã đơn dạng `SQ` + `yyMMdd` (ngày giờ Việt Nam) + 5 chữ số tăng dần, ví dụ `SQ26121900042`.
- **REQ-ORD-07:** Trạng thái ban đầu: COD → `CONFIRMED`; CARD → `PENDING_PAYMENT` và FE chuyển tới cổng MockPay.
- **REQ-ORD-08 – Chống tạo đơn trùng:** header `Idempotency-Key` (tùy chọn, tối đa 100 ký tự). Cùng user + cùng key trong 24 giờ: cùng nội dung → trả lại đúng kết quả lần đầu kèm header `Idempotent-Replayed: true`, không tạo đơn mới (chỉ lưu kết quả thành công 2xx; yêu cầu lỗi không giữ key để client thử lại); khác nội dung → 422 `IDEMPOTENCY_KEY_REUSED`; yêu cầu đầu còn đang xử lý → 409 `REQUEST_IN_PROGRESS`. FE tự sinh key cho mỗi lần mở trang thanh toán và vô hiệu hóa nút "Đặt hàng" khi đang gửi.
- **REQ-ORD-09 – Trạng thái đơn:**

| Mã | Nhãn trên giao diện |
|---|---|
| PENDING_PAYMENT | Chờ thanh toán |
| CONFIRMED | Đã xác nhận |
| SHIPPING | Đang giao |
| DELIVERED | Đã giao |
| CANCELLED | Đã hủy |

- **REQ-ORD-10 – Chuyển trạng thái hợp lệ:**

| Từ | Sang | Ai/điều gì |
|---|---|---|
| PENDING_PAYMENT | CONFIRMED | Webhook thanh toán thành công |
| PENDING_PAYMENT | CANCELLED | Khách hủy, staff/admin hủy, hệ thống hủy khi quá hạn thanh toán |
| CONFIRMED | SHIPPING | staff/admin |
| CONFIRMED | CANCELLED | Khách hủy, staff/admin hủy |
| SHIPPING | DELIVERED | staff/admin |

Chuyển trạng thái khác → HTTP 409 `INVALID_STATUS_TRANSITION`, `Không thể chuyển đơn từ "<nhãn cũ>" sang "<nhãn mới>"`. Mỗi lần đổi trạng thái ghi một dòng `order_status_history`.
- **REQ-ORD-11 – Hủy đơn (khách):** chỉ đơn của mình ở trạng thái Chờ thanh toán hoặc Đã xác nhận; lý do bắt buộc 5–200 ký tự. Hủy thành công: hoàn tồn kho (inventory reason CANCEL), trả lượt dùng mã, nếu đã thanh toán thẻ thì giao dịch chuyển `REFUNDED` và gửi email `[ShopQA] Hoàn tiền đơn hàng <mã>`.
- **REQ-ORD-12 – Quá hạn thanh toán:** đơn CARD ở trạng thái Chờ thanh toán quá **15 phút** (biến `PAYMENT_TIMEOUT_MINUTES`) bị hệ thống hủy với lý do `Quá hạn thanh toán` (job chạy mỗi 30 giây), xử lý hoàn kho và trả mã như REQ-ORD-11.
- **REQ-ORD-13 – Danh sách "Đơn hàng của tôi":** mới nhất trước, 10 đơn/trang, lọc theo trạng thái và khoảng ngày (theo ngày Việt Nam). User chỉ xem được đơn của chính mình; đơn của người khác → 404 `Không tìm thấy đơn hàng`.
- **REQ-ORD-14 – Chi tiết đơn:** danh sách sản phẩm, địa chỉ, phương thức thanh toán, tạm tính/giảm giá/phí ship/tổng, dòng thời gian trạng thái, nút "Hủy đơn" (khi được phép) và "Thanh toán ngay" (khi Chờ thanh toán).
- **REQ-ORD-15:** Đặt hàng thành công gửi email `[ShopQA] Xác nhận đơn hàng <mã>` có danh sách sản phẩm và tổng tiền.

## 9. Thanh toán MockPay và webhook (PAY)

- **REQ-PAY-01:** `POST /orders/{code}/pay` (chỉ chủ đơn, đơn Chờ thanh toán; ngược lại 409 `ORDER_NOT_PAYABLE`, `Đơn hàng không ở trạng thái chờ thanh toán`) → tạo giao dịch `PENDING` với số tiền = tổng đơn (dùng lại giao dịch PENDING nếu đã có) và trả `checkoutUrl` dạng `http://localhost:4000/mockpay/checkout/<paymentId>`.
- **REQ-PAY-02 – Trang MockPay:** Số thẻ (16 chữ số, cho phép khoảng trắng), Tên chủ thẻ, Ngày hết hạn `MM/YY` (không ở quá khứ), CVV (3 chữ số); nút "Thanh toán" và "Hủy giao dịch". Dữ liệu sai → hiện lỗi ngay trên trang.
- **REQ-PAY-03 – Thẻ test:**

| Số thẻ | Kết quả |
|---|---|
| 4111 1111 1111 1111 | Thành công, webhook gửi ngay |
| 4000 0000 0000 0077 | Thành công, webhook **trễ 10 giây** |
| 4000 0000 0000 0119 | Thành công, webhook bị gửi **2 lần** (trùng event) |
| 4000 0000 0000 0002 | Thất bại `CARD_DECLINED` |
| 4000 0000 0000 9995 | Thất bại `INSUFFICIENT_FUNDS` |
| 4000 0000 0000 0259 | Thanh toán thành công; nhưng khi **hoàn tiền** lần đầu thì bị từ chối (REQ-RET-11) |
| 4000 0000 0000 0308 | Thanh toán thành công; nhưng khi hoàn tiền MockPay **không bao giờ gửi webhook** (mô phỏng webhook bị mất; REQ-RET-11) |
| Số hợp lệ khác | Thất bại `CARD_DECLINED` |

- **REQ-PAY-04:** Sau khi bấm "Thanh toán", MockPay chuyển về `http://localhost:3000/orders/<mã>?payment=success|failed|cancelled`. Với `success`, FE hiện `Đang xác nhận thanh toán...` và hỏi lại trạng thái mỗi 2 giây (tối đa 30 giây) tới khi đơn thành "Đã xác nhận". Với `failed`: `Thanh toán thất bại. Vui lòng thử lại`. Với `cancelled`: `Bạn đã hủy thanh toán`.
- **REQ-PAY-05 – Webhook** `POST /api/v1/payments/webhook`:
  - Header: `X-MockPay-Event-Id`, `X-MockPay-Timestamp` (Unix giây), `X-MockPay-Signature` = hex(HMAC-SHA256(secret, `<timestamp>.<rawBody>`)). Secret mặc định: `whsec_shopqa_local`.
  - Body: `{ "id": "evt_...", "type": "payment.succeeded" | "payment.failed", "data": { "paymentId", "orderCode", "amount", "failureReason" }, "createdAt" }`.
  - Sai/thiếu chữ ký → 401 `INVALID_SIGNATURE`. Timestamp lệch quá 5 phút → 401 `TIMESTAMP_OUT_OF_RANGE`.
  - Event trùng `id` → 200 `{ "received": true, "duplicate": true }`, **không xử lý lại**.
  - `amount` khác số tiền giao dịch → 422 `AMOUNT_MISMATCH`, không đổi dữ liệu.
  - `payment.succeeded`: giao dịch → SUCCEEDED; đơn Chờ thanh toán → Đã xác nhận. Nếu đơn đã bị hủy (ví dụ quá hạn) → giao dịch tự chuyển REFUNDED (hoàn tiền tự động), đơn giữ Đã hủy.
  - `payment.failed`: giao dịch → FAILED kèm lý do; đơn giữ Chờ thanh toán để khách thử lại.
  - MockPay gửi lại webhook tối đa 3 lần (sau 1 s, 3 s, 9 s) nếu nhận mã khác 2xx.

## 10. Đánh giá sản phẩm (REV)

- **REQ-REV-01:** Chỉ khách có đơn **Đã giao** chứa sản phẩm mới được đánh giá; ngược lại 403 `REVIEW_NOT_ALLOWED`, `Bạn chỉ có thể đánh giá sản phẩm đã mua và đã nhận hàng`.
- **REQ-REV-02:** Mỗi user đánh giá 1 sản phẩm tối đa 1 lần → 409 `REVIEW_EXISTS`, `Bạn đã đánh giá sản phẩm này`.
- **REQ-REV-03:** Số sao nguyên 1–5; nội dung 10–1000 ký tự sau khi cắt khoảng trắng. Nội dung hiển thị dạng văn bản thuần (HTML bị escape, không thực thi script).
- **REQ-REV-04:** Sau khi đánh giá, điểm trung bình sản phẩm = trung bình số sao làm tròn 1 chữ số thập phân; số lượt đánh giá tăng 1.
- **REQ-REV-05:** Danh sách đánh giá mới nhất trước, 5 đánh giá/trang, hiện tên người đánh giá dạng che bớt (ví dụ `Nguyễn V***`).

## 11. Thông báo, email, realtime (NTF)

- **REQ-NTF-01:** Tạo thông báo cho khách khi: đặt hàng thành công, thanh toán thành công/thất bại, đơn chuyển Đang giao, Đã giao, Đã hủy, hoàn tiền.
- **REQ-NTF-02:** Biểu tượng chuông hiện số thông báo chưa đọc (lớn hơn 9 hiện `9+`). Mở danh sách, chọn một thông báo → đánh dấu đã đọc; "Đánh dấu tất cả đã đọc".
- **REQ-NTF-03:** Thông báo được đẩy realtime qua WebSocket `ws://localhost:4000/ws?token=<accessToken>`; FE cập nhật số trên chuông và hiện toast mà không cần tải lại trang. Token sai → server đóng kết nối với mã 4401.
- **REQ-NTF-04:** Tin WebSocket dạng `{ "type": "notification", "data": {...} }` và `{ "type": "order.updated", "data": { "orderCode", "status" } }`. Gửi `{"type":"ping"}` → nhận `{"type":"pong"}`. Yêu cầu trả hàng đổi trạng thái → `{ "type": "return.updated", "data": { "returnCode", "status" } }`. Staff/admin nhận thêm `{ "type": "admin.order.created" }` khi có đơn mới.
- **REQ-NTF-05:** Mọi email được gửi qua SMTP tới Mailpit (http://localhost:8025, API `GET /api/v1/messages`).
- **REQ-NTF-06 – Kết nối và tin hai chiều:** Token chỉ nhận qua tham số `token` của địa chỉ. Sai đường dẫn → từ chối ở bước bắt tay, HTTP 400. Kết nối thành công → tin đầu tiên là `{ "type": "welcome", "data": { "userId", "role" } }`; client chờ tin này rồi mới gửi, tin gửi sớm hơn có thể không được trả lời. `ping` → `{ "type": "pong", "data": { "time" } }` (giờ UTC). Tin không phải JSON → `error` với message `Tin nhắn phải là JSON`; JSON có `type` khác `ping` hoặc không có `type` (kể cả `{}`, `[]`, `null`) → `Không hỗ trợ type "<type>"` (không có thì ghi `undefined`). Sau tin `error` kết nối vẫn mở.
- **REQ-NTF-07 – Đóng kết nối:** Token sai, thiếu, hết hạn hoặc tài khoản đang bị khóa → mở kết nối bị đóng với mã 4401 `Unauthorized`. Tài khoản bị khóa trong lúc kết nối → mọi kết nối của tài khoản đó đóng ngay với mã 4403 `Blocked`. Máy chủ gửi ping của giao thức mỗi 30 giây; client không trả lời tới lần kế tiếp thì bị cắt.
- **REQ-NTF-08 – Ai nhận tin nào:** Khách nhận `notification`, `order.updated`, `return.updated` của chính mình trên mọi kết nối đang mở. Staff và admin nhận `admin.order.created` (đơn mới), `admin.return.created` (yêu cầu trả hàng mới), `admin.return.updated` (hoàn tiền xong), `admin.refund.failed` (hoàn tiền thất bại). Mỗi sự kiện gửi 1 lần tới mỗi kết nối; thao tác bị từ chối không sinh tin. Các tin của cùng một sự kiện có thể đến theo thứ tự bất kỳ. Máy chủ không gửi lại tin đã lỡ: client đọc lại qua API.

## 12. Trang quản trị (ADM) và phân quyền (RBAC)

### 12.1 Ma trận quyền (REQ-RBAC-01)

| Chức năng | customer | staff | admin |
|---|---|---|---|
| Vào trang `/admin`, xem Dashboard | ✗ | ✓ | ✓ |
| Xem danh sách sản phẩm quản trị | ✗ | ✓ | ✓ |
| Tạo / sửa / xóa sản phẩm, tải ảnh, điều chỉnh kho | ✗ | ✗ | ✓ |
| Xem tất cả đơn hàng, cập nhật trạng thái đơn | ✗ | ✓ | ✓ |
| Xuất CSV đơn hàng | ✗ | ✗ | ✓ |
| Quản lý mã giảm giá | ✗ | ✗ | ✓ |
| Quản lý người dùng (khóa/mở khóa) | ✗ | ✗ | ✓ |
| Xem nhật ký thao tác (audit log) | ✗ | ✗ | ✓ |

- **REQ-RBAC-02:** Không đủ quyền → HTTP 403 `FORBIDDEN`, `Bạn không có quyền thực hiện thao tác này`. FE ẩn menu không có quyền; truy cập trực tiếp URL không có quyền → trang `403 - Bạn không có quyền truy cập trang này`.
- **REQ-RBAC-03:** Trạng thái và vai trò user được kiểm tra ở **mỗi request** (không chỉ lúc đăng nhập): user bị khóa đang đăng nhập sẽ nhận 403 `ACCOUNT_BLOCKED` ở request kế tiếp.

### 12.2 Sản phẩm (admin)
- **REQ-ADM-01 – Kiểm tra dữ liệu sản phẩm:**

| Trường | Quy tắc | Thông báo |
|---|---|---|
| SKU | Bắt buộc, `^[A-Z0-9-]{3,20}$`, duy nhất | `SKU 3–20 ký tự, chỉ gồm chữ in hoa, số và dấu gạch ngang` / 409 `SKU đã tồn tại` |
| Tên | 3–200 ký tự | `Tên sản phẩm từ 3–200 ký tự` |
| Mô tả | Tối đa 5000 ký tự | `Mô tả tối đa 5000 ký tự` |
| Danh mục | Phải tồn tại | `Danh mục không tồn tại` |
| Giá gốc | Số nguyên 1.000 – 1.000.000.000 | `Giá gốc từ 1.000 đến 1.000.000.000` |
| Giá khuyến mãi | Bỏ trống, hoặc số nguyên ≥ 1.000 và < giá gốc | `Giá khuyến mãi phải nhỏ hơn giá gốc` |
| Tồn kho | Số nguyên 0 – 100.000 | `Tồn kho từ 0 đến 100.000` |
| Trạng thái | active / inactive | |

- **REQ-ADM-02:** Xóa sản phẩm là **xóa mềm** (`deleted_at`), có hộp thoại xác nhận `Bạn chắc chắn muốn xóa sản phẩm "<tên>"?`. Sản phẩm đã xóa biến mất khỏi cửa hàng; đơn cũ vẫn giữ thông tin.
- **REQ-ADM-03:** Ảnh sản phẩm: JPG, PNG hoặc WEBP (kiểm tra cả nội dung file, không chỉ đuôi), tối đa 2 MB. Sai → 400 `Chỉ chấp nhận ảnh JPG, PNG, WEBP` / `Ảnh tối đa 2MB`.
- **REQ-ADM-04:** Điều chỉnh kho: `delta` (số nguyên khác 0) và lý do (bắt buộc); tồn kho sau điều chỉnh không âm → 422 `Tồn kho sau điều chỉnh không được âm`. Ghi `inventory_movements` reason ADJUST.
- **REQ-ADM-05:** Mọi thay đổi giá được trigger DB ghi vào `product_price_history`. Mọi thao tác tạo/sửa/xóa của admin và staff ghi `audit_logs` (ai, làm gì, dữ liệu trước/sau).

### 12.3 Đơn hàng (staff, admin)
- **REQ-ADM-06:** Danh sách đơn lọc theo trạng thái, từ khóa (mã đơn hoặc email khách), khoảng ngày; 20 đơn/trang; cập nhật trạng thái theo REQ-ORD-10 kèm ghi chú tùy chọn.
- **REQ-ADM-07:** Xuất CSV (chỉ admin): cột `order_code, created_at, customer_email, status, payment_method, subtotal, discount, shipping_fee, total`; mã hóa UTF-8 có BOM; tên file `orders_<from>_<to>.csv`; khoảng ngày tối đa 92 ngày → vượt trả 400 `Khoảng thời gian tối đa 92 ngày`.

### 12.4 Mã giảm giá (admin)
- **REQ-ADM-08:** Mã `^[A-Z0-9]{4,20}$` duy nhất; PERCENT value 1–100; FIXED value ≥ 1.000; `endsAt > startsAt`; usageLimit, perUserLimit để trống hoặc ≥ 1. Xóa = chuyển sang ngừng áp dụng.

### 12.5 Người dùng (admin)
- **REQ-ADM-09:** Danh sách user lọc theo email/tên, vai trò, trạng thái. Khóa/mở khóa user customer hoặc staff; khóa sẽ thu hồi mọi phiên. Không thể tự khóa chính mình (422 `Không thể tự khóa tài khoản của chính mình`); không thể khóa admin khác (403).

### 12.6 Dashboard
- **REQ-ADM-10:** Khoảng ngày mặc định 30 ngày gần nhất (theo ngày Việt Nam). Chỉ số: **Doanh thu** = tổng `total` của đơn ở trạng thái CONFIRMED, SHIPPING, DELIVERED; **Số đơn** = mọi đơn trong khoảng; **Giá trị đơn trung bình** = Doanh thu / số đơn tính doanh thu (làm tròn xuống); **Khách hàng mới**; biểu đồ doanh thu theo ngày; số đơn theo trạng thái; top 5 sản phẩm bán chạy theo số lượng (không tính đơn đã hủy).

## 13. Bảo mật và quy tắc chung (SEC)

- **REQ-SEC-01 – Định dạng lỗi:**
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Dữ liệu không hợp lệ", "details": [ { "field": "email", "message": "Email không đúng định dạng" } ] }, "requestId": "..." }
```
- **REQ-SEC-02 – Mã HTTP:** 400 dữ liệu sai định dạng, 401 chưa xác thực, 403 không đủ quyền, 404 không tìm thấy, 409 xung đột trạng thái/trùng, 422 vi phạm quy tắc nghiệp vụ, 423 tạm khóa, 429 quá giới hạn, 500 lỗi hệ thống (`INTERNAL_ERROR`, `Đã có lỗi xảy ra, vui lòng thử lại sau` – không lộ stack trace hay câu SQL).
- **REQ-SEC-03 – Giới hạn tần suất:** `/auth/login`, `/auth/register`, `/auth/forgot-password`, `/auth/resend-verification`: 30 yêu cầu/phút/IP (vẫn tính cả vào giới hạn chung); mọi API khác: 600 yêu cầu/phút/IP. Vượt → 429 `RATE_LIMITED`, `Bạn thao tác quá nhanh. Vui lòng thử lại sau N giây`, kèm header `Retry-After` và `RateLimit-*`. Request có header `X-Test-Key` hợp lệ được bỏ qua giới hạn (để chạy automation).
- **REQ-SEC-04:** Mật khẩu lưu dạng bcrypt; API không bao giờ trả `passwordHash`, token xác thực hay token đặt lại.
- **REQ-SEC-05:** Mọi truy vấn SQL dùng tham số (parameterized), không ghép chuỗi.
- **REQ-SEC-06:** Mỗi response có header `X-Request-Id`; response có các header bảo mật cơ bản (helmet).

## 14. Dữ liệu và toàn vẹn (DATA)

- **REQ-DATA-01:** `orders.total = subtotal − discount + shipping_fee` cho mọi đơn; `subtotal = Σ order_items.line_total`; `line_total = unit_price × quantity`.
- **REQ-DATA-02:** Với mọi sản phẩm: `products.stock = Σ inventory_movements.change` của sản phẩm đó.
- **REQ-DATA-03:** `coupons.used_count = số dòng coupon_usages` của mã đó.
- **REQ-DATA-04:** Mỗi user có tối đa 1 địa chỉ mặc định (ràng buộc unique index có điều kiện).
- **REQ-DATA-05:** Ràng buộc DB: `products.stock >= 0`, `sale_price < price`, `reviews.rating` 1–5, email duy nhất, SKU duy nhất, mã đơn duy nhất.
- **REQ-DATA-06:** User DB chỉ đọc `qa_readonly` / `Readonly@123` chỉ có quyền SELECT, **không** đọc được cột `password_hash` và các bảng token.
- **REQ-DATA-07:** Dữ liệu cũ của `legacy@shopqa.test` (mã đơn bắt đầu bằng `LEG`) cố ý chứa sai lệch để luyện truy vấn phát hiện lỗi dữ liệu.

## 15. API hỗ trợ kiểm thử (TST)

Chỉ bật khi `ENABLE_TEST_API=true`, cần header `X-Test-Key: qa-secret-key`.

| API | Mục đích |
|---|---|
| `POST /api/v1/test/reset` | Đưa toàn bộ DB về dữ liệu mẫu ban đầu, xóa bộ đếm rate limit |
| `POST /api/v1/test/users` | Tạo nhanh user đã xác thực (`email`, `password`, `role`, `fullName` tùy chọn), trả kèm token |
| `GET /api/v1/test/bugs`, `PUT /api/v1/test/bugs` | Xem và bật/tắt chế độ lỗi cố ý |
| `POST /api/v1/test/payments/{paymentId}/simulate` | Giả lập MockPay gửi webhook (`result`, `failureReason`, `delaySeconds`, `duplicate`, `amount`, `cardLast4`) |
| `POST /api/v1/test/jobs/expire-orders` | Chạy ngay job hủy đơn quá hạn (`olderThanMinutes` tùy chọn) |
| `POST /api/v1/test/orders/delivered` | Tạo nhanh một đơn **đã giao** cho user (`email`, `items:[{sku,quantity}]`, `paymentMethod` COD/CARD, `couponCode`, `deliveredDaysAgo`, `cardLast4`) để luyện trả hàng; đi qua luồng đặt hàng thật nên kho và mã giảm giá được tính đúng |
| `POST /api/v1/test/orders/{code}/age` | Lùi ngày giao của đơn đã giao (`deliveredDaysAgo`, `hoursOffset`) để test biên 7 ngày (REQ-RET-03) |
| `POST /api/v1/test/flash-sales/{id}/shift` | Dời mốc thời gian của flash sale (`startsInSeconds`, `endsInSeconds`, tính từ bây giờ, có thể âm) để test biên bắt đầu/kết thúc mà không phải chờ (REQ-FLS-13) |
| `GET /api/v1/test/users/{email}/totp` | Lấy mã TOTP hiện tại của user đã bật 2FA (thay cho app Authenticator); `?offset=-1` hoặc `1` lấy mã của bước 30 giây trước hoặc sau, `offset` từ -100 đến 100 (REQ-MFA-16) |
| `POST /api/v1/test/users` với `twoFactor:true` | Tạo user đã bật sẵn 2FA, trả thêm `twoFactor: { secret, otpauthUrl, recoveryCodes }` (REQ-MFA-16) |
| `POST /api/v1/test/refunds/{refundId}/simulate` | Giả lập MockPay gửi webhook hoàn tiền (`result`, `failureReason`, `delaySeconds`, `duplicate`, `amount`) |
| `POST /api/v1/test/users/{email}/unlock` | Xóa trạng thái tạm khóa đăng nhập |
| `GET /api/v1/test/error` | Cố ý gây lỗi máy chủ (HTTP 500) để kiểm tra định dạng lỗi theo REQ-SEC-01 |

## 16. UI Playground (PG)

Trang `/playground` gồm các khu vực luyện tự động hóa giao diện: phần tử có ID thay đổi, phần tử xuất hiện trễ, nút bật sau thời gian chờ, alert/confirm/prompt, iframe (lồng 2 cấp), Shadow DOM, kéo thả, upload/download file, mở tab mới, menu hiện khi rê chuột, bảng dữ liệu phân trang + sắp xếp (gọi API), danh sách cuộn vô hạn, toast tự biến mất, modal che phủ, phần tử bị che khi click, bàn phím, các loại input (checkbox, radio, select, slider, date), nội dung có ký tự đặc biệt. Chi tiết hành vi xem trực tiếp trên trang.

## 17. Phi chức năng (NFR)

- **REQ-NFR-01:** API danh sách sản phẩm phản hồi P95 < 500 ms với 20 người dùng đồng thời trên máy local.
- **REQ-NFR-02:** Trang chủ tải xong (LCP) < 2,5 s trên máy local.
- **REQ-NFR-03:** Hỗ trợ Chrome, Firefox, Safari, Edge bản mới nhất; responsive từ 375 px (mobile) tới 1920 px.
- **REQ-NFR-04:** Các phần tử chính có thuộc tính `data-testid` ổn định; form có `label` gắn với input (truy cập được).

## 18. Sản phẩm mẫu đáng chú ý (dùng cho test biên)

| SKU | Tên | Giá bán | Tồn | Ghi chú |
|---|---|---|---|---|
| AC-001 | Tai nghe Bluetooth Sóng Âm X5 | 500.000 ₫ | 100 | Đúng ngưỡng miễn phí vận chuyển |
| AC-002 | Sạc nhanh 33W USB-C | 499.000 ₫ | 120 | Ngay dưới ngưỡng miễn phí vận chuyển |
| AC-003 | Cáp USB-C bện dù 1m | 99.000 ₫ | 300 | Rẻ, dùng để gom đơn |
| AC-006 | Ốp lưng silicon Nova A5 | 79.000 ₫ | 3 | Tồn kho thấp |
| AC-008 | Loa Bluetooth mini Lumi Boom | 690.000 ₫ | 25 | **Ngừng bán** (inactive) |
| AC-009 | Thẻ nhớ microSD 128GB | 245.995 ₫ | 70 | Giá lẻ, dùng test làm tròn khi giảm % |
| AC-010 | Giá đỡ điện thoại `<Inox> & "Cao cấp"` | 129.000 ₫ | 90 | Tên có ký tự đặc biệt HTML |
| PH-005 | Điện thoại Orion Mini | 2.190.000 ₫ | 0 | Hết hàng |
| PH-006 | Điện thoại Zeta Fold Phiên bản giới hạn | 19.990.000 ₫ | 1 | Còn 1 – dùng test mua đồng thời |
| PH-003 | Điện thoại Lumi X1 Pro 512GB | 22.990.000 ₫ | 12 | Vượt hạn mức COD |
| LT-003 | Laptop Zeta Air 13 | 20.000.000 ₫ | 15 | Đúng hạn mức COD |
| FW-005 | Khăn lụa tơ tằm cao cấp 😍 | 250.000 ₫ | 30 | Tên có emoji |
| BK-105 | (tên dài đúng 200 ký tự) | 450.000 ₫ | 40 | Test hiển thị tên dài |
| DC-005 | Đồng hồ treo tường vintage | 420.000 ₫ | 10 | **Đã xóa mềm** |
| FM-005, DC-004 | Thắt lưng da nam, Nến thơm tinh dầu | | 0 | Hết hàng |

## 19. Chế độ lỗi cố ý (Bug mode)

Ứng dụng có khoảng 64 lỗi cố ý ở UI, API, DB, bảo mật, hiệu năng. Mặc định **tắt** (ứng dụng chạy đúng tài liệu này). Bật bằng biến môi trường `BUG_MODE=on` (hoặc `BUGS=B01,B07` để bật một số lỗi), hoặc lúc đang chạy qua `PUT /api/v1/test/bugs`. Khi bật, chân trang hiện nhãn `Chế độ lỗi: BẬT`. Đáp án nằm ở `docs/BUGS_ANSWER_KEY.md` — hãy tự tìm trước khi xem.

## 20. Trả hàng và hoàn tiền (RET)

Khách yêu cầu trả một phần hoặc toàn bộ sản phẩm của đơn **Đã giao**. Staff/admin duyệt, nhận hàng, nhập lại kho và hoàn tiền. Đơn thẻ được hoàn về thẻ qua MockPay (kết quả về bằng webhook `refund.succeeded` / `refund.failed`); đơn COD hoàn thủ công và được ghi nhận ngay.

### 20.1 Điều kiện và dữ liệu đầu vào

- **REQ-RET-01 – Quyền:** Khách (chủ đơn) tạo, xem, hủy yêu cầu của mình. staff và admin xem tất cả, duyệt, từ chối, xác nhận nhận hàng. Chỉ **admin** được "thử lại hoàn tiền". Yêu cầu của người khác: 404 `NOT_FOUND`, `Không tìm thấy yêu cầu trả hàng`. Không đủ quyền: 403 `FORBIDDEN`.
- **REQ-RET-02 – Điều kiện đơn:** `POST /orders/{code}/returns` chỉ với đơn của chính khách ở trạng thái **Đã giao**; ngược lại 409 `ORDER_NOT_RETURNABLE`, `Chỉ đơn hàng đã giao mới được yêu cầu trả hàng`. Đơn không tồn tại hoặc của người khác: 404 `Không tìm thấy đơn hàng`.
- **REQ-RET-03 – Thời hạn:** Trong **7 ngày** kể từ thời điểm giao hàng (`deliveredAt`). Quá hạn → 422 `RETURN_WINDOW_EXPIRED`, `Đã quá 7 ngày kể từ khi giao hàng, không thể yêu cầu trả hàng`. Đúng 7 ngày 0 giây vẫn hợp lệ; chi tiết đơn trả `returnDeadline`.
- **REQ-RET-04 – Dữ liệu và số lượng:**
  - Body: `reason` (bắt buộc: `DEFECTIVE` Sản phẩm lỗi, `WRONG_ITEM` Giao sai sản phẩm, `NOT_AS_DESCRIBED` Không đúng mô tả, `CHANGED_MIND` Đổi ý), `note` (tùy chọn, tối đa 500 ký tự), `items` (1–20 dòng, mỗi dòng `orderItemId` + `quantity` nguyên 1–10, không lặp dòng). Sai → 400 `VALIDATION_ERROR`.
  - Số lượng trả mỗi dòng ≤ **số lượng còn có thể trả** = số lượng đã mua − số lượng nằm trong các yêu cầu còn hiệu lực (REQUESTED, APPROVED, REFUNDING, REFUNDED, REFUND_FAILED). Yêu cầu bị từ chối hoặc khách hủy thì trả lại số lượng. Vượt → 422 `RETURN_QTY_EXCEEDED`, `Sản phẩm "<tên>" chỉ còn <n> có thể trả`. Dòng không thuộc đơn → 422 `RETURN_ITEM_NOT_IN_ORDER`.
  - Hai yêu cầu gửi đồng thời cho cùng sản phẩm không được cùng vượt số lượng còn lại: chỉ một yêu cầu thành công, yêu cầu kia nhận 422.
- **REQ-RET-05 – Số tiền hoàn:**
  - Tiền hàng = Σ đơn giá chốt trong đơn × số lượng trả.
  - Giảm giá của đơn được phân bổ theo tỷ lệ tiền hàng: `floor(giảm giá đơn × tiền hàng / tạm tính đơn)`. Yêu cầu làm cho **tổng số lượng đã trả bằng tổng số lượng đã mua** nhận phần giảm giá còn lại (giảm giá đơn trừ phần đã phân bổ), để tổng các lần hoàn không lệch 1 ₫.
  - **Phí vận chuyển:** chỉ được hoàn khi yêu cầu làm cho tổng số lượng đã trả bằng tổng số lượng đã mua (trả nốt cả đơn) **và** lý do do phía shop (`DEFECTIVE`, `WRONG_ITEM`, `NOT_AS_DESCRIBED`); hoàn đúng `shippingFee` của đơn. Lý do `CHANGED_MIND`, hoặc trả một phần, thì phí vận chuyển không được hoàn.
  - **Số tiền hoàn = tiền hàng − phần giảm giá phân bổ + phí vận chuyển được hoàn.** Tổng các lần hoàn của một đơn không bao giờ vượt `total` của đơn.
  - Số tiền được chốt lúc tạo yêu cầu.
- **REQ-RET-06 – Xem trước:** `POST /orders/{code}/returns/preview` body `{ "items": [...] }` trả `itemsValue`, `discountShare`, `shippingFeeRefunded`, `refundAmount` và các dòng; body nhận thêm `reason` tùy chọn (không có thì coi như không phải lỗi phía shop nên `shippingFeeRefunded` = 0); áp dụng cùng quy tắc kiểm tra như REQ-RET-02..04 nhưng **không tạo** yêu cầu. FE gọi API này để hiện "Dự kiến hoàn" khi khách đổi số lượng.

### 20.2 Quy trình xử lý

- **REQ-RET-07 – Trạng thái và chuyển trạng thái:**

| Từ | Sang | Do ai / khi nào |
|---|---|---|
| (mới) | REQUESTED (Chờ duyệt) | Khách tạo yêu cầu |
| REQUESTED | CANCELLED (Khách đã hủy) | Khách hủy (chỉ khi chưa duyệt) |
| REQUESTED | APPROVED (Đã duyệt, chờ nhận hàng) | staff/admin duyệt |
| REQUESTED | REJECTED (Bị từ chối) | staff/admin, bắt buộc có lý do 5–200 ký tự |
| APPROVED | REFUNDING (Đang hoàn tiền) | Xác nhận đã nhận hàng, đơn thẻ |
| APPROVED | REFUNDED (Đã hoàn tiền) | Xác nhận đã nhận hàng, đơn COD hoặc số tiền hoàn bằng 0 |
| REFUNDING | REFUNDED / REFUND_FAILED | Webhook `refund.succeeded` / `refund.failed` |
| REFUND_FAILED | REFUNDING | admin "thử lại hoàn tiền" |

  Mọi chuyển trạng thái khác → 409 `INVALID_RETURN_TRANSITION`, `Không thể <thao tác> yêu cầu đang ở trạng thái "<nhãn>"`. Mỗi lần chuyển ghi một dòng lịch sử (người thực hiện, ghi chú, thời gian); webhook ghi người thực hiện là "Hệ thống".
- **REQ-RET-08 – Duyệt và từ chối:** `POST /admin/returns/{code}/approve`, `POST /admin/returns/{code}/reject` body `{ "reason": "..." }`. Khách nhận thông báo, email và sự kiện realtime `return.updated`. Hai người xử lý cùng lúc một yêu cầu: chỉ một người thành công (200), người còn lại nhận 409 `INVALID_RETURN_TRANSITION`; lịch sử chỉ có đúng một dòng chuyển trạng thái, khách chỉ nhận một thông báo.
- **REQ-RET-09 – Nhận hàng và nhập kho:** `POST /admin/returns/{code}/receive`, body tùy chọn `{ "items": [{ "id": <id dòng trả>, "restock": true|false }] }`.
  - Mặc định `restock = true`, riêng lý do `DEFECTIVE` mặc định `false` (hàng lỗi không bán lại). `id` không thuộc yêu cầu → 422 `RETURN_ITEM_NOT_FOUND`.
  - Dòng có `restock = true`: `products.stock` cộng lại và ghi `inventory_movements` với `reason = RETURN`, `ref_order_id` là đơn gốc, ghi chú `Trả hàng <mã>`. Dòng `restock = false` không đổi tồn kho.
  - Đơn thẻ: tạo giao dịch hoàn `CARD`/`PENDING` và gửi lệnh sang MockPay. Số tiền hoàn không được vượt số tiền còn có thể hoàn của giao dịch (`amount − refundedAmount`), vượt → 422 `REFUND_EXCEEDS_PAID`. Đơn COD: giao dịch hoàn `MANUAL`/`SUCCEEDED` ngay, yêu cầu sang REFUNDED.

### 20.3 Webhook hoàn tiền và dữ liệu tiền

- **REQ-RET-10 – Webhook hoàn tiền:** Dùng chung endpoint, chữ ký, chống replay và tính idempotent theo `id` event như REQ-PAY-05. Loại `refund.succeeded` / `refund.failed`, `data`: `{ refundId, paymentId, orderCode, returnCode, amount, failureReason? }`.
  - `amount` khác số tiền giao dịch hoàn → 422 `AMOUNT_MISMATCH`, không đổi dữ liệu. `refundId` không có → 404.
  - Giao dịch hoàn không còn `PENDING` (event đến muộn hoặc trùng nội dung nhưng khác `id`) → 200, **không xử lý lại**.
  - `refund.succeeded`: giao dịch hoàn → SUCCEEDED; `payments.refundedAmount` và `orders.refundedAmount` cộng thêm số tiền; trạng thái giao dịch thanh toán thành **PARTIALLY_REFUNDED** (Đã hoàn một phần) nếu `refundedAmount < amount`, ngược lại **REFUNDED**; yêu cầu → REFUNDED; khách nhận thông báo `RETURN_STATUS` và email.
  - `refund.failed`: giao dịch hoàn → FAILED kèm `failureReason`; yêu cầu → REFUND_FAILED; staff/admin nhận sự kiện realtime `admin.refund.failed`; khách được báo shop sẽ xử lý lại.
  - Với thẻ `4000 0000 0000 0077` lệnh hoàn cũng trễ 10 giây; `4000 0000 0000 0119` webhook hoàn bị gửi 2 lần.
- **REQ-RET-11 – Hoàn tiền thất bại và thử lại:** Giao dịch thanh toán bằng thẻ `4000 0000 0000 0259` bị từ chối ở **lần hoàn đầu** (`failureReason = REFUND_REJECTED`). Admin `POST /admin/returns/{code}/retry-refund` (staff → 403) tạo giao dịch hoàn mới; **lần thử lại luôn thành công**. Chỉ dùng được khi yêu cầu ở REFUND_FAILED, ngược lại 409 `INVALID_RETURN_TRANSITION`. Thẻ `4000 0000 0000 0308`: lệnh hoàn tiền được tạo (`REFUNDING`, giao dịch hoàn `PENDING`) nhưng không có webhook nào về; yêu cầu giữ nguyên trạng thái cho tới khi có webhook (ví dụ `POST /test/refunds/{refundId}/simulate`).
- **REQ-RET-12 – Toàn vẹn tiền:** Tổng số tiền hoàn thành công của một đơn không vượt số tiền đã thanh toán; chi tiết đơn có `refundedAmount`, `canReturn`, `returnDeadline`, `returns[]` và từng dòng có `returnableQty`. Tổng `refunds.amount` (SUCCEEDED) của đơn bằng `orders.refunded_amount` và bằng `payments.refunded_amount` (đơn thẻ).

- **REQ-RET-15 – Hoàn lại mã giảm giá:** Khi **toàn bộ số lượng** của đơn đã được trả và các yêu cầu đó đều đã **Đã hoàn tiền**, mã giảm giá của đơn được hoàn lại: `coupons.used_count` giảm 1 và xóa dòng `coupon_usages` của đơn, khách dùng lại được mã (nếu còn hạn). Trả một phần thì **không** hoàn mã. Thời điểm hoàn là lúc yêu cầu cuối cùng chuyển sang Đã hoàn tiền (webhook thành công với đơn thẻ, hoặc lúc nhận hàng với đơn COD). Đơn không dùng mã thì không có gì thay đổi.
- **Không có trong phạm vi:** điểm thưởng, voucher cá nhân, hoàn vào ví (ShopQA không có các tính năng này).

### 20.4 Xem, hủy và giao diện

- **REQ-RET-13 – Khách xem và hủy:** `GET /returns` (phân trang, lọc `status`, chỉ yêu cầu của mình, mới nhất trước), `GET /returns/{code}` (chi tiết: dòng, tiền, giao dịch hoàn, lịch sử), `POST /returns/{code}/cancel` (chỉ khi REQUESTED, ngược lại 409 `INVALID_RETURN_TRANSITION`). staff/admin: `GET /admin/returns` (lọc `status`, tìm `q` theo mã yêu cầu, mã đơn hoặc email), `GET /admin/returns/{code}`. Mọi thao tác duyệt, từ chối, nhận hàng, thử lại ghi audit log (`RETURN_APPROVE`, `RETURN_REJECT`, `RETURN_RECEIVE`, `RETURN_RETRY_REFUND`, entity `return`).
- **REQ-RET-14 – Giao diện:**
  - Chi tiết đơn Đã giao: nút "Yêu cầu trả hàng" (`return-request`) khi còn hạn và còn sản phẩm trả được; ngược lại hiện dòng giải thích. Hiện `Đã hoàn tiền: <số tiền>` và danh sách yêu cầu của đơn.
  - Form trả hàng: bảng sản phẩm (cột "Có thể trả", ô số lượng), lý do bắt buộc (`Vui lòng chọn lý do trả hàng`), chưa chọn sản phẩm → `Chọn ít nhất một sản phẩm để trả`, khối "Dự kiến hoàn" cập nhật theo số lượng.
  - Trang `/returns` (danh sách, lọc trạng thái) và `/returns/{mã}` (chi tiết, nút "Hủy yêu cầu"); menu người dùng có "Yêu cầu trả hàng".
  - Trang quản trị `/admin/returns`: bảng, lọc, tìm; cửa sổ chi tiết có "Duyệt", "Từ chối", "Đã nhận hàng và hoàn tiền" (kèm tích "Nhập kho" từng dòng), "Thử lại hoàn tiền" (chỉ admin). Trạng thái cập nhật realtime khi webhook về.
  - Chi tiết yêu cầu của khách và cửa sổ chi tiết của trang quản trị hiện ảnh khách gửi kèm (REQ-RET-16); chọn ảnh để mở ảnh đầy đủ. Thêm ảnh chỉ có trên app mobile (REQ-MOB-61).
- **REQ-RET-16 – Ảnh kèm yêu cầu:**
  - `POST /returns/{code}/photos` dạng `multipart/form-data`, field `photo`, mỗi lần **một** ảnh JPG, PNG hoặc WEBP (kiểm tra cả nội dung và đuôi file), tối đa **2 MB**; thành công → 201 kèm chi tiết yêu cầu. Chỉ chủ yêu cầu được thêm, khi yêu cầu còn **Chờ duyệt**, tối đa **5 ảnh** mỗi yêu cầu, kể cả khi gửi đồng thời.
  - Thứ tự kiểm tra: file (400 `INVALID_FILE`: `Vui lòng chọn ảnh (field "photo")`, `Chỉ chấp nhận ảnh JPG, PNG, WEBP`, `Ảnh tối đa 2MB`) → chủ yêu cầu (404) → trạng thái (409 `INVALID_RETURN_TRANSITION`, `Không thể thêm ảnh cho yêu cầu đang ở trạng thái "<trạng thái>"`) → số ảnh (422 `RETURN_PHOTO_LIMIT`, `Mỗi yêu cầu tối đa 5 ảnh`).
  - Chi tiết yêu cầu có `photos` (`id`, `url`, `createdAt`), theo thứ tự thêm. `GET /returns/{code}/photos/{id}` trả nội dung ảnh, chỉ cho chủ yêu cầu, staff và admin; người khác → 404, chưa đăng nhập → 401. Ảnh không nằm trong `/uploads` công khai và không được lưu cache. Không có API xóa ảnh; reset dữ liệu xóa hết ảnh.

## 21. Flash sale và tồn kho giới hạn (FLS)

Admin mở một chương trình **flash sale** cho một sản phẩm: giá thấp hơn giá thường, chỉ trong một khung giờ, chỉ với một số **suất** (quota) giới hạn và mỗi khách chỉ mua được tối đa vài sản phẩm. Khi nhiều khách tranh nhau những suất cuối, hệ thống không bán quá số suất cũng như không bán quá tồn kho.

### 21.1 Quản lý chương trình (admin)

- **REQ-FLS-01 – Quyền:** Chỉ **admin** tạo, sửa, hủy flash sale. staff được xem danh sách và chi tiết (`GET /admin/flash-sales`), khách không có quyền với `/admin/flash-sales`. Chưa đăng nhập: 401. Không đủ quyền: 403 `FORBIDDEN`. Mỗi thao tác ghi vào nhật ký (`FLASH_CREATE`, `FLASH_UPDATE`, `FLASH_CANCEL`).
- **REQ-FLS-02 – Tạo chương trình:** `POST /admin/flash-sales` body `{ productId, name, flashPrice, quota, perUserLimit, startsAt, endsAt }`.
  - `name` 3–100 ký tự. `flashPrice` nguyên từ 1.000 và **nhỏ hơn giá hiện hành** của sản phẩm (giá khuyến mãi nếu có, ngược lại giá gốc): sai → 400 `VALIDATION_ERROR` (field `flashPrice`, `Giá flash sale phải nhỏ hơn giá hiện hành <giá>`).
  - `quota` nguyên 1–10.000. `perUserLimit` nguyên 1–10, mặc định 1.
  - `startsAt`, `endsAt` là ISO 8601 có múi giờ; `endsAt` phải sau `startsAt`, thời lượng tối đa **7 ngày**. `startsAt` được phép là hiện tại hoặc quá khứ (chương trình bắt đầu ngay).
  - Sản phẩm phải tồn tại và đang bán: không → 404 `NOT_FOUND` hoặc 422 `PRODUCT_UNAVAILABLE`. `quota` không được vượt tồn kho hiện tại: 422 `FLASH_QUOTA_EXCEEDS_STOCK`, `Số suất (<quota>) vượt quá tồn kho hiện tại (<stock>)`.
  - Một sản phẩm không có hai flash sale (chưa hủy) trùng khung giờ: 409 `FLASH_SALE_OVERLAP`. Hai khung giờ chỉ chạm nhau tại một thời điểm (kết thúc của chương trình này = bắt đầu của chương trình kia) **không** coi là trùng.
  - Thành công: 201, trả chương trình (xem REQ-FLS-09), `sold` = 0.
- **REQ-FLS-03 – Trạng thái:** Tính theo giờ máy chủ, không lưu cứng.

| Trạng thái | Điều kiện |
|---|---|
| CANCELLED (Đã hủy) | Admin đã hủy |
| UPCOMING (Sắp diễn ra) | Chưa hủy và bây giờ < `startsAt` |
| LIVE (Đang diễn ra) | Chưa hủy, `startsAt` ≤ bây giờ < `endsAt` và còn suất (`sold` < `quota`) |
| SOLD_OUT (Hết suất) | Chưa hủy, `startsAt` ≤ bây giờ < `endsAt` và `sold` = `quota`; sản phẩm tạm không mua được cho tới khi chương trình kết thúc, bị hủy hoặc có đơn bị hủy trả lại suất |
| ENDED (Đã kết thúc) | Chưa hủy và bây giờ ≥ `endsAt` |

  Mốc bắt đầu **tính cả** `startsAt`; mốc kết thúc **không tính** `endsAt` (đúng `endsAt` là đã kết thúc). Hủy đơn làm `sold` giảm thì SOLD_OUT có thể quay lại LIVE.
- **REQ-FLS-08 – Sửa và hủy:** `PATCH /admin/flash-sales/{id}` nhận một phần các trường.
  - `flashPrice`, `startsAt`, `productId` chỉ sửa khi **UPCOMING**; đã bắt đầu → 409 `FLASH_SALE_STARTED`, `Flash sale đã bắt đầu, không thể đổi giá hoặc thời điểm bắt đầu`.
  - `name`, `perUserLimit` sửa được khi chưa kết thúc. `quota` ≥ `sold` (nhỏ hơn → 422 `FLASH_QUOTA_BELOW_SOLD`) và không vượt `sold` + tồn kho hiện tại (422 `FLASH_QUOTA_EXCEEDS_STOCK`). `endsAt` phải sau bây giờ và sau `startsAt`, thời lượng tối đa 7 ngày.
  - Chương trình ENDED hoặc CANCELLED không sửa được: 409 `INVALID_FLASH_STATE`.
  - `POST /admin/flash-sales/{id}/cancel`: hủy được khi UPCOMING, LIVE, SOLD_OUT; từ lúc hủy giá quay về giá thường. **Đơn đã đặt giữ nguyên giá flash** và vẫn được tính vào `sold`. Hủy lần nữa hoặc hủy ENDED: 409 `INVALID_FLASH_STATE`.

### 21.2 Mua hàng trong flash sale

- **REQ-FLS-04 – Giá bán:** Trong khung giờ của chương trình (**LIVE** hoặc **SOLD_OUT**) sản phẩm chỉ được bán theo giá `flashPrice` và theo số suất còn lại, ở mọi nơi: danh sách và chi tiết sản phẩm (`currentPrice`), giỏ hàng (`unitPrice`) và đơn hàng (`unitPrice` chốt vào `order_items`). Ngoài khung giờ (chưa bắt đầu, đã kết thúc, đã hủy) giá bán là giá thường (giá khuyến mãi nếu có); phần tồn kho ngoài số suất chỉ bán được khi chương trình không còn trong khung giờ. Giá trong đơn đã đặt không đổi khi chương trình thay đổi sau đó. Mã giảm giá của đơn tính trên tạm tính (đã gồm sản phẩm flash sale) như bình thường.
- **REQ-FLS-05 – Hạn mức mỗi khách:** Một khách mua tối đa `perUserLimit` sản phẩm trong một flash sale, tính tổng **số lượng trong giỏ + số lượng ở các đơn chưa hủy** của khách trong chương trình đó (qua nhiều đơn khác nhau).
  - Thêm vào giỏ hoặc đổi số lượng vượt hạn mức → 422 `FLASH_LIMIT_EXCEEDED`, `Bạn chỉ được mua tối đa <n> sản phẩm trong flash sale "<tên>" (đã mua <m>)`.
  - Đặt hàng vượt hạn mức → cùng mã lỗi; không tạo đơn.
  - Đơn bị hủy trả lại hạn mức. Trả hàng sau khi giao thì **không** trả lại.
- **REQ-FLS-06 – Giữ suất và chống bán quá:**
  - Suất được giữ **khi đặt hàng thành công** (thêm vào giỏ không giữ suất). Số lượng của sản phẩm trong đơn lớn hơn số suất còn lại → 409 `FLASH_QUOTA_EXCEEDED`, `Flash sale chỉ còn <n> suất`; không tạo đơn, không đổi giá âm thầm sang giá thường. Hết suất (`remaining` = 0) thì mọi đơn mới có sản phẩm đó đều nhận lỗi này; thêm vào giỏ khi hết suất → 409 `FLASH_QUOTA_EXCEEDED`, `Flash sale đã hết suất`.
  - Giỏ hàng cảnh báo trước: dòng có `quantity` lớn hơn số suất còn lại có `available: false`, `issue.code = FLASH_QUOTA_EXCEEDED`, `canCheckout = false`.
  - **`sold` không bao giờ vượt `quota`, tồn kho không bao giờ âm**, kể cả khi nhiều khách đặt cùng lúc. Hai khách cùng mua suất cuối: đúng một đơn thành công, đơn kia nhận 409 `FLASH_QUOTA_EXCEEDED`. Tồn kho thấp hơn số suất còn lại thì tồn kho quyết định: 422 `INSUFFICIENT_STOCK` (REQ-ORD-03).
  - Đặt hàng giữ cả suất lẫn tồn kho trong **cùng một giao dịch**: lỗi bất kỳ thì cả hai đều không bị trừ.
- **REQ-FLS-07 – Trả lại suất:** Khi đơn bị hủy (khách hủy, admin hủy, quá hạn thanh toán), `sold` giảm đúng số lượng flash sale của đơn, và hạn mức mỗi khách được trả lại, cùng lúc với việc hoàn tồn kho (REQ-ORD-11, 12). Trả hàng sau khi giao không trả suất (suất đã được bán).

### 21.3 Xem và giao diện

- **REQ-FLS-09 – API công khai:** `GET /flash-sales` (không cần đăng nhập) trả các chương trình **LIVE**, **SOLD_OUT** và **UPCOMING bắt đầu trong 24 giờ tới**; sắp xếp LIVE, SOLD_OUT trước rồi UPCOMING theo `startsAt`. `GET /flash-sales/{id}`: ENDED vẫn xem được, CANCELLED hoặc không tồn tại → 404. Mỗi chương trình có `id`, `name`, `state`, `product { id, sku, name, slug, imageUrl, price, effectivePrice }`, `flashPrice`, `discountPercent` (so với giá hiện hành, làm tròn), `quota`, `sold`, `remaining`, `perUserLimit`, `startsAt`, `endsAt`; danh sách kèm `serverTime` để client tính đếm ngược. Sản phẩm (danh sách và chi tiết) có thêm `flashSale` (cùng cấu trúc rút gọn, `null` nếu không thuộc các trạng thái trên) và `currentPrice`. Admin: `GET /admin/flash-sales` (lọc `state`, phân trang, thêm `createdAt`, `soldValue`) và `GET /admin/flash-sales/{id}` xem được mọi trạng thái.
- **REQ-FLS-12 – Toàn vẹn dữ liệu:** Với mỗi flash sale: `sold` = tổng `order_items.quantity` có `flash_sale_id` thuộc đơn không ở trạng thái CANCELLED; `sold` ≤ `quota`; mọi dòng đơn có `flash_sale_id` mua đúng `flash_price` của chương trình; tổng số lượng một khách mua trong chương trình ≤ `perUserLimit`; `products.stock` ≥ 0 và bằng tổng `inventory_movements`.
- **REQ-FLS-10 – Giao diện khách:**
  - Menu có "Flash sale" dẫn tới `/flash-sales`: các thẻ sản phẩm có nhãn "FLASH SALE", giá flash, giá gốc gạch ngang, phần trăm giảm, thanh tiến độ `Đã bán <sold>/<quota>`, **đếm ngược** (LIVE: "Kết thúc sau hh:mm:ss"; UPCOMING: "Bắt đầu sau hh:mm:ss"); nút "Mua ngay" (LIVE), "Hết suất" (SOLD_OUT, nút bị khóa), "Sắp diễn ra" (UPCOMING, nút bị khóa).
  - Thẻ sản phẩm và trang chi tiết hiện cùng nhãn, giá và đếm ngược cho sản phẩm có flash sale. Đếm ngược về 0 thì trang tự chuyển trạng thái (không cần tải lại).
  - Giỏ hàng: dòng flash sale có nhãn "Flash sale" và cảnh báo theo REQ-FLS-05, 06.
- **REQ-FLS-11 – Giao diện admin:** Trang `/admin/flash-sales` (menu quản trị "Flash sale"): bảng chương trình (trạng thái, giá, `sold/quota`, khung giờ), nút "Tạo flash sale" (form theo REQ-FLS-02, hiện lỗi từng trường), sửa (trường bị khóa khi đã bắt đầu), "Hủy chương trình" có hộp xác nhận.
- **REQ-FLS-13 – API hỗ trợ kiểm thử:** `POST /test/flash-sales/{id}/shift` (header `X-Test-Key`) đặt `startsAt = bây giờ + startsInSeconds`, `endsAt = bây giờ + endsInSeconds` (cả hai tùy chọn, số nguyên có thể âm; kết quả phải thỏa `endsAt` > `startsAt`, ngược lại 400).
- **Quyết định và ngoài phạm vi:** mã giảm giá áp dụng bình thường cho đơn có sản phẩm flash sale; mỗi chương trình chỉ có **một** sản phẩm; không có hàng đợi, phòng chờ, captcha hay giữ suất khi chưa thanh toán (đơn thẻ chờ thanh toán vẫn giữ suất tới khi bị hủy theo REQ-ORD-11, 12).


## 22. Xác thực nâng cao: 2FA, đăng nhập Google, quản lý phiên (MFA)

**Bối cảnh (PO):** tài khoản khách và nhân viên giữ thông tin đơn hàng, địa chỉ, tiền hoàn. Chỉ mật khẩu là chưa đủ: mật khẩu có thể lộ hoặc bị đoán. Tính năng này thêm ba lớp bảo vệ và một cách đăng nhập nhanh.

**Mục tiêu:** (1) người dùng tự bật xác thực hai bước bằng ứng dụng Authenticator; (2) đăng nhập nhanh bằng tài khoản Google mà không tạo lỗ hổng chiếm tài khoản; (3) xem và thu hồi các phiên đăng nhập; (4) refresh token luân phiên an toàn kể cả khi hai yêu cầu đến cùng lúc.

**Ngoài phạm vi:** SMS/email OTP, WebAuthn/passkey, ép buộc 2FA theo vai trò, đăng nhập bằng nhà cung cấp khác ngoài Google, bỏ liên kết Google, "tin cậy thiết bị này 30 ngày". Google là **MockGoogle** chạy trong ShopQA (không gọi dịch vụ thật), giống MockPay.

### 22.1 Bật và quản lý 2FA (người dùng đã đăng nhập)

- **REQ-MFA-01 – Thiết lập:** `POST /auth/2fa/setup` (cần đăng nhập) tạo khóa bí mật mới và trả `{ secret, otpauthUrl, algorithm: "SHA1", digits: 6, period: 30 }`. `secret` là chuỗi base32 gồm 32 ký tự. `otpauthUrl` có dạng `otpauth://totp/ShopQA:<email>?secret=...&issuer=ShopQA&algorithm=SHA1&digits=6&period=30`. Chưa bật cho tới khi xác nhận ở REQ-MFA-02. Gọi lại khi chưa bật sẽ **thay** khóa cũ bằng khóa mới (khóa cũ hết dùng được). Đã bật 2FA rồi → 409 `TWO_FACTOR_ALREADY_ENABLED`, `Xác thực hai bước đã được bật`. Chưa đăng nhập → 401.
- **REQ-MFA-02 – Xác nhận và bật:** `POST /auth/2fa/enable` body `{ code }`. `code` đúng 6 chữ số (sai định dạng → 400, `Mã xác thực gồm đúng 6 chữ số`). Chưa gọi setup → 409 `TWO_FACTOR_NOT_SETUP`. Mã sai hoặc hết hạn → 400 `INVALID_TWO_FACTOR_CODE`, `Mã xác thực không đúng hoặc đã hết hạn`. Đã bật → 409 `TWO_FACTOR_ALREADY_ENABLED`. Đúng → 200, bật 2FA, tạo bộ mã khôi phục (REQ-MFA-03) và gửi email thông báo (REQ-MFA-19). Mã dùng để bật được tính là **đã dùng** (không dùng lại được ở lần đăng nhập ngay sau, xem REQ-MFA-06).
- **REQ-MFA-03 – Mã khôi phục:** Mỗi lần bật hoặc tạo lại, hệ thống cấp **10** mã dạng `XXXX-XXXX` (chữ in hoa và chữ số, bỏ các ký tự dễ nhầm `I`, `O`, `0`, `1`). Mã **chỉ hiện đúng một lần** trong phản hồi; hệ thống chỉ lưu bản băm nên không lấy lại được. Không có API nào trả lại mã sau đó.
- **REQ-MFA-08 – Tắt 2FA và tạo lại mã khôi phục:** `POST /auth/2fa/disable` và `POST /auth/2fa/recovery-codes` cùng nhận `{ password, code | recoveryCode }`: phải có **mật khẩu hiện tại** và **một** yếu tố thứ hai (mã TOTP hoặc một mã khôi phục, không gửi cả hai: 400 `Chỉ nhập một trong hai: mã xác thực hoặc mã khôi phục`; không gửi cái nào: 400 `Nhập mã xác thực hoặc mã khôi phục`). Thiếu mật khẩu → 400 (field `password`); sai mật khẩu → 400 `WRONG_PASSWORD`; sai mã → 400 `INVALID_TWO_FACTOR_CODE`. Chưa bật 2FA → 409 `TWO_FACTOR_NOT_ENABLED`. Tài khoản chưa có mật khẩu (tạo qua Google, REQ-MFA-13) **không cần** nhập mật khẩu. Tắt: xóa khóa và mã khôi phục, `twoFactorEnabled` = false, gửi email. Tạo lại: bộ mã cũ mất hiệu lực hoàn toàn, trả bộ mới. `GET /auth/security` (cần đăng nhập) trả `{ twoFactorEnabled, recoveryCodesRemaining, passwordSet, oauthIdentities: [{ provider, email, linkedAt }] }`.

### 22.2 Đăng nhập hai bước

- **REQ-MFA-04 – Bước 1 (mật khẩu):** Tài khoản đã bật 2FA đăng nhập đúng email và mật khẩu → HTTP 200 `{ twoFactorRequired: true, challengeToken, expiresIn: 300 }` và **không** có `accessToken`, `refreshToken`. Sai mật khẩu vẫn theo REQ-AUTH-12, 13 (đếm sai, khóa tạm). Đúng mật khẩu thì bộ đếm sai mật khẩu về 0. Tài khoản bị khóa vẫn theo REQ-AUTH-14.
- **REQ-MFA-05 – Bước 2 (mã):** `POST /auth/2fa/verify` body `{ challengeToken, code | recoveryCode }` (một trong hai, theo cùng quy tắc REQ-MFA-08).
  - Đúng → 200 với `accessToken`, `refreshToken`, `user`, `twoFactorMethod` (`totp` hoặc `recovery`), `recoveryCodesRemaining`. `challengeToken` **dùng một lần** và **hết hạn sau 5 phút**.
  - `challengeToken` sai, hết hạn, đã dùng, hoặc tài khoản đã tắt 2FA → 401 `INVALID_CHALLENGE`, `Phiên xác thực không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại`.
  - Mã sai → 401 `INVALID_TWO_FACTOR_CODE`. **Sai 5 lần** trên cùng một `challengeToken` → HTTP 423 `TWO_FACTOR_LOCKED` ở lần sai thứ 5 và challenge bị hủy (cả mã đúng cũng không dùng được nữa, phải đăng nhập lại từ bước 1). Lần sai thứ 1–4 trả 401.
  - Tài khoản bị khóa giữa hai bước → 403 `ACCOUNT_BLOCKED`.
- **REQ-MFA-06 – Mã TOTP:** Theo RFC 6238: HMAC-SHA1, 6 chữ số, bước 30 giây. Chấp nhận mã của bước hiện tại và **một bước liền trước hoặc liền sau** (chênh ±30 giây, bù lệch đồng hồ). Mã của bước xa hơn bị từ chối. **Mỗi mã chỉ dùng một lần:** sau khi một mã của bước *n* được chấp nhận, hệ thống chỉ nhận mã của bước lớn hơn *n*; dùng lại cùng mã, hoặc mã của bước nhỏ hơn, đều bị từ chối. Hệ quả: đăng nhập thành công bằng mã của bước hiện tại thì phải chờ sang bước kế tiếp mới đăng nhập hai bước lần nữa được.
- **REQ-MFA-07 – Mã khôi phục khi đăng nhập:** Mỗi mã dùng **một lần**; dùng xong thì `recoveryCodesRemaining` giảm 1. Không phân biệt hoa thường và bỏ qua dấu gạch (`ab12-cd34` = `AB12CD34`). Mã đã dùng hoặc không tồn tại → 401 `INVALID_TWO_FACTOR_CODE`, `Mã khôi phục không đúng`.

### 22.3 Đăng nhập bằng Google (OAuth, MockGoogle)

- **REQ-MFA-09 – Bắt đầu:** `GET /auth/oauth/google/url` (công khai) trả `{ url, state }`. `state` là chuỗi ngẫu nhiên do server cấp, dùng **một lần**, hết hạn sau 10 phút. `url` trỏ tới `http://localhost:4000/mock-google/authorize` với các tham số `client_id=shopqa-web`, `redirect_uri=http://localhost:3000/oauth/callback`, `response_type=code`, `scope=openid email profile`, `state`.
- **REQ-MFA-10 – Trang đồng ý của MockGoogle:** `GET /mock-google/authorize` hiện biểu mẫu: Email Google, Họ tên, ô "Email này đã được Google xác minh" (mặc định chọn), nút "Cho phép" và "Từ chối". `client_id` khác `shopqa-web`, `response_type` khác `code`, hoặc `redirect_uri` **không khớp tuyệt đối** với `http://localhost:3000/oauth/callback` → HTTP 400 trang lỗi `Yêu cầu không hợp lệ` (không được chuyển hướng tới địa chỉ lạ, kể cả địa chỉ chỉ bắt đầu giống nhau như `http://localhost:3000.evil.test/...`). "Cho phép" → 302 tới `redirect_uri?code=<mã>&state=<state>`; "Từ chối" → 302 tới `redirect_uri?error=access_denied&state=<state>`. `code` dùng một lần, hết hạn sau 5 phút và gắn với đúng `state` của yêu cầu.
- **REQ-MFA-11 – Callback:** `POST /auth/oauth/google/callback` body `{ code, state }`. Thiếu `state` hoặc `state` không do server cấp / đã dùng / hết hạn → 400 `INVALID_OAUTH_STATE` (chống CSRF đăng nhập). `code` sai, đã dùng hoặc hết hạn → 400 `INVALID_OAUTH_CODE`. `state` không khớp với `state` đã gắn vào `code` → 400 `INVALID_OAUTH_STATE`. `state` và `code` chỉ bị đánh dấu đã dùng khi callback được chấp nhận; callback bị từ chối ở bất kỳ bước nào thì không tiêu hao chúng.
- **REQ-MFA-12 – Tìm, liên kết hoặc tạo tài khoản:** Nhận diện theo mã định danh ổn định của Google (`sub`), **không** theo email. Thứ tự: (1) đã liên kết trước đó → đăng nhập vào đúng tài khoản đó, bất kể email đổi; (2) email trùng một tài khoản có sẵn → **liên kết** vào tài khoản đó (`oauth.linked` = true), và nếu email của tài khoản chưa xác thực thì đánh dấu đã xác thực; (3) chưa có → **tạo** khách mới (`oauth.isNewUser` = true, email đã xác thực, vai trò `customer`). **Chỉ liên kết hoặc tạo khi Google xác nhận email** (`email_verified`); Google báo chưa xác minh → 403 `OAUTH_EMAIL_NOT_VERIFIED`, `Email Google chưa được xác minh nên không thể đăng nhập bằng Google`, không tạo và không liên kết gì. Tài khoản bị khóa → 403 `ACCOUNT_BLOCKED`. Tài khoản đã bật 2FA vẫn phải qua bước hai: trả `{ twoFactorRequired: true, challengeToken, expiresIn, oauth }` rồi hoàn tất bằng `POST /auth/2fa/verify`.
- **REQ-MFA-13 – Tài khoản tạo qua Google:** Họ tên lấy từ Google, bỏ ký tự không phải chữ cái, tối đa 50 ký tự (rỗng → lấy từ phần trước `@` của email). Không có mật khẩu dùng được: `passwordSet` = false, không đăng nhập bằng mật khẩu được cho tới khi dùng "Quên mật khẩu" để đặt mật khẩu. Bật hoặc tắt 2FA không cần nhập mật khẩu (REQ-MFA-08).

### 22.4 Phiên đăng nhập và refresh token

- **REQ-MFA-14 – Danh sách phiên:** `GET /auth/sessions` (cần đăng nhập) trả `{ items: [{ id, userAgent, startedAt, lastActiveAt, current }] }`. Mỗi lần đăng nhập tạo một phiên; refresh token được luân phiên (REQ-AUTH-17) **vẫn thuộc cùng phiên** (cùng `id`). `current` = true cho phiên của access token đang dùng (access token mang mã phiên `sid`). Chỉ có phiên còn hiệu lực (chưa thu hồi, chưa hết hạn), mới nhất trước.
- **REQ-MFA-15 – Thu hồi phiên:** `DELETE /auth/sessions/{id}` → 204, refresh token của phiên đó bị thu hồi (không refresh được nữa). Chỉ thu hồi được phiên **của chính mình**: phiên của người khác hoặc không tồn tại → 404 `NOT_FOUND`; `id` sai định dạng UUID → 400. Thu hồi lần nữa → 404. `POST /auth/logout-all` → 204 thu hồi mọi phiên của mình (kể cả phiên hiện tại). Access token đã cấp **vẫn dùng được đến khi hết hạn** (15 phút, REQ-AUTH-11): đây là hành vi đã biết của JWT không trạng thái. Bổ sung cho REQ-AUTH-17: nhiều yêu cầu refresh **đồng thời** với cùng một refresh token thì **tối đa một** thành công, các yêu cầu còn lại bị 401 `INVALID_REFRESH_TOKEN`; và dùng lại refresh token đã thu hồi thì thu hồi toàn bộ phiên của user (token mới nhất cũng mất hiệu lực).
- **REQ-MFA-16 – API hỗ trợ kiểm thử:** `GET /test/users/{email}/totp?offset=n` (header `X-Test-Key`) trả `{ code, step, offset, expiresInSeconds }` cho user đã có khóa 2FA (kể cả mới setup chưa xác nhận); `offset` là số nguyên từ -100 đến 100 (ngoài khoảng → 400; user chưa có khóa → 404). `POST /test/users` nhận thêm `twoFactor: true` để tạo user đã bật 2FA, phản hồi có `twoFactor.secret`, `twoFactor.otpauthUrl`, `twoFactor.recoveryCodes`.

### 22.5 Giao diện, email và dữ liệu

- **REQ-MFA-17 – Giao diện đăng nhập:** Trang "Đăng nhập" có nút "Đăng nhập bằng Google". Khi bước 1 trả `twoFactorRequired`, biểu mẫu chuyển sang bước "Xác thực hai bước": ô "Mã xác thực (6 chữ số)" (chỉ nhận chữ số), nút "Xác nhận", liên kết "Dùng mã khôi phục" (đổi ô nhập sang "Mã khôi phục") và "Quay lại". Lỗi hiện đúng thông báo của API; khi bị khóa (423) quay về bước nhập mật khẩu kèm thông báo. Trang `/oauth/callback` đọc `code`, `state` trên địa chỉ, gọi callback rồi chuyển về trang chủ (hoặc sang bước 2FA); `error=access_denied` hiện `Bạn đã từ chối đăng nhập bằng Google`; lỗi khác hiện thông báo của API kèm liên kết quay lại "Đăng nhập".
- **REQ-MFA-18 – Giao diện bảo mật:** Trang "Tài khoản" có thêm tab "Bảo mật": trạng thái 2FA; nút "Bật xác thực hai bước" hiện khóa bí mật (nhập thủ công) và ô nhập mã để xác nhận, sau đó hiện 10 mã khôi phục một lần kèm cảnh báo lưu lại; khi đã bật có số mã khôi phục còn lại, nút "Tạo lại mã khôi phục" và "Tắt xác thực hai bước" (hỏi mật khẩu và mã); danh sách tài khoản Google đã liên kết; danh sách phiên (đánh dấu "Phiên hiện tại") với nút "Đăng xuất phiên này" và "Đăng xuất mọi thiết bị".
- **REQ-MFA-19 – Email thông báo:** Bật hoặc tắt 2FA gửi email tiêu đề `[ShopQA] Đã bật xác thực hai bước` hoặc `[ShopQA] Đã tắt xác thực hai bước` tới email tài khoản.
- **REQ-MFA-20 – Dữ liệu nhạy cảm:** Khóa bí mật chỉ xuất hiện trong phản hồi của `setup`. Mã khôi phục lưu dạng băm SHA-256, chỉ hiện một lần. Các bảng `user_two_factor`, `recovery_codes`, `auth_challenges`, `oauth_states`, `oauth_codes` không đọc được bằng tài khoản DB chỉ đọc `qa_readonly`; `oauth_identities` đọc được. Không phản hồi nào (kể cả `GET /users/me`, danh sách người dùng của admin) chứa khóa bí mật, mã khôi phục hoặc `challengeToken` của người khác. Mỗi `oauth_identities` là duy nhất theo (`provider`, `subject`).


## 23. Phí vận chuyển theo vùng, VAT, giao nhiều địa chỉ và tách đơn (SHP)

**Bối cảnh (PO):** phí ship cố định 30.000 ₫ không phản ánh chi phí thật, khách ở tỉnh xa và khách cần giao gấp đều phải trả đúng mức; hóa đơn cần tách rõ VAT; khách hay mua quà tặng nhiều người nên cần giao một lần thanh toán tới nhiều địa chỉ. Tính năng đụng tới tiền nên **mọi số liệu phải cộng khớp đến từng đồng** (REQ-PRC-05).

**Mục tiêu:** (1) phí vận chuyển đúng theo vùng và cách giao; (2) hiện VAT đã gồm trong giá, đúng thuế suất từng nhóm hàng, làm tròn nhất quán; (3) giao nhiều địa chỉ trong một lần thanh toán, tự tách thành nhiều đơn mà không lệch tiền.

**Ngoài phạm vi:** tính theo cân nặng hoặc kích thước, đơn vị vận chuyển bên ngoài, VAT cộng thêm ngoài giá, xuất hóa đơn đỏ, giao một dòng hàng cho nhiều người **trong cùng một đơn**, gộp lại các đơn đã tách, hoàn VAT khi trả hàng (hoàn tiền trả hàng vẫn theo REQ-RET).

### 23.1 Phí vận chuyển (người mua, mọi vai trò)

- **REQ-SHP-01 – Vùng giao hàng:** Vùng được xác định từ trường **Tỉnh/Thành phố** của địa chỉ, so khớp không phân biệt hoa thường, bỏ dấu và bỏ tiền tố `TP.`, `Thành phố`, `Tỉnh` (ví dụ `TP. Hồ Chí Minh`, `tp.hcm`, `HÀ NỘI` và `Thành phố Hà Nội` đều là nội thành). Ba vùng:
  - **INNER – Nội thành:** TP. Hồ Chí Minh, Hà Nội, Đà Nẵng, Cần Thơ, Hải Phòng. Phí cơ bản **30.000 ₫**.
  - **REMOTE – Vùng xa:** Cao Bằng, Hà Giang, Lai Châu, Điện Biên, Sơn La, Cà Mau, Bạc Liêu, Kiên Giang, Lào Cai. Phí cơ bản **60.000 ₫**.
  - **PROVINCE – Tỉnh/thành khác:** mọi giá trị còn lại. Phí cơ bản **40.000 ₫**.
- **REQ-SHP-02 – Cách giao:** `deliveryMethod` là `STANDARD` (mặc định) hoặc `EXPRESS` (giao nhanh, phụ phí cố định **25.000 ₫**). Giá trị khác → 400 `VALIDATION_ERROR`, `Phương thức giao hàng chỉ nhận STANDARD hoặc EXPRESS`. `EXPRESS` đến vùng REMOTE → 422 `EXPRESS_NOT_AVAILABLE`, `Giao nhanh không hỗ trợ khu vực vùng xa`.
- **REQ-SHP-03 – Phí và miễn phí:** `shippingFee = baseFee + expressFee`. `baseFee` về 0 khi dùng mã **FREESHIP** hoặc khi `subtotal − discount ≥ 500.000 ₫` (tính trên từng đơn, REQ-SHP-13). **Phụ phí giao nhanh không bao giờ được miễn**, kể cả khi dùng FREESHIP. Tổng thanh toán của đơn: `total = subtotal − discount + shippingFee`.
- **REQ-SHP-04 – Báo giá công khai:** `GET /shipping/options?city=<tên>` (không cần đăng nhập) trả `{ city, zone, zoneLabel, freeShippingThreshold, options: [{ method, label, baseFee, surcharge, available }] }` cho `STANDARD` và `EXPRESS`. Thiếu `city` → 400.

### 23.2 VAT đã gồm trong giá

- **REQ-SHP-05 – Thuế suất:** Giá niêm yết **đã gồm VAT**; VAT không làm tăng tổng thanh toán, chỉ hiển thị để đối soát. Thuế suất theo **danh mục gốc** của sản phẩm: **Sách 5%**, mọi danh mục khác **10%**. Phí vận chuyển chịu VAT 10%.
- **REQ-SHP-06 – Cách tính và làm tròn:** Với số tiền đã gồm thuế `G` và thuế suất `r`: `VAT = G × r / (100 + r)`, **làm tròn nửa lên về đồng** (ví dụ 129.000 ₫ sách 5% → 6.142,857 → **6.143**). Giảm giá của đơn được **phân bổ cho từng dòng theo tỷ lệ thành tiền**, VAT của dòng tính trên số tiền sau giảm. Phí vận chuyển tính VAT riêng. `vatAmount` của đơn = tổng VAT các dòng + VAT phí vận chuyển. Đơn được tạo trước khi có tính năng này có `vatAmount` = null.
- **REQ-SHP-07 – Chia đều không lệch đồng:** Mọi phép chia một số tiền cho nhiều phần theo tỷ lệ (giảm giá cho các dòng, giảm giá cho các đơn tách) dùng **phương pháp phần dư lớn nhất**: mỗi phần lấy phần nguyên, số đồng còn thiếu được cộng lần lượt cho phần có phần thập phân lớn nhất (bằng nhau thì phần đứng trước). **Tổng các phần luôn đúng bằng số tiền gốc.**

### 23.3 Giao nhiều địa chỉ và tách đơn (khách đã đăng nhập)

- **REQ-SHP-08 – Xem trước:** `POST /checkout/preview` body `{ addressId, deliveryMethod? }` tính cho cả giỏ giao một địa chỉ; `POST /checkout/split/preview` body `{ shipments: [{ addressId, deliveryMethod?, items: [{ productId, quantity }] }] }` tính cho giao nhiều địa chỉ. Không ghi dữ liệu. Phản hồi `{ orders: [...], totals }`: mỗi phần tử gồm `address`, `zone`, `deliveryMethod`, `items` (kèm `discountShare`, `vatRate`, `vatAmount`), `subtotal`, `discount`, `baseShippingFee`, `expressFee`, `shippingFee`, `shippingVat`, `vatAmount`, `total`; `totals` gồm `subtotal`, `discount`, `shippingFee`, `vatAmount`, `total`, `couponCode`. Số tiền xem trước **phải trùng** số tiền khi đặt ngay sau đó.
- **REQ-SHP-09 – Quy tắc đầu vào của giao nhiều địa chỉ:** Từ **2 đến 5** đơn giao (`shipments`): ít hơn hoặc nhiều hơn → 400. Mỗi đơn giao có ít nhất 1 sản phẩm, số lượng nguyên từ 1 đến 10, một sản phẩm chỉ xuất hiện một lần trong cùng một đơn giao (lặp → 400). Một sản phẩm được chia số lượng cho nhiều đơn giao. Địa chỉ phải thuộc user (không → 404 `Không tìm thấy địa chỉ`); được dùng một địa chỉ cho nhiều đơn giao.
- **REQ-SHP-10 – Đối chiếu số lượng với giỏ:** Với **mọi** sản phẩm trong giỏ, tổng số lượng qua các đơn giao phải **đúng bằng** số lượng trong giỏ; sản phẩm không có trong giỏ cũng bị từ chối. Sai → 422 `SPLIT_QUANTITY_MISMATCH`, `Số lượng phân bổ của "<tên>" (<đã chia>) không khớp giỏ hàng (<trong giỏ>)`. Đặt thành công thì giỏ trống hoàn toàn nên không được phép mất hàng.
- **REQ-SHP-11 – Mỗi đơn giao thành một đơn:** `POST /checkout/split` (body như xem trước, thêm `paymentMethod` `COD` hoặc `CARD`, `note` tùy chọn) trả 201 `{ groupCode, orders: [...], totals }`. Mỗi đơn giao thành **một đơn riêng** với mã đơn riêng (REQ-ORD-06), tính tiền, giao hàng, thanh toán, hủy, trả hàng **độc lập**; có chung `groupCode` dạng `GR` + `yyMMdd` + 5 chữ số và `group.index` (0, 1, ...) theo thứ tự gửi. Tất cả trong **một transaction**: lỗi ở bất kỳ đơn nào thì không đơn nào được tạo. Quy tắc từng đơn như đơn thường: tồn kho (REQ-ORD-03), hạn mức flash sale tính trên số lượng cả giỏ (REQ-FLS-05), COD tối đa 20.000.000 ₫ **cho từng đơn** (REQ-ORD-04), thanh toán thẻ tạo đơn `PENDING_PAYMENT` có đường thanh toán riêng. Phương thức thanh toán và ghi chú dùng chung cho cả nhóm.
- **REQ-SHP-12 – Mã giảm giá cho nhóm đơn:** Mã được kiểm tra (đủ giá trị tối thiểu, lượt dùng...) và tính giảm giá **một lần trên tổng tạm tính của cả lần thanh toán**, rồi chia cho các đơn theo tỷ lệ tạm tính của từng đơn (REQ-SHP-07); tổng `discount` các đơn đúng bằng mức giảm tính trên tổng. Lượt dùng mã tính **một lần cho cả nhóm** (không phải mỗi đơn một lượt) và chỉ được **trả lại khi mọi đơn trong nhóm đã hủy**; hủy một đơn thì phần giảm giá của đơn đó không được trả lại.
- **REQ-SHP-13 – Phí ship từng đơn:** Phí tính **riêng cho từng đơn** theo vùng và cách giao của đơn đó; ngưỡng miễn phí (`subtotal − discount ≥ 500.000 ₫`) xét trên **số tiền của chính đơn đó** sau khi nhận phần giảm giá được chia, không phải trên cả lần thanh toán. FREESHIP miễn phần phí cơ bản của mọi đơn trong nhóm.
- **REQ-SHP-14 – Nhóm đơn:** `GET /checkout/groups/{groupCode}` trả `{ groupCode, orders, totals }` (kèm `totals.activeTotal` = tổng các đơn chưa hủy). Chỉ chủ nhóm xem được; người khác hoặc mã sai định dạng → 404 `Không tìm thấy nhóm đơn hàng`.

### 23.4 Đơn thường, giao diện, email

- **REQ-SHP-15 – Đơn giao một địa chỉ:** `POST /orders` nhận thêm `deliveryMethod` tùy chọn (mặc định `STANDARD`), áp dụng REQ-SHP-01..03, 05, 06. Phí vận chuyển và VAT được **chụp lại** vào đơn: chi tiết đơn có `shipment { zone, zoneLabel, deliveryMethod, deliveryMethodLabel, baseFee, expressFee }`, `vatAmount`, mỗi dòng có `vatRate`, `vatAmount`, `discountShare`, và `group { code, index, orderCodes }` khi là đơn tách (ngược lại `null`).
- **REQ-SHP-16 – Giao diện thanh toán:** Trang "Thanh toán" cho chọn cách giao (`Giao tiêu chuẩn`, `Giao nhanh`; giao nhanh bị vô hiệu kèm lời giải thích với vùng xa), hiện phí cơ bản, phụ phí giao nhanh, "Trong đó VAT đã gồm", tổng, theo địa chỉ đang chọn. Công tắc "Giao đến nhiều địa chỉ" cho chia số lượng từng sản phẩm vào 2 đến 5 đơn giao, mỗi đơn có địa chỉ và cách giao riêng, hiện tổng cộng và từng đơn theo bản xem trước, nút đặt hàng bị vô hiệu khi số lượng chưa khớp giỏ. Sau khi đặt, trang kết quả liệt kê các đơn của nhóm.
- **REQ-SHP-17 – Chi tiết đơn và email:** Chi tiết đơn hiện vùng và cách giao, tách phí cơ bản và phụ phí giao nhanh, dòng "Trong đó VAT đã gồm" (khi `vatAmount` khác null) và, với đơn tách, liên kết tới các đơn cùng nhóm. Email xác nhận có dòng `Trong đó VAT đã gồm: <số tiền>` (`data-testid="mail-vat"`), số trùng với chi tiết đơn.
- **REQ-SHP-18 – Toàn vẹn dữ liệu:** Với mỗi đơn có VAT: `shipping_fee = base_shipping_fee + express_fee`; `total = subtotal − discount + shipping_fee`; `vat_amount` = Σ `order_items.vat_amount` + VAT của `shipping_fee`; Σ `order_items.discount_share` = `discount`. Với mỗi nhóm đơn: Σ `discount` các đơn = giảm giá tính trên tổng tạm tính lúc đặt.

## 24. API v2 chạy song song v1 cho sản phẩm và đơn hàng (APV)

**Bối cảnh (PO):** đối tác tích hợp cần hợp đồng API chặt hơn (tiền có đơn vị, lỗi theo chuẩn chung, phân trang không trùng hay sót khi dữ liệu thay đổi). Client cũ và website vẫn dùng v1 nên v1 **không được đổi hành vi**.

**Mục tiêu:** (1) phát hành v2 cho sản phẩm và đơn hàng; (2) giữ v1 tương thích ngược; (3) báo trước cho client v1 lịch ngừng.

**Ngoài phạm vi:** giỏ hàng, địa chỉ, thanh toán, đánh giá, trả hàng, flash sale, quản trị (vẫn chỉ có ở v1); tắt v1 thật sự khi tới ngày Sunset; giao diện web (vẫn gọi v1).

Hợp đồng máy đọc được: v2 ở `http://localhost:4000/api-docs/v2` (JSON: `/api-docs-v2.json`); bản chụp hợp đồng v1 ở `docs/contracts/v1-baseline.json`.

### 24.1 Phiên bản và tương thích ngược

- **REQ-APV-01 – Phạm vi v2:** `GET /api/v2/products`, `GET /api/v2/products/{id hoặc slug}`, `GET /api/v2/orders`, `GET /api/v2/orders/{code}`, `POST /api/v2/orders`, `POST /api/v2/orders/{code}/cancel`. Đường dẫn v2 khác → 404 theo REQ-APV-06. API đơn hàng cần đăng nhập, dùng chung access token với v1.
- **REQ-APV-02 – Header phiên bản:** Mọi phản hồi dưới `/api/v1` có `API-Version: 1`, dưới `/api/v2` có `API-Version: 2`, kể cả phản hồi lỗi.
- **REQ-APV-03 – v1 không đổi:** Khi v2 ra mắt, thân phản hồi, mã HTTP, tham số và định dạng lỗi của v1 giữ nguyên. Thay đổi **được phép**: thêm trường, thêm header. Thay đổi **phá vỡ** (không được phép ở v1): bỏ hoặc đổi tên trường, đổi kiểu, bỏ trường khi giá trị là `null`, bỏ giá trị enum, thêm tham số bắt buộc. `docs/contracts/v1-baseline.json` liệt kê các trường bắt buộc và kiểu của v1.
- **REQ-APV-04 – Báo ngừng v1:** Sáu API v1 đã có bản v2 (cùng phương thức và đường dẫn như REQ-APV-01) trả thêm ba header: `Deprecation: @1798761600` (01/01/2027 00:00 UTC), `Sunset: Wed, 30 Jun 2027 23:59:59 GMT` và `Link: </api/v2/...>; rel="successor-version"` trỏ tới đúng tài nguyên v2 (không kèm query). API v1 không có bản v2 (ví dụ `/api/v1/cart`, `/api/v1/products/{id}/reviews`, `/api/v1/orders/{code}/pay`) và mọi API v2 **không** có ba header này.

### 24.2 Hợp đồng v2

- **REQ-APV-05 – Bao thân phản hồi:** Một tài nguyên: `{ "data": {…} }`. Danh sách: `{ "data": […], "pagination": { "limit", "nextCursor", "hasMore" } }`. Danh sách không có `total`, `page`, `totalPages`. Trường không có giá trị vẫn xuất hiện với `null`. Phản hồi chỉ gồm các trường khai báo trong OpenAPI v2.
- **REQ-APV-06 – Lỗi:** Theo RFC 9457, `Content-Type: application/problem+json`, thân `{ type, title, status, detail, code, errors, requestId }`. `status` trùng mã HTTP; `code` dùng cùng bộ mã với v1; `detail` là thông báo tiếng Việt như v1; `errors` là mảng `{ field, message }`, rỗng khi không có lỗi theo trường; `type` là `urn:shopqa:error:<code viết thường, dấu _ thành ->`; `requestId` trùng header `X-Request-Id`. Áp dụng cho **mọi** lỗi dưới `/api/v2`, kể cả 401, 404, 429 và JSON sai cú pháp.
- **REQ-APV-07 – Tiền:** Mọi số tiền là `{ "amount": <số nguyên VND>, "currency": "VND" }`; `amount` luôn là số, không phải chuỗi.
- **REQ-APV-08 – Sản phẩm v2:** `{ id, sku, name, slug, description, category{id,name,slug}, pricing{listPrice, salePrice, currentPrice, discountPercent}, inventory{status, quantity}, rating{average, count}, flashSale, imageUrl, createdAt }`. `currentPrice` là giá khách trả lúc này (giá flash khi đang trong khung giờ, không thì giá khuyến mãi, không thì giá gốc). `discountPercent` = làm tròn((giá gốc − currentPrice) / giá gốc × 100). `inventory.status`: `OUT_OF_STOCK` khi tồn 0, `LOW_STOCK` khi tồn 1–5, `IN_STOCK` khi tồn từ 6. `flashSale` là `null` hoặc `{ id, name, state, flashPrice, remaining, startsAt, endsAt }`.
- **REQ-APV-09 – Đơn hàng v2:** Danh sách trả `{ code, status, payment{method}, delivery{method}, amounts{subtotal, discount, shippingFee, total, vat}, couponCode, groupCode, itemCount, createdAt, updatedAt }`; `vat` là `null` với đơn cũ chưa tính VAT. `status` dùng đúng năm mã ở REQ-ORD-09. Chi tiết có thêm `note`, `cancelReason`, `shippingAddress`, `items[]{productId, sku, name, quantity, unitPrice, lineTotal}`, `timeline[]{status, at, note}` (cũ trước) và `allowedActions` (tập con của `CANCEL`, `PAY`, theo REQ-ORD-11 và REQ-PAY-01).
- **REQ-APV-10 – Tham số chặt:** Tham số query hoặc trường body không khai báo → 400 `VALIDATION_ERROR` (ví dụ `page` ở v2 bị từ chối). v1 vẫn bỏ qua tham số lạ như trước.

### 24.3 Phân trang bằng cursor

- **REQ-APV-11 – Cách dùng:** `limit` từ 1 đến 50, mặc định 20. Trang đầu không gửi `cursor`; trang sau gửi `cursor` bằng `nextCursor` nhận được cùng bộ lọc và `sort` cũ. Có trang sau: `hasMore: true` và `nextCursor` là chuỗi; trang cuối: `hasMore: false` và `nextCursor: null`, kể cả khi trang cuối đầy đúng `limit`. Không có dữ liệu → 200, `data: []`. Được đổi `limit` giữa các trang.
- **REQ-APV-12 – Không trùng, không sót:** Đi hết các trang trả mỗi bản ghi đúng một lần, đúng thứ tự, kể cả khi nhiều bản ghi bằng giá trị sắp xếp (khi đó xét tiếp `id`). Thêm hoặc xóa bản ghi ở phần đã đọc không làm trùng hay sót bản ghi còn lại.
- **REQ-APV-13 – Cursor là chuỗi mờ:** Client không được tự tạo hay sửa. Cursor sai định dạng, bị sửa → 400 `INVALID_CURSOR`, `Cursor không hợp lệ`. Cursor hợp lệ nhưng dùng với bộ lọc, `sort`, tài nguyên hoặc người dùng khác → 400 `CURSOR_MISMATCH`, `Cursor không khớp với bộ lọc hoặc cách sắp xếp hiện tại`.
- **REQ-APV-14 – Lọc và sắp xếp sản phẩm:** `q`, `category`, `minPrice`, `maxPrice`, `inStock` theo REQ-CAT-01, 02, 05, 06, 09. `sort`: `-createdAt` (mặc định), `price`, `-price`, `name`, `-rating`, tương ứng `newest`, `price_asc`, `price_desc`, `name_asc`, `rating_desc` của v1; cùng dữ liệu và bộ lọc thì thứ tự hai phiên bản giống nhau. `price` sắp theo giá bán như v1 (không tính giá flash). Tên sort của v1 → 400.
- **REQ-APV-15 – Lọc đơn hàng:** `status`, `from`, `to` theo REQ-ORD-13; luôn mới nhất trước; chỉ đơn của người đang đăng nhập.

### 24.4 Ghi dữ liệu và nhất quán giữa hai phiên bản

- **REQ-APV-16 – Đặt và hủy đơn:** `POST /api/v2/orders` body `{ addressId, payment: { method }, delivery?: { method }, note? }` → 201, header `Location: /api/v2/orders/{code}`, thân là chi tiết đơn v2. `POST /api/v2/orders/{code}/cancel` body `{ reason }` → 200. Quy tắc nghiệp vụ và mã lỗi giống v1 (REQ-ORD-01..11, REQ-SHP-01..06).
- **REQ-APV-17 – Idempotency:** `Idempotency-Key` theo REQ-ORD-08, dùng chung không gian khóa với v1. Cùng khóa nhưng gọi khác phiên bản → 422 `IDEMPOTENCY_KEY_REUSED`, không tạo đơn thứ hai.
- **REQ-APV-18 – Nhất quán:** Hai phiên bản đọc và ghi cùng dữ liệu: đơn tạo hoặc hủy ở một phiên bản thấy ngay ở phiên bản kia, cùng mã đơn, trạng thái và số tiền. Đơn của người khác → 404 ở cả hai.

## 25. App mobile (MOB)

**Mục tiêu:** app iOS và Android cho khách mua hàng, dùng chung backend và dữ liệu với website, để luyện kiểm thử mobile.

**Ngoài phạm vi:** trang quản trị và UI Playground (chỉ có trên web); push notification khi app đã đóng.

Quy tắc nghiệp vụ, cách hiển thị tiền và thời gian giống website. App gọi API v2 cho sản phẩm và đơn hàng, API v1 cho phần còn lại. Mục này được bổ sung theo từng phần của app.

### 25.1 Khung app và kết nối

- **REQ-MOB-01 – Địa chỉ máy chủ:** Lấy theo thứ tự: `EXPO_PUBLIC_API_URL` trong `mobile/.env` (bỏ dấu `/` ở cuối); địa chỉ máy đang chạy `expo start`, cổng 4000; `http://10.0.2.2:4000` trên Android hoặc `http://localhost:4000` trên iOS.
- **REQ-MOB-02 – Điều hướng:** Thanh dưới cùng có 5 mục theo thứ tự: Trang chủ, Sản phẩm, Giỏ hàng, Đơn hàng, Tài khoản. Mở app vào Trang chủ. Link mở app (REQ-MOB-46) tới đường dẫn không tồn tại → màn hình `Không tìm thấy màn hình này` có nút `Về trang chủ`.
- **REQ-MOB-03 – Trạng thái kết nối:** Trang chủ tự gọi `GET /api/v1/health` khi mở. Thành công → `Đã kết nối` và phiên bản máy chủ; thất bại → `Mất kết nối` kèm lý do. Nút `Kiểm tra lại` bị khóa trong lúc đang kiểm tra. Trang chủ có thêm khung `⚡ Flash sale` với nút `Xem flash sale` (REQ-MOB-56), dùng được cả khi mất kết nối.
- **REQ-MOB-04 – Lỗi mạng:** Không gọi được máy chủ → `Không kết nối được máy chủ. Vui lòng kiểm tra mạng và thử lại`. Quá 15 giây chưa có phản hồi → `Máy chủ phản hồi quá lâu. Vui lòng thử lại`. Máy chủ trả lỗi nghiệp vụ → hiển thị đúng thông báo của API.
- **REQ-MOB-05 – Định danh phần tử:** Phần tử chính có `testID` ổn định. Phần tử cùng chức năng với website dùng cùng tên với `data-testid` (ví dụ `login-email`).

### 25.2 Tài khoản và phiên đăng nhập

Quy tắc dữ liệu, mã lỗi và thông báo của API theo mục 2 và mục 22. **Chưa có trên app:** bật hoặc tắt 2FA, sửa hồ sơ, sổ địa chỉ, quản lý phiên (dùng website).

- **REQ-MOB-06 – Tab Tài khoản:** Chưa đăng nhập → `Bạn chưa đăng nhập` cùng nút `Đăng nhập`, `Đăng ký`. Đã đăng nhập → Họ tên, Email, Số điện thoại (`Chưa có` nếu trống), trạng thái xác thực hai bước (`Đang bật` hoặc `Đang tắt`) và nút `Đăng xuất`. Tài khoản chưa xác thực email có thêm dải `Email của bạn chưa được xác thực.` và nút `Gửi lại email xác thực`, bấm xong hiện thông báo của API.
- **REQ-MOB-07 – Đăng nhập:** Màn hình gồm Email, Mật khẩu (có nút hiện hoặc ẩn), nút `Đăng nhập`, `Đăng nhập bằng Google` (REQ-MOB-51), liên kết `Quên mật khẩu?` (REQ-MOB-49), `Tạo tài khoản mới`. Bỏ trống → `Email là bắt buộc`, `Mật khẩu là bắt buộc` và không gọi API. Lỗi khác hiện đúng thông báo của API. Thành công → quay về màn hình trước đó. Trong lúc chờ phản hồi, nút bị khóa; bấm nhiều lần chỉ gửi một yêu cầu. Bấm quay lại trong lúc chờ → rời màn hình một lần; phản hồi về sau không đóng thêm màn hình nào, đăng nhập thành công thì vẫn có hiệu lực.
- **REQ-MOB-08 – Xác thực hai bước:** Tài khoản đã bật 2FA chuyển sang bước nhập mã theo REQ-MFA-17, kể cả khi đăng nhập bằng Google. Nút Back của Android ở bước này quay về bước mật khẩu. Hết phiên chờ hoặc sai 5 lần → về bước mật khẩu, ô mật khẩu trống, kèm thông báo của API.
- **REQ-MOB-09 – Đăng ký:** Các ô, quy tắc và thông báo theo REQ-AUTH-01..07. Nút `Đăng ký` chỉ bật khi đã tích ô đồng ý. Thành công → về màn hình Đăng nhập kèm `Đăng ký thành công. Vui lòng kiểm tra email để xác thực tài khoản`; nút quay lại không trở về form đăng ký.
- **REQ-MOB-10 – Lưu phiên:** Token chỉ lưu trong kho bảo mật của hệ điều hành (iOS Keychain, Android Keystore), không ghi ra log. Đóng hẳn app rồi mở lại vẫn đăng nhập, kể cả khi đang mất mạng. Hành vi đã biết: iOS có thể giữ Keychain khi gỡ app, nên cài lại có thể vẫn còn phiên; Android thì mất.
- **REQ-MOB-11 – Tự gia hạn:** Access token hết hạn → app tự refresh một lần rồi gửi lại yêu cầu, người dùng không thấy gián đoạn. Nhiều yêu cầu cùng gặp 401 chỉ gọi `POST /auth/refresh` **một** lần (vì REQ-AUTH-17 thu hồi mọi phiên khi dùng lại token cũ).
- **REQ-MOB-12 – Hết phiên:** Máy chủ từ chối refresh token (401) → xóa phiên trên máy, mở màn hình Đăng nhập kèm `Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại`. Tài khoản bị admin khóa (403 `ACCOUNT_BLOCKED`) → cũng xóa phiên, kèm thông báo của API. Refresh thất bại vì mất mạng hoặc máy chủ lỗi (429, 5xx) → **giữ** phiên và báo lỗi như REQ-MOB-04. Hành vi đã biết: máy chủ đã cấp token mới nhưng phản hồi bị mất thì lần refresh sau dùng lại token cũ, nên bị thu hồi mọi phiên theo REQ-AUTH-17.
- **REQ-MOB-13 – Đăng xuất:** Bấm `Đăng xuất` hiện hộp thoại `Bạn có chắc muốn đăng xuất?` với `Hủy` và `Đăng xuất`. Đồng ý → thu hồi refresh token (REQ-AUTH-19) và xóa phiên trên máy. Mất mạng vẫn đăng xuất được trên máy.

### 25.3 Sản phẩm

Quy tắc hiển thị, tìm kiếm và lọc theo mục 3; dữ liệu lấy từ `GET /api/v2/products` và `GET /api/v2/products/{id}`. **Chưa có trên app:** viết đánh giá. Sản phẩm có flash sale: xem thêm mục 25.10. Không cần đăng nhập để xem sản phẩm.

- **REQ-MOB-14 – Thẻ sản phẩm:** Tab Sản phẩm hiện lưới 2 cột (màn hình rộng có nhiều cột hơn). Mỗi thẻ có ảnh hoặc hình thay thế, tên (tối đa 2 dòng), điểm và số lượt đánh giá (`Chưa có đánh giá` nếu chưa có), giá bán `currentPrice`. Giá bán thấp hơn giá gốc → thêm giá gốc gạch ngang và nhãn `-NN%`. Tồn kho 0 → nhãn `Hết hàng`. Chạm thẻ → mở trang chi tiết.
- **REQ-MOB-15 – Cuộn vô hạn:** Mỗi lần tải 20 sản phẩm. Cuộn gần cuối danh sách thì tự tải trang sau bằng `nextCursor`; mỗi trang chỉ gọi **một** lần, không trùng và không sót sản phẩm. Cuộn tới cuối trong lúc đang tải lại → chờ tải lại xong mới tải trang sau. Hết dữ liệu → `Đã hiện hết N sản phẩm`. Tải trang sau thất bại → giữ sản phẩm đã có, cuối danh sách hiện lỗi và nút `Thử lại`; app không tự gọi lại.
- **REQ-MOB-16 – Trạng thái danh sách:** Tải lần đầu có vòng xoay. Thất bại → thông báo lỗi và nút `Thử lại`. Không có kết quả → `Không tìm thấy sản phẩm phù hợp` và nút `Xóa tìm kiếm và bộ lọc`. Kéo xuống để tải lại từ đầu; tải lại thất bại → giữ danh sách cũ kèm thông báo lỗi.
- **REQ-MOB-17 – Tìm kiếm:** Ô tìm kiếm ở đầu tab, chỉ tìm khi bấm phím Tìm trên bàn phím hoặc nút `Tìm`. Nút `Xóa` làm trống ô và bỏ từ khóa. Từ khóa trên 100 ký tự → hiện `Từ khóa tối đa 100 ký tự`. Tìm và lọc áp dụng cùng lúc. Kết quả luôn thuộc lần tìm hoặc lọc **mới nhất**, kể cả khi phản hồi của lần trước về sau.
- **REQ-MOB-18 – Bộ lọc và sắp xếp:** Nút `Bộ lọc` mở màn hình gồm: sắp xếp (`Mới nhất` mặc định, `Giá tăng dần`, `Giá giảm dần`, `Tên A → Z`, `Đánh giá cao nhất`), khoảng giá Từ và Đến (chỉ nhập chữ số), `Chỉ hiện sản phẩm còn hàng`, danh mục 2 cấp. Lựa chọn chỉ có hiệu lực khi bấm `Áp dụng`; đóng màn hình thì giữ bộ lọc cũ. Giá Từ lớn hơn giá Đến → `Giá tối thiểu không được lớn hơn giá tối đa`, không áp dụng. `Xóa bộ lọc` đưa các lựa chọn trong màn hình về mặc định (vẫn phải bấm `Áp dụng`). Nút hiện số nhóm đang dùng, ví dụ `Bộ lọc (2)`: sắp xếp khác mặc định, giá, còn hàng và danh mục mỗi loại tính 1. Áp dụng xong, danh sách về đầu.
- **REQ-MOB-19 – Chi tiết sản phẩm:** Có ảnh hoặc hình thay thế, tên đầy đủ, SKU, danh mục, giá (như REQ-MOB-14), điểm trung bình 1 chữ số thập phân và số lượt đánh giá, tồn kho (`Còn N sản phẩm` hoặc `Hết hàng`), mô tả. Kéo xuống để tải lại. Sản phẩm không tồn tại, ngừng bán hoặc đã xóa → `Không tìm thấy sản phẩm` và nút `Xem sản phẩm khác`. Lỗi khác → thông báo và nút `Thử lại`. Quay lại danh sách thì giữ nguyên vị trí cuộn, từ khóa và bộ lọc.
- **REQ-MOB-20 – Đánh giá:** Dưới chi tiết là danh sách đánh giá mới nhất trước: tên che bớt, số sao, ngày `dd/MM/yyyy` theo giờ Việt Nam, nội dung dạng văn bản thuần. Mỗi lần tải 5, nút `Xem thêm đánh giá` chỉ hiện khi còn. Chưa có → `Chưa có đánh giá nào`. Tải đánh giá thất bại không ảnh hưởng phần chi tiết.
- **REQ-MOB-21 – Xoay và vùng an toàn:** Xoay ngang, lưới sản phẩm tự thêm cột và giữ từ khóa, bộ lọc. Ở mọi màn hình, dọc lẫn ngang, tai thỏ và thanh điều hướng của máy không che nội dung hay nút; cuộn hết thì thấy trọn phần tử cuối.

### 25.4 Giỏ hàng

Quy tắc giỏ hàng, mã giảm giá và tính tiền theo mục 5, 6, 7; dùng API v1 `/cart`. App không tự tính tiền: mọi số tiền lấy từ phản hồi của máy chủ.

- **REQ-MOB-22 – Thêm vào giỏ:** Thẻ sản phẩm có nút `Thêm vào giỏ` (số lượng 1). Trang chi tiết có ô chọn số lượng từ 1 đến số nhỏ hơn trong 10 và tồn kho, cùng nút `Thêm vào giỏ` luôn thấy ở cuối màn hình. Thành công → thông báo `Đã thêm vào giỏ hàng`; thất bại → thông báo của API. Hết hàng → nút bị khóa; flash sale hết suất → nút bị khóa, ghi `Hết suất flash sale`. Chạm nhiều lần khi đang gửi chỉ thêm **một** lần. Chưa đăng nhập → mở màn hình Đăng nhập, đăng nhập xong quay lại đúng chỗ cũ (không tự thêm).
- **REQ-MOB-23 – Thông báo nhanh:** Thông báo sau khi thao tác hiện ở đầu màn hình, tự ẩn sau 4 giây, không chặn thao tác bên dưới; thông báo mới thay thông báo cũ.
- **REQ-MOB-24 – Số trên tab Giỏ hàng:** Hiện **tổng số lượng** trong giỏ (như REQ-CART-06), không hiện khi giỏ trống hoặc chưa đăng nhập. Cập nhật ngay sau mỗi thao tác, khi mở app, và khi đăng nhập, đăng xuất hay đổi tài khoản.
- **REQ-MOB-25 – Màn hình giỏ hàng:** Chưa đăng nhập → `Bạn chưa đăng nhập` và nút `Đăng nhập`. Giỏ trống → `Giỏ hàng của bạn đang trống` và nút `Tiếp tục mua sắm`. Mỗi dòng có ảnh hoặc hình thay thế, tên (chạm để mở chi tiết), SKU, đơn giá, số lượng, thành tiền; dòng flash sale có nhãn `Flash sale`, số suất còn lại và hạn mức; dòng có vấn đề hiện `Không đủ hàng (còn N)`, `Ngừng kinh doanh` hoặc cảnh báo flash sale. Mở tab hoặc kéo xuống thì tải lại; lỗi mạng thì giữ giỏ đang hiện kèm thông báo lỗi, chưa có gì để hiện thì có nút `Thử lại`.
- **REQ-MOB-26 – Sửa giỏ:** Nút `−` và `+` đổi số lượng từng đơn vị. Số lượng đang vượt tồn kho, suất flash sale còn lại hoặc hạn mức mỗi khách → `−` giảm thẳng về số lớn nhất còn mua được (giảm từng đơn vị sẽ bị máy chủ từ chối), không còn số nào mua được thì `−` bị khóa. `−` bị khóa ở 1, `+` bị khóa khi đạt 10 hoặc bằng tồn kho, cả hai bị khóa với sản phẩm ngừng kinh doanh. `Xóa` bỏ một dòng ngay. `Xóa tất cả` hỏi lại `Bạn chắc chắn muốn xóa tất cả sản phẩm trong giỏ hàng?`. Trong lúc chờ máy chủ, các nút sửa giỏ bị khóa. Thao tác thất bại → hiện thông báo của API và tải lại giỏ.
- **REQ-MOB-27 – Mã giảm giá:** Ô nhập và nút `Áp dụng`. Bỏ trống → `Vui lòng nhập mã giảm giá`, không gọi API. Sai → thông báo của API ngay dưới ô, giữ mã đã nhập. Đúng → `Áp dụng mã giảm giá thành công`, hiện mã, mô tả và nút `Gỡ mã` thay cho ô nhập. Mã đang áp dụng mà không còn hợp lệ → hiện lý do cạnh mã, giảm giá 0 ₫.
- **REQ-MOB-28 – Tóm tắt tiền:** Có Tạm tính, Giảm giá (kèm mã), Phí vận chuyển (`Miễn phí` khi bằng 0) và Tổng thanh toán. Còn tính phí vận chuyển → `Mua thêm X để được miễn phí vận chuyển`. Tổng thanh toán và nút `Thanh toán` luôn thấy ở cuối màn hình. Giỏ có dòng không mua được → nút bị khóa kèm thông báo của REQ-CART-07.

### 25.5 Đặt hàng

Quy tắc địa chỉ, đặt hàng, phí vận chuyển và VAT theo mục 3, 8, 23. Dùng API v1 cho địa chỉ và xem trước tiền (`POST /checkout/preview`), API v2 để đặt hàng (`POST /api/v2/orders`). **Chưa có trên app:** giao nhiều địa chỉ, sửa, xóa, đặt mặc định địa chỉ đã lưu; các việc này làm trên website.

- **REQ-MOB-29 – Màn hình Thanh toán:** Mở từ nút `Thanh toán` của giỏ hàng. Có địa chỉ giao hàng, cách giao, phương thức thanh toán, ghi chú, danh sách sản phẩm và bảng tiền; Tổng thanh toán và nút `Đặt hàng` luôn thấy ở cuối màn hình. Chưa đăng nhập → lời mời đăng nhập. Giỏ trống → `Giỏ hàng đang trống` và nút `Tiếp tục mua sắm`.
- **REQ-MOB-30 – Chọn địa chỉ:** Hiện mọi địa chỉ đã lưu, chọn sẵn địa chỉ mặc định. Chưa có địa chỉ → `Bạn chưa có địa chỉ giao hàng`, nút `Đặt hàng` bị khóa. `Thêm địa chỉ` mở form riêng; lưu xong quay lại màn hình Thanh toán, địa chỉ vừa thêm được chọn, cách giao và ghi chú đã nhập còn nguyên; chưa tải xong địa chỉ mới thì nút `Đặt hàng` bị khóa, không tự dùng địa chỉ khác. Tải địa chỉ thất bại → thông báo lỗi và nút `Thử lại`.
- **REQ-MOB-31 – Form địa chỉ:** Các trường và giới hạn theo REQ-ACC-04, lỗi hiện dưới từng ô và không gọi API khi dữ liệu sai. Vượt 5 địa chỉ → thông báo của REQ-ACC-05. Thành công → `Thêm địa chỉ thành công`.
- **REQ-MOB-32 – Cách giao và bảng tiền:** `Giao tiêu chuẩn` hoặc `Giao nhanh (+25.000 ₫)`. Vùng xa → `Giao nhanh` bị khóa kèm `Giao nhanh không hỗ trợ khu vực vùng xa`; đang chọn giao nhanh mà đổi sang địa chỉ vùng xa thì tự về giao tiêu chuẩn. Bảng tiền có khu vực, Tạm tính, Giảm giá, Phí vận chuyển cơ bản (`Miễn phí` khi bằng 0), Phụ phí giao nhanh (khi có), Tổng thanh toán và `Trong đó VAT đã gồm`, lấy từ bản xem trước của máy chủ. Đổi địa chỉ hoặc cách giao → tính lại; trong lúc chờ không hiện số tiền cũ và khóa nút `Đặt hàng`. Không tính được → hiện lý do, nút `Thử lại` và `Quay lại giỏ hàng`.
- **REQ-MOB-33 – Đặt hàng COD:** Phương thức chọn sẵn là `Thanh toán khi nhận hàng (COD)`, giới hạn theo REQ-ORD-04; thanh toán thẻ theo REQ-MOB-42. Ghi chú quá 500 ký tự → `Ghi chú tối đa 500 ký tự`, không gọi API. Thành công → `Đặt hàng thành công`, hiện mã đơn, trạng thái, địa chỉ, cách giao, tổng tiền, VAT, nút `Xem đơn hàng` (mở chi tiết đơn vừa đặt) và `Tiếp tục mua sắm`; giỏ hàng và số trên tab về trống; bấm quay lại không trở về form đặt hàng. Thất bại → hiện thông báo của API, giữ nguyên lựa chọn và ghi chú, tính lại tiền theo dữ liệu mới.
- **REQ-MOB-34 – Không tạo đơn trùng:** Nút `Đặt hàng` bị khóa khi đang gửi. Mỗi lần đặt gửi kèm `Idempotency-Key` (REQ-ORD-08). Mất kết nối trước khi có phản hồi → `Chưa nhận được phản hồi nên chưa biết đơn đã được tạo hay chưa. Bấm "Đặt hàng" để gửi lại, đơn sẽ không bị tạo trùng`; gửi lại cùng nội dung dùng đúng khóa cũ, nên nếu lần đầu đã thành công thì nhận lại chính đơn đó. Đổi địa chỉ, cách giao, phương thức thanh toán hoặc ghi chú → khóa mới; nếu lúc này giỏ trên máy chủ đã trống thì hiện thêm `Đơn hàng có thể đã được tạo ở lần gửi trước. Hãy kiểm tra Đơn hàng trước khi đặt lại` và nút `Xem đơn hàng của tôi`.

### 25.6 Đơn hàng

Quy tắc trạng thái, xem và hủy đơn theo REQ-ORD-09..14; dữ liệu lấy từ `GET /api/v2/orders`, `GET /api/v2/orders/{code}` và `POST /api/v2/orders/{code}/cancel`. Trả hàng: xem mục 25.11. Trạng thái tự cập nhật: xem mục 25.12. **Chưa có trên app:** xem giao dịch thẻ (dùng website).

- **REQ-MOB-35 – Danh sách đơn:** Tab Đơn hàng hiện đơn của người đang đăng nhập, mới nhất trước. Mỗi đơn có mã, trạng thái (nhãn theo REQ-ORD-09), ngày đặt `dd/MM/yyyy HH:mm` theo giờ Việt Nam, số sản phẩm khác nhau và tổng tiền; chạm để mở chi tiết. Mỗi lần tải 20 đơn, cuộn vô hạn theo cùng quy tắc với REQ-MOB-15; hết dữ liệu → `Đã hiện hết N đơn hàng`. Chưa đăng nhập → `Bạn chưa đăng nhập` và nút `Đăng nhập`.
- **REQ-MOB-36 – Trạng thái danh sách:** Tải lần đầu có vòng xoay; thất bại → thông báo lỗi và nút `Thử lại`. Không có đơn nào → `Bạn chưa có đơn hàng nào` và nút `Tiếp tục mua sắm`; đang lọc mà không có kết quả → `Không có đơn hàng phù hợp` và nút `Xóa bộ lọc`. Kéo xuống để tải lại từ đầu. Quay lại tab hoặc quay về từ chi tiết thì tự cập nhật các đơn đang hiện, giữ vị trí cuộn và bộ lọc; cập nhật thất bại → giữ danh sách cũ kèm thông báo lỗi.
- **REQ-MOB-37 – Lọc theo trạng thái:** Hàng nút cuộn ngang: `Tất cả` (mặc định) và năm trạng thái của REQ-ORD-09. Chạm là lọc ngay, danh sách về đầu. Đổi nhanh nhiều lần → kết quả luôn thuộc lựa chọn **mới nhất**.
- **REQ-MOB-38 – Lọc theo ngày:** `Từ ngày` và `Đến ngày` mở bộ chọn ngày của hệ điều hành, hiển thị `dd/MM/yyyy`, tính cả hai ngày đầu và cuối theo ngày Việt Nam, có thể chỉ chọn một ngày. Chọn xong là lọc ngay, áp dụng cùng lúc với trạng thái. Đóng bộ chọn mà không xác nhận → giữ ngày cũ. Ngày bắt đầu sau ngày kết thúc → `Ngày bắt đầu không được sau ngày kết thúc`, không gọi API. `Xóa ngày` bỏ cả hai ngày, giữ trạng thái đang chọn.
- **REQ-MOB-39 – Chi tiết đơn:** Có mã đơn, trạng thái, ngày đặt; từng sản phẩm với tên (chạm để mở trang sản phẩm), SKU, đơn giá, số lượng, thành tiền; người nhận và địa chỉ, cách giao, phương thức thanh toán, ghi chú (khi có); Tạm tính, Giảm giá (kèm mã, khi có), Phí vận chuyển (`Miễn phí` khi bằng 0), Tổng thanh toán, `Trong đó VAT đã gồm` (đơn cũ chưa tính VAT thì không hiện); lịch sử trạng thái theo thứ tự cũ trước, mỗi dòng có thời gian và ghi chú. Đơn đã hủy → `Lý do hủy: …`. Đơn thuộc nhóm giao nhiều địa chỉ → mã nhóm. Đơn Chờ thanh toán → hạn thanh toán và nút `Thanh toán ngay` (REQ-MOB-45).
- **REQ-MOB-40 – Mở chi tiết:** Mở lại màn hình hoặc kéo xuống thì tải lại; thất bại → giữ nội dung đang hiện kèm thông báo lỗi, chưa có gì để hiện thì có nút `Thử lại`. Đơn không tồn tại hoặc của người khác → `Không tìm thấy đơn hàng` và nút `Xem đơn hàng của tôi`.
- **REQ-MOB-41 – Hủy đơn:** Nút `Hủy đơn` chỉ hiện khi máy chủ cho phép (`allowedActions` có `CANCEL`), mở hộp thoại nhập lý do với nút `Đóng` và `Xác nhận hủy`. Lý do bỏ trống, dưới 5 hoặc trên 200 ký tự (đã bỏ khoảng trắng hai đầu) → `Lý do hủy từ 5–200 ký tự`, không gọi API. Thành công → `Đã hủy đơn hàng`, chi tiết và danh sách hiện trạng thái mới. Chạm nhiều lần chỉ gửi **một** yêu cầu. Mất mạng → báo lỗi trong hộp thoại, giữ lý do đã nhập. Đơn vừa chuyển sang trạng thái không hủy được → đóng hộp thoại, hiện thông báo của API và tải lại chi tiết; nếu đơn thật ra đã hủy (lần gửi trước thành công nhưng mất phản hồi) → `Đơn hàng đã được hủy`.

### 25.7 Thanh toán thẻ

Quy tắc giao dịch, thẻ test và webhook theo mục 9. Tạo đơn bằng API v2, lấy phiên thanh toán bằng API v1 `POST /orders/{code}/pay`.

- **REQ-MOB-42 – Đặt hàng bằng thẻ:** Màn hình Thanh toán có thêm `Thẻ tín dụng/ghi nợ (MockPay)`, không giới hạn tổng tiền. `Đặt hàng` thành công → giỏ hàng và số trên tab về trống, mở ngay màn hình Thanh toán thẻ của đơn vừa đặt; bấm quay lại → chi tiết đơn ở trạng thái Chờ thanh toán, không trở về form đặt hàng. Lỗi, mất kết nối và chống tạo đơn trùng như REQ-MOB-33, 34.
- **REQ-MOB-43 – Màn hình Thanh toán thẻ:** Hiện trang MockPay (REQ-PAY-02) ngay trong app, trên đúng máy chủ app đang dùng. App không đọc và không lưu dữ liệu thẻ; chỉ mở trang của MockPay, không chuyển tới địa chỉ khác. Không tạo được phiên hoặc không tải được trang → thông báo lỗi và nút `Thử lại`. Đơn không còn chờ thanh toán → thông báo của API và nút `Xem đơn hàng`. Bàn phím không che ô đang nhập.
- **REQ-MOB-44 – Kết quả thanh toán:** MockPay báo kết quả → tự về chi tiết đơn. Thành công → `Đang xác nhận thanh toán...`, hỏi lại trạng thái mỗi 2 giây, tối đa 30 giây; đơn thành Đã xác nhận → `Thanh toán thành công`; hết 30 giây → `Chưa nhận được xác nhận thanh toán. Vui lòng kéo xuống để tải lại sau ít phút`; đơn đã bị hủy trước đó → `Đơn đã bị hủy trước khi nhận được thanh toán. Tiền sẽ được hoàn lại tự động`. Thất bại → `Thanh toán thất bại. Vui lòng thử lại`. Bấm `Hủy giao dịch` → `Bạn đã hủy thanh toán`; đơn giữ Chờ thanh toán. App chỉ báo thành công theo trạng thái đơn trên máy chủ, không theo địa chỉ trang trả về.
- **REQ-MOB-45 – Thanh toán đơn đang chờ:** Chi tiết đơn Chờ thanh toán hiện `Vui lòng thanh toán trước dd/MM/yyyy HH:mm, quá hạn đơn sẽ tự động bị hủy.` (giờ Việt Nam, hạn theo REQ-ORD-12) và nút `Thanh toán ngay` khi máy chủ cho phép (`allowedActions` có `PAY`). Nút bị khóa khi đang xác nhận thanh toán. Thanh toán thất bại hoặc bị hủy thì thử lại được tới khi quá hạn.

### 25.8 Mở app từ link

- **REQ-MOB-46 – Link mở app:** App đã cài nhận link `shopqa://<đường dẫn>`, đường dẫn giống website: `products/<id>`, `flash-sales`, `orders/<mã>`, `returns`, `returns/<mã>`, `cart`, `account`, `verify-email?token=...`, `reset-password?token=...`. Chạy bằng Expo Go thì thay `shopqa://` bằng `exp://<IP máy tính>:8081/--/`. App đang tắt, đang chạy nền hay đang mở đều vào đúng màn hình; bấm quay lại về màn hình trước đó, nếu app vừa được mở bằng link thì về Trang chủ. Link tới đơn hàng hoặc yêu cầu trả hàng khi chưa đăng nhập → mời đăng nhập, đăng nhập xong hiện đúng đơn hoặc yêu cầu đó. Link `http://localhost:3000/...` luôn mở website, không mở app.
- **REQ-MOB-47 – Link trong email:** Email xác thực, đặt lại mật khẩu, xác nhận đơn hàng, thanh toán thành công, hoàn tiền đơn hàng và cập nhật yêu cầu trả hàng có thêm liên kết `Mở trong app ShopQA`, đứng **sau** liên kết website (nếu có), trỏ tới đúng màn hình trong app. Phần đầu của liên kết lấy từ biến `MOBILE_APP_URL` của backend, mặc định `shopqa://`. Hai liên kết trong cùng email dùng chung một token, nên mở một nơi rồi thì nơi kia báo hết hạn. Hành vi đã biết: một số ứng dụng email chặn liên kết không phải `http`; điện thoại chưa cài app thì bấm không có phản hồi hoặc báo lỗi của hệ điều hành.
- **REQ-MOB-48 – Xác thực email trên app:** Mở link → `Đang xác thực...`, tự gửi token **một** lần rồi hiện `Xác thực email thành công` hoặc `Liên kết xác thực không hợp lệ hoặc đã hết hạn` (REQ-AUTH-09); link thiếu token cũng báo hết hạn. Lỗi mạng, 429 hoặc máy chủ lỗi → thông báo lỗi và nút `Thử lại`. Đang đăng nhập → hồ sơ được tải lại, dải `Email của bạn chưa được xác thực.` mất nếu đó đúng là email của tài khoản; nút `Về trang chủ`. Chưa đăng nhập → nút `Đăng nhập`.
- **REQ-MOB-49 – Quên mật khẩu:** Nhập email rồi `Gửi liên kết`; quy tắc và thông báo theo REQ-AUTH-01, 20, 22. Trong lúc chờ phản hồi, nút bị khóa.
- **REQ-MOB-50 – Đặt lại mật khẩu trên app:** Mở link → form `Mật khẩu mới`, `Nhập lại mật khẩu mới`; quy tắc và thông báo theo REQ-AUTH-02, 06, 23. Thành công → app đăng xuất tài khoản đang dùng (nếu có), về màn hình Đăng nhập kèm `Đặt lại mật khẩu thành công. Vui lòng đăng nhập`; nút quay lại không trở về form. Link thiếu token, sai, hết hạn hoặc đã dùng → `Liên kết không hợp lệ hoặc đã hết hạn` và nút `Yêu cầu liên kết mới` mở màn hình Quên mật khẩu. Mở link mới khi form cũ đang hiện → form trống, dùng token mới.

### 25.9 Đăng nhập bằng Google

Dùng MockGoogle và API v1 của mục 22.3, không có API riêng cho app. Hành vi đã biết: app mở trang đồng ý ngay bên trong app; Google thật không cho làm vậy mà bắt mở bằng trình duyệt của máy.

- **REQ-MOB-51 – Mở trang đồng ý:** Màn hình Đăng nhập có nút `Đăng nhập bằng Google`. Bấm → mở trang đồng ý của MockGoogle (REQ-MFA-10) trong app, tiêu đề `Đăng nhập bằng Google`. Trong lúc chờ lấy địa chỉ trang, các nút đăng nhập bị khóa, bấm nhiều lần chỉ gửi một yêu cầu. Không lấy được địa chỉ → ở lại màn hình Đăng nhập kèm thông báo lỗi; không tải được trang → về màn hình Đăng nhập kèm `Không tải được trang đăng nhập Google (…). Vui lòng kiểm tra mạng và thử lại`. Trang này chỉ mở được địa chỉ của MockGoogle, không lưu dữ liệu duyệt web trên máy. Bàn phím không che ô đang nhập.
- **REQ-MOB-52 – Kết quả:** `Cho phép` → app hiện `Đang hoàn tất đăng nhập...`, gửi `code` và `state` tới máy chủ theo REQ-MFA-11, không mở website. Thành công → quay về màn hình trước đó như REQ-MOB-07; tìm, liên kết hoặc tạo tài khoản theo REQ-MFA-12, 13. Tài khoản đã bật 2FA → bước Xác thực hai bước (REQ-MOB-08). Thất bại → màn hình Đăng nhập kèm thông báo của API hoặc lỗi mạng (REQ-MOB-04); bấm lại nút Google là bắt đầu một lượt mới.
- **REQ-MOB-53 – Từ chối hoặc hủy:** `Từ chối` → màn hình Đăng nhập kèm `Bạn đã từ chối đăng nhập bằng Google`. Nút `Quay lại` dưới trang đồng ý và nút Back của Android → màn hình Đăng nhập, không có thông báo. Cả hai trường hợp đều chưa đăng nhập, email đã nhập ở màn hình Đăng nhập còn nguyên. Rời màn hình khi đang hoàn tất → như REQ-MOB-07.

### 25.10 Flash sale

Quy tắc giá, hạn mức và số suất theo mục 21. Danh sách chương trình lấy từ API v1 `GET /flash-sales`; sản phẩm lấy từ API v2, trang chi tiết lấy thêm số suất đã bán và hạn mức từ `GET /flash-sales/{id}`. Tạo và sửa chương trình chỉ có trên website.

- **REQ-MOB-54 – Nhãn, giá và đếm ngược:** Thẻ sản phẩm và trang chi tiết của sản phẩm có flash sale hiện nhãn `⚡ FLASH SALE` (hết suất: `⚡ FLASH SALE – HẾT SUẤT`) và đếm ngược `Kết thúc sau hh:mm:ss`, chưa bắt đầu thì `Bắt đầu sau hh:mm:ss` (từ 24 giờ trở lên có thêm `N ngày` ở trước). Còn suất → thẻ hiện `Còn N suất`; trang chi tiết hiện thanh tiến độ `Đã bán <đã bán>/<tổng>`. Trong khung giờ, giá bán là giá flash; giá gạch ngang và phần trăm giảm tính so với giá hiện hành như website (giá khuyến mãi nếu có, ngược lại giá gốc), và trang chi tiết có thêm `Giới hạn N sản phẩm cho mỗi khách trong chương trình "<tên>"`. Chưa bắt đầu → giá thường, vẫn mua được theo giá thường. Không lấy được số suất đã bán và hạn mức → trang chi tiết hiện `Còn N suất` thay cho thanh tiến độ, phần còn lại dùng bình thường.
- **REQ-MOB-55 – Chuyển trạng thái:** Đếm ngược theo giờ **máy chủ**, chỉnh sai giờ của điện thoại không ảnh hưởng; sai lệch tối đa 2 giây. Về 0 thì tự chuyển mà không cần tải lại: chưa bắt đầu → đang diễn ra (đổi sang giá flash), đang diễn ra → hết flash sale (bỏ nhãn, về giá thường). Trang chi tiết và màn hình Flash sale tự lấy lại dữ liệu từ máy chủ lúc chuyển. Đưa app xuống nền rồi mở lại thì đếm ngược đúng theo giờ hiện tại.
- **REQ-MOB-56 – Màn hình Flash sale:** Mở từ Trang chủ hoặc link `flash-sales`, không cần đăng nhập. Hiện các chương trình theo thứ tự của API (REQ-FLS-09), dạng lưới như tab Sản phẩm. Mỗi thẻ có ảnh hoặc hình thay thế, nhãn `-NN%`, tên sản phẩm (chạm để mở chi tiết), `<tên chương trình> · tối đa N sản phẩm/khách`, giá flash, giá hiện hành gạch ngang, nhãn, thanh tiến độ và đếm ngược như REQ-MOB-54. Khi màn hình đang mở, danh sách tự cập nhật mỗi 10 giây; kéo xuống để tải lại. Tải lần đầu thất bại → thông báo lỗi và nút `Thử lại`; cập nhật thất bại → giữ danh sách cũ kèm thông báo lỗi. Không có chương trình → `Hiện chưa có chương trình flash sale nào`.
- **REQ-MOB-57 – Mua ngay:** Nút `Mua ngay` thêm 1 sản phẩm vào giỏ rồi mở tab Giỏ hàng. Thất bại → thông báo của API, ở lại màn hình và cập nhật danh sách. Hết suất → nút bị khóa, ghi `Hết suất`; chưa bắt đầu → bị khóa, ghi `Sắp diễn ra`. Chạm nhiều lần khi đang gửi chỉ thêm **một** lần. Chưa đăng nhập → màn hình Đăng nhập, đăng nhập xong quay lại màn hình Flash sale (không tự thêm).

### 25.11 Trả hàng

Điều kiện, số tiền hoàn, trạng thái và ảnh theo mục 20; dùng API v1. Duyệt, nhận hàng và hoàn tiền làm trên website quản trị. Trạng thái tự cập nhật khi shop xử lý: xem mục 25.12.

- **REQ-MOB-58 – Trả hàng trong chi tiết đơn:** Đơn **Đã giao** có thêm khung `Trả hàng`: `Đã hoàn tiền` (khi lớn hơn 0), các yêu cầu của đơn (chạm để mở chi tiết) và `Hạn trả hàng: <ngày giờ>`. Còn hạn và còn sản phẩm trả được → nút `Yêu cầu trả hàng`; ngược lại không có nút và hiện `Không thể yêu cầu trả hàng (đã hết hạn <ngày giờ> hoặc đã trả hết sản phẩm).`. Không lấy được thông tin trả hàng → `Không tải được thông tin trả hàng. <lý do>`, phần còn lại của đơn vẫn xem được. Đơn ở trạng thái khác không có khung này.
- **REQ-MOB-59 – Form yêu cầu trả hàng:** Mỗi sản phẩm có `Có thể trả: N` và nút tăng giảm từ 0 đến N; một lý do bắt buộc; `Mô tả thêm` tối đa 500 ký tự (`Ghi chú tối đa 500 ký tự`). Thiếu → `Chọn ít nhất một sản phẩm để trả`, `Vui lòng chọn lý do trả hàng`, `Vui lòng kiểm tra lại thông tin` và không gọi API. Mở form của đơn không trả được → `Đơn hàng này không thể yêu cầu trả hàng: chưa giao, đã hết hạn hoặc đã trả hết sản phẩm.` và nút `Xem đơn hàng`; đơn không tồn tại hoặc của người khác → `Không tìm thấy đơn hàng`. Chưa đăng nhập → mời đăng nhập.
- **REQ-MOB-60 – Dự kiến hoàn:** Số tiền do máy chủ tính (REQ-RET-06), cập nhật mỗi khi đổi số lượng hoặc lý do. Chưa chọn sản phẩm hoặc đang tính → `—`, không hiện số tiền của lựa chọn trước. Không tính được → thông báo lỗi và nút `Thử lại`; vẫn gửi được yêu cầu.
- **REQ-MOB-61 – Ảnh sản phẩm:** Không bắt buộc, tối đa **5 ảnh**, thêm bằng `Chụp ảnh` hoặc `Chọn từ thư viện` (chọn được nhiều ảnh, không quá số ảnh còn thiếu; vài máy Android cho chọn nhiều hơn, app chỉ lấy đủ 5 ảnh đầu). Đủ 5 ảnh → hai nút bị khóa. Trong form, mỗi ảnh có nút bỏ. App thu nhỏ để cạnh dài không quá 1600 px và đổi sang JPEG trước khi gửi, nên nhận được ảnh trên 2 MB và ảnh HEIC; ảnh gửi đi không còn vị trí chụp. Chỉ hỏi quyền máy ảnh khi bấm `Chụp ảnh`; từ chối → `ShopQA chưa được phép dùng máy ảnh. Hãy cấp quyền trong Cài đặt hoặc chọn ảnh từ thư viện` và nút `Mở Cài đặt`. Chọn từ thư viện không cần cấp quyền.
- **REQ-MOB-62 – Gửi yêu cầu:** App tạo yêu cầu trước rồi tải từng ảnh (`Đang tải ảnh 1/3...`). Xong → `Đã gửi yêu cầu trả hàng` và mở chi tiết; bấm quay lại không trở về form. Chạm nhiều lần chỉ tạo **một** yêu cầu. Không tải được ảnh nào đó → yêu cầu vẫn được giữ, chi tiết báo `Yêu cầu đã được gửi nhưng N ảnh chưa tải lên được. Hãy thêm lại ảnh ở bên dưới.`. Không nhận được phản hồi khi tạo → `Chưa nhận được phản hồi nên chưa biết yêu cầu đã được gửi hay chưa...`, dữ liệu trong form còn nguyên; bấm gửi lại thì app tìm yêu cầu vừa tạo của đơn trước, chỉ tạo mới khi chưa có. Máy chủ từ chối → thông báo của API và số lượng có thể trả được cập nhật. Bấm quay lại trong lúc gửi → yêu cầu vẫn được gửi, app không tự mở màn hình khác.
- **REQ-MOB-63 – Danh sách yêu cầu:** Mở từ `Yêu cầu trả hàng` ở tab Tài khoản hoặc link `returns`. Mới nhất trước, lọc theo từng trạng thái, tự tải thêm khi cuộn. Mỗi dòng có mã, trạng thái, mã đơn, ngày gửi, lý do và số tiền hoàn. Trống → `Bạn chưa có yêu cầu trả hàng nào`; trống do lọc → `Không có yêu cầu phù hợp` và `Xóa bộ lọc`. Chưa đăng nhập → mời đăng nhập.
- **REQ-MOB-64 – Chi tiết yêu cầu:** Hiện trạng thái, sản phẩm, ảnh, số tiền và lịch sử như website, kèm thông báo theo trạng thái (đã duyệt, lý do từ chối, hoàn tiền thất bại, đã hoàn tiền). Ảnh không tải được → `Không tải được. Chạm để tải lại`. Khi còn **Chờ duyệt**: thêm được ảnh (theo REQ-MOB-61, tải lên ngay) và có nút `Hủy yêu cầu`, hỏi `Bạn chắc chắn muốn hủy yêu cầu trả hàng này?` trước khi hủy. Shop vừa xử lý trong lúc đang xem → thông báo của API và màn hình hiện trạng thái mới. Yêu cầu không tồn tại hoặc của người khác → `Không tìm thấy yêu cầu trả hàng`.

### 25.12 Cập nhật realtime

Dùng WebSocket và các tin của REQ-NTF-03, 04, không có sự kiện riêng cho app. **Chưa có trên app:** danh sách thông báo và số chưa đọc (dùng website), thông báo đẩy khi app đang đóng hoặc chạy nền.

- **REQ-MOB-65 – Kết nối:** App giữ một kết nối khi đã đăng nhập và đang mở; ngắt khi đăng xuất hoặc xuống nền. Mất kết nối → tự nối lại, lần thử sau cách lần trước tối đa 10 giây, không hiện lỗi; kết nối chết mà không có báo hiệu (ví dụ mất Wi-Fi) được phát hiện trong khoảng 35 giây. Access token hết hạn → tự refresh rồi nối lại. Tài khoản bị khóa → về màn hình Đăng nhập kèm thông báo của API ngay lúc bị khóa.
- **REQ-MOB-66 – Thông báo trong app:** Thông báo mới (REQ-NTF-01 và cập nhật trả hàng) hiện tiêu đề ở đầu màn hình 4 giây, ở bất kỳ màn hình nào; thanh toán hoặc hoàn tiền thất bại có màu đỏ. Thông báo đặt hàng thành công không hiện. Đang có thông báo khác → chờ thông báo đó tắt rồi mới hiện; nhiều thông báo cùng chờ → chỉ hiện cái mới nhất. Kết quả của thao tác khách vừa làm luôn hiện ngay, thay cho thông báo đang hiện.
- **REQ-MOB-67 – Màn hình tự cập nhật:** Trạng thái đổi khi đang mở danh sách đơn, chi tiết đơn, danh sách hoặc chi tiết trả hàng → màn hình hiện dữ liệu mới trong khoảng 3 giây mà không cần thao tác, giữ vị trí cuộn và bộ lọc; đang lọc theo trạng thái thì đơn hoặc yêu cầu không còn khớp biến mất khỏi danh sách. Nút theo trạng thái (Hủy đơn, Thanh toán ngay, Yêu cầu trả hàng, Hủy yêu cầu) đổi theo. Đơn vừa đặt ở nơi khác tự hiện trong danh sách đơn. Mở lại app từ nền hoặc nối lại sau khi mất kết nối → màn hình đang mở tự tải lại, không sót thay đổi đã xảy ra. Hộp thoại hủy đang mở không tự đóng, lý do đã nhập còn nguyên.
