# Lộ trình luyện test theo tính năng

Mỗi tính năng có bảng "nên làm case nào" và một case đáng thử. Mã đầy đủ là `TC-<MÃ>-<số>`, ví dụ `TC-CART-016`, nằm trong [ShopQA_TestCases.xlsx](../testcases/ShopQA_TestCases.xlsx). Yêu cầu tương ứng nằm trong [SPEC](SPEC.md), mã `REQ-<MÃ>-NN`.

Hai phần có ghi chú riêng: API v2 ở [API_V2_PRACTICE.md](API_V2_PRACTICE.md), WebSocket ở [WEBSOCKET_PRACTICE.md](WEBSOCKET_PRACTICE.md).

## Cách luyện chung

1. Đưa dữ liệu về ban đầu trước mỗi lượt:

   ```bash
   curl -X POST http://localhost:4000/api/v1/test/reset -H "X-Test-Key: qa-secret-key"
   ```

2. Chạy các case của tính năng khi lỗi cố ý đang tắt; tất cả phải Đạt.
3. Bật toàn bộ lỗi rồi chạy lại. Case nào Không đạt thì viết bug report. Một số lỗi có thể che lỗi khác.

   ```bash
   curl -X PUT http://localhost:4000/api/v1/test/bugs -H "X-Test-Key: qa-secret-key" -H "Content-Type: application/json" -d '{"mode":"on"}'
   ```

4. Tắt lỗi, reset dữ liệu, rồi mới đối chiếu [đáp án](BUGS_ANSWER_KEY.md).

   ```bash
   curl -X PUT http://localhost:4000/api/v1/test/bugs -H "X-Test-Key: qa-secret-key" -H "Content-Type: application/json" -d '{"mode":"off"}'
   ```

Không phải tính năng nào cũng có lỗi cố ý, nên mọi case vẫn Đạt khi bật lỗi cũng là kết quả hợp lệ.

## Nên học theo thứ tự nào

| Giai đoạn | Tính năng |
|---|---|
| Mới bắt đầu | AUTH, ACC, CAT, CART, REV, NTF |
| Nghiệp vụ và tính tiền | CPN, PRC, ORD, ADM, SHP |
| API và tích hợp | TST, PAY, RET, API v2 |
| SQL và phân quyền | DATA, RBAC |
| Bảo mật và đồng thời | SEC, MFA, FLS |
| Automation và tổng hợp | PG, NFR, E2E |
| Thử thách nâng cao (Senior, Lead) | ADV |

Trong mỗi tính năng, làm từ Junior tới Lead (cột cấp độ trong Excel).

## Sheet "1. Xác thực & Tài khoản"

### AUTH: Đăng ký, đăng nhập, phiên

28 case: 11 Junior, 13 Mid, 3 Senior, 1 Lead.

| Chủ đề | Case nên làm |
|---|---|
| Đăng ký và kiểm tra dữ liệu nhập | 002, 006–008, 012–014 |
| Đăng nhập, đăng xuất, tài khoản bị khóa | 001, 003–005, 009, 010, 015, 016 |
| Email xác thực và quên mật khẩu | 011, 019–022, 025, 027 |
| Vòng đời token | 017, 018, 023, 024, 026, 028 |

Đáng thử nhất: **026**, dùng lại refresh token cũ thì mọi phiên bị thu hồi, không chỉ phiên đó.

### ACC: Tài khoản và địa chỉ

16 case: 7 Junior, 6 Mid, 2 Senior, 1 Lead.

| Chủ đề | Case nên làm |
|---|---|
| Hồ sơ | 001, 004, 008, 009 |
| Đổi mật khẩu | 003, 005, 006, 013 |
| Sổ địa chỉ | 002, 007, 010–012, 014–016 |

Đáng thử nhất: **015**, gửi đồng thời ba yêu cầu khi chỉ còn một chỗ trống, một cách làm quen với race condition.

### MFA: 2FA, đăng nhập Google, quản lý phiên

42 case: 9 Junior, 17 Mid, 11 Senior, 5 Lead.

| Chủ đề | Case nên làm |
|---|---|
| Bật, dùng và tắt 2FA | 001–005, 007, 008, 010, 011, 014, 016, 025, 027–029 |
| Mã khôi phục | 012, 013, 015, 038 |
| Đăng nhập Google giả lập | 006, 017–021, 030–032, 035, 037 |
| Phiên và refresh token | 009, 022–024, 033, 034, 039 |
| Email, dữ liệu nhạy cảm, tổng hợp | 026, 036, 040–042 |

Đáng thử nhất: **033**, đặt mình vào vai kẻ trộm refresh token rồi xem hệ thống phản ứng thế nào.

Script tham khảo (tự làm trước khi chạy): `node scripts/race/auth-attacks.mjs`. Bật B43–B50 để xem từng dòng thay đổi.

## Sheet "2. Sản phẩm & Giỏ hàng"

### CAT: Danh mục và sản phẩm

21 case: 8 Junior, 10 Mid, 2 Senior, 1 Lead.

| Chủ đề | Case nên làm |
|---|---|
| Danh sách, chi tiết, hiển thị | 001, 003, 007–009, 018, 019 |
| Tìm kiếm | 002, 004, 014, 017, 020 |
| Lọc, sắp xếp, phân trang | 005, 006, 011–013, 015, 016, 021 |
| Ô số lượng | 010 |

Đáng thử nhất: **021**, kết hợp mọi bộ lọc cùng lúc, hợp để thử kỹ thuật pairwise.

### CART: Giỏ hàng

17 case: 8 Junior, 6 Mid, 2 Senior, 1 Lead.

| Chủ đề | Case nên làm |
|---|---|
| Thêm, sửa, xóa | 001–005, 008 |
| Giới hạn số lượng và tồn kho | 006, 009–012, 015 |
| Sản phẩm đổi trạng thái hoặc đổi giá | 007, 013, 014 |
| Đồng thời và đối soát | 016, 017 |

Đáng thử nhất: **016**, hai yêu cầu đều hợp lệ khi đứng riêng nhưng không được cùng thành công.

### CPN: Mã giảm giá

17 case: 9 Junior, 6 Mid, 2 Lead.

| Chủ đề | Case nên làm |
|---|---|
| Áp và gỡ mã | 001–004 |
| Mã không dùng được | 005–009 |
| Đơn tối thiểu | 010–013 |
| Lượt dùng và thứ tự kiểm tra | 014–017 |

Đáng thử nhất: **016**, một mã vi phạm nhiều điều kiện thì phải báo lỗi nào trước.

### PRC: Tính tiền

13 case: 2 Junior, 8 Mid, 1 Senior, 2 Lead.

| Chủ đề | Case nên làm |
|---|---|
| Tạm tính và định dạng tiền | 001, 002 |
| Ngưỡng miễn phí ship | 003, 004, 007–009 |
| Cách tính giảm giá | 005, 006, 010, 012 |
| Giá từ client và đối soát | 011, 013 |

Đáng thử nhất: **008**, áp mã làm đơn tụt xuống dưới ngưỡng miễn phí ship.

## Sheet "3. Đơn hàng & Thanh toán"

### ORD: Đặt hàng và đơn hàng

33 case: 9 Junior, 17 Mid, 6 Senior, 1 Lead.

| Chủ đề | Case nên làm |
|---|---|
| Đặt hàng | 001, 004–007, 009, 010, 013–016, 021, 025, 026, 033 |
| Xem và lọc đơn | 003, 008, 020, 022, 023 |
| Hủy đơn và chuyển trạng thái | 002, 011, 012, 017–019, 024 |
| Idempotency, đồng thời, đơn người khác | 027–032 |

Đáng thử nhất: **027**, gửi lại đúng một yêu cầu đặt hàng, rồi so với 028 và 029.

### PAY: Thanh toán và webhook

18 case: 5 Junior, 5 Mid, 7 Senior, 1 Lead.

| Chủ đề | Case nên làm |
|---|---|
| Thanh toán trên MockPay | 001–009 |
| Webhook hợp lệ, gửi trùng, gửi lại | 010, 011, 014, 017 |
| Webhook sai chữ ký, sai giờ, sai số tiền | 012, 013, 015 |
| Webhook đến muộn và đối soát | 016, 018 |

Đáng thử nhất: **016**, tiền về sau khi đơn đã bị hủy.

### RET: Trả hàng và hoàn tiền

22 case: 3 Junior, 9 Mid, 6 Senior, 4 Lead.

| Chủ đề | Case nên làm |
|---|---|
| Tạo yêu cầu | 001–006 |
| Duyệt, từ chối, nhận hàng | 007–009, 011, 014, 021 |
| Số tiền hoàn | 010, 012, 013, 017, 018, 020 |
| Webhook hoàn tiền và thử lại | 015, 016, 022 |
| Đồng thời | 019 |

Đáng thử nhất: **017**, trả hàng làm nhiều lần, tổng tiền hoàn vẫn phải khớp số khách đã trả.

### RETP: Ảnh kèm yêu cầu trả hàng

10 case: 2 Junior, 4 Mid, 3 Senior, 1 Lead.

| Chủ đề | Case nên làm |
|---|---|
| Thêm và xem ảnh | 001, 002 |
| File và số lượng | 003–005 |
| Trạng thái yêu cầu | 006 |
| Quyền xem ảnh | 007, 008 |
| Đồng thời, thứ tự kiểm tra | 009, 010 |

Đáng thử nhất: **007**, ảnh là dữ liệu riêng nên người khác có đường dẫn cũng không xem được.

### FLS: Flash sale và tồn kho giới hạn

29 case: 4 Junior, 11 Mid, 8 Senior, 6 Lead.

| Chủ đề | Case nên làm |
|---|---|
| Hiển thị và quản trị | 001–006, 012–015 |
| Mốc thời gian | 010, 011, 027 |
| Mua, suất và hạn mức | 007–009, 016–018, 020, 021 |
| Hủy, hoàn suất, trả hàng | 019, 022, 028 |
| Đồng thời | 023–026, 029 |

Đáng thử nhất: **024**, 12 yêu cầu tranh 5 suất.

Script tham khảo (tự làm trước khi chạy): `node scripts/race/flash-sale-race.mjs --users 12 --quota 5`

### SHP: Phí ship, VAT, tách đơn

48 case: 10 Junior, 21 Mid, 14 Senior, 3 Lead.

| Chủ đề | Case nên làm |
|---|---|
| Vùng giao và giao nhanh | 001–004, 006–008, 010, 025, 030 |
| Ngưỡng miễn phí ship | 011–015, 032–034 |
| VAT và làm tròn | 005, 009, 016–018, 029, 031 |
| Tách đơn | 019–024, 026, 037, 038, 040, 044, 045, 047 |
| Chia giảm giá, đối soát, tổng hợp | 027, 028, 035, 036, 039, 041–043, 046, 048 |

Đáng thử nhất: **027**, chia 50.000 ₫ cho ba phần mà không lệch đồng nào.

Script tham khảo (tự làm trước khi chạy): `node scripts/race/pairwise-shipping.mjs`. Bật B51–B56 để xem từng dòng thay đổi.

### REV: Đánh giá

9 case: 4 Junior, 4 Mid, 1 Senior.

| Chủ đề | Case nên làm |
|---|---|
| Gửi và xem đánh giá | 001, 002, 008 |
| Quyền và dữ liệu không hợp lệ | 003–006 |
| Giá trị biên và nội dung có script | 007, 009 |

Đáng thử nhất: **009**, nội dung có thẻ script phải hiện nguyên văn.

### NTF: Thông báo và realtime

11 case: 3 Junior, 5 Mid, 2 Senior, 1 Lead.

| Chủ đề | Case nên làm |
|---|---|
| Chuông và đánh dấu đã đọc | 001–004, 010 |
| WebSocket | 005, 006, 009; luyện sâu hơn: [WEBSOCKET_PRACTICE.md](WEBSOCKET_PRACTICE.md) |
| Email trong Mailpit | 007, 008, 011 |

Đáng thử nhất: **009**, mở hai trình duyệt, một của khách và một của admin.

## Sheet "4. Quản trị"

### ADM: Trang quản trị

26 case: 10 Junior, 14 Mid, 2 Senior.

| Chủ đề | Case nên làm |
|---|---|
| Sản phẩm, ảnh, giá | 001, 008, 009, 011–015, 017 |
| Kho | 010, 016 |
| Đơn hàng và xuất CSV | 002–004, 018–020 |
| Mã giảm giá và người dùng | 005, 006, 021–024 |
| Dashboard | 007, 025, 026 |

Đáng thử nhất: **026**, đơn đặt lúc rạng sáng thuộc ngày nào: giờ Việt Nam hay UTC.

## Sheet "5. Phân quyền & Bảo mật"

### RBAC: Phân quyền

12 case: 6 Junior, 3 Mid, 2 Senior, 1 Lead.

| Chủ đề | Case nên làm |
|---|---|
| Giao diện theo vai trò | 001–004, 006 |
| API theo vai trò | 005, 007, 008, 010, 012 |
| Đổi vai trò hoặc khóa khi đang đăng nhập | 009, 011 |

Đáng thử nhất: **011**, token cũ vẫn ghi vai trò staff dù người dùng đã bị đổi vai trò.

### SEC: Bảo mật

14 case: 4 Junior, 3 Mid, 6 Senior, 1 Lead.

| Chủ đề | Case nên làm |
|---|---|
| Token và đăng nhập | 003, 006, 008, 014 |
| Rò rỉ thông tin | 001, 002, 004, 005, 012, 013 |
| Tấn công đầu vào và giới hạn tần suất | 007, 009, 010 |
| Đơn của người khác | 011 |

Đáng thử nhất: **013**, thông báo giống nhau chưa đủ, thời gian phản hồi cũng có thể làm lộ email.

## Sheet "6. Dữ liệu & Test API"

### DATA: Toàn vẹn dữ liệu (SQL)

9 case: 2 Junior, 4 Mid, 2 Senior, 1 Lead.

| Chủ đề | Case nên làm |
|---|---|
| Đối soát đơn hàng | 001–003 |
| Đối soát kho, mã giảm giá, giao dịch | 004–006 |
| Ràng buộc và quyền của DB | 007, 008 |
| Kiểm tra tổng thể | 009 |

Đáng thử nhất: **003**, so kết quả của `INNER JOIN` với `LEFT JOIN`.

### TST: API hỗ trợ test

6 case: 2 Junior, 4 Mid.

| Chủ đề | Case nên làm |
|---|---|
| Quyền gọi và chuẩn bị dữ liệu | 001–003, 006 |
| Giả lập webhook và chế độ lỗi | 004, 005 |

Đáng thử nhất: **001**, cách tạo dữ liệu riêng cho từng test, nền tảng để viết automation.

## Sheet "7. UI Playground"

### PG: UI Playground

18 case: 4 Junior, 8 Mid, 6 Senior.

| Chủ đề | Case nên làm |
|---|---|
| Nút, hộp thoại, form, chờ | 001–004 |
| iframe, shadow DOM, tab mới, file | 005, 006, 008, 009 |
| Kéo thả, rê chuột, bảng, bàn phím | 007, 010–012 |
| Canvas, danh sách cuộn, lớp phủ, DOM, mạng | 013–018 |

Đáng thử nhất: **017**, lỗi phần tử cũ (stale element), hay gặp khi viết automation.

## Sheet "8. Phi chức năng & E2E"

### NFR: Phi chức năng

8 case: 2 Junior, 3 Mid, 2 Senior, 1 Lead.

| Chủ đề | Case nên làm |
|---|---|
| `data-testid` và khả năng truy cập | 001, 002 |
| Màn hình và trình duyệt | 003–005 |
| Hiệu năng | 006–008 |

Đáng thử nhất: **008**, số câu truy vấn có tăng theo số sản phẩm không.

### E2E: Luồng đầu-cuối

5 case: 5 Lead.

| Chủ đề | Case nên làm |
|---|---|
| Mua hàng trọn luồng | 001–003 |
| Thanh toán đến muộn | 004 |
| Đối soát báo cáo | 005 |

Đáng thử nhất: **003**, hủy đơn đã thanh toán thì tiền, kho và mã đều phải trở lại.

## Sheet "18. Thử thách nâng cao"

### ADV: Đề mở cho Senior và Lead

24 case: 12 Senior, 12 Lead.

Khác với các sheet trên, đề ở đây chỉ cho **mục tiêu và ràng buộc**. Bạn tự chọn cách tạo tình huống, công cụ, số lần lặp và tự viết SQL. Mỗi chủ đề có một case Senior để làm quen và một case Lead mở rộng.

| Loại case | Senior | Lead | Nhóm QA phụ trách |
|---|---|---|---|
| Đồng thời: tranh lượt cuối của mã giảm giá | TC-ADV-001 | TC-ADV-013 | QA chung |
| Khả năng phục hồi: web mất mạng | TC-ADV-002 | TC-ADV-014 | QA chung |
| Realtime: WebSocket | TC-ADV-003 | TC-ADV-015 | QA chung |
| Nhiều tab và phiên đăng nhập | TC-ADV-004 | TC-ADV-016 | QA chung; case Lead thêm QA bảo mật |
| Toàn vẹn dữ liệu: tự viết SQL đối soát | TC-ADV-005 | TC-ADV-017 | QA chung |
| Migration: dữ liệu sau nâng cấp | TC-ADV-006 | TC-ADV-018 | QA phối hợp dev |
| Giao diện: so ảnh | TC-ADV-007 | TC-ADV-019 | QA Automation |
| Automation: chạy song song | TC-ADV-008 | TC-ADV-020 | QA Automation |
| Automation: test chập chờn | TC-ADV-009 | TC-ADV-021 | QA Automation |
| Hiệu năng: tải tăng vọt, tải kéo dài | TC-ADV-010 | TC-ADV-022 | QA hiệu năng |
| Bảo mật: CSV injection, dữ liệu ra nhiều nơi | TC-ADV-011 | TC-ADV-023 | QA bảo mật (mức cơ bản) |
| Đồng thời: deadlock | TC-ADV-012 | TC-ADV-024 | QA chung |

**Cách làm:** viết kế hoạch nửa trang trước khi chạy (rủi ro, cách tạo tình huống, bằng chứng cần thu) → chạy → kết luận → mới mở [ADVANCED_ANSWERS.md](ADVANCED_ANSWERS.md).

**Gặp chỗ SPEC chưa quy định:** không tự kết luận Không đạt. Ghi bằng chứng, nêu rủi ro và đặt câu hỏi cho PO.

**Bắt đầu từ đâu:** theo QA chung thì làm 001, 005, 004; theo Automation thì 009, 008, 007; muốn thử hiệu năng hoặc bảo mật thì 010, 011.
