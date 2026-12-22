# ShopQA

Website bán hàng dùng để **luyện kiểm thử** (thủ công, API, automation, SQL). Viết tài liệu, comment, thông báo lỗi và commit message bằng tiếng Việt.

Cách cài đặt, tài khoản mẫu, thẻ test và danh sách API hỗ trợ kiểm thử: xem [README.md](README.md).

## Quan trọng: lỗi cố ý

- Code có lỗi được cài **có chủ đích**, bọc trong `bug('Bxx')` (khai báo ở `backend/src/bugs.js`). **Không sửa, không xóa, không "dọn dẹp"** các nhánh này trừ khi được yêu cầu rõ.
- Khi bug mode tắt (mặc định), app phải chạy đúng `docs/SPEC.md` và mọi test case phải Đạt.
- Lỗi nằm ở giao diện phải có trong `UI_BUGS`; frontend đọc danh sách qua `GET /api/v1/config`.
- `docs/BUGS_ANSWER_KEY.md` là đáp án cho người học: không trích nội dung của nó vào README, SPEC, giao diện hay câu trả lời nếu người dùng chưa hỏi.

## Chạy

```bash
docker compose up --build
```

Không dùng Docker: `scripts/local-db` (PostgreSQL nhúng), rồi `npm run dev` trong `backend/` và `frontend/`.

App mobile chạy ngoài Docker: `cd mobile && npm start`.

- Web `:3000`, API `:4000/api/v1`, Swagger `:4000/api-docs`, Mailpit `:8025`, Adminer `:8080`.
- Docker build sẵn image, không mount mã nguồn: sửa code xong phải `docker compose up --build`.
- API test cần header `X-Test-Key: qa-secret-key`. Đưa dữ liệu về ban đầu: `POST /api/v1/test/reset`.

## Cấu trúc

- `backend/src/`: Express (ESM, Node 22). `routes/` (admin ở `routes/admin/`), `services/`, `db/`, `mockpay/`, `mockgoogle/`.
- `frontend/src/`: React 18 + Vite. `pages/`, `components/`, `context/`, `api.js`.
- `mobile/`: React Native + Expo SDK 58, JavaScript. Màn hình ở `src/app/` (Expo Router), gọi API qua `src/api.js` (`apiV2` cho sản phẩm và đơn hàng, `apiV1` cho phần còn lại). Cài gói bằng `npx expo install`; không commit `ios/`, `android/` (cấu hình native nằm trong `app.json`).
- `testcases/data/*.json`: nguồn của bộ test case. `postman/`: collection và dữ liệu. `scripts/race/`: script test song song và tấn công xác thực.

## Quy ước code

- Route dùng `asyncRouter()` và ném lỗi bằng `E.*` trong `utils/errors.js`.
- Cấu hình và hằng số nghiệp vụ lấy từ `config.js` (`config.business`).
- Tiền là số nguyên VND. Thời gian lưu UTC, hiển thị giờ Việt Nam.
- Phần tử chính trên giao diện có `data-testid` (web) hoặc `testID` (mobile) ổn định: không đổi tên tùy tiện. Trang Playground cố ý có phần tử không có.

## Database

- `db/schema.sql` chỉ chạy khi DB trống hoặc khi reset.
- `schema-returns.sql`, `schema-flash.sql`, `schema-auth.sql` chạy lại mỗi lần backend khởi động, nên phải chạy lặp lại được (`IF NOT EXISTS`…).
- Đổi bảng thì cập nhật cả `db/seed.js`.

## Khi đổi nghiệp vụ hoặc API

Cập nhật các nơi liên quan:

1. `docs/SPEC.md` (mã `REQ-<MODULE>-NN`, là nguồn của kết quả mong đợi)
2. `backend/src/openapi.yaml` (v1), `backend/src/openapi-v2.yaml` (v2). v1 của sản phẩm và đơn hàng phải tương thích ngược: không sửa `docs/contracts/v1-baseline.json` để test đạt
3. `testcases/data/*.json`, rồi sinh lại Excel (không sửa tay file `.xlsx`):
   ```bash
   cd testcases/tools && npm install && npm run build
   ```
4. `postman/`, `README.md`

## Kiểm tra

Project không có unit test hay lint, và cố ý không kèm khung automation (người học tự dựng): đừng thêm nếu không được yêu cầu.

Kiểm tra thay đổi bằng cách chạy app và gọi API hoặc thao tác trên giao diện. Với flash sale và xác thực:

```bash
node scripts/race/flash-sale-race.mjs --users 12 --quota 5
```

```bash
node scripts/race/auth-attacks.mjs
```

Với API v1/v2 của sản phẩm và đơn hàng:

```bash
node scripts/race/contract-check.mjs
```
