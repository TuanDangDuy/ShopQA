# Đáp án: 64 lỗi cố ý của ShopQA

> **Dừng lại!** Chỉ mở file này sau khi bạn đã bật chế độ lỗi, chạy lại bộ test case và tự viết bug report. Mục tiêu là luyện khả năng phát hiện lỗi chứ không phải đọc đáp án.

## Cách bật / tắt

| Cách | Lệnh |
|---|---|
| Bật tất cả khi đang chạy | `PUT http://localhost:4000/api/v1/test/bugs` · header `X-Test-Key: qa-secret-key` · body `{"mode":"on"}` |
| Bật một vài lỗi | body `{"enable":["B07","B12"]}` |
| Tắt một vài lỗi | body `{"disable":["B07"]}` |
| Tắt tất cả | body `{"mode":"off"}` |
| Xem đang bật lỗi nào | `GET http://localhost:4000/api/v1/test/bugs` (header `X-Test-Key`) |
| Bật ngay khi khởi động | trong `.env`: `BUG_MODE=on` hoặc `BUGS=B01,B07` rồi khởi động lại backend |

Khi có ít nhất một lỗi bật, chân trang hiện nhãn **"Chế độ lỗi: BẬT"**. Lỗi giao diện (B01, B02, B03, B04, B06, B22, B27) được frontend đọc qua `GET /api/v1/config` lúc tải trang: sau khi bật/tắt hãy **tải lại trang**.

Lời khuyên: bật **từng nhóm nhỏ** (ví dụ 3–5 lỗi) để luyện tìm nguyên nhân, rồi mới bật tất cả để luyện bug bash.

## Bảng đáp án

Cột "Mức độ" là đề xuất Severity / Priority. Cột "Case phát hiện" là test case trong `testcases/ShopQA_TestCases.xlsx` sẽ **Không đạt** khi lỗi bật.

| Mã | Tầng | Lỗi | Cách tái hiện nhanh | Mong đợi (SPEC) | Thực tế khi lỗi bật | Requirement | Mức độ | Case phát hiện |
|---|---|---|---|---|---|---|---|---|
| B01 | UI | Badge giỏ hàng đếm số dòng thay vì tổng số lượng | Đăng nhập `customer01` (giỏ có FM-001 × 2 và AC-004 × 1), quan sát biểu tượng giỏ ở header | Hiện `3` | Hiện `2` | REQ-CART-06 | Trung bình / Trung bình | TC-CART-001, TC-CART-002, TC-CART-004, TC-CART-005, TC-CART-008, TC-CART-012 và 1 case khác |
| B02 | UI | Form đăng ký không kiểm tra "Nhập lại mật khẩu" | Mở `/register`, nhập mật khẩu `Abc@1234`, nhập lại `Abc@9999`, bấm "Đăng ký" | Lỗi `Mật khẩu nhập lại không khớp`, không gửi request | Tạo tài khoản thành công | REQ-AUTH-06 | Trung bình / Cao | TC-AUTH-006 |
| B03 | UI | Nút "Trang sau" vẫn bật ở trang cuối | `/products` (47 sản phẩm đang bán, 12/trang) → sang trang 4 | Nút "Trang sau" bị vô hiệu | Nút vẫn bật, bấm vào ra "Trang 5/4" với dòng "Không tìm thấy sản phẩm phù hợp" | REQ-CAT-08 | Thấp / Thấp | TC-CAT-011 |
| B04 | UI | Định dạng tiền sai ở khối tóm tắt giỏ hàng | Mở `/cart` khi giỏ có hàng | `1.250.000 ₫` | `1,250,000 ₫` (chỉ ở khối tóm tắt; bảng sản phẩm vẫn đúng) | Quy ước tiền tệ (SPEC mục 0), REQ-PRC-05 | Thấp / Trung bình | TC-CART-002, TC-CART-004, TC-CART-017, TC-CPN-001, TC-CPN-002, TC-CPN-003 và 8 case khác |
| B05 | API | Sắp xếp "Giá giảm dần" theo chuỗi | `GET /api/v1/products?sort=price_desc&limit=50` | Giá giảm dần theo số | Thứ tự kiểu chữ: 9.990.000, 99.000, 99.000, 8.990.000, 890.000… | REQ-CAT-07 | Trung bình / Cao | TC-CAT-016, TC-CAT-021 |
| B06 | UI | Giờ trên trang chi tiết đơn là giờ UTC | Đặt đơn lúc 10:00 giờ VN, mở `/orders/<mã>` | "Ngày đặt" 10:00 | 03:00 (chậm 7 tiếng) ở Ngày đặt, lịch sử trạng thái, hạn thanh toán; danh sách đơn vẫn đúng | Quy ước thời gian (SPEC mục 0), REQ-ORD-14 | Trung bình / Trung bình | TC-ORD-020 |
| B07 | API | Đơn tối thiểu của mã giảm giá dùng `>` thay vì `>=` | Giỏ chỉ có DC-003 × 2 (tạm tính đúng 300.000 ₫), áp `GIAM50K` (đơn tối thiểu 300.000 ₫). Tương tự: DC-003 × 1 (150.000 ₫) + `FREESHIP` | Áp dụng được (giảm 50.000 ₫) | 422 `COUPON_MIN_ORDER` | REQ-CPN-03 | Cao / Cao | TC-CPN-010, TC-CPN-012, TC-CPN-013, TC-CPN-014, TC-CPN-017, TC-PRC-010 |
| B08 | API | PATCH số lượng không giới hạn 10 | `PATCH /api/v1/cart/items/{id}` body `{"quantity":50}` (sản phẩm tồn ≥ 50) | 400 số lượng 1–10 | 200, giỏ có 50 sản phẩm | REQ-CART-05 | Cao / Cao | TC-CART-010 |
| B09 | API | Mã % không áp mức giảm tối đa | Giỏ 1.000.000 ₫ + `WELCOME10` (10%, tối đa 50.000 ₫) | Giảm 50.000 ₫ | Giảm 100.000 ₫ (giỏ và đơn) | REQ-PRC-02 | Cao / Cao | TC-PRC-006, TC-PRC-007, TC-ORD-033 |
| B10 | API | Ngưỡng miễn phí vận chuyển tính trước giảm giá | AC-001 (500.000 ₫) + mã `GIAM50K` | Tạm tính − giảm = 450.000 < 500.000 → phí 30.000 ₫ | Miễn phí vận chuyển | REQ-PRC-03 | Cao / Cao | TC-PRC-006, TC-PRC-007, TC-PRC-008, TC-ORD-033 |
| B11 | API | Đặt hàng không kiểm tra lại tồn kho | Khách thêm AC-006 × 3 vào giỏ (tồn 3), admin điều chỉnh tồn AC-006 −2 (còn 1), khách đặt hàng | 422 `INSUFFICIENT_STOCK` | 500 `INTERNAL_ERROR` (vi phạm ràng buộc `stock >= 0`) | REQ-ORD-03 | Cao / Cao | TC-ORD-025 |
| B12 | API/DB | Race condition khi đặt hàng đồng thời | Hai khách cùng có PH-006 (tồn 1) trong giỏ, gửi `POST /orders` cùng lúc | 1 đơn 201, 1 đơn 422 `INSUFFICIENT_STOCK`, tồn = 0 | Cả hai 201: bán 2 chiếc trong khi chỉ có 1; `products.stock` = 0 nhưng tổng `inventory_movements.change` = −1 | REQ-ORD-03, REQ-DATA-02 | Nghiêm trọng / Cao | TC-ORD-032, TC-FLS-025 |
| B13 | API | Khách hủy đơn không hoàn tồn kho | Khách đặt 2 cái rồi tự hủy, xem tồn kho | Tồn tăng lại 2, có `inventory_movements` CANCEL | Tồn giữ nguyên (admin hủy thì vẫn hoàn) | REQ-ORD-11 | Cao / Cao | TC-ORD-017, TC-DATA-009, TC-E2E-003 |
| B14 | API | Bỏ qua Idempotency-Key | Gửi `POST /orders` 2 lần với cùng `Idempotency-Key` | Lần 2 trả lại đơn cũ, header `Idempotent-Replayed: true` | Lần 2 trả 422 `CART_EMPTY` (nếu giỏ còn hàng thì tạo đơn trùng) | REQ-ORD-08 | Cao / Cao | TC-ORD-027, TC-ORD-028, TC-APV-034 |
| B15 | Bảo mật | Webhook không kiểm tra chữ ký | Gửi `POST /payments/webhook` với `X-MockPay-Signature: abc` | 401 `INVALID_SIGNATURE` | 200, đơn chuyển "Đã xác nhận" — ai cũng giả mạo được thanh toán | REQ-PAY-05 | Nghiêm trọng / Cao | TC-PAY-012, TC-PAY-013 |
| B16 | API | Webhook trùng event bị xử lý lại | Gửi lại cùng event id lần 2 (hoặc thẻ test `4000 0000 0000 0119`) | `{"duplicate":true}`, không đổi gì | Lịch sử trạng thái, thông báo, email bị nhân đôi | REQ-PAY-05 | Trung bình / Cao | TC-PAY-010, TC-PAY-014 |
| B17 | Bảo mật | IDOR xem đơn người khác | Đăng nhập `customer02`, `GET /orders/<mã đơn của customer01>` | 404 `Không tìm thấy đơn hàng` | 200, lộ địa chỉ, SĐT, sản phẩm của người khác | REQ-ORD-13 | Nghiêm trọng / Cao | TC-ORD-031, TC-SEC-011 |
| B18 | Bảo mật | SQL injection ở ô tìm kiếm | `GET /products?q=x'))) OR 1=1 --` | 0 kết quả (chuỗi được coi là văn bản) | Trả toàn bộ 50 sản phẩm, kể cả sản phẩm ngừng bán và đã xóa; `q='` → 500 | REQ-SEC-05, REQ-CAT-05 | Nghiêm trọng / Cao | TC-CAT-020 |
| B19 | Bảo mật | Thiếu kiểm tra quyền khi sửa sản phẩm | Đăng nhập `staff` (hoặc customer), `PUT /admin/products/1` | 403 `FORBIDDEN` | 200, sản phẩm bị sửa | REQ-RBAC-01, 02 | Nghiêm trọng / Cao | TC-RBAC-010 |
| B20 | Bảo mật | Token đặt lại mật khẩu dùng lại được | Dùng cùng link đặt lại mật khẩu 2 lần | Lần 2: `Liên kết không hợp lệ hoặc đã hết hạn` | Lần 2 vẫn đổi được mật khẩu | REQ-AUTH-21 | Cao / Cao | TC-AUTH-025 |
| B21 | Bảo mật | Không khóa đăng nhập sau 5 lần sai | Đăng nhập sai 6 lần liên tiếp | Lần 5 trở đi: 423 `ACCOUNT_TEMP_LOCKED` | Luôn 401, dò mật khẩu không giới hạn | REQ-AUTH-13 | Cao / Cao | TC-AUTH-015 |
| B22 | Bảo mật | XSS lưu trữ ở đánh giá | Viết đánh giá `<img src=x onerror=alert('XSS')>` rồi mở trang sản phẩm | Hiện nguyên văn chuỗi | Trình duyệt chạy script (hiện hộp alert) | REQ-REV-03 | Nghiêm trọng / Cao | TC-REV-009 |
| B23 | Bảo mật | Lộ mã băm mật khẩu | `GET /users/me` | Không có trường mật khẩu | Có `passwordHash` (bcrypt) | REQ-SEC-04 | Cao / Cao | TC-SEC-002 |
| B24 | Bảo mật | Mass assignment đổi vai trò | `PATCH /users/me` body `{"fullName":"Khách","role":"admin"}` rồi đăng nhập lại | `role` bị bỏ qua | Tài khoản thành admin, vào được `/admin` | REQ-ACC-02 | Nghiêm trọng / Cao | TC-SEC-010 |
| B25 | API | Làm tròn giảm giá khác nhau giữa giỏ và đơn | AC-009 (245.995 ₫) × 1 + `WELCOME10`, so tổng giỏ và tổng đơn | Giảm 24.599 ₫ ở cả hai (làm tròn xuống) | Giỏ 24.599 ₫, đơn 24.600 ₫ → tổng lệch 1 ₫ | REQ-PRC-02, REQ-PRC-05 | Trung bình / Trung bình | TC-PRC-013, TC-ORD-021, TC-PAY-018, TC-E2E-001 |
| B26 | API | Sản phẩm đã xóa vẫn hiện khi tìm kiếm | Tìm "dong ho" (DC-005 "Đồng hồ treo tường vintage" đã xóa mềm) | Không có DC-005 | Có DC-005 trong kết quả (danh sách không từ khóa vẫn đúng) | REQ-CAT-02, REQ-ADM-02 | Trung bình / Trung bình | TC-CAT-017, TC-ADM-014 |
| B27 | UI | Badge giỏ không cập nhật sau khi đặt hàng | Đặt hàng COD trên giao diện, quan sát biểu tượng giỏ trước khi tải lại trang | `0` | Vẫn số cũ tới khi tải lại trang | REQ-CART-06 | Thấp / Trung bình | TC-PRC-013, TC-ORD-009, TC-E2E-001 |
| B28 | API | Không áp giới hạn lượt dùng mỗi khách | `customer01` (đã dùng `MOTLAN`) áp lại `MOTLAN` | 422 `COUPON_USER_LIMIT` | Áp dụng được, đặt đơn được | REQ-CPN-03 | Cao / Cao | TC-CPN-009, TC-CPN-015 |
| B29 | Hiệu năng | Danh sách sản phẩm chậm (N+1 + trễ) | `GET /products?limit=12`, đo thời gian; test tải 20 người dùng | P95 < 500 ms | Mỗi sản phẩm thêm 1 truy vấn + 120 ms: trang 12 sản phẩm mất khoảng 1,5 giây; P95 vượt xa ngưỡng | REQ-NFR-01 | Cao / Trung bình | TC-NFR-007, TC-NFR-008 |
| B30 | Bảo mật | Lộ thông tin debug khi lỗi 500 | `GET /api/v1/test/error` (header `X-Test-Key`), hoặc bất kỳ lỗi 500 nào khác khi bật kèm B11/B18 | Chỉ `code`, `message`, `requestId` | Có `error.debug` chứa câu SQL, stack trace | REQ-SEC-01 | Cao / Cao | TC-SEC-012 |
| B31 | API | Hoàn tiền không trừ phần giảm giá của đơn | Đơn thẻ 1.496.000 ₫ dùng `WELCOME10` (giảm 50.000 ₫, trả 1.446.000 ₫); trả toàn bộ sản phẩm | Hoàn 1.446.000 ₫ (tiền hàng − giảm giá phân bổ) | Hoàn 1.496.000 ₫, nhiều hơn khách đã trả | REQ-RET-05, REQ-RET-12 | Nghiêm trọng / Cao | TC-RET-003, TC-RET-010, TC-RET-020 |
| B32 | API | Hạn trả hàng tính từ ngày đặt thay vì ngày giao | Tạo đơn đã giao bằng `POST /test/orders/delivered` với `deliveredDaysAgo: 8` (giao cách đây 8 ngày, nhưng đơn vừa được tạo); mở chi tiết đơn / tạo yêu cầu trả | `canReturn=false`, tạo yêu cầu → 422 `RETURN_WINDOW_EXPIRED` | `returnDeadline` = ngày đặt + 7 ngày nên `canReturn=true` và tạo được yêu cầu dù đã quá 7 ngày kể từ lúc giao | REQ-RET-03 | Cao / Cao | TC-RET-005 |
| B33 | DB | Nhận hàng lỗi vẫn nhập lại kho | Yêu cầu lý do `DEFECTIVE`, duyệt rồi nhận hàng (hoặc gửi `restock:false`); xem tồn kho và `inventory_movements` | Dòng `restock=false` không đổi tồn kho | Tồn kho tăng, có dòng `RETURN` dù hàng lỗi | REQ-RET-09 | Cao / Trung bình | TC-RET-014 |
| B34 | API | Hai yêu cầu trả đồng thời vượt số lượng đã mua | Gửi song song 2 `POST /orders/{code}/returns` cùng trả 2 sản phẩm của dòng chỉ mua 2 (Postman runner / script) | 1 yêu cầu 201, yêu cầu kia 422 `RETURN_QTY_EXCEEDED` | Cả hai 201, tổng trả 4 > 2 đã mua, hoàn tiền gấp đôi | REQ-RET-04 | Nghiêm trọng / Cao | TC-RET-019 |
| B35 | API | Hoàn một phần nhưng giao dịch thanh toán thành "Đã hoàn tiền" | Trả 1 trong nhiều sản phẩm của đơn thẻ, nhận hàng, chờ webhook | Giao dịch `PARTIALLY_REFUNDED`, `refundedAmount` = số đã hoàn | Giao dịch `REFUNDED` dù chỉ hoàn một phần (đối soát báo đã hoàn hết) | REQ-RET-10, REQ-RET-12 | Cao / Trung bình | TC-RET-013, TC-RET-017, TC-RET-020 |
| B36 | Bảo mật | Xem được yêu cầu trả hàng của người khác (IDOR) | `customer03` gọi `GET /returns/{mã của customer02}` | 404 `NOT_FOUND` | 200 kèm đầy đủ dòng, số tiền, email khách | REQ-RET-01 | Cao / Cao | TC-RET-009 |
| B37 | API | Hai người duyệt cùng một yêu cầu đều thành công | Hai staff/admin gửi song song `POST /admin/returns/{code}/approve` cho cùng một yêu cầu `REQUESTED` | Một người 200, người còn lại 409 `INVALID_RETURN_TRANSITION`; 1 dòng lịch sử, 1 thông báo | Cả hai 200; lịch sử có 2 dòng `REQUESTED → APPROVED`, khách nhận 2 thông báo và 2 email | REQ-RET-08 | Trung bình / Trung bình | TC-RET-021 |
| B38 | DB | Mã giảm giá được hoàn lại ngay cả khi chỉ trả một phần đơn | Đơn dùng `WELCOME10` gồm 2 sản phẩm; trả 1 sản phẩm, nhận hàng, hoàn tiền xong; kiểm tra `coupons.used_count` và `coupon_usages` | Mã chỉ được hoàn khi đã trả hết đơn; trả một phần thì `used_count` giữ nguyên | `used_count` giảm và dòng `coupon_usages` bị xóa sau lần trả một phần, khách dùng lại mã dù vẫn giữ một phần hàng | REQ-RET-15 | Cao / Trung bình | TC-RET-018 |
| B39 | API/DB | Race condition: bán vượt số suất flash sale | Flash sale `quota` 1 cho sản phẩm có nhiều tồn kho (ví dụ AC-003); hai khách cùng đặt hàng song song (script `scripts/race/flash-sale-race.mjs`) | 1 đơn 201, đơn kia 409 `FLASH_QUOTA_EXCEEDED`, `sold` = 1 | Cả hai 201, `sold` = 2 > `quota` (không có ràng buộc DB chặn); tổng số lượng dòng đơn flash lớn hơn số suất | REQ-FLS-06 | Nghiêm trọng / Cao | TC-FLS-024 |
| B40 | API | Giới hạn mỗi khách bỏ qua các đơn đã mua | `perUserLimit` 1; khách mua 1 sản phẩm flash, đặt xong rồi mua tiếp lần nữa | Lần mua thứ hai bị 422 `FLASH_LIMIT_EXCEEDED` (đếm cả đơn chưa hủy) | Lần hai vẫn thành công, khách mua quá hạn mức; giỏ hàng cũng không cảnh báo | REQ-FLS-05 | Cao / Cao | TC-FLS-018 |
| B41 | DB | Hủy đơn không trả lại suất flash sale | Mua suất flash, hủy đơn (khi `PENDING_PAYMENT`), xem `sold` | `sold` giảm đúng số đã hủy, suất bán lại được | `sold` giữ nguyên, suất mất vĩnh viễn; `sold` lệch với tổng đơn chưa hủy | REQ-FLS-07 | Cao / Trung bình | TC-FLS-019, TC-FLS-022 |
| B42 | API | Sửa được giá flash sau khi chương trình đã bắt đầu | `PATCH /admin/flash-sales/{id}` body `{"flashPrice":...}` khi trạng thái LIVE | 409 `FLASH_SALE_STARTED` | 200, giá đổi giữa chừng nên khách cùng chương trình trả hai mức giá | REQ-FLS-08 | Trung bình / Trung bình | TC-FLS-012 |
| B43 | API | Mã TOTP đã dùng vẫn dùng lại được | Lấy mã bằng `GET /test/users/{email}/totp`, đăng nhập hai bước thành công, rồi đăng nhập lại và gửi đúng mã đó | Lần hai 401 `INVALID_TWO_FACTOR_CODE` (mỗi mã dùng một lần) | Lần hai 200: kẻ nhìn thấy mã (nhìn trộm, nghe lén) dùng lại được trong cả 30 giây | REQ-MFA-06 | Cao / Cao | TC-MFA-028, TC-MFA-040 |
| B44 | API | Không giới hạn số lần đoán mã 2FA | Gửi liên tiếp hơn 5 mã sai với cùng một `challengeToken` | Lần sai thứ 5 trả 423 `TWO_FACTOR_LOCKED`, challenge bị hủy | Luôn 401, thử bao nhiêu lần cũng được, thử hết 10^6 mã sẽ vào được | REQ-MFA-05 | Nghiêm trọng / Cao | TC-MFA-029, TC-MFA-040 |
| B45 | DB | Mã khôi phục không bị đánh dấu đã dùng | Đăng nhập hai lần bằng cùng một mã khôi phục | Lần hai 401; `recoveryCodesRemaining` giảm 1 | Lần hai vẫn 200; số mã còn lại không giảm, mã "dùng một lần" dùng mãi | REQ-MFA-07 | Cao / Cao | TC-MFA-013, TC-MFA-040 |
| B46 | API | Callback OAuth không kiểm tra `state` (CSRF đăng nhập) | Gọi `POST /auth/oauth/google/callback` chỉ với `code`, hoặc với `state` bịa | 400 `INVALID_OAUTH_STATE` | 200 và nhận token: kẻ tấn công ép nạn nhân đăng nhập vào tài khoản của kẻ tấn công | REQ-MFA-11 | Cao / Cao | TC-MFA-030, TC-MFA-040 |
| B47 | API | Liên kết Google theo email chưa được xác minh (chiếm tài khoản) | MockGoogle ủy quyền với email của khách có sẵn, **bỏ chọn** ô "đã xác minh", gọi callback | 403 `OAUTH_EMAIL_NOT_VERIFIED`, không liên kết | 200, kẻ tấn công nhận token của tài khoản nạn nhân và tài khoản bị liên kết với danh tính của hắn | REQ-MFA-12 | Nghiêm trọng / Cao | TC-MFA-019, TC-MFA-031, TC-MFA-040 |
| B48 | API | Hai yêu cầu refresh đồng thời với cùng một token đều thành công | Bắn song song nhiều `POST /auth/refresh` với cùng refresh token (script `scripts/race/auth-attacks.mjs --only refresh`) | Đúng 1 yêu cầu 200, còn lại 401 | Nhiều yêu cầu 200, mỗi yêu cầu nhận cặp token mới còn hiệu lực: một token bị trộm vẫn song song với token của người thật, không bị phát hiện | REQ-MFA-15 | Cao / Trung bình | TC-MFA-038, TC-MFA-040 |
| B49 | API | MockGoogle so khớp `redirect_uri` theo tiền tố | Mở `/mock-google/authorize` với `redirect_uri=http://localhost:3000.evil.test/oauth/callback` | 400 trang lỗi, không có biểu mẫu | 200 có biểu mẫu; sau khi "Cho phép", `code` bị chuyển hướng tới tên miền của kẻ tấn công (open redirect) | REQ-MFA-10 | Cao / Trung bình | TC-MFA-032, TC-MFA-040 |
| B50 | API | Dùng lại refresh token đã thu hồi không thu hồi các phiên còn lại | Refresh bằng token A (nhận B), refresh lại bằng A (kẻ trộm), rồi refresh bằng B | Lần dùng lại A thu hồi mọi phiên; refresh bằng B trả 401 | Refresh bằng B vẫn 200: phát hiện dùng lại token cũ chỉ báo lỗi chứ không chặn kẻ trộm | REQ-MFA-15, REQ-AUTH-17 | Cao / Trung bình | TC-MFA-033, TC-MFA-040 |
| B51 | API | Tách đơn: ngưỡng miễn phí ship xét trên cả lần thanh toán thay vì từng đơn | Giỏ 717.000 ₫ (BK-105 ×1 + BK-003 ×3), tách 2 đơn giao: 450.000 ₫ và 267.000 ₫, gọi `POST /checkout/split/preview` | Cả hai đơn dưới 500.000 ₫ nên đều tính phí cơ bản (30.000 ₫ và 40.000 ₫) | Cả hai đơn đều `baseShippingFee` 0 vì tổng cả giỏ vượt 500.000 ₫ | REQ-SHP-13 | Cao / Cao | TC-SHP-032 |
| B52 | API | VAT làm tròn xuống thay vì làm tròn nửa lên | Mua BK-001 (129.000 ₫, sách 5%), `POST /checkout/preview` | VAT dòng = 6.143 (6.142,857 làm tròn lên) | VAT dòng = 6.142 (cắt phần thập phân); tổng VAT của đơn lệch 1 đồng so với tính tay | REQ-SHP-06 | Trung bình / Trung bình | TC-SHP-016 |
| B53 | API/DB | Chia giảm giá cho các đơn/dòng bằng `round` từng phần nên tổng lệch | Giỏ BK-001 ×3 (129.000 ₫ một cái) dùng `GIAM50K`, tách 3 đơn giao mỗi đơn 1 sản phẩm | Giảm giá các đơn cộng đúng 50.000 ₫ (16.667 + 16.667 + 16.666) | Mỗi đơn 16.667, tổng 50.001 ₫ (lệch 1 đồng); tương tự với `discountShare` các dòng | REQ-SHP-07, REQ-SHP-12 | Cao / Trung bình | TC-SHP-027, TC-SHP-043 |
| B54 | API | Mã FREESHIP miễn luôn phụ phí giao nhanh | Giỏ 287.000 ₫, mã `FREESHIP`, giao nhanh nội thành, `POST /checkout/preview` | `baseShippingFee` 0, `expressFee` 25.000, `shippingFee` 25.000 | `expressFee` 0, `shippingFee` 0: khách được giao nhanh miễn phí | REQ-SHP-03 | Cao / Trung bình | TC-SHP-015, TC-SHP-034 |
| B55 | DB | Hủy một đơn trong nhóm tách vẫn trả lại lượt dùng mã giảm giá | Đặt tách 2 đơn dùng `WELCOME10`, hủy một đơn, xem `coupons.used_count` | `used_count` giữ nguyên cho tới khi hủy hết đơn trong nhóm | `used_count` giảm 1 ngay: khách còn đơn đang hoạt động vẫn dùng lại được mã | REQ-SHP-12 | Cao / Trung bình | TC-SHP-036 |
| B56 | API | Tách đơn chấp nhận phân bổ thiếu số lượng và vẫn dọn sạch giỏ | Giỏ có AC-003 ×2, BK-003 ×1; `POST /checkout/split` chỉ chia AC-003 ×1 và BK-003 ×1 | 422 `SPLIT_QUANTITY_MISMATCH`, giỏ giữ nguyên | 201, một AC-003 biến mất khỏi giỏ mà không thuộc đơn nào | REQ-SHP-10 | Cao / Cao | TC-SHP-020, TC-SHP-021 |
| B57 | API | Cursor so sánh thiếu khóa phụ `id` nên bỏ sót bản ghi bằng giá trị sắp xếp | `GET /api/v2/products?sort=price&limit=3`, gọi tiếp bằng `nextCursor` | Trang 2 bắt đầu bằng BK-002 (99.000 ₫, bằng giá AC-003 cuối trang 1) | BK-002 biến mất khỏi mọi trang; đi hết danh sách thiếu sản phẩm | REQ-APV-12 | Cao / Cao | TC-APV-026, TC-APV-027 |
| B58 | API | Cursor không gắn với bộ lọc, sort và người dùng | Lấy `nextCursor` của `sort=price&limit=2`, dùng lại với `sort=-price` | 400 `CURSOR_MISMATCH` | 200 với dữ liệu sai vị trí (đổi sang sort khác kiểu khóa có thể gây 500) | REQ-APV-13 | Trung bình / Trung bình | TC-APV-031, TC-APV-032 |
| B59 | API | Lỗi 404 của v2 trả theo định dạng v1 | `GET /api/v2/products/999999` | `application/problem+json` với `code`, `detail`... | `application/json` với `{ error: {...} }` | REQ-APV-06 | Trung bình / Cao | TC-APV-005, TC-APV-023, TC-APV-033 |
| B60 | API | Phí ship ở đơn hàng v2 trả dạng chuỗi | `GET /api/v2/orders` bằng `customer01` | `amounts.shippingFee.amount` là số | `"amount": "30000"` (chuỗi); client cộng tiền bị nối chuỗi | REQ-APV-07 | Cao / Cao | TC-APV-015, TC-APV-021, TC-APV-022, TC-APV-035 |
| B61 | API | `hasMore` sai khi trang cuối đầy đúng `limit` | `GET /api/v2/products?category=sach&limit=4`, sang trang 2 | Trang 2: `hasMore: false`, `nextCursor: null` | `hasMore: true`, trang 3 rỗng | REQ-APV-11 | Trung bình / Trung bình | TC-APV-017 |
| B62 | API | v1 bỏ trường `salePrice` khi giá trị là null (phá vỡ tương thích ngược) | `GET /api/v1/products/12` | Có `"salePrice": null` | Không có khóa `salePrice` | REQ-APV-03 | Cao / Cao | TC-APV-024 |
| B63 | API/Bảo mật | Chi tiết đơn v2 trả thừa trường `customer` ngoài hợp đồng | `GET /api/v2/orders/{code}` | Chỉ có các trường trong OpenAPI v2 | Thêm `customer` gồm id, email, họ tên | REQ-APV-05 | Trung bình / Trung bình | TC-APV-022 |
| B64 | API | Trạng thái đơn hủy ở v2 sai chính tả so với enum | `GET /api/v2/orders` bằng `customer01`, xem đơn đã hủy | `CANCELLED` | `CANCELED` (một chữ L); client so chuỗi không nhận ra đơn hủy | REQ-APV-09 | Cao / Cao | TC-APV-007, TC-APV-021, TC-APV-022, TC-APV-035 |

## Gợi ý phân tích nguyên nhân (để luyện đọc code)

| Mã | Vị trí trong code |
|---|---|
| B01, B27 | `frontend/src/components/Layout.jsx`, `frontend/src/pages/Shopping.jsx` |
| B02 | `frontend/src/pages/Auth.jsx` |
| B03 | `frontend/src/components/ui.jsx` (Pagination) |
| B04, B06 | `frontend/src/pages/Shopping.jsx`, `frontend/src/utils/format.js` |
| B22 | `frontend/src/pages/Catalog.jsx` (dangerouslySetInnerHTML) |
| B05, B18, B26, B29 | `backend/src/routes/catalog.js` |
| B07, B28 | `backend/src/services/coupons.js` |
| B08 | `backend/src/routes/cart.js` |
| B09, B10, B25 | `backend/src/services/pricing.js`, `backend/src/services/orders.js` |
| B11, B12, B13 | `backend/src/services/orders.js` |
| B14, B17 | `backend/src/routes/orders.js` |
| B15, B16 | `backend/src/services/payments.js` |
| B19 | `backend/src/routes/admin/products.js` |
| B20, B21 | `backend/src/routes/auth.js` |
| B23, B24 | `backend/src/routes/users.js` |
| B30 | `backend/src/middleware/common.js` |
| B31, B32, B33, B34, B35 | `backend/src/services/returns.js` |
| B36 | `backend/src/routes/returns.js` |
| B37, B38 | `backend/src/services/returns.js` |
| B39, B41 | `backend/src/services/flash.js` (reserveFlash, releaseFlashForOrder), `backend/src/services/orders.js` |
| B40 | `backend/src/services/flash.js` (assertFlashAllowance), `backend/src/routes/cart.js` |
| B42 | `backend/src/routes/admin/flash.js` |
| B43, B44, B45 | `backend/src/services/mfa.js` (verifySecondFactor, completeChallenge) |
| B46, B47 | `backend/src/routes/security.js` (callback OAuth) |
| B48, B50 | `backend/src/routes/auth.js` (refresh) |
| B49 | `backend/src/mockgoogle/router.js` (checkParams) |
| B51, B56 | `backend/src/services/checkout.js` (buildPlan) |
| B52, B53, B54 | `backend/src/services/shipping.js` (vatIncluded, allocate, shippingFor) |
| B55 | `backend/src/services/orders.js` (cancelOrder) |
| B57, B58, B61 | `backend/src/utils/cursor.js` (keysetWhere, decodeCursor, toPage) |
| B59 | `backend/src/middleware/common.js` (sendError) |
| B60, B63, B64 | `backend/src/services/v2-dto.js` |
| B62 | `backend/src/routes/catalog.js` (toPublicDto) |

Mỗi lỗi được bật/tắt bằng hàm `bug('Bxx')` (backend) hoặc `flag('Bxx')` (frontend): tìm chuỗi này để thấy đúng dòng gây lỗi.
