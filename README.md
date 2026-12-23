# ShopQA: website bán hàng để luyện kiểm thử

ShopQA là một cửa hàng online nhỏ nhưng đủ nghiệp vụ thật: đăng ký, giỏ hàng, mã giảm giá, đặt hàng, thanh toán qua cổng giả lập có webhook, trả hàng và hoàn tiền (một phần hoặc toàn bộ), email, thông báo realtime và trang quản trị. Dự án dùng để luyện:

- kiểm thử thủ công theo bộ test case có sẵn (từ Junior tới Lead);
- tự động hóa giao diện (Playwright, Selenium, Cypress… tự dựng khung);
- tự động hóa API và Postman / newman;
- SQL trên PostgreSQL;
- săn lỗi: bật chế độ có khoảng 64 lỗi cố ý rồi tìm chúng.

Dữ liệu, thương hiệu và tên miền (`.test`) đều là giả.

## Thành phần

| Thành phần | Công nghệ | Địa chỉ |
|---|---|---|
| Giao diện web | React 18 + Vite | http://localhost:3000 |
| App mobile (đang phát triển) | React Native + Expo | thư mục `mobile/`, xem [App mobile](#app-mobile) |
| API | Node.js 22 + Express | http://localhost:4000/api/v1 |
| Tài liệu API (Swagger) | OpenAPI 3 | http://localhost:4000/api-docs (JSON: `/api-docs.json`) |
| API v2 (sản phẩm, đơn hàng) | OpenAPI 3, schema chặt | http://localhost:4000/api/v2 (tài liệu: http://localhost:4000/api-docs/v2, JSON: `/api-docs-v2.json`) |
| Cơ sở dữ liệu | PostgreSQL 16 | `localhost:5432`, DB `shopqa` |
| Quản lý DB trên web | Adminer | http://localhost:8080 (server `db`, user `shopqa`, mật khẩu `shopqa`) |
| Email giả lập | Mailpit | http://localhost:8025 |
| Cổng thanh toán giả lập | MockPay (trong backend) | http://localhost:4000/mockpay/… |
| Realtime | WebSocket | `ws://localhost:4000/ws?token=<accessToken>` |
| Trang luyện locator | UI Playground | http://localhost:3000/playground |

## Cài đặt

### Cách 1: Docker (khuyến nghị)

Cần Docker Desktop (hoặc Docker Engine + Compose v2).

```bash
cp .env.example .env
```

```bash
docker compose up --build
```

Lần đầu mất vài phút. Backend tự tạo bảng và dữ liệu mẫu khi DB còn trống. Mở http://localhost:3000 là dùng được.

Các lệnh hay dùng:

```bash
docker compose down
```

```bash
docker compose down -v
```

(`-v` xóa luôn dữ liệu DB; lần chạy sau sẽ dựng lại từ đầu.)

### Cách 2: không dùng Docker

Cần Node.js 22 trở lên. Mở 3 cửa sổ terminal:

**1. PostgreSQL.** Nếu máy đã có PostgreSQL 16, tạo user và DB `shopqa` / mật khẩu `shopqa`, cài extension `unaccent` (có sẵn trong gói `postgresql-contrib`). Nếu chưa có, dùng bản nhúng đi kèm:

```bash
cd scripts/local-db && npm install && npm start
```

**2. Backend:**

```bash
cp .env.example .env
```

```bash
cd backend && npm install && npm start
```

**3. Frontend:**

```bash
cd frontend && npm install && npm run dev
```

Email: muốn xem email thì cài Mailpit (`brew install mailpit`, rồi chạy `mailpit`). Không có Mailpit thì backend chỉ ghi lỗi gửi mail ra log, các chức năng khác vẫn chạy.

## App mobile

App iOS và Android viết bằng React Native + Expo (SDK 58), nằm trong `mobile/`, dùng chung backend với website. **Đang phát triển:** hiện có đăng ký, đăng nhập (kèm mã 2FA, Google giả lập), quên mật khẩu, xác thực email, mở app từ link trong email, giữ phiên, đăng xuất, xem sản phẩm (cuộn vô hạn, tìm, lọc, chi tiết, đánh giá), flash sale (đếm ngược, mua ngay), giỏ hàng, mã giảm giá, đặt hàng COD và thẻ (chọn và thêm địa chỉ, cách giao, phí ship, VAT, trang MockPay ngay trong app), đơn hàng (danh sách, lọc theo trạng thái và ngày, chi tiết, thanh toán lại, hủy đơn), trả hàng (chọn sản phẩm, lý do, chụp hoặc chọn ảnh, xem trước tiền hoàn, theo dõi, hủy yêu cầu), tự cập nhật trạng thái đơn và yêu cầu trả hàng qua WebSocket. Test case: các sheet có chữ "Mobile", mỗi tính năng một sheet. Quy tắc: mục 25 của [docs/SPEC.md](docs/SPEC.md).

Chạy backend trước (xem [Cài đặt](#cài-đặt)), rồi:

```bash
cd mobile && npm install && npm start
```

Mở app theo một trong hai cách:

- **Điện thoại thật:** cài **Expo Go**, để điện thoại cùng Wi-Fi với máy tính rồi quét mã QR.
  Riêng iPhone phải đăng nhập cùng một tài khoản Expo (miễn phí) ở cả hai nơi: chạy `npx expo login` trong `mobile/`, rồi trong Expo Go chạm biểu tượng tài khoản ở góc trên bên phải. Android không cần.
- **Máy ảo:** nhấn `i` (iOS Simulator) hoặc `a` (Android Emulator) trong cửa sổ đang chạy.

Khi luyện Appium hoặc Maestro, hoặc cần deep link `shopqa://`, hãy build app riêng thay cho Expo Go:

```bash
cd mobile && npm run android
```

```bash
cd mobile && npm run ios
```

**Mở app từ link trong email:** email có thêm liên kết `Mở trong app ShopQA`. Dùng Expo Go thì đặt trong `.env` ở thư mục gốc `MOBILE_APP_URL=exp://<IP máy tính>:8081/--/` rồi chạy `docker compose up -d backend`; dùng app build riêng thì để mặc định `shopqa://`. Xem email trên điện thoại bằng Mailpit: `http://<IP máy tính>:8025`. Trên iPhone nên dùng Safari: tab ẩn danh của Chrome báo `The application couldn't be opened`.

Yêu cầu: Android cần Android Studio (SDK 37) và một máy ảo; iOS cần macOS với Xcode 26.4 trở lên và một iOS Simulator runtime.

Màn hình có đếm ngược flash sale được vẽ lại mỗi giây nên UiAutomator báo `could not get idle state`. Với Appium, đặt `waitForIdleTimeout` bằng `0` trước khi tìm phần tử trên các màn hình này.

Nếu Expo Go báo `Failed to download remote update`, đóng hẳn Expo Go rồi mở lại (Expo Go phải là bản 58.x).

Muốn thử tự gia hạn phiên mà không phải chờ 15 phút: đặt `ACCESS_TOKEN_TTL_SECONDS=30` trong `.env` ở thư mục gốc rồi chạy `docker compose up -d backend`; xong nhớ trả về `900`.

App tự tìm địa chỉ backend. Nếu báo `Mất kết nối`, tạo `mobile/.env` từ `mobile/.env.example`, điền `EXPO_PUBLIC_API_URL` (ví dụ `http://192.168.1.10:4000`) rồi chạy lại `npm start`. App cho phép HTTP không mã hóa vì chỉ dùng với backend trên máy local.

## Tài khoản mẫu

| Email | Mật khẩu | Vai trò / ghi chú |
|---|---|---|
| admin@shopqa.test | Admin@123 | admin |
| staff@shopqa.test | Staff@123 | staff: xem dashboard, sản phẩm; xử lý đơn |
| customer01@shopqa.test | Customer@123 | Có đủ loại đơn, giỏ có sẵn hàng, có thông báo chưa đọc |
| customer02 … customer05@shopqa.test | Customer@123 | Khách thường, dùng tự do |
| unverified@shopqa.test | Customer@123 | Chưa xác thực email |
| blocked@shopqa.test | Customer@123 | Bị khóa |
| legacy@shopqa.test | Customer@123 | Có dữ liệu cũ bị lỗi (bài tập SQL) |
| user01 … user30@shopqa.test | Customer@123 | Lịch sử mua hàng cho thống kê |

DB chỉ đọc: `qa_readonly` / `Readonly@123`. Chi tiết từng tài khoản và sản phẩm dùng cho test biên: [docs/SPEC.md](docs/SPEC.md) mục 1 và 18.

**Thẻ test MockPay:**

| Số thẻ | Kết quả |
|---|---|
| 4111 1111 1111 1111 | Thành công |
| 4000 0000 0000 0077 | Thành công, webhook trễ 10 giây |
| 4000 0000 0000 0119 | Thành công, webhook gửi 2 lần |
| 4000 0000 0000 0002 | Bị từ chối |
| 4000 0000 0000 9995 | Không đủ số dư |
| 4000 0000 0000 0259 | Thanh toán được, nhưng **hoàn tiền** lần đầu bị từ chối |
| 4000 0000 0000 0308 | Thanh toán được, nhưng webhook **hoàn tiền** không bao giờ về (webhook bị mất) |

Hạn dùng là tháng/năm bất kỳ trong tương lai, CVV gồm 3 chữ số.

## API hỗ trợ kiểm thử

Mọi request bên dưới cần header `X-Test-Key: qa-secret-key`. Header này cũng giúp bỏ qua giới hạn tần suất, nên hãy gửi kèm trong script tự động hóa.

| Việc | Request |
|---|---|
| Đưa toàn bộ dữ liệu về ban đầu | `POST /api/v1/test/reset` |
| Tạo user test | `POST /api/v1/test/users` body `{"email":"qa_01@shopqa.test","password":"Test@1234","fullName":"QA Một","role":"customer","verified":true}` (mọi trường đều tùy chọn; bỏ `email` thì hệ thống tự sinh) |
| Mở khóa đăng nhập | `POST /api/v1/test/users/{email}/unlock` |
| Giả lập webhook thanh toán | `POST /api/v1/test/payments/{paymentId}/simulate` body `{"result":"success"}` hoặc `{"result":"failed","failureReason":"CARD_DECLINED"}`; thêm `"delaySeconds"`, `"duplicate":true`, `"amount"` để luyện webhook trễ, trùng, sai số tiền |
| Tạo nhanh đơn **đã giao** để luyện trả hàng / hoàn tiền | `POST /api/v1/test/orders/delivered` body `{"email":"customer02@shopqa.test","paymentMethod":"CARD","couponCode":"WELCOME10","items":[{"sku":"AC-001","quantity":2},{"sku":"AC-004","quantity":1}],"deliveredDaysAgo":1}` |
| Lùi ngày giao để test biên hạn trả hàng 7 ngày | `POST /api/v1/test/orders/{code}/age` body `{"deliveredDaysAgo":7,"hoursOffset":-1}` (đã quá hạn 1 giờ) |
| Giả lập webhook hoàn tiền (trễ, trùng, sai số tiền, thất bại) | `POST /api/v1/test/refunds/{refundId}/simulate` body `{"result":"success"}` hoặc `{"result":"failed"}`; thêm `"delaySeconds"`, `"duplicate"`, `"amount"` |
| Hủy các đơn quá hạn thanh toán ngay, không chờ 15 phút | `POST /api/v1/test/jobs/expire-orders` body `{"olderThanMinutes":0}` |
| Lấy mã 2FA hiện tại thay cho app Authenticator (`?offset=1` là mã bước kế tiếp) | `GET /api/v1/test/users/{email}/totp` |
| Tạo sẵn user đã bật 2FA (trả secret và mã khôi phục) | `POST /api/v1/test/users` body `{"email":"...","fullName":"...","twoFactor":true}` |
| Dời mốc bắt đầu / kết thúc của flash sale để test biên thời gian | `POST /api/v1/test/flash-sales/{id}/shift` body `{"startsInSeconds":-1,"endsInSeconds":3600}` |
| Xem / bật / tắt lỗi cố ý | `GET` / `PUT /api/v1/test/bugs` |
| Cố ý gây lỗi 500 để kiểm tra định dạng lỗi | `GET /api/v1/test/error` |

Đọc email qua API Mailpit: `GET http://localhost:8025/api/v1/messages`, `GET http://localhost:8025/api/v1/message/{ID}`; xóa hết bằng `DELETE http://localhost:8025/api/v1/messages`.

## Trả hàng và hoàn tiền

Luồng: khách yêu cầu trả (chọn sản phẩm, số lượng, lý do) → staff/admin duyệt → xác nhận đã nhận hàng (chọn nhập lại kho hay không) → hoàn tiền. Đơn thẻ hoàn về thẻ qua MockPay và kết quả về bằng webhook `refund.succeeded` / `refund.failed`; đơn COD hoàn thủ công. Hỗ trợ hoàn một phần, giảm giá được phân bổ theo tỷ lệ, hoàn phí ship khi trả cả đơn vì lỗi từ shop, hoàn lại mã giảm giá khi trả cả đơn, hạn trả 7 ngày kể từ lúc giao. Khách gửi kèm được tối đa 5 ảnh từ app mobile hoặc API `POST /returns/{code}/photos`; ảnh hiện trên website cho khách và trang quản trị, chỉ chủ yêu cầu, staff và admin xem được. Đặc tả: [SPEC mục 20](docs/SPEC.md).

Thử nhanh không cần dựng đơn bằng tay:

1. `POST /api/v1/test/orders/delivered` (bảng trên) để có đơn đã giao cho `customer02@shopqa.test`.
2. Đăng nhập khách → mở chi tiết đơn → "Yêu cầu trả hàng"; đăng nhập `staff@shopqa.test` → `/admin/returns` để duyệt, nhận hàng.
3. Muốn thấy hoàn tiền thất bại, tạo đơn với `"cardLast4":"0259"` rồi đăng nhập admin bấm "Thử lại hoàn tiền".

DB đã chạy từ bản trước chưa có bảng trả hàng: backend tự tạo bảng khi khởi động lại (không mất dữ liệu). Muốn dữ liệu sạch, gọi `POST /api/v1/test/reset`.

## Xác thực nâng cao và test bảo mật

Khách tự bật **xác thực hai bước (TOTP)** ở Tài khoản > Bảo mật (khóa nhập thủ công, 10 mã khôi phục dùng một lần), đăng nhập hai bước, **đăng nhập bằng Google** (MockGoogle chạy sẵn tại `/mock-google`, giống MockPay) và xem hoặc thu hồi các phiên đăng nhập. Refresh token luân phiên, có phát hiện dùng lại. Đặc tả: [SPEC mục 22](docs/SPEC.md).

Không cần cài Authenticator: lấy mã bằng `GET /api/v1/test/users/{email}/totp`, hoặc tạo user có sẵn 2FA bằng `POST /api/v1/test/users` với `"twoFactor": true`. Trang Google giả lập có ô "đã xác minh email" để thử đăng nhập bằng email chưa xác minh.

Luyện "đóng vai kẻ tấn công": script chạy tám đòn (đoán mã, dùng lại mã, refresh song song, OAuth giả state, chiếm tài khoản...) và báo đòn nào lọt qua.

```bash
node scripts/race/auth-attacks.mjs            # khi bug mode tắt: tất cả phải "AN TOÀN"
node scripts/race/auth-attacks.mjs --only brute
```

Bật từng lỗi (B43 đến B50) bằng `PUT /api/v1/test/bugs` để thấy dòng tương ứng chuyển sang "LỌT QUA".

## Phí ship theo vùng, VAT, giao nhiều địa chỉ và tách đơn

Phí ship tính theo tỉnh/thành của địa chỉ (nội thành 30.000, tỉnh khác 40.000, vùng xa 60.000 ₫), giao nhanh +25.000 ₫ (không có ở vùng xa), miễn phí cơ bản khi đơn từ 500.000 ₫ hoặc có mã FREESHIP. Giá đã gồm VAT (Sách 5%, còn lại 10%) và được hiển thị riêng. Ở trang Thanh toán có thể bật "Giao đến nhiều địa chỉ" để tách một giỏ thành 2 đến 5 đơn. Yêu cầu chi tiết: [SPEC mục 23](docs/SPEC.md) (REQ-SHP-01..18).

| API | Ghi chú |
|---|---|
| `GET /shipping/options?city=` | Báo giá công khai theo tỉnh/thành |
| `POST /checkout/preview`, `POST /checkout/split/preview` | Xem trước tiền, không ghi dữ liệu |
| `POST /checkout/split` | Đặt hàng tách đơn, trả `groupCode` |
| `GET /checkout/groups/{code}` | Xem nhóm đơn |
| `POST /orders` | Thêm `deliveryMethod` (`STANDARD`/`EXPRESS`) |

Luyện test tổ hợp (pairwise) và làm tròn tiền: script sinh bộ tổ hợp vùng × cách giao × thanh toán × mã giảm giá × ngưỡng, so với công thức tính tay và kiểm tra tổng các đơn khớp từng đồng.

```bash
node scripts/race/pairwise-shipping.mjs             # khi bug mode tắt: mọi tổ hợp phải "ĐÚNG"
node scripts/race/pairwise-shipping.mjs --all       # chạy toàn bộ tổ hợp thay vì pairwise
```

Bật từng lỗi (B51 đến B56) bằng `PUT /api/v1/test/bugs` để thấy dòng tương ứng báo lệch.

## API v2: contract test, tương thích ngược, phân trang cursor

Sản phẩm và đơn hàng có bản v2 chạy song song v1 trên cùng dữ liệu. v2 bọc phản hồi trong `data`, tiền dạng `{amount, currency}`, lỗi theo RFC 9457, từ chối tham số lạ và phân trang bằng `cursor`. v1 giữ nguyên, chỉ thêm header `API-Version`, `Deprecation`, `Sunset`, `Link`. Website vẫn dùng v1. Yêu cầu chi tiết: [SPEC mục 24](docs/SPEC.md) (REQ-APV-01..18). Test case: `TC-APV-…` trong sheet "3. Đơn hàng & Thanh toán".

| Muốn luyện | Bắt đầu từ |
|---|---|
| Contract test | Schema trong `http://localhost:4000/api-docs-v2.json`: cấm trường lạ, liệt kê đủ trường bắt buộc |
| Tương thích ngược | [docs/contracts/v1-baseline.json](docs/contracts/v1-baseline.json): bản chụp hợp đồng v1 (JSON Schema). Không sửa file này để test đạt |
| Phân trang cursor | `GET /api/v2/products?sort=price&limit=3`, gửi lại `nextCursor` tới khi `hasMore` là `false` |

Nên làm case nào trước: [docs/API_V2_PRACTICE.md](docs/API_V2_PRACTICE.md).

Script tham khảo kiểm tra cả ba phần (nên tự viết test của mình trước khi đọc):

```bash
node scripts/race/contract-check.mjs                 # khi bug mode tắt: tất cả phải "ĐÚNG"
node scripts/race/contract-check.mjs --only cursor   # contract | compat | cursor | errors
```

Bật từng lỗi (B57 đến B64) bằng `PUT /api/v1/test/bugs` để xem test của bạn có phát hiện không.

## Flash sale và race condition

Admin tạo chương trình ở `/admin/flash-sales` (một sản phẩm, giá flash, số suất, giới hạn mỗi khách, khung giờ tối đa 7 ngày). Khách xem `/flash-sales`, thấy đếm ngược và tiến độ "Đã bán x/y". Trong khung giờ, sản phẩm chỉ bán **giá flash** và chỉ trong số suất còn lại; hết suất thì đơn mới nhận lỗi 409 `FLASH_QUOTA_EXCEEDED`. Đặc tả: [SPEC mục 21](docs/SPEC.md).

Luyện test song song (hai khách cùng mua suất cuối, kiểm tra bán vượt):

```bash
node scripts/race/flash-sale-race.mjs --users 12 --quota 5
```

Script tự tạo người dùng, tạo flash sale, bắn đồng thời các đơn hàng và in kết quả (số đơn thành công, `sold`, tồn kho). Khi chạy đúng thì đúng 5 đơn 201 và 7 đơn 409. Bật `B39` để thấy bán vượt suất; bật `B12` để thấy bán vượt tồn kho khi đặt hàng thường. Mỗi lần chạy nên gọi `POST /api/v1/test/reset` trước.

## Chế độ lỗi cố ý

Mặc định **tắt**: app chạy đúng [SPEC](docs/SPEC.md), mọi test case phải Đạt. Khi bật, khoảng 64 lỗi xuất hiện ở giao diện, API, dữ liệu, bảo mật và hiệu năng, và chân trang hiện "Chế độ lỗi: BẬT".

```bash
curl -X PUT http://localhost:4000/api/v1/test/bugs -H "X-Test-Key: qa-secret-key" -H "Content-Type: application/json" -d '{"mode":"on"}'
```

Tắt bằng `{"mode":"off"}`; bật vài lỗi bằng `{"enable":["B07","B12"]}`. Có thể bật sẵn khi khởi động bằng `BUG_MODE=on` trong `.env`. Sau khi bật/tắt, tải lại trang web.

Cách luyện: chạy bộ test case khi lỗi tắt (mọi case Đạt) → bật lỗi → chạy lại và viết bug report → cuối cùng mới đối chiếu [docs/BUGS_ANSWER_KEY.md](docs/BUGS_ANSWER_KEY.md).

## Tài liệu và bài tập

| Thư mục / file | Nội dung |
|---|---|
| [docs/SPEC.md](docs/SPEC.md) | Đặc tả nghiệp vụ đầy đủ với mã requirement `REQ-…`: nguồn của mọi kết quả mong đợi |
| [testcases/ShopQA_TestCases.xlsx](testcases/ShopQA_TestCases.xlsx) | Bộ test case theo 32 cột chuẩn của team, kèm RTM, lộ trình học, bài tập Lead |
| [postman/](postman/) | Collection, environment, dữ liệu CSV cho data-driven test |
| [docs/PRACTICE_GUIDE.md](docs/PRACTICE_GUIDE.md) | Lộ trình luyện test theo từng tính năng: nên làm case nào, case nào đáng thử |
| [docs/ADVANCED_ANSWERS.md](docs/ADVANCED_ANSWERS.md) | Lời giải 24 case đề mở ở sheet "18. Thử thách nâng cao" (đừng mở sớm) |
| [docs/API_V2_PRACTICE.md](docs/API_V2_PRACTICE.md) | Lộ trình luyện test API v2 |
| [docs/WEBSOCKET_PRACTICE.md](docs/WEBSOCKET_PRACTICE.md) | Lộ trình luyện test WebSocket, công cụ và client mẫu |
| [docs/POSTMAN_GUIDE.md](docs/POSTMAN_GUIDE.md) | Hướng dẫn và bài tập Postman / newman |
| [docs/sql/](docs/sql/) | Bài tập SQL từ dễ tới khó, đáp án, script kiểm tra sức khỏe dữ liệu |
| [docs/BUGS_ANSWER_KEY.md](docs/BUGS_ANSWER_KEY.md) | Đáp án 64 lỗi cố ý (đừng mở sớm) |

Sửa test case: chỉnh `testcases/data/*.json` rồi sinh lại file Excel:

```bash
cd testcases/tools && npm install && npm run build
```

## Gợi ý dựng khung automation

Dự án cố ý **không** kèm khung automation để bạn tự dựng. Một vài điểm có sẵn để hỗ trợ:

- Phần tử chính trên giao diện đều có `data-testid` ổn định. Riêng trang Playground cố ý có phần tử không có để luyện locator khó.
- Trước mỗi lượt chạy, gọi `POST /api/v1/test/reset`. Muốn chạy song song thì tạo user riêng cho từng test bằng `POST /api/v1/test/users` thay vì dùng chung tài khoản mẫu.
- Đăng nhập nhanh qua API (`POST /api/v1/auth/login`) rồi đặt `localStorage["shopqa.auth"]` thay vì đi qua form ở mọi test.
- Mọi response có header `X-Request-Id`: nên ghi vào báo cáo khi test Không đạt.
- Thời gian lưu UTC, hiển thị giờ Việt Nam; tiền là số nguyên VND.

## Cấu trúc thư mục

```
backend/            API Node.js (src/routes, src/services, src/db/schema.sql, src/db/seed.js, src/openapi.yaml)
frontend/           React (src/pages, src/components, public/playground)
mobile/             App iOS/Android, React Native + Expo (src/app là các màn hình)
postman/            Collection và environment
docs/               SPEC, đáp án lỗi, Postman, SQL
testcases/          File Excel test case, dữ liệu JSON và công cụ sinh file
scripts/local-db/   PostgreSQL chạy không cần Docker
docker-compose.yml  db, mailpit, adminer, backend, frontend
```
