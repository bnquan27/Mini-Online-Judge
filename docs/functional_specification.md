# Đặc tả chức năng

[Yêu cầu và mức ưu tiên](requirements.md) xác định phạm vi. [Quy tắc nghiệp vụ](business_rules.md) xác định quyền, thời hạn, cách tính điểm và các mặc định đề xuất. Các tiêu chí dưới đây mô tả hành vi người dùng có thể kiểm tra.

## AUTH và USER. Tài khoản

| Mã | Thao tác và phản hồi | Tiêu chí nghiệm thu |
| --- | --- | --- |
| AUTH-01 · P0 | Sinh viên nhập MSSV, họ tên, email, mật khẩu và xác nhận mật khẩu. Form đánh dấu lỗi theo trường, giữ các trường không nhạy cảm và chỉ gửi một lần. Sau khi ghi nhận, chuyển sang màn hình chờ duyệt. | Sau khi xác thực đúng, tài khoản chờ duyệt chỉ xem được trạng thái của mình. Gọi trực tiếp API nghiệp vụ vẫn bị chặn. Tài khoản không thể tự chọn vai trò giảng viên. |
| AUTH-02 · P0 | Đăng nhập, đăng xuất và đổi mật khẩu. Hiện hoặc ẩn mật khẩu; chuyển trang theo vai trò; yêu cầu đổi mật khẩu tạm trước khi vào nghiệp vụ. | Tải lại trang vẫn giữ phiên hợp lệ. Phiên hết hạn, đăng xuất, khóa hoặc đặt lại mật khẩu không còn dùng được để truy cập nghiệp vụ. |
| USER-01 · P0 | Giảng viên tìm theo MSSV hoặc tên, lọc theo trạng thái và mở chi tiết để tạo, sửa, duyệt, từ chối, khóa, mở khóa hoặc đặt lại mật khẩu. Cho nhập lý do từ chối. | Duyệt làm tài khoản hoạt động; từ chối không cấp quyền. Mật khẩu tạm chỉ hiện khi cấp. Khóa không làm mất lịch sử hoặc điểm. |
| USER-02 · P1 | Giảng viên tải mẫu Excel, tải lên file, xem dòng hợp lệ, lỗi và xung đột, rồi xác nhận tạo các tài khoản hợp lệ. Hỗ trợ duyệt nhiều tài khoản đã chọn. | Khi xác nhận, kiểm tra lại dữ liệu hiện tại. MSSV trùng tài khoản chờ duyệt được báo để đối chiếu riêng, không duyệt tự động. Dòng lỗi không ghi đè dữ liệu. |
| PROFILE-01 · P1 | Sinh viên xem hồ sơ và sửa thông tin liên hệ. Tài khoản bị từ chối có thể sửa thông tin và gửi lại yêu cầu nếu triển khai tiện ích này. | Không thể tự đổi MSSV, họ tên đã duyệt, vai trò hoặc trạng thái. Ảnh đại diện dùng chữ cái đầu, không cần tải ảnh lên. |

## PROBLEM và TEST. Ngân hàng đề

- **PROBLEM-01 · P0.** Giảng viên tìm và lọc theo trạng thái hoặc độ khó. Khi tạo đề, dùng các nhóm thông tin chung, nội dung Markdown, test case và xuất bản. Form nhận mã, tên, độ khó, giới hạn chạy và ngôn ngữ. Hỗ trợ lưu nháp. Khi xuất bản, kiểm tra thông tin và bộ test ở backend. Sinh viên chỉ thấy đề công khai trong ngân hàng luyện tập; đề riêng tư chỉ mở qua bài thực hành phù hợp. Kiểm tra cả khi mở URL trực tiếp.
- **TEST-01 · P0.** Giảng viên thêm, sửa hoặc bỏ test; nhập input, output mong đợi, loại công khai hoặc ẩn, và trọng số. Bảng cập nhật tổng và tỷ lệ, có nút đặt tất cả về `1`. Phân biệt ô nhập trống với dữ liệu stdin hoặc stdout rỗng hợp lệ. Không xuất bản khi chưa có trọng số dương. Ví dụ trên đề lấy từ test công khai. Ghi chú nội bộ không hiển thị cho sinh viên.
- **PROBLEM-02 · P0.** Giảng viên chuyển quyền hiển thị hoặc lưu trữ theo `BR-PROBLEM`. Nếu thao tác bị chặn, hiển thị lý do. Lịch sử còn nguyên sau khi lưu trữ; không cho thêm đề lưu trữ vào bài thực hành mới.
- **PROBLEM-03 · P1.** Xem trước dưới góc nhìn sinh viên, hiển thị Markdown an toàn, nhân bản đề và kiểm tra bộ test bằng lời giải mẫu. Bản sao là nháp, giữ test và trọng số, không sao chép bài nộp hay điểm. Việc chưa kiểm tra lời giải mẫu không chặn xuất bản.

## EDITOR, RUN, SUBMISSION và JUDGE. Làm và chấm bài

1. **EDITOR-01 · P0.** Sinh viên mở đề có quyền truy cập. Hiển thị đề, ví dụ, giới hạn, ngữ cảnh luyện tập hoặc bài thực hành, và Monaco Editor. Chọn C++ hoặc Python trong các ngôn ngữ được phép. Mỗi ngôn ngữ có mã mẫu. Không tự chuyển bài nộp từ ngữ cảnh này sang ngữ cảnh khác.
2. **RUN-01 · P0.** Sinh viên chạy với mẫu hoặc input tùy chỉnh. Trả output hoặc lỗi phù hợp, có giới hạn tài nguyên. Không chạy test ẩn, không tính lượt, không ghi điểm và không thêm vào lịch sử nộp.
3. **SUBMISSION-01 · P0.** API kiểm tra quyền, mã nguồn, ngôn ngữ, thời hạn và lượt còn lại. Khi nhận, ghi thời điểm server và trả mã bài nộp. Thử lại cùng yêu cầu không tạo thêm bài; nộp chủ ý lần khác vẫn tạo bài mới nếu hợp lệ. Báo lỗi hết hạn, hết lượt, hết phiên hoặc mất kết nối mà không xóa code. Sau khi tải lại, mở lại mã bài nộp để kiểm tra trạng thái.
4. **JUDGE-01 · P0.** Worker nhận bài từ PostgreSQL, chạy C++ hoặc Python và lưu verdict, kết quả test và dữ liệu tính điểm. Kiểm tra bằng lời giải đúng, sai, lỗi biên dịch và quá thời gian. Một bài quá thời gian không chặn bài kế tiếp. Khi worker bị gián đoạn, bài không kẹt vĩnh viễn và lỗi hệ thống không thành điểm 0.
5. **SUBMISSION-02 · P0.** Sinh viên xem bài nộp của mình; giảng viên lọc và xem bài nộp của lớp. Trả biên nhận ngay, sau đó hiện điểm và verdict khi chính sách cho phép. Test công khai có thể hiện input, đáp án và output. Test ẩn không trả dữ liệu này. Đừng hiển thị kết quả cũ như của code đang sửa.
6. **EDITOR-02 · P1.** Lưu bản nháp trên trình duyệt theo tài khoản, ngữ cảnh, đề và ngôn ngữ. Thêm đổi cỡ chữ, kéo vùng chia, thu kết quả, toàn màn hình, sao chép, khôi phục lời giải cũ và phím tắt. Tải lại hoặc đổi ngôn ngữ không làm mất bản nháp tương ứng. Hỏi trước khi ghi đè, báo nếu lưu thất bại. Phím tắt nộp vẫn áp dụng xác nhận lượt cuối.
7. **SUBMISSION-03 · P1.** Khi được phép, hiện xếp hàng, biên dịch nếu có, tiến trình test và mức thay đổi so với điểm tốt nhất trước đó. Khi hoãn công bố, lịch sử và dashboard cũng không được suy ra verdict hoặc điểm.

## ASSIGNMENT và GRADE. Giao bài và điểm

- **ASSIGNMENT-01 · P0.** Giảng viên tạo nháp, tìm đề đã xuất bản, chọn đề không trùng, nhập điểm tối đa, đặt thời gian mở và hạn nộp. Phần tùy chọn gồm giới hạn theo đề, cao nhất hoặc lần cuối, nộp muộn và mức phạt, thời điểm công bố, xem lại đề sau hạn. Giảng viên giao bài ngay hoặc lên lịch, và có thể gia hạn toàn lớp theo `BR-DEADLINE`. Khi tắt nộp muộn, không yêu cầu thông tin hạn muộn. Bài đã giao chưa đến giờ chỉ hiện thông tin chung cho sinh viên.
- **ASSIGNMENT-02 · P0.** Sinh viên xem danh sách và chi tiết, chuyển sang không gian lập trình có điểm, xem lượt còn lại và hạn nộp. Nếu hết giờ, giữ code và phản hồi theo chính sách muộn. Cảnh báo trước lượt cuối và trước khi nộp muộn. Hai yêu cầu đồng thời không được dùng chung một lượt cuối.
- **GRADE-01 · P0.** Dùng điểm theo trọng số và điểm sau phạt từ `BR-SCORE`. Giảng viên xem ma trận toàn lớp và theo dõi kết quả chờ chấm; sinh viên chỉ xem điểm cá nhân khi được công bố. Phân biệt chưa nộp, đang chấm, lỗi hệ thống và điểm 0. Kiểm tra chế độ lần cuối bằng các bài hoàn thành khác thứ tự nhận. Kết quả luyện tập không tăng điểm bài thực hành.
- **ASSIGNMENT-03 · P1.** Xem trước, kéo đổi thứ tự, chia đều điểm, đếm ngược và nhân bản bài thực hành. Bản sao là nháp, không sao chép bài nộp hoặc điểm. Cảnh báo nếu dùng đề công khai. Từ ô điểm, mở bài nộp thực sự được chọn theo chính sách hiện hành, không mặc định mở bài đạt cao nhất.

## DASH, RANK và REPORT. Tổng quan, xếp hạng và báo cáo

| Mã | Tương tác | Tiêu chí nghiệm thu |
| --- | --- | --- |
| DASH-01 · P1 | Sinh viên xem số đề đã giải, lượt nộp, tỷ lệ AC, điểm trung bình đã công bố, bài sắp đến hạn và bài nộp mới. Giảng viên xem sinh viên hoạt động, số đề, lượt nộp, điểm trung bình lớp, yêu cầu chờ duyệt và bài đang mở. | Biết nhấn vào đâu để tiếp tục làm bài, duyệt tài khoản hoặc xem bảng điểm. Có trạng thái chưa có dữ liệu. Thống kê sinh viên không tiết lộ kết quả đang giữ kín. |
| RANK-01 · P1 | Hai tab luyện tập và bài thực hành. Hiện Top 3, dòng của mình, tìm kiếm khi không ẩn danh và điều hướng theo trang nếu cần. | Tìm kiếm không tính lại hạng. Nộp AC nhiều lần không đếm thêm đề. Tab bài thực hành tuân theo cấu hình bật, công bố và ẩn danh; không trả thông tin định danh ở chế độ ẩn danh. |
| REPORT-01 · P1 | Giảng viên xuất bảng điểm của một bài thực hành dưới dạng `.xlsx`. File có MSSV, họ tên, điểm từng bài, tổng, trạng thái và thời điểm xuất. | MSSV giữ số 0 đầu; điểm là ô số và khớp bảng điểm. Bảng chưa ổn định có nhãn tạm thời. Sinh viên không có quyền xuất bảng toàn lớp. |

## UX. Tiện ích dùng chung

Form báo lỗi cạnh trường, khóa gửi trong lúc xử lý, xác nhận thao tác quan trọng và cảnh báo trước khi bỏ thay đổi. Màn hình danh sách có trạng thái đang tải, rỗng và lỗi với nút thử lại. Hỗ trợ sáng/tối, sidebar thu gọn, breadcrumb, tooltip, tìm kiếm có độ trễ, lưu bộ lọc khi quay lại, phân trang và điều hướng bàn phím. Xem [hướng dẫn UI/UX](ui_ux_guidelines.md).