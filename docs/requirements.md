# Yêu cầu sản phẩm

## 1. Mục tiêu và phạm vi

Mini Online Judge là bài tập lớn hỗ trợ luyện lập trình và giao bài có tính điểm cho một lớp mặc định. Sinh viên viết và nộp C++ hoặc Python. Giảng viên chuẩn bị đề, xác định cách tính điểm và xem kết quả toàn lớp. Bản đầu chạy demo nội bộ trên laptop, không nhận mã nguồn từ Internet.

Hai ngữ cảnh dùng chung ngân hàng đề và hệ thống chấm: luyện tập tự do không tính điểm lớp, và làm bài thực hành có thời hạn. Giảng viên quản lý cả lớp, không cần vai trò quản trị riêng.

## 2. Yêu cầu theo mức ưu tiên

P0 là luồng bắt buộc để nghiệm thu sản phẩm. P1 nằm trong phạm vi đã chọn nhưng triển khai sau khi P0 chạy ổn định. P2 không cam kết cho bản đầu.

| Nhóm | P0 | P1 |
| --- | --- | --- |
| Tài khoản | Đăng ký, kiểm tra trạng thái, duyệt hoặc từ chối, tạo thủ công, đăng nhập, đăng xuất, đổi mật khẩu tạm, khóa và đặt lại mật khẩu. | Hồ sơ, gửi lại yêu cầu, duyệt hàng loạt, nhập Excel có xem trước. |
| Ngân hàng đề | Danh sách và lọc; tạo, sửa, xuất bản, chuyển quyền hiển thị, lưu trữ; đề Markdown; test công khai và test ẩn có trọng số chỉnh được. | Xem trước, nhân bản đề, kiểm tra bộ test bằng lời giải mẫu. |
| Không gian lập trình | Monaco Editor, C++ và Python, chạy mẫu hoặc input tùy chỉnh, nộp bài thật, xem verdict và lịch sử cá nhân. | Bản nháp local, đổi cỡ chữ, kéo vùng chia, toàn màn hình, sao chép, phím tắt, khôi phục code cũ. |
| Bài thực hành | Soạn và giao bài toàn lớp, điểm tối đa từng đề, thời điểm mở, hạn nộp, giới hạn lượt, điểm cao nhất hoặc lần cuối, nộp muộn có phạt, thời điểm công bố, xem lại đề, gia hạn toàn lớp. | Nhân bản, xem trước, kéo sắp xếp, chia đều điểm, cảnh báo và đếm ngược. |
| Bảng điểm | Tính điểm theo trọng số và mức phạt; giảng viên xem toàn lớp và bài nộp; sinh viên chỉ xem điểm cá nhân đã công bố. | Mở bài nộp từ ô điểm, xuất Excel từng bài thực hành. |
| Xếp hạng và tổng quan | Không chặn nghiệm thu luồng chấm. | Hai bảng xếp hạng, dashboard cơ bản theo vai trò, tiến độ và thao tác nhanh. |
| Trạng thái giao diện | Lỗi nhập liệu, chờ xử lý, không gửi trùng, thông báo kết quả, xác nhận thao tác quan trọng, xử lý không đủ quyền. | Sáng tối, skeleton, sidebar thu gọn, breadcrumb, ghi nhớ bộ lọc, điều hướng bàn phím và nút thử lại. |

P2 gồm nhiều lớp, tổ chức kỳ thi, Java, đồng bộ bản nháp, gamification, báo cáo tổng hợp nhiều bài thực hành và phân tích nâng cao. Không triển khai dịch vụ hàng đợi, realtime, email hoặc đăng nhập ngoài cho bản đầu.

## 3. Yêu cầu phi chức năng

- API kiểm tra vai trò, trạng thái tài khoản, quyền truy cập đối tượng và quyền xem kết quả. Không trả dữ liệu test ẩn cho sinh viên.
- Chấm bất đồng bộ một bài tại một thời điểm. Tải lại trang không mất bài nộp đã được ghi nhận. Lỗi hạ tầng không thành điểm 0.
- Chạy mã trong môi trường demo có kiểm soát với giới hạn tài nguyên. Chuẩn bị sẵn image Docker, font, editor và dữ liệu mẫu để demo không cần mạng.
- Tối ưu giao diện laptop 1366×768 và 1920×1080. Trạng thái phải có nhãn, không chỉ có màu.

## 4. Kịch bản nghiệm thu

1. Sinh viên tự đăng ký, chưa truy cập được nghiệp vụ cho đến khi giảng viên duyệt. Giảng viên cũng có thể tạo trực tiếp tài khoản khác.
2. Giảng viên tạo đề riêng tư có test mẫu và test ẩn khác trọng số. Đề không xuất hiện trong ngân hàng luyện tập.
3. Giảng viên chọn đề cho bài thực hành, phân bổ điểm, cấu hình hạn nộp và giao cho lớp. Sinh viên thấy đề khi bài mở.
4. Sinh viên chạy thử, nộp lời giải đúng một phần, xem số test đạt và điểm theo trọng số khi được công bố. Lượt luyện tập không ảnh hưởng bảng điểm.
5. Nộp sát hạn vẫn hợp lệ nếu server nhận trước hạn. Nộp muộn bị phạt nếu được bật. Tải lại trang vẫn thấy bài nộp; một bài quá thời gian không ngăn bài kế tiếp được chấm.
6. Giảng viên đối chiếu điểm với bài nộp được ghi nhận. Nếu nghiệm thu P1, kiểm tra file Excel và bảng xếp hạng không công bố sớm.

Xem [đặc tả chức năng](functional_specification.md), [quy tắc nghiệp vụ](business_rules.md) và [hướng dẫn UI/UX](ui_ux_guidelines.md).