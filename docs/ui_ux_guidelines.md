# Hướng dẫn UI/UX

## Phương án D: giao diện quản lý và không gian lập trình

Các trang quản lý theo phong cách Modern SaaS: sidebar thu gọn, thanh điều hướng, bảng và biểu mẫu. Không gian lập trình theo phong cách IDE: ẩn sidebar, đặt đề bên trái, Monaco Editor bên phải và kết quả bên dưới. Cả hai dùng chung thành phần, màu trạng thái và cách điều hướng. Giao diện dùng tiếng Việt; giữ các thuật ngữ quen thuộc như Input, Output và Accepted kèm giải thích khi cần.

## Nhận diện và bố cục

| Thành phần | Sáng | Tối |
| --- | --- | --- |
| Màu chủ đạo Indigo | `#4F46E5` | `#818CF8` |
| Nền trang | `#F8FAFC` | `#0B1120` |
| Nền khối nội dung | `#FFFFFF` | `#111827` |
| Chữ chính | `#0F172A` | `#F1F5F9` |
| Chữ phụ | `#64748B` | `#94A3B8` |
| Viền | `#E2E8F0` | `#263244` |

Bảng màu là điểm xuất phát; kiểm tra tương phản theo từng cặp chữ và nền. Mặc định dùng giao diện sáng và ghi nhớ lựa chọn sáng hoặc tối. Dùng Be Vietnam Pro cho giao diện, JetBrains Mono cho mã, input, output và lỗi biên dịch. Đóng gói font và editor tại máy. Dùng `shadcn/ui` và Lucide React; không dùng emoji làm icon chức năng. Ưu tiên màn hình laptop 1366×768 và 1920×1080. Đề xuất dùng bội số 4 px cho khoảng cách, bo góc 8–12 px và hiệu ứng ngắn; tôn trọng cài đặt giảm chuyển động.

## Màn hình và đường dẫn dự kiến

| Vai trò | Nhóm màn hình | Đường dẫn minh họa |
| --- | --- | --- |
| Chung | Đăng nhập, đăng ký, trạng thái, đổi mật khẩu tạm, hồ sơ và cài đặt | `/login`, `/register`, `/account/status`, `/change-password`, `/profile`, `/settings` |
| Sinh viên | Tổng quan, ngân hàng đề, luyện tập, bài thực hành và workspace có điểm | `/dashboard`, `/problems`, `/problems/:id`, `/assignments`, `/assignments/:id`, `/assignments/:id/problems/:problemId` |
| Sinh viên | Lịch sử, chi tiết bài nộp, điểm cá nhân, xếp hạng | `/submissions`, `/submissions/:id`, `/grades`, `/leaderboard` |
| Giảng viên | Tổng quan, quản lý sinh viên, ngân hàng đề, tạo và sửa đề, xem trước | `/teacher/dashboard`, `/teacher/students`, `/teacher/problems`, `/teacher/problems/new`, `/teacher/problems/:id/edit` |
| Giảng viên | Bài thực hành, tạo và sửa bài, bài nộp, bảng điểm | `/teacher/assignments`, `/teacher/assignments/new`, `/teacher/assignments/:id/edit`, `/teacher/submissions`, `/teacher/assignments/:id/grades` |

Dùng chung form tạo và sửa, workspace, trình xem bài nộp và mẫu bảng dữ liệu. Trang không đủ quyền và không tìm thấy có cách quay lại phù hợp. Đường dẫn và chi tiết bố cục còn có thể điều chỉnh khi dựng màn hình.

## Wireframe các luồng chính

```text
Giảng viên   [Sidebar]  [Breadcrumb]  [Sáng/tối]  [Tài khoản]
Tổng quan    [Sinh viên] [Đề] [Bài nộp] [Điểm TB]
             [Chờ duyệt: Xem ngay] [Tạo đề] [Giao bài]
             [Bài đang mở: Đã nộp / Tổng số] [Xem bảng điểm]

Soạn đề      [Thông tin] [Nội dung] [Test case] [Xem trước]
             [Test] [Công khai/Ẩn] [Trọng số] [Tỷ lệ]
             [Lưu nháp] [Xuất bản]

Workspace    [Quay lại] [Ngữ cảnh] [Hạn / Lượt] [Chạy thử] [Nộp bài]
             [Đề, ví dụ, lịch sử] | [C++ / Python] [Đã lưu]
                                  | [Monaco Editor]
                                  | [Input mẫu / Tùy chỉnh] [Kết quả]

Bảng điểm    [Bài thực hành] [Tạm thời nếu còn bài chờ] [Xuất Excel]
             [MSSV] [Họ tên] [Điểm từng đề: mở bài nộp] [Tổng]
```

Dashboard dùng thẻ số, thanh tiến độ và danh sách, không cần biểu đồ. Tách nút chạy thử và nộp bài. Nếu đề luyện tập cũng thuộc bài thực hành đang mở, hiển thị liên kết chuyển ngữ cảnh và giải thích rằng luyện tập không tính điểm. Cảnh báo rõ ở lượt cuối hoặc khi nộp muộn; phím tắt không bỏ qua xác nhận.

## Trạng thái và nghiệm thu

- Dùng skeleton khi tải danh sách; phân biệt danh sách rỗng, bộ lọc không có kết quả, lỗi mạng và không đủ quyền. Có hành động tiếp theo phù hợp, chẳng hạn xóa bộ lọc hoặc thử lại.
- Báo lỗi cạnh trường nhập. Giữ dữ liệu đã điền khi lỗi. Hiện tiến trình gửi, ngăn gửi trùng và cảnh báo khi rời form chưa lưu.
- Nhãn và icon đi cùng màu: AC xanh lá, WA đỏ, CE và TLE cam, RE tím, lỗi hệ thống xám. Đừng dùng màu để truyền tải thông tin duy nhất. Nếu chưa công bố, chỉ hiện biên nhận, không hiện điểm, verdict hoặc tiến trình test.
- Dùng bàn phím để vào form, mở menu và thao tác với dialog. Giữ chỉ dấu focus rõ và trả focus về nút mở khi đóng dialog. Tooltip không thay thế nhãn có thể đọc.
- Kiểm tra hai giao diện sáng và tối trên laptop. Tải lại workspace phải lấy đúng bản nháp theo tài khoản, ngữ cảnh, đề và ngôn ngữ. Lỗi chấm không xóa code. Khi mở lại bài nộp, kết quả phải gắn với đúng mã nguồn đã gửi.

Xem [đặc tả chức năng](functional_specification.md) và [quy tắc công bố kết quả](business_rules.md).