# Lời giải: Thử thách nâng cao (TC-ADV)

> **Chỉ mở sau khi đã tự làm.** Đề nằm ở sheet "18. Thử thách nâng cao" trong [ShopQA_TestCases.xlsx](../testcases/ShopQA_TestCases.xlsx).
>
> Đây là một cách làm, không phải cách duy nhất. Bài của bạn đạt khi có bằng chứng cho từng kết quả mong đợi. Số liệu dưới đây đo ngày 23/12/2026 trên một máy Mac chạy Docker, chế độ lỗi tắt; máy bạn sẽ ra số khác.

## Bảng tra nhanh

| Chủ đề | Senior | Lead | Loại case | Nhóm QA phụ trách |
|---|---|---|---|---|
| Tranh lượt cuối của mã giảm giá | ADV-001 | ADV-013 | Đồng thời (race condition) | QA chung |
| Web mất mạng giữa chừng | ADV-002 | ADV-014 | Khả năng phục hồi | QA chung |
| WebSocket đứt, nhiều kết nối | ADV-003 | ADV-015 | Realtime | QA chung |
| Nhiều tab, chung phiên | ADV-004 | ADV-016 | Nhiều tab & phiên (Lead: bảo mật) | QA chung; Lead thêm QA bảo mật |
| Tự viết SQL đối soát | ADV-005 | ADV-017 | Toàn vẹn dữ liệu (SQL) | QA chung |
| Dữ liệu sau nâng cấp | ADV-006 | ADV-018 | Migration | QA phối hợp dev |
| So ảnh giao diện | ADV-007 | ADV-019 | Giao diện (Lead: tương thích) | QA Automation |
| Chạy test song song | ADV-008 | ADV-020 | Automation | QA Automation |
| Test chập chờn | ADV-009 | ADV-021 | Automation | QA Automation |
| Tải tăng vọt, tải kéo dài | ADV-010 | ADV-022 | Hiệu năng | QA hiệu năng |
| CSV injection, dữ liệu ra nhiều nơi | ADV-011 | ADV-023 | Bảo mật | QA bảo mật (mức cơ bản) |
| Deadlock | ADV-012 | ADV-024 | Đồng thời (deadlock) | QA chung |

QA chịu trách nhiệm **tạo tình huống, thu bằng chứng, đánh giá rủi ro, báo lỗi**. Sửa code, tối ưu truy vấn, cấu hình DB là việc của dev/DBA.

## Khung script dùng chung

Node 18 trở lên, không cần cài gói. Mỗi lần chạy tự tạo khách và sản phẩm riêng nên không cần reset.

```js
const BASE = 'http://localhost:4000/api/v1';
export const call = async (method, path, body, token) => {
  const r = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Test-Key': 'qa-secret-key', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  return { status: r.status, data: await r.json().catch(() => null) };
};
export const buyer = async () => {
  const email = `adv.${Date.now()}.${Math.random().toString(36).slice(2, 8)}@shopqa.test`;
  const { accessToken: token } = (await call('POST', '/test/users', { email, fullName: 'Khách Nâng Cao' })).data;
  await call('POST', '/addresses', { receiverName: 'Người Nhận', phone: '0912345678', street: '12 Lê Lợi', ward: 'Phường 1', district: 'Quận 1', city: 'TP. Hồ Chí Minh' }, token);
  const addressId = (await call('GET', '/addresses', null, token)).data.items[0].id;
  return { email, token, addressId };
};
export const order = (b, paymentMethod = 'COD') => call('POST', '/orders', { addressId: b.addressId, paymentMethod }, b.token);
```

Bắn đồng thời: chuẩn bị xong **toàn bộ** khách và giỏ hàng rồi mới gọi `await Promise.all(buyers.map((b) => order(b)))`. Lưu thời điểm bắt đầu và kết thúc của từng yêu cầu để chứng minh chúng chồng lên nhau.

---

## Phần Senior

### TC-ADV-001 · Tranh lượt cuối của mã giảm giá

- **Cách làm:** admin tạo mã `usageLimit: 1, perUserLimit: 1`; 10 khách cùng cho sản phẩm vào giỏ và áp mã. Lượt chỉ bị trừ khi **đặt hàng** (REQ-CPN-05) nên cả 10 giỏ đều hợp lệ. Sau đó cùng đặt.
- **Đối soát:**

```sql
SELECT c.usage_limit, c.used_count,
       (SELECT count(*) FROM coupon_usages u WHERE u.coupon_id = c.id) AS so_ban_ghi,
       (SELECT count(*) FROM orders o WHERE o.coupon_code = c.code)    AS so_don
FROM coupons c WHERE c.code = 'MA_CUA_BAN';
```

- **Đã đo:** 5 lượt, lượt nào cũng 1 đơn `201` và 9 yêu cầu `422 COUPON_USAGE_LIMIT`; ba con số đều bằng 1.
- **Bẫy:** dùng một khách bắn 10 yêu cầu thì chỉ kiểm được giỏ hàng, không kiểm được mã. Tồn kho ít hơn số khách thì không biết bị từ chối vì mã hay vì hết hàng.

### TC-ADV-002 · Mất mạng trước khi đặt hàng

- **Cách làm:** DevTools → Network → Offline, hoặc `context.setOffline(true)` của Playwright, rồi bấm "Đặt hàng".
- **Đã đo:** 0 đơn, giỏ còn nguyên. Bật mạng, tải lại trang, đặt được đúng 1 đơn.
- **Điều đáng báo:** khi mất mạng, trang **không hiện thông báo nào** và nút "Đặt hàng" **bị khóa luôn** dù mạng đã có lại; khách phải tự tải lại trang. Console có lỗi `Cannot read properties of undefined (reading '0')`. SPEC chỉ quy định khóa nút khi đang gửi (REQ-ORD-08), chưa nói cách xử lý khi mất mạng ở web; app mobile thì có (REQ-MOB-34). Viết bug report, dẫn REQ-MOB-34 làm căn cứ so sánh.
- **Bẫy:** chỉ kiểm dữ liệu rồi kết luận Đạt. Dữ liệu an toàn nhưng khách vẫn bị kẹt.

### TC-ADV-003 · WebSocket đứt rồi nối lại

- **Cách làm:** Playwright `page.routeWebSocket()` để đóng và chặn riêng WebSocket. Bật Offline cũng được nhưng sẽ chặn luôn mọi API nên khó tách nguyên nhân.
- **Đã đo:** web nối lại sau khoảng 1,5–3 giây. Chuông trước khi đứt: 1; trong lúc đứt máy chủ tạo thêm 1; sau khi nối lại chuông **vẫn 1** trong khi API là 2. Tin tiếp theo tới: chuông 2, API 3. Tải lại trang: cả hai bằng 3.
- **Điều đáng báo:** thông báo phát sinh lúc mất kết nối không hiện cho tới khi tải lại trang, và chuông tiếp tục thiếu 1. SPEC chưa quy định; hỏi PO: "Khi nối lại, web có phải tải lại danh sách thông báo không?"
- **Bẫy:** tải lại trang quá sớm làm mất bằng chứng.

### TC-ADV-004 · Hai tab cùng thanh toán

- **Đã đo:** một tab `201`, tab kia `422 CART_EMPTY`, đúng 1 đơn. Hai tab có `Idempotency-Key` khác nhau, nên thứ chặn đơn trùng ở đây là giỏ đã trống, không phải key.
- **Phần hai:** tab A đang hiện 1 sản phẩm, tab B tăng giỏ lên 4, đặt từ tab A thì đơn có **4 sản phẩm, 430.000 ₫**. Đúng quy tắc "đơn lấy theo giỏ trên máy chủ", nhưng khách trả khác số tiền vừa nhìn thấy.
- **Câu hỏi cho PO:** có cần gửi kèm tổng tiền khách đã thấy để máy chủ từ chối khi lệch không?

### TC-ADV-005 · Tồn kho tại một thời điểm

```sql
-- 1. Tồn kho của sản phẩm :pid tại thời điểm :t
SELECT COALESCE(SUM(change), 0) AS ton_kho
FROM inventory_movements WHERE product_id = :pid AND created_at <= :t;

-- 2. Đơn đã hủy mà kho chưa về đủ (mong đợi 0 dòng)
SELECT o.code, m.product_id, SUM(m.change) AS lech
FROM orders o JOIN inventory_movements m ON m.ref_order_id = o.id
WHERE o.status = 'CANCELLED'
GROUP BY o.code, m.product_id HAVING SUM(m.change) <> 0;
```

- **Đã đo:** 4 mốc (ban đầu, sau khi đặt 2, sau khi hủy, sau khi admin giảm 3): API 97, 95, 97, 94; SQL ra đúng như vậy. Câu 2 trả 0 dòng.
- **Bước 4:** đơn hủy có dòng `ORDER -2` nhưng thiếu `CANCEL +2` sẽ hiện `lech = -2`. Thử bằng `BEGIN … ROLLBACK` với user `shopqa`, hoặc bằng một CTE `VALUES`, để không ghi dữ liệu sai.
- **Bẫy:** lấy giờ từ máy mình thay vì `SELECT now()` của DB: lệch đồng hồ vài giây là sai. Câu 2 không thấy đơn thiếu **cả hai** dòng lịch sử; muốn bắt trường hợp đó phải đi từ `order_items`.

### TC-ADV-006 · Khởi động lại để chạy lại script nâng cấp

```sql
SELECT md5(string_agg(concat_ws('|', code, status, subtotal, discount, shipping_fee, total), ',' ORDER BY id)) FROM orders;
SELECT md5(string_agg(concat_ws('|', id, amount, status), ',' ORDER BY id)) FROM payments;
SELECT md5(string_agg(concat_ws('|', id, stock), ',' ORDER BY id)) FROM products;
SELECT count(*), md5(string_agg(table_name || column_name || data_type, ',' ORDER BY table_name, column_name))
FROM information_schema.columns WHERE table_schema = 'public';
```

- **Vì sao không chỉ đếm dòng:** đổi `total` của 1 đơn không làm thay đổi số dòng.
- **Bẫy chính:** backend có job hủy đơn quá hạn chạy mỗi 30 giây (REQ-ORD-12). Đơn CARD Chờ thanh toán quá 15 phút sẽ tự hủy và trả kho, làm mã băm của `orders`, `products` đổi. Đó không phải lỗi nâng cấp; tra `cancel_reason = 'Quá hạn thanh toán'` để chứng minh.

### TC-ADV-007 · So ảnh giao diện

- **Ổn định ảnh:** cố định kích thước, ngôn ngữ, múi giờ; chờ mạng yên và `document.fonts.ready`; tắt hiệu ứng (`animations: 'disabled'`, `reducedMotion: 'reduce'`). Che đồng hồ đếm ngược flash sale, ngày giờ.
- **Đã đo:** 5 trang × 2 độ rộng, cùng bản build: 0 điểm ảnh khác. Tăng lề nút lên 22 px: khác từ 1.026 tới 8.527 điểm ảnh, riêng trang chi tiết ở 375 px đổi cả chiều cao trang (1.839 → 1.854).
- **Bẫy:** thay đổi thử nghiệm không ăn (chọn sai selector) rồi kết luận "test không bắt được". Luôn nhìn ảnh để chắc thay đổi đã xuất hiện. Ngưỡng theo phần trăm cả trang làm lọt lỗi nhỏ trên trang dài.

### TC-ADV-008 · Chạy song song

- **Cách làm:** mỗi test tự tạo khách bằng `/test/users` và sản phẩm riêng bằng `POST /admin/products` (SKU duy nhất), kiểm tồn kho trên sản phẩm của chính nó.
- **Đã đo:** 8 test × 4 luồng × 3 lượt = 96 lần chạy, trượt 0.
- **Bẫy:** kiểm "tổng số đơn trong hệ thống tăng 1" hoặc dùng chung `customer01`: chạy một mình thì đạt, chạy song song thì trượt.

### TC-ADV-009 · Điều tra test chập chờn

- **Nguyên nhân:** sản phẩm, có chủ ý: API trả 503 ngẫu nhiên khoảng 30%. Đo 1.000 lần: 302 lần 503.
- **Viết lại:** dùng `page.route('**/playground/flaky', …)` trả cố định 200 cho test 1 và 503 cho test 2; kiểm dòng `✔` và dòng `✘ 503` trong `flaky-results`.
- **Phần mất đi:** không còn kiểm API thật. Bù bằng một kiểm tra riêng ở tầng API đo **tỉ lệ** lỗi trên nhiều lần gọi, không phải một lần đạt/trượt.
- **Lưu ý:** 20 lần bấm mà không trượt lần nào chỉ có xác suất khoảng 0,08%. Nếu gặp, kiểm lại xem test có thật sự gọi API không.

### TC-ADV-010 · Tải tăng vọt

| Giai đoạn (người dùng nghỉ khoảng 0,5 giây) | Yêu cầu/giây | P50 | P95 | P99 | Lỗi |
|---|---|---|---|---|---|
| 20 người dùng | 41 | 7 ms | 10 ms | 11 ms | 0 |
| 200 người dùng | 407 | 2 ms | 63 ms | 147 ms | 0 |
| Về 20 | 41 | 7 ms | 21 ms | 28 ms | 0 |

- Bỏ thời gian nghỉ: 200 luồng cho P95 159 ms, chậm nhất 1,3 giây, khoảng 1.480 yêu cầu/giây, bằng với lúc 20 luồng. Tức là máy chủ đã chạm trần thông lượng, phần còn lại là xếp hàng.
- **Giới hạn tần suất:** bắn 700 yêu cầu không có `X-Test-Key` thì khoảng 600 yêu cầu `200`, phần còn lại `429` kèm `Retry-After`. Quên header này thì bài tải chỉ đang đo bộ giới hạn.
- **Bẫy:** 200 luồng không nghỉ không phải là 200 khách. Mỗi giai đoạn ở trên chỉ dài 8 giây, đủ để thấy hình dạng; báo cáo thật nên giữ mỗi giai đoạn 1–2 phút.

### TC-ADV-011 · CSV injection qua email

- **Cột khách kiểm soát:** chỉ `customer_email`. Các cột khác do hệ thống sinh.
- **Đã đo:** `=…` và `@…` bị trả 400; `+…`, `-…` (và `'…`) đăng ký được. File ghi nguyên văn, ví dụ `-1+1.abc@shopqa.test`, không có ký tự chặn công thức.
- **Đánh giá:** email không cho phép `(`, `)`, `!`, `|`, dấu phẩy hay dấu nháy kép, lại luôn có `@tên-miền`, nên rất khó dựng công thức có hại. Mức đề xuất: **Thấp**, dạng phòng ngừa. Nâng mức nếu sau này file xuất thêm cột tự do như ghi chú hay tên người nhận.
- **Chưa kiểm ở đây:** cách Excel hoặc Google Sheets hiển thị ô này. Bạn cần tự mở và ghi phiên bản phần mềm.
- **Bẫy:** thấy `+` lọt vào là báo Severity Cao mà không chứng minh được hậu quả.

### TC-ADV-012 · Thứ tự khóa khi đặt hàng

- **Giải thích:** khách 1 giữ A chờ B, khách 2 giữ B chờ A. PostgreSQL phát hiện sau khoảng 1 giây (`deadlock_timeout`) và hủy một bên.
- **Chỉ số:** `SELECT deadlocks FROM pg_stat_database WHERE datname = 'shopqa';` Đọc sau khi chạy xong 1–2 giây vì số liệu cập nhật trễ.
- **Đã đo:** 20 khách × 5 vòng: 100 đơn `201`, deadlock tăng 0. Lâu nhất 2,5 giây, do xếp hàng chờ khóa.
- **Bẫy:** chỉ nhìn mã HTTP. Yêu cầu chậm khoảng 1 giây hoặc hơn là dấu hiệu nên xem lại chỉ số DB.

---

## Phần Lead

### TC-ADV-013 · Đợt khuyến mãi trộn nhiều thao tác

- **Kịch bản đã chạy:** 20 khách; khách số chẵn đặt được thì hủy rồi áp mã đặt lại; admin đổi giới hạn 4 → 6 → 3 → 5 trong lúc đó. Lặp 3 lượt.
- **Truy vấn bất biến** (mỗi cột phải thỏa điều kiện ghi bên cạnh):

```sql
SELECT c.used_count,                                                                      -- ba số đầu bằng nhau
  (SELECT count(*) FROM coupon_usages u WHERE u.coupon_id = c.id) AS ban_ghi,
  (SELECT count(*) FROM orders o WHERE o.coupon_code = c.code AND o.status <> 'CANCELLED') AS don_con_hieu_luc,
  (SELECT count(*) FROM orders o WHERE o.coupon_code = c.code AND o.discount = 0) AS don_mat_giam_gia,   -- 0
  (SELECT COALESCE(max(n), 0) FROM (SELECT count(*) n FROM coupon_usages u WHERE u.coupon_id = c.id GROUP BY user_id) x) AS max_moi_khach  -- <= 2
FROM coupons c WHERE c.code = 'MA_CUA_BAN';
```

- **Đã đo:** cả 3 lượt: 5 = 5 = 5, tồn 95 = tổng lịch sử kho, không có 500.
- **Vì sao kết thúc ở 5:** admin hạ giới hạn xuống dưới số đã dùng thì `used_count > usage_limit` là hợp lệ về thời gian, nhưng làm bất biến "không vượt giới hạn" báo sai. SPEC chưa quy định có được hạ như vậy không: ghi thành câu hỏi cho PO.
- **Chưa phủ:** mã dùng trong đơn tách nhiều địa chỉ (REQ-SHP-12), hoàn mã khi trả hàng (REQ-RET-15).

### TC-ADV-014 · Mất phản hồi trong luồng trả bằng thẻ

| Điểm đứt | Dữ liệu sau khi đứt | Khách thấy gì | Rủi ro |
|---|---|---|---|
| Trước khi `POST /orders` tới máy chủ | Chưa có gì | Kẹt ở trang Thanh toán (xem ADV-002) | Trung bình |
| Mất phản hồi `POST /orders` | 1 đơn, giỏ trống | Vẫn ở trang Thanh toán, không có thông báo | Cao: khách tưởng chưa đặt |
| Mất phản hồi `POST /orders/{code}/pay` | 1 đơn Chờ thanh toán, 1 giao dịch PENDING | Giỏ trống, không được dẫn tới đơn | Cao: đơn tự hủy sau 15 phút |
| Mất webhook | Đơn Chờ thanh toán dù đã trả | Tùy REQ-PAY | Cao: liên quan tiền |

- **Cách tạo:** Playwright `route.fetch()` để máy chủ xử lý thật, rồi `route.abort('connectionreset')`.
- **Đã đo:** cả hai điểm giữa đều đúng 1 đơn. Gửi lại cùng key trả lại đơn cũ kèm `Idempotent-Replayed: true`. Mở chi tiết đơn, bấm thanh toán, giả lập webhook thành công: đơn Đã xác nhận, 1 giao dịch `SUCCEEDED`.
- **Điều đáng chú ý:** web tự tạo key mới sau mỗi lần lỗi, nên key không cứu được trường hợp khách bấm lại; thứ chặn đơn trùng là giỏ đã trống.

### TC-ADV-015 · Nhiều kết nối WebSocket

| Sự kiện | SPEC | Kết quả đo |
|---|---|---|
| Đơn đổi trạng thái | REQ-NTF-03, 04 | Cả 3 kết nối nhận đủ `order.updated` SHIPPING, DELIVERED, mỗi tin 1 lần, đúng thứ tự; khách B chỉ có tin `welcome` |
| Tài khoản bị khóa | REQ-NTF-07 | Cả 3 kết nối đóng ngay với mã 4403 |
| Đăng xuất | Chưa quy định | Kết nối mở sẵn (ngoài trình duyệt) **vẫn nhận tin** sau khi đăng xuất |
| Token hết hạn | Chưa quy định | Kết nối mở sẵn **vẫn nhận tin**; mở kết nối mới bằng token đó thì bị đóng 4401 |
| Máy chủ khởi động lại | Chưa quy định | Tự đo; đối chiếu với ADV-003 |

- **Câu hỏi cho PO:** đăng xuất có phải cắt các kết nối đang mở của phiên đó không?

### TC-ADV-016 · Hai tab, một phiên

- **Làm token hết hiệu lực:** đặt `ACCESS_TOKEN_TTL_SECONDS=30` trong `.env` rồi khởi động lại, hoặc sửa `accessToken` trong `localStorage['shopqa.auth']` rồi tải lại **cả hai** tab (web giữ token trong bộ nhớ, sửa mà không tải lại thì không có tác dụng).
- **Đã đo, cùng hết hạn:** một tab refresh 200, tab kia gửi lại refresh token cũ và nhận 401. Hệ thống hiểu là token bị đánh cắp nên thu hồi tất cả: `SELECT count(*) FROM refresh_tokens WHERE revoked_at IS NULL AND user_id = …` ra 0. **Khách bị đăng xuất dù không làm gì sai.**
- **Đã đo, đăng xuất ở tab A:** refresh token cũ trả 401, `localStorage` trống. Tab B vẫn hiện tên khách và **vẫn thêm được hàng vào giỏ (200)**, vì access token còn sống tới 15 phút.
- **Phân loại:** thu hồi toàn bộ là đúng REQ-AUTH-17. Phần khách bị văng ra và tab B còn dùng được là chỗ SPEC chưa nói.
- **Phương án cho PO:** (a) các tab chia sẻ kết quả refresh qua sự kiện `storage`; (b) cho phép dùng lại refresh token cũ trong vài giây, đổi lại giảm khả năng phát hiện trộm; (c) giữ nguyên và chấp nhận.

### TC-ADV-017 · Đối soát thu, hoàn, còn giữ

- **Bẫy chính:** tiền hoàn nằm ở **hai chỗ**. Trả hàng: bảng `refunds`. Hủy đơn đã trả bằng thẻ: chỉ đổi `payments.status = 'REFUNDED'`, không có dòng `refunds`, `refunded_amount` vẫn 0. Chỉ cộng `refunds` thì mọi đơn hủy kiểu này đều bị báo sai. Bẫy thứ hai: JOIN thẳng `payments` với `refunds` làm nhân dòng.

```sql
WITH thu AS (
  SELECT order_id, SUM(amount) AS da_thu, SUM(amount) FILTER (WHERE status = 'REFUNDED') AS hoan_khi_huy
  FROM payments WHERE status IN ('SUCCEEDED', 'REFUNDED', 'PARTIALLY_REFUNDED') GROUP BY order_id
), hoan AS (
  SELECT r.order_id, SUM(f.amount) AS hoan_tra_hang
  FROM refunds f JOIN returns r ON r.id = f.return_id WHERE f.status = 'SUCCEEDED' GROUP BY r.order_id
), so AS (
  SELECT o.code, o.payment_method, o.status, o.total, o.refunded_amount,
         CASE WHEN o.payment_method = 'CARD' THEN COALESCE(t.da_thu, 0)
              WHEN o.status = 'DELIVERED' THEN o.total ELSE 0 END AS da_thu,
         CASE WHEN o.status = 'CANCELLED' THEN COALESCE(t.hoan_khi_huy, 0) ELSE COALESCE(h.hoan_tra_hang, 0) END AS da_hoan
  FROM orders o LEFT JOIN thu t ON t.order_id = o.id LEFT JOIN hoan h ON h.order_id = o.id
)
SELECT code, status, total, da_thu, da_hoan, da_thu - da_hoan AS con_giu,
  CASE WHEN da_hoan > da_thu THEN 'HOAN_VUOT_THU'
       WHEN payment_method = 'CARD' AND status IN ('CONFIRMED', 'SHIPPING', 'DELIVERED') AND da_thu <> total THEN 'THU_KHAC_TONG_DON'
       WHEN status = 'PENDING_PAYMENT' AND da_thu <> 0 THEN 'CHUA_XAC_NHAN_MA_DA_THU'
       WHEN status = 'CANCELLED' AND da_thu <> da_hoan THEN 'HUY_CHUA_HOAN_DU'
       WHEN status <> 'CANCELLED' AND refunded_amount <> da_hoan THEN 'SO_HOAN_LECH' END AS sai_lech
FROM so;
```

- **Đã đo** (sản phẩm 100.000 ₫, trả với lý do giao sai hàng):

| Đơn | Đã thu | Đã hoàn | Còn giữ |
|---|---|---|---|
| Thẻ, mua 2 trả 2 | 230.000 | 230.000 | 0 |
| Thẻ, mua 2 trả 1 | 230.000 | 100.000 | 130.000 |
| Thẻ đuôi 0259, trả 1, hoàn bị từ chối | 230.000 | 0 | 230.000 |
| Thẻ, đã trả rồi hủy | 130.000 | 130.000 | 0 |
| COD chưa giao | 0 | 0 | 0 |

- Trên toàn bộ dữ liệu chỉ `LEG0002` bị gắn `THU_KHAC_TONG_DON` (thu 84.000, đơn 89.000).
- **Giả định cần PO xác nhận:** đơn COD coi như đã thu khi Đã giao.
- **Báo cáo:** đơn hoàn bị từ chối không phải sai lệch số liệu nhưng khách đang chờ tiền; nên có mục riêng "yêu cầu hoàn quá N giờ".

### TC-ADV-018 · Nâng cấp DB phiên bản cũ

```bash
docker exec shopqa-db psql -U shopqa -c "CREATE DATABASE shopqa_old"
```

```bash
docker exec -i shopqa-db psql -U shopqa -d shopqa_old < backend/src/db/schema.sql
```

Chèn dữ liệu cũ (Adminer, DB `shopqa_old`), chỉ dùng các cột có trong `schema.sql`:

```sql
INSERT INTO users(email, password_hash, full_name, email_verified_at) VALUES ('cu@shopqa.test', 'x', 'Khách Cũ', now());
INSERT INTO categories(name, slug) VALUES ('Phụ kiện', 'phu-kien');
INSERT INTO products(sku, name, slug, category_id, price, stock, status) VALUES ('OLD-1', 'Hàng cũ', 'hang-cu', 1, 100000, 8, 'active');
INSERT INTO orders(code, user_id, status, payment_method, subtotal, shipping_fee, total, shipping_address, created_at) VALUES
  ('OLD0001', 1, 'DELIVERED', 'COD', 100000, 30000, 130000, '{"city":"TP. Hồ Chí Minh"}', now() - interval '90 days'),
  ('OLD0002', 1, 'PENDING_PAYMENT', 'CARD', 100000, 30000, 130000, '{"city":"Hà Nội"}', now() - interval '90 days'),
  ('OLD0003', 1, 'CONFIRMED', 'CARD', 100000, 30000, 130000, '{"city":"Hà Nội"}', now() - interval '1 day');
INSERT INTO order_items(order_id, product_id, sku, product_name, unit_price, quantity, line_total)
  SELECT id, 1, 'OLD-1', 'Hàng cũ', 100000, 1, 100000 FROM orders;
INSERT INTO payments(order_id, amount, status) SELECT id, 130000, 'SUCCEEDED' FROM orders WHERE code = 'OLD0003';
INSERT INTO inventory_movements(product_id, change, reason) VALUES (1, 11, 'INITIAL'), (1, -3, 'ORDER');
```

Chạy backend tạm trỏ vào DB đó (không mở cổng nên không đụng app đang chạy):

```bash
docker run -d --name shopqa-mig --network shopqa_default -e DATABASE_URL=postgres://shopqa:shopqa@db:5432/shopqa_old shopqa-backend
```

- **Đã đo:** mã băm các cột cũ của `orders`, `order_items`, `payments` giữ nguyên ngay sau nâng cấp; số ràng buộc từ 72 lên 113, khởi động lại lần hai vẫn 113 và cấu trúc cột không đổi.
- **Bẫy chính:** trong vòng 1 phút, job hủy đơn quá hạn chuyển `OLD0002` sang Đã hủy và trả 1 sản phẩm về kho (8 → 9). Nâng cấp thật trên DB có nhiều đơn chờ cũ sẽ hủy hàng loạt và gửi thông báo cho khách. Đây là rủi ro cần đưa vào checklist.
- **Cột mới trên đơn cũ:** `vat_amount` NULL là đúng ("chưa biết"). `shipping_zone = 'INNER'` là mặc định cho mọi đơn cũ, kể cả đơn giao đi tỉnh: thống kê theo vùng sẽ sai với dữ liệu cũ.
- **Dọn dẹp:** `docker rm -f shopqa-mig`, sau đó `DROP DATABASE shopqa_old`.

### TC-ADV-019 · Chính sách so ảnh cho nhiều trình duyệt

- **Có cần ảnh gốc riêng không:** có. Cùng một trang, Chrome và Firefox khác nhau 4.467–19.810 điểm ảnh, trang danh sách ở 375 px còn lệch chiều cao 1 px. Trong khi đó 5 lần chạy của cùng một trình duyệt đều khác 0.
- **Độ nhạy đã đo** (3 trang, 2 độ rộng; lề nút và chữ đo trên cả 2 trình duyệt, màu giá đo trên Chrome):

| Thay đổi | Đăng nhập | Danh sách | Chi tiết |
|---|---|---|---|
| Lề nút thành 22 px | Bắt được | Bắt được | Bắt được |
| Thêm chữ vào tiêu đề `h1`, `h2` đầu tiên | Bắt được (khoảng 293) | Không, vì trang này không có thẻ đó | Bắt được (khoảng 293) |
| Màu giá | Không, trang không có giá | Bắt được (khoảng 3.200) | Bắt được (985) |

- **Bài học:** thêm một từ chỉ đổi khoảng 293 điểm ảnh. Ngưỡng "1% trang" (375 × 1.839 ≈ 6.900 điểm) sẽ bỏ lọt. Dùng ngưỡng tuyệt đối nhỏ, hoặc chụp theo từng khối.
- **Chính sách gợi ý:** ảnh gốc nằm trong repo, tạo trên cùng môi trường CI; người sở hữu màn hình duyệt ảnh mới trong pull request; chỉ chặn merge với một nhóm nhỏ trang quan trọng.

### TC-ADV-020 · Tài nguyên dùng chung khi chạy song song

| Tài nguyên | Ảnh hưởng | Cách cô lập |
|---|---|---|
| `/test/reset` | Xóa mọi dữ liệu, mọi khách vừa tạo | Chỉ gọi 1 lần trước cả bộ |
| Chế độ lỗi (`PUT /test/bugs`) | Đổi hành vi của mọi test | Nhóm chạy một mình, luôn tắt ở bước dọn dẹp |
| PH-006, HETLUOT | Hết hàng, hết lượt | Tự tạo sản phẩm, mã tương đương |
| Tài khoản admin | Chỉ đọc hoặc tạo mới: an toàn | Không đổi mật khẩu, không đăng xuất mọi phiên |
| Danh sách, Dashboard, CSV | Số tổng luôn thay đổi | Lọc theo dữ liệu của mình, không so tổng |

- **Đã đo:** 3 luồng, mỗi luồng 60 test, gọi `/test/reset` sau 1 giây: mỗi luồng trượt đúng 1 test đang chạy dở, với 401 `UNAUTHORIZED` vì khách vừa tạo đã bị xóa. Reset chỉ gọi một lần trước cả bộ: 4 luồng × 3 lượt không trượt. Nếu bộ test chạy quá nhanh thì reset không trúng lúc nào cả và bạn sẽ tưởng là an toàn; hãy kéo dài thời gian chạy rồi mới kết luận
- **Dấu hiệu nhận ra:** nhiều test không liên quan trượt cùng một lúc, thường là 401 hoặc 404 với dữ liệu vừa tạo.

### TC-ADV-021 · Retry có đáng không

| Retry | Tính (0,3ⁿ⁺¹) | Đo 5.000 lượt | 50 test cùng đạt |
|---|---|---|---|
| 0 | 30% | 28,8% | gần 0% |
| 1 | 9% | 9,6% | khoảng 0,9% |
| 2 | 2,7% | 2,6% | khoảng 25% |

- **Kết luận:** retry làm kết quả đẹp hơn nhưng không sửa gì. Nếu 503 này ở API đặt hàng thì cứ 10 khách có 3 người gặp lỗi, trong khi báo cáo với retry 2 lần gần như toàn màu xanh.
- **Chính sách gợi ý:** cho retry tối đa 1 lần ở CI, báo riêng "đạt sau khi retry"; test vượt 2% trong tuần thì cách ly, có người nhận và hạn sửa 5 ngày làm việc; không retry test về tiền và tồn kho.

### TC-ADV-022 · Tải kéo dài

Đã chạy 10 phút, 20 người dùng ảo nghỉ khoảng 0,3 giây, 90% xem danh sách và 10% đặt hàng, chia 6 khoảng (P95 tính chung cả xem và đặt hàng):

| Khoảng | Yêu cầu/giây | P95 | Chậm nhất | RAM backend | Kết nối DB | Lỗi |
|---|---|---|---|---|---|---|
| 1 | 61 | 142 ms | 1.494 ms | 103,2 MB | 7 | 0 |
| 2 | 66 | 10 ms | 31 ms | 103,3 MB | 6 | 0 |
| 3 | 64 | 33 ms | 1.021 ms | 103,7 MB | 7 | 0 |
| 4 | 65 | 10 ms | 31 ms | 103,3 MB | 5 | 0 |
| 5 | 65 | 10 ms | 36 ms | 104,1 MB | 7 | 0 |
| 6 | 65 | 10 ms | 109 ms | 104,2 MB | 6 | 0 |

- **Đọc kết quả:** 3.761 đơn thành công; tồn kho còn 96.239, bằng tổng lịch sử kho và khớp số đã bán. Khoảng 1 và 3 chậm hơn vì cùng lúc máy đang chạy các kiểm tra khác (tạo tải, so ảnh), không phải xu hướng tăng dần. RAM tăng khoảng 1 MB, quá nhỏ để kết luận.

- **Chưa chứng minh được:** 10 phút không đủ để kết luận về rò rỉ bộ nhớ; muốn nói tới điều đó cần nhiều giờ. Báo cáo nên viết đúng giới hạn này.
- **Bẫy:** sản phẩm hết hàng giữa bài làm tỉ lệ lỗi tăng giả; máy tạo tải chạy chung máy với DB nên một khoảng có thể tăng vọt vì việc khác. Khi gặp, chạy lại trước khi kết luận.

### TC-ADV-023 · Lần theo dữ liệu tới nơi hiển thị

- **Điều đã tìm thấy:** đặt đơn có AC-010 (`Giá đỡ điện thoại <Inox> & "Cao cấp"`). Web hiện nguyên văn, nhưng email "Xác nhận đơn hàng" chèn tên **không mã hóa ký tự HTML**: mã nguồn có `<td>Giá đỡ điện thoại <Inox> & "Cao cấp"</td>`, trình đọc mail hiểu `<Inox>` là thẻ và làm mất chữ đó.
- **Đánh giá:** tên sản phẩm do admin nhập, khách không kiểm soát, nên đây là lỗi hiển thị kèm rủi ro bảo mật thấp. Họ tên khách chỉ cho chữ cái và khoảng trắng (REQ-AUTH-03) nên không chèn thẻ được qua đường đó. Mức đề xuất: **Trung bình** về hiển thị, vì khách nhận sai tên hàng.
- **CSV:** xem ADV-011.
- **Bẫy:** chỉ nhìn bản hiển thị trong Mailpit nên thấy tên hơi thiếu mà không biết vì sao; phải mở tab HTML Source.

### TC-ADV-024 · Trộn thao tác kho để tìm deadlock

> **Trạng thái:** case này từng tìm ra một lỗi thật ở luồng nhận hàng trả, đã sửa ngày 23/12/2026. Trên bản hiện tại bạn sẽ **không** tái hiện được; bài đạt khi nêu rõ đã thử những cặp nào. Muốn luyện phần thu hẹp nguyên nhân, dựng một bản riêng từ commit `ed764b7` (trước khi sửa).

- **Đo từng cặp, trước và sau khi sửa:**

| Tổ hợp | Trước khi sửa | Sau khi sửa |
|---|---|---|
| Chỉ đặt hàng, giỏ ngược thứ tự | 100/100 thành công, deadlock +0 | 100/100, +0 |
| Chỉ hủy đơn, giỏ ngược thứ tự | 12/12, +0 | 12/12, +0 |
| Đặt hàng cùng hủy đơn | 12/12, +0 | 12/12, +0 |
| Nhận hàng trả, các dòng cùng thứ tự | 12/12, +0 | 12/12, +0 |
| **Nhận hàng trả, các dòng ngược thứ tự** | **5 thành công, 7 lỗi 500, +7** | 12/12, +0 |
| Trộn cả bốn thao tác | Phần lớn trả 500 | 116/116, +0 |

- **Tổ hợp nhỏ nhất (trước khi sửa):** 2 yêu cầu `POST /admin/returns/{code}/receive` chạy cùng lúc, một phiếu có dòng A rồi B, phiếu kia B rồi A. Dính 11–12 trên 12 vòng, mỗi lần chờ khoảng 1 giây. Thứ tự dòng là thứ tự `items` khách gửi khi tạo yêu cầu trả hàng.
- **Bằng chứng:** `docker compose logs db` có `deadlock detected`, hai bên cùng chạy `UPDATE products SET stock = stock + $2 WHERE id=$1`.
- **Ảnh hưởng:** không mất dữ liệu. Phiếu bị lỗi vẫn ở Đã duyệt, gửi lại một mình thì thành công, tồn kho khớp lịch sử. Khi có deadlock, đơn đặt hàng của khách khác chạm cùng sản phẩm cũng nhận 500.
- **Severity đề xuất:** Trung bình; người dùng thử lại được, nhưng khách đang đặt hàng bị lỗi lây.
- **Nguyên nhân dev kết luận:** đặt hàng khóa sản phẩm theo `id`, còn nhận hàng trả cộng kho theo thứ tự dòng của phiếu. Cách sửa: mọi luồng chạm kho đi theo cùng thứ tự `id` sản phẩm (nhận hàng trả và hủy đơn).
- **Test lại sau khi sửa (retest):** chạy lại đúng tổ hợp nhỏ nhất, rồi bài trộn, rồi các luồng trả hàng thường. Chỉ chạy bài trộn thì khó biết nó có trúng tổ hợp gây lỗi hay không.

---

## Tổng hợp điều tìm thấy trên bản hiện tại

Các mục này xuất hiện khi chế độ lỗi **tắt** và không nằm trong danh sách lỗi cố ý. Nếu sau này app được sửa, cập nhật lại phần lời giải tương ứng.

| # | Điều quan sát được | Case | SPEC |
|---|---|---|---|
| 1 | Hai phiếu nhận hàng trả ngược thứ tự dòng gây deadlock, trả 500. **Đã sửa 23/12/2026** | ADV-024 | Chưa nói về chạy đồng thời |
| 2 | Mất mạng khi đặt hàng: không có thông báo, nút khóa tới khi tải lại trang | ADV-002, 014 | Web chưa quy định |
| 3 | Thông báo phát sinh lúc WebSocket đứt không hiện sau khi nối lại | ADV-003 | Chưa quy định |
| 4 | Hai tab cùng hết hạn token làm khách bị đăng xuất | ADV-016 | Đúng REQ-AUTH-17, trải nghiệm chưa xét |
| 5 | Đăng xuất ở một tab, tab kia vẫn thao tác được tới khi token hết hạn | ADV-016 | Chưa quy định |
| 6 | Đặt hàng từ tab cũ có thể ra tổng tiền khác số đang hiện | ADV-004 | Chưa quy định |
| 7 | Email xác nhận không mã hóa ký tự HTML trong tên sản phẩm | ADV-023 | Chưa quy định |
| 8 | CSV ghi nguyên văn email bắt đầu bằng `+`, `-` | ADV-011 | Chưa quy định |
