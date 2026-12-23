# Hướng dẫn Postman cho ShopQA

Tài liệu này hướng dẫn dùng bộ collection Postman của ShopQA để luyện kiểm thử API, từ người mới (Junior) tới trưởng nhóm (Lead). Đặc tả nghiệp vụ nằm ở `docs/SPEC.md`. Tên test trong collection ghi mã yêu cầu (REQ-xxx) để bạn tra ngược về SPEC.

## 1. Các file

| File | Nội dung |
|---|---|
| `postman/ShopQA.postman_collection.json` | Collection chính, gồm 17 folder (00 → 16) và khoảng 670 request có assertion |
| `postman/ShopQA.local.postman_environment.json` | Environment **ShopQA Local**: `baseUrl`, `testKey`, tài khoản mẫu, `webhookSecret`, `mailpitUrl`, `wsUrl`... |
| `postman/ShopQA-data-driven.postman_collection.json` | Collection nhỏ minh họa data-driven (`pm.iterationData`) |
| `postman/data/login-negative.csv` | Dữ liệu đăng nhập sai: `email,password,expectedStatus,expectedCode` |
| `postman/data/coupons.csv` | Dữ liệu mã giảm giá: `code,expectedStatus,expectedCode,expectedMessage` |
| `postman/data/sample.png`, `fake-image.png`, `sample.txt` | File dùng cho request upload (form-data) |

Nội dung từng folder:

| Folder | Bạn học được gì |
|---|---|
| 00 Setup | Health check, reset DB bằng Test API, tắt bug mode, đọc cấu hình, lấy ID theo SKU |
| 01 Auth | Đăng ký (giá trị biên mật khẩu 7/8/32/33), đăng nhập, giải mã JWT, refresh token rotation và phát hiện dùng lại token, đăng xuất, khóa tài khoản sau 5 lần sai (vòng lặp `setNextRequest`), thư mục **Cần Mailpit** |
| 02 Users & Addresses | Hồ sơ, đổi mật khẩu, sổ địa chỉ (giới hạn 5 địa chỉ, luôn đúng 1 địa chỉ mặc định), IDOR |
| 03 Catalog | Tìm kiếm không dấu ("dien thoai"), lọc, sắp xếp, phân trang, giá trị biên, 404 |
| 04 Cart | Toán học giỏ hàng, giới hạn 10 mỗi dòng và 20 dòng, tồn kho, kịch bản nhiều vai trò |
| 05 Coupons | Mỗi mã lỗi của mã giảm giá, biên giá trị đơn tối thiểu, làm tròn xuống, mức giảm tối đa |
| 06 Orders | Đặt hàng COD, Idempotency-Key, hạn mức COD, hủy đơn, IDOR |
| 07 Payments & Webhook | Ký webhook HMAC-SHA256 bằng CryptoJS, chữ ký sai, timestamp cũ, trùng event, sai số tiền, polling bất đồng bộ, thanh toán đến muộn được hoàn tiền |
| 08 Reviews | Điều kiện được đánh giá, biên số sao và độ dài, tính lại điểm trung bình |
| 09 Notifications | Đếm chưa đọc, idempotent, kiểm tra chéo giữa các module |
| 10 Admin | CRUD sản phẩm, upload form-data, máy trạng thái đơn hàng, xuất CSV, mã giảm giá, khóa user, dashboard, audit log |
| 11 RBAC & Security | Ma trận phân quyền, JWT giả mạo, mass assignment, rò rỉ dữ liệu, chuỗi giống SQL injection, header bảo mật, CORS |
| 12 Playground | Echo, mã trạng thái, XML (`xml2Json`), Basic Auth, API Key, endpoint chập chờn (retry), endpoint chậm (SLA), upload/download |
| 13 Returns | Trả hàng và hoàn tiền: state machine, giảm giá phân bổ, phí ship, webhook hoàn tiền bất đồng bộ, thẻ 0259 (hoàn bị từ chối, admin thử lại), hạn 7 ngày, hoàn mã giảm giá, race condition. Chạy cả folder theo thứ tự; gặp `COUPON_USER_LIMIT` thì gọi `POST /test/reset` |
| 14 Flash sale | Flash sale và tồn kho giới hạn: giá theo thời gian (dời mốc bằng `/test/flash-sales/{id}/shift`), hạn mức mỗi khách qua nhiều đơn, trả lại suất khi hủy đơn, quyền admin/staff, và **race condition** (12 khách cùng mua 5 suất, hai khách cùng mua chiếc cuối) bắn song song bằng `pm.sendRequest`. Chạy xong nên `POST /test/reset` (phần PH-006 chỉ có 1 chiếc) |
| 15 Xác thực nâng cao (2FA, Google, phiên) | 2FA TOTP (lấy mã bằng `GET /test/users/{email}/totp`), đăng nhập hai bước, mã khôi phục, khóa sau 5 lần sai, replay mã, đăng nhập Google qua MockGoogle (state, redirect_uri, email chưa xác minh), danh sách và thu hồi phiên, refresh luân phiên, reuse detection và refresh song song. Mỗi lần chạy tạo user mới nên không cần reset. Bật B43..B50 để thấy request tương ứng đỏ |
| 16 Phí ship, VAT, giao nhiều địa chỉ, tách đơn | Báo giá theo vùng (bỏ dấu, tiền tố), xem trước phí/ngưỡng miễn phí/giao nhanh, VAT làm tròn nửa lên, đặt đơn có `deliveryMethod`, tách đơn 2 đến 5 địa chỉ, đối chiếu số lượng với giỏ, chia giảm giá không lệch đồng, hủy nhóm đơn và lượt dùng mã. Mỗi folder tự tạo khách mới (REQ-SHP) |
| 17 API v2: contract, tương thích ngược, cursor | So phản hồi v2 với OpenAPI và v1 với bản chụp hợp đồng bằng JSON Schema, lỗi RFC 9457, header `Deprecation`/`Sunset`/`Link`, lật trang bằng cursor với `setNextRequest`, Idempotency-Key dùng chung hai phiên bản. Chạy cả folder theo thứ tự. |

## 2. Chuẩn bị

1. Chạy ứng dụng (xem `README.md`). API mặc định: `http://localhost:4000/api/v1`, Swagger UI: `http://localhost:4000/api-docs`, OpenAPI JSON: `http://localhost:4000/api-docs.json`.
2. Kiểm tra nhanh: `curl http://localhost:4000/api/v1/health` phải trả `{"status":"ok","db":"up",...}`.
3. Cài Postman (bản desktop, để upload file và WebSocket hoạt động ổn định). Newman không cần cài trước: dùng `npx -y newman`, cần Node.js 18 trở lên.

## 3. Import vào Postman

1. **Import**: kéo thả 3 file JSON trong `postman/` vào cửa sổ Postman, gồm 2 collection và 1 environment.
2. Chọn environment **ShopQA Local** ở góc trên bên phải.
3. **Working directory cho file upload.** Các request upload dùng đường dẫn tương đối `postman/data/...`. Vào *Settings → General → Working directory* và chọn **thư mục gốc project** (thư mục chứa `postman/`). Nếu Postman báo thiếu file, mở tab *Body* của request và chọn lại file trong `postman/data/`.
4. Chạy `00 Setup / Reset DB về dữ liệu mẫu` trước mỗi phiên luyện tập.

### Biến môi trường

| Biến | Ý nghĩa |
|---|---|
| `baseUrl` | `http://localhost:4000/api/v1` |
| `testKey` | Giá trị header `X-Test-Key` (`qa-secret-key`). Header này mở các API `/test/*` và bỏ qua rate limit |
| `webhookSecret` | Secret dùng để ký webhook MockPay (`whsec_shopqa_local`) |
| `email_<tên>`, `password_<tên>`, `password_customer` | Tài khoản mẫu: admin, staff, customer01..05, unverified, blocked |
| `mailpitUrl`, `mailpitEnabled` | Địa chỉ Mailpit và công tắc bật thư mục **Cần Mailpit** (mặc định `false`) |
| `wsUrl` | `ws://localhost:4000/ws`, dùng cho bài tập WebSocket |
| `maxResponseMs` | Ngưỡng thời gian phản hồi dùng trong test chung (mặc định 3000 ms) |

Biến runtime (token, `orderCode`, `paymentId`, `newProductId`, `newCouponId`, `addr1Id`...) được lưu ở **collection variables** bằng `pm.collectionVariables.set`, không lưu trong environment. Vì environment có độ ưu tiên cao hơn collection, đừng tạo biến trùng tên trong environment.

## 4. Các cơ chế dùng chung

Mở collection, chọn tab **Scripts** để xem *Pre-request* và *Post-response* cấp collection.

### 4.1. Header X-Test-Key

Pre-request cấp collection tự gắn `X-Test-Key: {{testKey}}` vào **mọi** request, nên bạn không thấy header này trong từng request. Header này có hai tác dụng: bỏ qua rate limit (REQ-SEC-03) để chạy automation, và mở được các API `/test/*`.

Request nào tự khai báo header `X-Test-Key`, kể cả khi header đó đang **tắt** (bỏ tick), thì script sẽ **không ghi đè**. Đây là cách làm bài tập rate limit (mục 7).

### 4.2. Tự đăng nhập và cache token theo vai trò

Request có chỗ dùng `{{token_<tên>}}` sẽ được tự đăng nhập. Ví dụ tab *Authorization* là `Bearer Token = {{token_admin}}`. Cơ chế như sau:

- Pre-request cấp collection kiểm tra `token_<tên>` còn hạn hay không, dựa vào `token_<tên>_exp`.
- Nếu chưa có token hoặc token sắp hết hạn, script gọi `POST /auth/login` bằng `pm.sendRequest` với `email_<tên>` và `password_<tên>`. Giá trị mặc định là `<tên>@shopqa.test` và `{{password_customer}}`.
- Kết quả được lưu vào collection variables: `token_<tên>`, `token_<tên>_exp`, `refresh_<tên>`, `userId_<tên>`.
- Tên bắt đầu bằng `tmp` (ví dụ `tmpuser`, `tmpblock`, `tmpsession`, `tmpmass`) là **user tạm**. Script tự tạo user tạm qua `POST /test/users`, nên test không làm bẩn tài khoản mẫu.
- Header `X-Prefetch-Token: {{token_<tên>}}` luôn ở trạng thái **tắt** (không gửi đi). Header này chỉ báo cho script biết cần đăng nhập sẵn tài khoản đó, vì script của request dùng token này trong `pm.sendRequest`. Ví dụ: kiểm tra IDOR cần biết đơn hàng của customer01.

Nhờ cơ chế này, bạn có thể **bấm Send từng request riêng lẻ** mà không phải chạy request đăng nhập trước. Request `Reset DB` xóa toàn bộ cache token, vì sau khi reset, id của user tạm có thể trùng với user khác.

### 4.3. Thư viện dùng chung `shopqaLib`

Các hàm dùng nhiều lần chỉ được định nghĩa **một lần** ở cuối pre-request cấp collection, trong hàm `shopqaLib`:

- `api()` và `chain()`: gọi API phụ cho bước Arrange hoặc kiểm tra chéo.
- `tok()`, `setNext()`, `vnDate()`.
- `cartMath()` và `orderMath()`: kiểm tra toán học tiền.
- `lib.schemas.*`: JSON schema của các response chính.

Postman không cho script của request gọi thẳng hàm khai báo ở script collection. Vì vậy mã nguồn của hàm được lưu vào biến collection `shopqaLib`, và script nào cần thì viết dòng đầu tiên là:

```js
var lib = eval(pm.collectionVariables.get('shopqaLib'))(pm);
```

Postman desktop bản mới có *Package Library* với `pm.require`, nhưng Newman chưa hỗ trợ tính năng này. Vì vậy collection dùng cách trên để chạy được ở cả hai nơi.

### 4.4. Test chung cho mọi response

Post-response cấp collection kiểm tra các "luật chung" sau với mọi response:

- Có header `X-Request-Id` (REQ-SEC-06).
- Không chứa `passwordHash` (REQ-SEC-04).
- Lỗi (status ≥ 400) có dạng `{ error: { code, message }, requestId }`, trong đó `requestId` bằng header `X-Request-Id` và không có stack trace (REQ-SEC-01).
- Thời gian phản hồi nhỏ hơn `{{maxResponseMs}}`.

API `/playground/status/{code}` cố ý trả body tùy biến nên được bỏ qua khi kiểm tra định dạng lỗi.

### 4.5. Thứ tự chạy và dữ liệu

- Chạy cả collection từ trên xuống ngay sau `00 Setup` thì phải **pass 100%**.
- Mỗi folder cũng chạy độc lập được khi đi kèm `00 Setup`, ví dụ `--folder "00 Setup" --folder "07 Payments & Webhook"`.
- Request tự chuẩn bị dữ liệu (Arrange) bằng `pm.sendRequest`: làm trống giỏ, thêm sản phẩm, tạo đơn... Request nào thay đổi tồn kho hoặc trạng thái thì tự hoàn tác.
- Một số request **không chạy lại được** nếu chưa reset, vì dữ liệu đã đổi. Ví dụ: đánh giá BK-101 lần hai sẽ trả 409. Khi nghi ngờ, hãy reset DB.

## 5. Chạy bằng Newman

Chạy lệnh từ **thư mục gốc project**, để đường dẫn file upload `postman/data/...` đúng.

```bash
# Toàn bộ collection (folder 00 Setup tự reset DB)
npx -y newman run postman/ShopQA.postman_collection.json \
  -e postman/ShopQA.local.postman_environment.json

# Chỉ chạy một vài folder (có thể lặp lại --folder)
npx -y newman run postman/ShopQA.postman_collection.json \
  -e postman/ShopQA.local.postman_environment.json \
  --folder "00 Setup" --folder "06 Orders"

# Báo cáo HTML đẹp bằng htmlextra (TÙY CHỌN – cần thêm reporter)
npx -y -p newman -p newman-reporter-htmlextra newman run postman/ShopQA.postman_collection.json \
  -e postman/ShopQA.local.postman_environment.json \
  --reporters cli,htmlextra --reporter-htmlextra-export reports/shopqa.html
# hoặc: npm i -g newman newman-reporter-htmlextra && newman run ... --reporters cli,htmlextra

# Báo cáo JUnit cho CI
npx -y newman run postman/ShopQA.postman_collection.json -e postman/ShopQA.local.postman_environment.json \
  --reporters cli,junit --reporter-junit-export reports/newman.xml
```

Một số tùy chọn hay dùng:

- `--env-var "mailpitEnabled=true"`: ghi đè biến environment.
- `--bail`: dừng ở lỗi đầu tiên.
- `--delay-request 50`: nghỉ giữa các request.
- `--timeout-request 10000`: giới hạn thời gian cho mỗi request.
- `-n 3`: chạy lặp 3 vòng.

Lưu ý khi đọc kết quả:

- Newman trả **exit code 1** khi có assertion fail. CI dựa vào mã này để đánh dấu build hỏng.
- Dòng `requests` trong bảng tổng kết của Newman **tính cả** các lời gọi `pm.sendRequest` trong script. Vì vậy con số này lớn hơn số request trong collection.

## 6. Data-driven với `-d`

Collection `ShopQA-data-driven` đọc dữ liệu bằng `pm.iterationData`. Mỗi dòng CSV là một vòng lặp (iteration). Mỗi file dữ liệu chỉ hợp với folder tương ứng, nên luôn chạy kèm `--folder`:

```bash
npx -y newman run postman/ShopQA-data-driven.postman_collection.json \
  -e postman/ShopQA.local.postman_environment.json \
  -d postman/data/login-negative.csv --folder login-negative

npx -y newman run postman/ShopQA-data-driven.postman_collection.json \
  -e postman/ShopQA.local.postman_environment.json \
  -d postman/data/coupons.csv --folder coupons
```

Trong Postman app: mở *Runner*, chọn folder, bấm *Select File* ở mục Data, rồi bấm *Preview* để xem dữ liệu.

Lưu ý về file CSV:

- Giá trị số (như `401`) được tự chuyển thành **number**.
- Muốn giữ khoảng trắng đầu/cuối thì đặt giá trị trong dấu nháy kép, ví dụ `"  FreeShip  "`.
- Không có file dữ liệu thì request tự bỏ qua.

## 7. Thư mục "Cần Mailpit"

`01 Auth / Cần Mailpit` kiểm thử luồng email: đăng ký, đọc email xác thực, xác thực, rồi quên mật khẩu, đọc email, đặt lại mật khẩu. Thư mục này **mặc định bị bỏ qua** vì biến `mailpitEnabled=false`, nên lần chạy tự động không phụ thuộc Mailpit. Cách chạy:

```bash
docker compose up -d mailpit          # giao diện: http://localhost:8025
npx -y newman run postman/ShopQA.postman_collection.json -e postman/ShopQA.local.postman_environment.json \
  --folder "00 Setup" --folder "Cần Mailpit" --env-var "mailpitEnabled=true"
```

Các API Mailpit hay dùng:

- `GET {{mailpitUrl}}/api/v1/messages`: danh sách email.
- `GET {{mailpitUrl}}/api/v1/search?query=to:"email" subject:"..."`: tìm email.
- `GET {{mailpitUrl}}/api/v1/message/{ID}`: nội dung email (trường `Text`, `HTML`).
- `DELETE {{mailpitUrl}}/api/v1/messages`: xóa hết email.

Token nằm trong liên kết `http://localhost:3000/verify-email?token=...` hoặc `.../reset-password?token=...`.

## 8. Luyện tìm bug với bug mode

Collection này kiểm tra ứng dụng chạy **đúng SPEC** khi bug mode tắt. Để luyện tìm lỗi:

1. Gửi `PUT /test/bugs` với body `{"mode":"on"}` để bật toàn bộ 64 lỗi cố ý. Có thể bật từng lỗi, ví dụ `{"enable":["B07","B12"]}`.
2. Chạy lại collection. Mỗi test fail là một manh mối. Đọc tên test và mã REQ để viết bug report.
3. Tự tìm trước, sau đó mới đối chiếu với `docs/BUGS_ANSWER_KEY.md`.
4. Tắt lại bằng `{"mode":"off"}`. Request `00 Setup / Tắt bug mode` làm việc này.

## 9. Bài tập theo cấp độ

Bài tập không kèm lời giải. Mỗi bài có gợi ý và tiêu chí hoàn thành. Hãy tạo collection riêng (ví dụ `ShopQA – Bài tập của tôi`) hoặc fork collection mẫu rồi làm trên bản fork.

### Junior: làm quen Postman và kiểm thử cơ bản

1. **Request đầu tiên.** Gọi `GET /health` và viết 3 test: status 200, `db = "up"`, thời gian phản hồi < 300 ms.
2. **Biến và environment.** Tạo environment riêng (ví dụ `ShopQA Staging` trỏ tới một `baseUrl` khác). Chuyển qua lại giữa hai environment mà không phải sửa request nào.
3. **Giá trị biên của `limit`.** Với `GET /products`, viết test cho `limit` = 0, 1, 100, 101 và đối chiếu với REQ-CAT-08. Gợi ý: biên nằm ở cả hai phía.
4. **Giá trị biên độ dài họ tên.** Viết các case 1, 2, 50, 51 ký tự cho `PATCH /users/me` (REQ-AUTH-03). Thử thêm họ tên có dấu tiếng Việt, có số, có ký tự đặc biệt.
5. **Thông báo lỗi chính xác.** Gửi `POST /auth/register` với body `{}` và kiểm tra **từng** phần tử trong `error.details` (field + message) khớp SPEC.
6. **Tìm kiếm không dấu.** So sánh kết quả của `q=dien thoai`, `q=Điện Thoại` và `q=  DIEN THOAI  `. Viết test chứng minh 3 kết quả giống nhau (cùng `total`, cùng danh sách id).
7. **Sắp xếp.** Viết test kiểm tra `sort=price_desc` thật sự giảm dần trên **toàn bộ** sản phẩm. Gợi ý: dùng `limit=100` hoặc duyệt tất cả các trang.
8. **Đọc header.** Kiểm tra mọi response có `X-Request-Id`. Gửi kèm `X-Request-Id` tự chọn và kiểm tra server trả lại đúng giá trị đó.
9. **Phân trang vượt số trang.** `page=999` phải trả `items` rỗng nhưng vẫn giữ `total`. Hãy kiểm tra thêm `page=-1`, `page=abc`, `page=1.5`.
10. **Xem các API Playground.** Dùng `/playground/status/{code}` để viết test cho 201, 204, 404, 500. Với 204, kiểm tra body rỗng.

### Mid: chaining, kịch bản và JSON schema

11. **Chaining đăng ký → đăng nhập → hồ sơ.** Đăng ký user mới với email sinh tự động (`{{$timestamp}}`), đăng nhập và lưu token, gọi `GET /users/me`, kiểm tra email đã được chuẩn hóa thành chữ thường.
12. **Toán học giỏ hàng.** Tự viết lại phần kiểm tra `total = subtotal − discount + shippingFee` cho một giỏ có 3 sản phẩm. Thêm case **đúng 500.000 ₫** (AC-001) và **499.000 ₫** (AC-002) để kiểm tra ngưỡng miễn phí vận chuyển.
13. **Bảng quyết định mã giảm giá.** Từ REQ-CPN-03, lập bảng (mã × điều kiện → kết quả). Bổ sung thêm dòng vào `coupons.csv` cho các trường hợp còn thiếu, ví dụ mã có khoảng trắng ở giữa hoặc mã có chữ thường lẫn số.
14. **JSON schema.** Viết schema cho `GET /orders/{code}` với `additionalProperties: false` ở object gốc. Chạy với nhiều đơn ở các trạng thái khác nhau. Câu hỏi: trường nào là `null` ở trạng thái nào?
15. **Kịch bản đặt hàng hoàn chỉnh.** Làm trống giỏ, thêm 2 sản phẩm, áp mã, đặt hàng COD. Sau đó kiểm tra 4 tác dụng phụ: tồn kho giảm, giỏ trống, lượt dùng mã tăng, có thông báo `ORDER_PLACED`.
16. **IDOR.** Với 2 tài khoản khách, thử mọi API có id/mã trên URL thuộc về người kia: địa chỉ, đơn hàng, thông báo. Tiêu chí: tất cả trả **404**, không phải 403 hay 200.
17. **Data-driven đăng ký.** Tạo `register-negative.csv` với ít nhất 12 dòng (email, mật khẩu, họ tên, SĐT sai), kèm cột field lỗi mong đợi và message mong đợi. Viết request đọc `pm.iterationData`.
18. **Máy trạng thái đơn hàng.** Vẽ bảng 5×5 (từ trạng thái → sang trạng thái) theo REQ-ORD-10, rồi viết test cho **mọi** ô không hợp lệ với `PATCH /admin/orders/{code}/status` (mong đợi 409 và message có nhãn tiếng Việt).
19. **Upload file.** Viết test upload ảnh sản phẩm cho các trường hợp: JPG thật, WEBP thật, file 2 MB + 1 byte, file `.exe` đổi tên thành `.png`, không có file. Đối chiếu REQ-ADM-03.
20. **XML.** Từ `/playground/xml`, dùng `xml2Json` để kiểm tra tổng tiền bằng Σ (qty × price) và mọi `sku` đúng định dạng `^[A-Z]{2}-\d{3}$`.

### Senior: bảo mật, bất đồng bộ, hiệu năng, hợp đồng API

21. **Ký webhook.** Tự viết pre-request ký webhook MockPay: `X-MockPay-Signature = hex(HMAC_SHA256(secret, "<timestamp>.<rawBody>"))`. Sau đó kiểm tra 5 trường hợp: đúng, sai secret, sửa body sau khi ký, timestamp lệch 301 giây, timestamp lệch 299 giây. Gợi ý: body gửi đi phải **giống từng byte** với chuỗi đã ký.
22. **Idempotency của webhook.** Gửi cùng một event id 3 lần liên tiếp và chứng minh đơn hàng chỉ được xử lý một lần: lịch sử trạng thái, thông báo và số giao dịch không tăng.
23. **Idempotency-Key khi đặt hàng.** Thiết kế bộ test gồm: cùng key + cùng body, cùng key + khác body, key 100 ký tự và 101 ký tự, không gửi key. Câu hỏi thêm: sau khi lần đầu bị lỗi 422 (ví dụ COD_LIMIT) thì gửi lại cùng key có được tạo đơn không? SPEC có nói gì không?
24. **Kiểm thử đồng thời (PH-006 chỉ còn 1 sản phẩm).** Hai khách cùng có PH-006 trong giỏ và đặt hàng **cùng lúc**. Tiêu chí: đúng 1 đơn 201, đơn còn lại 422 `INSUFFICIENT_STOCK`, tồn kho không bao giờ âm (REQ-DATA-02). Gợi ý:
    - Chạy 2 lệnh Newman song song bằng `&` trong shell.
    - Hoặc dùng *Performance* trong Collection Runner (nhiều virtual user).
    - Hoặc viết script k6 với 2 VU và `http.batch`, rồi kiểm tra lại tồn kho sau khi chạy.
25. **Rate limit 429.** Tắt `X-Test-Key` cho request đăng nhập (thêm header `X-Test-Key` rồi bỏ tick, để pre-request collection không gắn vào). Gửi hơn 30 yêu cầu trong 1 phút bằng Runner (iterations = 35). Kiểm tra:
    - Request thứ 31 trả 429 `RATE_LIMITED`.
    - Message có số giây khớp với header `Retry-After`.
    - Có các header `RateLimit-*`.
    - Sau khi chờ đủ thời gian thì gửi lại được.
26. **WebSocket.** Trong Postman, chọn *New → WebSocket* và kết nối `{{wsUrl}}?token={{token_customer01}}` (lấy token bằng cách chạy một request bất kỳ của customer01). Kiểm tra:
    - Nhận được tin `welcome`.
    - Gửi `{"type":"ping"}` thì nhận `pong`.
    - Gửi một chuỗi không phải JSON thì nhận tin `error`.
    - Token sai thì kết nối bị đóng với mã 4401.
    - Đặt một đơn hàng ở tab khác thì nhận được tin `notification` trong vòng 2 giây.
    - Kết nối bằng token staff thì nhận `admin.order.created`.
    - Làm tiếp 34 case ở sheet "21. WebSocket", xem [WEBSOCKET_PRACTICE.md](WEBSOCKET_PRACTICE.md).
27. **Mailpit API.** Không dùng thư mục mẫu, tự viết luồng "quên mật khẩu" hoàn chỉnh: gọi `/auth/forgot-password`, polling `GET {{mailpitUrl}}/api/v1/messages` tới khi có email, trích token bằng regex, đặt lại mật khẩu, rồi kiểm tra token chỉ dùng được một lần. Kiểm tra thêm: gửi forgot-password 4 lần trong 1 giờ thì lần thứ 4 có tạo email không (REQ-AUTH-20)?
28. **Contract test với OpenAPI.**
    - Tải `http://localhost:4000/api-docs.json` bằng `pm.sendRequest`.
    - Lấy schema response của một operation, ví dụ `GET /products/{idOrSlug}`, rồi dùng `pm.response.to.have.jsonSchema(...)` để so khớp response thật.
    - Mở rộng: viết request duyệt **mọi** path GET công khai trong OpenAPI, gọi thử và đánh dấu path nào trả status không được khai báo. Gợi ý: phải tự xử lý `$ref` trỏ tới `components.schemas`.
    - Có thể dùng thêm công cụ ngoài như Schemathesis hoặc Dredd.
29. **Token giả mạo.** Tự tạo các JWT: sửa payload, `alg: none`, ký bằng secret sai, token hết hạn (`exp` trong quá khứ), token của user đã bị khóa. Mọi trường hợp phải trả 401 hoặc 403 đúng SPEC. Câu hỏi: theo REQ-ACC-03, access token còn hạn vẫn dùng được tới 15 phút sau khi user **đổi mật khẩu**. Hãy viết test chứng minh hành vi này, đánh giá rủi ro (ví dụ tài khoản bị lộ mật khẩu) và đề xuất cho PO cách giảm rủi ro (giảm thời hạn token, danh sách token bị thu hồi, `tokenVersion` trong JWT).
30. **Dữ liệu vào xấu.** Thử multipart hỏng (Content-Type `multipart/form-data` nhưng body không đúng định dạng), JSON lồng 1000 cấp, chuỗi Unicode lạ (emoji, ký tự RTL, `\u0000`) ở các trường text. API phải trả 4xx đúng định dạng, **không được 500** (REQ-SEC-02). Ghi lại các trường hợp vi phạm thành bug report.
31. **Retry có kiểm soát.** Với `/playground/flaky`, so sánh 3 chiến lược: không retry, retry tối đa N lần, retry kèm backoff (`setTimeout` trong pre-request). Tính tỉ lệ pass sau 50 vòng (`-n 50`). Câu hỏi: khi nào retry trong test là **che giấu bug**?
32. **SLA và hiệu năng.** Đo P95 của `GET /products` với 20 user đồng thời (REQ-NFR-01) bằng Performance Runner hoặc k6. Viết ngưỡng (threshold) để build fail khi P95 ≥ 500 ms.

### Lead: chiến lược, đo lường, tự động hóa

33. **Chiến lược kiểm thử API.** Viết tài liệu 1–2 trang cho ShopQA, gồm:
    - Phạm vi và các tầng: contract, functional, integration, security, performance.
    - Rủi ro chính, xếp hạng theo tác động × khả năng xảy ra (thanh toán, tồn kho, phân quyền...).
    - Dữ liệu test và môi trường.
    - Tiêu chí vào và ra (entry/exit criteria).
    - Phần nào tự động, phần nào thủ công, và lý do.
34. **Ma trận truy vết (traceability).** Viết script Node đọc collection JSON và trích mọi mã `REQ-xxx` trong tên test, rồi so với danh sách REQ trong `SPEC.md`. Báo cáo % yêu cầu đã có test và liệt kê REQ chưa có test nào.
35. **Đo độ phủ API (endpoint coverage).** So danh sách operation trong `api-docs.json` với các request đã gọi, lấy từ file JSON report của Newman (`--reporters json`). Tính thêm *status-code coverage*: mỗi endpoint đã test bao nhiêu mã trạng thái trên số mã được khai báo. Đề xuất ngưỡng tối thiểu cho dự án.
36. **CI với GitHub Actions.** Thiết kế workflow chạy khi có pull request, gồm các bước:
    - Dựng PostgreSQL và API bằng `docker compose`, rồi chờ `/health` trả ok.
    - Chạy Newman với reporter `junit` và `htmlextra`.
    - Upload báo cáo làm artifact.
    - Fail build khi có assertion fail.
    - Chạy riêng job data-driven và đặt `mailpitEnabled=true` khi dùng service Mailpit.
    - Gợi ý: dùng `services:` hoặc `docker compose up -d --wait`, và `actions/upload-artifact`.
37. **Chống flaky.** Chạy collection 20 lần liên tiếp (`-n 20` hoặc vòng lặp shell), thống kê test nào fail ngắt quãng, rồi phân loại nguyên nhân: phụ thuộc thứ tự, thời gian, dữ liệu dùng chung, mạng. Đề xuất cách sửa cho từng loại. Ví dụ: tách user tạm, polling thay vì `sleep`, không dùng ID cứng.
38. **Bug mode làm thước đo chất lượng bộ test.** Bật lần lượt từng lỗi B01..B30 và chạy collection. Đếm có bao nhiêu lỗi bị ít nhất một test bắt được (đây là ý tưởng *mutation score* cho bộ test API). Với lỗi không bị bắt, viết thêm test và giải thích vì sao test cũ bỏ sót.
39. **Quản lý dữ liệu test ở quy mô lớn.** Đề xuất cách chạy song song nhiều pipeline trên cùng một môi trường mà không giẫm chân nhau. Cân nhắc các hướng: user tạm theo namespace, reset theo tenant, hay mỗi pipeline một DB. Phân tích ưu và nhược điểm, kèm chi phí thời gian của `POST /test/reset`.
40. **Review và quy ước.** Viết bộ quy ước cho team gồm:
    - Đặt tên request/test (có mã REQ, mô tả mong đợi).
    - Cấu trúc folder.
    - Nơi đặt script chung (cấp collection hay thư viện).
    - Không hard-code ID.
    - Chỉ sinh dữ liệu ở bước Arrange.
    - Checklist review một PR thêm test Postman.

    Áp dụng bộ quy ước để review lại 10 request bất kỳ trong collection mẫu và đề xuất cải tiến.

## 10. Xử lý sự cố

| Hiện tượng | Nguyên nhân / cách xử lý |
|---|---|
| `401 INVALID_TEST_KEY` khi gọi `/test/*` | Chưa chọn environment **ShopQA Local**, hoặc request đang khai báo header `X-Test-Key` sai hay bị tắt |
| `429 RATE_LIMITED` | Request không có `X-Test-Key` hợp lệ. Chờ hết thời gian ở `Retry-After` |
| Upload báo thiếu file | Đặt *Working directory* là thư mục gốc project, hoặc chạy Newman từ thư mục gốc |
| Test 409 / 422 lạ khi chạy lại | Dữ liệu đã thay đổi từ lần chạy trước. Chạy `00 Setup / Reset DB về dữ liệu mẫu` |
| Token lỗi sau khi reset | Reset DB đã xóa cache token. Nếu vẫn lỗi, xóa các biến `token_*` trong *Collection → Variables* |
| Thư mục Cần Mailpit bị bỏ qua | Bình thường. Đặt `mailpitEnabled=true` khi Mailpit đang chạy |
| Test thời gian phản hồi fail ngắt quãng | Máy đang tải nặng. Tăng `maxResponseMs` trong environment |
