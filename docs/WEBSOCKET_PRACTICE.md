# Lộ trình luyện test WebSocket

Các case nằm trong [ShopQA_TestCases.xlsx](../testcases/ShopQA_TestCases.xlsx), sheet "21. WebSocket", mã `TC-WS-001` đến `TC-WS-034`: 6 Junior, 14 Mid, 10 Senior và 4 Lead. Đặc tả: `REQ-NTF-03`, `04`, `06`, `07`, `08` trong [SPEC mục 11](SPEC.md); bảng các loại tin ở đầu trang http://localhost:4000/api-docs.

| Chủ đề | Case nên làm |
|---|---|
| Làm quen: kết nối, ping, xem tin | 001–006 |
| Bắt tay, token, mã đóng | 007, 008, 020, 026 |
| Tin sai, tin giả | 009–012 |
| Ai nhận tin nào | 013, 018, 019, 021, 025, 027 |
| Tin theo trạng thái đơn, thanh toán | 004, 014–017, 024 |
| Lỡ tin, trùng tin, mất kết nối | 022, 023, 030, 031 |
| Script: đồng thời, độ trễ, cấu trúc tin | 029, 031–034 |

Case WebSocket ở sheet khác: `TC-NTF-005`, `006`, `009` (sheet 3), `TC-ADV-003`, `015` (sheet 18, đề mở), `TC-MOBW` (sheet 20, app mobile).

## Khác gì so với test REST API

- **Kết nối giữ lâu.** Ngoài nội dung tin, phải kiểm lúc mở, lúc đang mở và lúc đóng.
- **Máy chủ tự gửi tin.** Cần hai phía: một bên nghe, một bên gây sự kiện (đặt đơn, đổi trạng thái).
- **Có hai loại lỗi.** Lỗi bắt tay trả HTTP (ví dụ 400), kết nối chưa mở. Lỗi sau khi mở trả close code (ví dụ 4401).
- **"Không nhận tin" cũng phải chứng minh.** Chờ vài giây, rồi gửi `ping` để chắc kết nối vẫn sống.

| Mã đóng | Nghĩa |
|---|---|
| 1000, 1005 | Client chủ động đóng |
| 1006 | Đứt đột ngột, không có lời báo đóng (máy chủ tắt, mất mạng, bị cắt) |
| 4401 | Token sai, thiếu, hết hạn, hoặc tài khoản đang bị khóa |
| 4403 | Tài khoản bị khóa trong lúc đang kết nối |

## Lấy token

```bash
curl -s -X POST http://localhost:4000/api/v1/auth/login -H "Content-Type: application/json" -d '{"email":"customer04@shopqa.test","password":"Customer@123"}'
```

Lấy `accessToken` trong kết quả. Token sống 15 phút; hết hạn thì gọi lại.

## Chọn công cụ

- **Postman** (dễ nhất): *New > WebSocket*, nhập `ws://localhost:4000/ws?token=<accessToken>`, chọn *Connect*. Mở thêm một tab HTTP để gây sự kiện.
- **DevTools của trình duyệt**: *Network > WS* để xem tin của chính website. Mở DevTools trước rồi tải lại trang.
- **wscat** (dòng lệnh): in rõ mã đóng. Thêm `-P` để thấy ping, pong của giao thức.

  ```bash
  npx -y wscat -c "ws://localhost:4000/ws?token=<accessToken>"
  ```

- **Script Node.js**: cần cho case 029, 031–034.

## Client mẫu

Tạo một thư mục riêng ngoài project, chạy `npm init -y` rồi `npm install ws`, và lưu đoạn sau thành `ws-client.mjs`:

```js
import WebSocket from 'ws';

const API = 'http://localhost:4000/api/v1';

export async function login(email, password) {
  const res = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Test-Key': 'qa-secret-key' },
    body: JSON.stringify({ email, password }),
  });
  return (await res.json()).accessToken;
}

/** Mở kết nối, chờ welcome. `messages` chứa mọi tin đã nhận, `closed` là { code, reason } khi bị đóng */
export function connect(token, options = {}) {
  const ws = new WebSocket(`ws://localhost:4000/ws?token=${token}`, options);
  const client = { ws, messages: [], pings: 0, closed: null };
  ws.on('ping', () => (client.pings += 1));
  return new Promise((resolve, reject) => {
    ws.on('error', reject);
    ws.on('close', (code, reason) => {
      client.closed = { code, reason: reason.toString() };
      reject(new Error(`Bị đóng: ${code} ${reason}`)); // sau khi đã resolve thì dòng này không có tác dụng
    });
    ws.on('message', (raw) => {
      const message = JSON.parse(raw.toString());
      client.messages.push({ ...message, at: Date.now() });
      if (message.type === 'welcome') resolve(client);
    });
  });
}

/** Chờ tới khi điều kiện đúng, thay cho sleep cố định */
export async function waitFor(check, timeout = 5000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const value = check();
    if (value) return value;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('Hết thời gian chờ');
}
```

Dùng thử, lưu thành `demo.mjs` rồi chạy `node demo.mjs`:

```js
import { connect, login, waitFor } from './ws-client.mjs';

const client = await connect(await login('customer04@shopqa.test', 'Customer@123'));
client.ws.send(JSON.stringify({ type: 'ping' }));
console.log(await waitFor(() => client.messages.find((m) => m.type === 'pong')));
client.ws.close();
```

Case 031 cần client không trả lời ping: `connect(token, { autoPong: false })`.

## Mẹo để test realtime ổn định

1. Mở kết nối và chờ `welcome` **trước** khi gây sự kiện; làm ngược lại sẽ lỡ tin.
2. Lọc tin theo `orderCode` hoặc `returnCode`, vì staff nhận tin của mọi khách.
3. So tập tin, không so thứ tự, với các tin của cùng một sự kiện (case 016).
4. Chờ theo điều kiện có giới hạn thời gian, không dùng `sleep` cố định.
5. Mỗi test dùng một khách mới và đóng kết nối khi xong.

## Bài tập thêm: chỗ SPEC chưa quy định

Tự đo, ghi lại bằng chứng, rồi viết thành câu hỏi cho PO kèm rủi ro. Không kết luận Không đạt.

1. Khách đăng xuất: kết nối đang mở có nhận tin tiếp không?
2. Access token hết hạn khi kết nối đang mở: kết nối có bị đóng không? (đặt `ACCESS_TOKEN_TTL_SECONDS=30` trong `.env` rồi chạy lại backend)
3. Token nằm trên địa chỉ: nó có bị ghi vào log không? (`docker logs shopqa-frontend`)
4. Trang web ở tên miền khác có mở được kết nối nếu có token không? (`wscat -o http://trang-khac.example`)
5. Một khách được mở tối đa bao nhiêu kết nối, gửi bao nhiêu tin mỗi giây, tin dài bao nhiêu?
