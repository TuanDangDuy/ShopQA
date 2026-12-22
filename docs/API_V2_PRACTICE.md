# Lộ trình luyện test API v2

Các case nằm trong [ShopQA_TestCases.xlsx](../testcases/ShopQA_TestCases.xlsx), sheet "3. Đơn hàng & Thanh toán", mã `TC-APV-001` đến `TC-APV-037`: 7 Junior, 12 Mid, 15 Senior và 3 Lead. Đặc tả: [SPEC mục 24](SPEC.md).

| Chủ đề | Case nên làm |
|---|---|
| Làm quen v2 | 001–007 |
| Contract test | 020–023, rồi 037 (tự thử bộ kiểm tra của bạn với 6 thay đổi giả định) |
| Tương thích ngược | 010, 013, 014, 024, 025, 034, 035 |
| Phân trang cursor | 008, 009, 017, 026–032 |

## Cách luyện

1. Chạy các case khi lỗi cố ý đang tắt; tất cả phải Đạt.
2. Bật B57–B64 rồi chạy lại. Mỗi lỗi có ít nhất một case phát hiện được.

   ```bash
   curl -X PUT http://localhost:4000/api/v1/test/bugs -H "X-Test-Key: qa-secret-key" -H "Content-Type: application/json" -d '{"enable":["B57","B58","B59","B60","B61","B62","B63","B64"]}'
   ```

3. Viết bug report, rồi mới mở [đáp án](BUGS_ANSWER_KEY.md). Tắt lỗi bằng body `{"mode":"off"}`.

Case 028 đáng thử nhất: thêm sản phẩm khi đang lật trang. Làm lại với v1, bạn sẽ thấy sản phẩm cuối trang 1 bị lặp ở trang 2.
