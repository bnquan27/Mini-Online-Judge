# Mini Online Judge — hiện trạng và kế hoạch nghiệm thu

Mốc rà soát mã nguồn `1e2d1c7` và các thay đổi cho TEST-01, AUTH-01, ASSIGNMENT-03, SUBMISSION-03. Phạm vi là ứng dụng web cho một lớp mặc định, chạy nội bộ trên máy demo. Sinh viên luyện tập tự do hoặc làm bài thực hành có điểm. Giảng viên quản lý tài khoản, đề, bài giao và kết quả.

Đã triển khai hai mục P0 và hai mục P1 phát hiện khi rà soát. Các bước nghiệm thu còn lại nằm ở mục 3.

## 1. Chức năng đã triển khai

| Nhóm | Hiện trạng | Mã nguồn chính |
| --- | --- | --- |
| Tài khoản | Đăng ký, chờ duyệt, từ chối và gửi lại, đăng nhập, đăng xuất, đổi mật khẩu tạm, sửa hồ sơ. Giảng viên tạo, sửa, khóa, mở khóa, đặt lại mật khẩu, duyệt hàng loạt và nhập Excel có xem trước. | [Xác thực](../src/client/auth.tsx), [hồ sơ](../src/client/profile.tsx), [quản lý](../src/client/forms.tsx), [API](../src/server/api.ts) |
| Ngân hàng đề | Tìm và lọc, lưu nháp, xuất bản riêng tư hoặc công khai, lưu trữ, nhân bản, xem trước Markdown và chạy lời giải mẫu. Khi xuất bản cần nội dung, test mẫu, test ẩn và tổng trọng số dương. | [Soạn đề](../src/client/forms.tsx), [quy tắc xuất bản](../src/server/domain.ts) |
| Làm bài | Monaco hỗ trợ C++, Python, C, Rust, Go, C#, JavaScript, TypeScript và Java. Đề dùng stdin/stdout. Giảng viên có thể giới hạn ngôn ngữ theo đề và bài thực hành. Có bản nháp cục bộ, phím tắt, chạy mẫu hoặc input tùy chỉnh, nộp bài, theo dõi tiến trình và khôi phục mã từ lịch sử. | [Không gian làm bài](../src/client/workspace.tsx), [ngôn ngữ](../src/shared/languages.ts) |
| Bài thực hành | Chọn đề, sắp xếp, chia điểm, nhân bản, đặt giờ mở và hạn nộp, giới hạn lượt theo đề, cấu hình phạt muộn, công bố kết quả, xem lại và gia hạn toàn lớp. | [Soạn bài thực hành](../src/client/assignment.tsx), [quyền truy cập](../src/server/domain.ts) |
| Điểm và báo cáo | Chọn điểm cao nhất hoặc lần nộp cuối theo thứ tự nhận. Giảng viên mở bài nộp từ ô điểm và xuất Excel theo bài thực hành. Có tổng quan theo vai trò, xếp hạng luyện tập và xếp hạng bài thực hành với tùy chọn ẩn danh. | [Tổng quan, bảng điểm và xếp hạng](../src/client/pages.tsx), [mô hình dùng chung](../src/shared/model.ts) |

## 2. Tiến độ theo đặc tả

Đối chiếu [yêu cầu sản phẩm](requirements.md), [đặc tả chức năng](functional_specification.md), [quy tắc nghiệp vụ](business_rules.md) và [hướng dẫn giao diện](ui_ux_guidelines.md). Danh sách này chỉ theo dõi bốn mục phát hiện trong lần rà soát.

### P0 — đã triển khai và kiểm thử

- [x] **TEST-01 · Phân biệt bỏ sót dữ liệu với chuỗi rỗng.** [Form tạo test](../src/client/forms.tsx) cho phép xác nhận riêng Input và Output rỗng. Bản nháp được phép để trống. [Máy chủ](../src/server/domain.ts) chặn xuất bản nếu thiếu xác nhận và giữ nguyên ý nghĩa của test rỗng trong đề đã xuất bản trước đây.
- [x] **AUTH-01 · Hiển thị lỗi đăng ký cạnh trường tương ứng.** [API](../src/server/api.ts) xác định trường sai hoặc trùng MSSV, email. [Form đăng ký](../src/client/auth.tsx) liên kết thông báo với ô cần sửa, xóa lỗi khi sửa ô đó và giữ các giá trị còn lại.

### P1 — đã triển khai và kiểm thử

- [x] **ASSIGNMENT-03 · Xem trước bài thực hành.** Từ [form giao bài](../src/client/assignment.tsx), chọn **Xem trước** để xem bản nháp như sinh viên khi bài đang mở. Giảng viên kiểm tra thứ tự đề, điểm, lịch, giới hạn lượt và chính sách công bố. Nút làm bài bị khóa. **Tiếp tục chỉnh sửa** giữ nguyên các thay đổi chưa lưu.
- [x] **SUBMISSION-03 · So sánh với điểm tốt nhất trước đó.** [Khung kết quả](../src/client/workspace.tsx) và chi tiết bài nộp hiển thị mức tăng, giảm hoặc bằng điểm tốt nhất sau phạt của các lần nộp trước. [Phép so sánh](../src/shared/model.ts) tách riêng từng sinh viên, đề và bài thực hành. Luyện tập có lịch sử riêng. Khi chưa có điểm để đối chiếu hoặc chưa công bố, sinh viên không thấy so sánh.

## 3. Kiểm thử và nghiệm thu

- [x] `npm test` đạt 13/13 test [API](../tests/api.test.ts) và [worker](../tests/worker.test.ts). Đã kiểm tra cả đề cũ có test rỗng khi đổi quyền hiển thị.
- [x] `npm run build` thành công. `npm run e2e` đạt 35/35 test với PGlite, gồm [đăng ký](../tests/accounts.spec.ts) và [xuất bản đề, xem trước bài thực hành](../tests/catalog.spec.ts).
- [x] Trước khi tích hợp bản hỗ trợ 9 ngôn ngữ, `npm run e2e:live` đạt 66/66 kịch bản trên PostgreSQL và Docker theo [README](../README.md), gồm [so sánh điểm sau phạt và kiểm tra thời điểm công bố](../tests/grading.live.ts).
- [x] Kiểm tra bản xem trước ở 1366×768 và 1920×1080. Không tràn ngang, ngày giờ vẫn giữ nguyên khi quay lại chỉnh sửa.
- [ ] Chạy trọn kịch bản ở mục 4 của [yêu cầu sản phẩm](requirements.md) bằng hai vai trò. Dùng đề riêng tư có test khác trọng số, nộp đúng một phần, thử sát hạn và muộn, tải lại trang rồi đối chiếu bài được chọn với bảng điểm, Excel và xếp hạng trước và sau công bố.
- [ ] Ngắt Internet sau khi chuẩn bị image và dữ liệu mẫu. Mở lại ứng dụng, kiểm tra font, Monaco và chấm thử các ngôn ngữ dùng khi demo.

## 4. Kiến trúc đang chạy

- **Web và API.** React, Vite, React Router, Tailwind CSS và Monaco dùng chung origin với Fastify trong bản demo. API kiểm tra phiên cookie, quyền theo vai trò và quyền trên từng đối tượng. Mật khẩu dùng Argon2. Xem [API](../src/server/api.ts) và [khởi tạo máy chủ](../src/server/main.ts).
- **Dữ liệu.** Drizzle truy vấn PostgreSQL. [Migration](../drizzle/0001.sql) tạo `users`, `sessions`, `problems`, `assignments` và `submissions`. Khi chạy `npm run dev` không có `DATABASE_URL`, API dùng PGlite trong `.data`. Chế độ này không có worker chấm thật.
- **Nhận bài.** API kiểm tra ngữ cảnh, thời điểm nhận trên máy chủ, quyền nộp và lượt còn lại. Mỗi yêu cầu lưu bản chụp dữ liệu dùng để chấm. `RUN` dùng mẫu hoặc input tùy chỉnh, không trừ lượt và không xuất hiện trong lịch sử nộp. `SUBMIT` dùng bộ test của đề. Luyện tập không cộng điểm lớp.
- **Hàng đợi.** [Worker](../src/worker/main.ts) xử lý từng yêu cầu. [Truy vấn nhận việc](../src/worker/queue.ts) ưu tiên `RUN`, dùng `FOR UPDATE SKIP LOCKED` và chuyển trạng thái `PENDING → RUNNING → DONE`. Worker gia hạn quyền xử lý thêm 60 giây khi cập nhật tiến trình và quét việc quá hạn mỗi 10 giây. Việc hết hạn nhận `SYSTEM_ERROR`, không tính điểm hoặc mất lượt.
- **Thực thi.** [Runner](../src/worker/runner.ts) dùng Docker Linux với image GCC, Python và bộ công cụ cho các ngôn ngữ còn lại, tắt mạng, đặt hệ thống tệp gốc chỉ đọc, giới hạn CPU, RAM, số tiến trình, thời gian và đầu ra. Giới hạn thời gian mỗi test Python gấp ba mức cấu hình cho C++. Môi trường này dành cho demo nội bộ.
- **Tính điểm.** Điểm bài nộp bằng điểm tối đa nhân tỷ lệ trọng số test đạt rồi nhân phần còn lại sau phạt. Ví dụ, đạt 3/4 tổng trọng số trên thang 10 và bị phạt 20% được 6 điểm. API áp dụng thời điểm công bố và ẩn dữ liệu test kín khi trả kết quả cho sinh viên.

## 5. Ngoài phạm vi bản đầu

P2 gồm nhiều lớp, kỳ thi, đồng bộ bản nháp, gamification, báo cáo tổng hợp nhiều bài thực hành và phân tích nâng cao. Chưa có yêu cầu triển khai hàng đợi ngoài PostgreSQL, nhiều worker, cập nhật thời gian thực qua SSE hoặc WebSocket, email, đăng nhập ngoài hay bộ chấm tùy biến do giảng viên cung cấp.
