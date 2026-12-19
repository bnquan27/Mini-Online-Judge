# Quy tắc nghiệp vụ

Các lựa chọn đã chốt: một lớp mặc định, tài khoản tự đăng ký có duyệt và tài khoản do giảng viên tạo, đề công khai và riêng tư, trọng số từng test, bài thực hành cấu hình linh hoạt, hai bảng xếp hạng, báo cáo cơ bản. Quy tắc chi tiết dưới đây là **mặc định đề xuất** khi chưa có xác nhận riêng. Các giá trị mặc định không phải cấu hình bắt buộc cho mọi bài thực hành.

## BR-AUTH. Tài khoản và phân quyền

- Sinh viên tự đăng ký bằng MSSV, họ tên, email và mật khẩu. Tài khoản đi từ `PENDING` sang `ACTIVE` khi duyệt hoặc `REJECTED` khi từ chối. Tài khoản chưa hoạt động chỉ được xác thực để xem trạng thái của mình hoặc thực hiện bước sửa và gửi lại nếu hỗ trợ.
- Giảng viên được tạo sẵn khi khởi tạo hệ thống. Đăng ký công khai chỉ tạo vai trò sinh viên. Giảng viên tạo sinh viên trực tiếp ở trạng thái `ACTIVE`, dùng mật khẩu tạm riêng, hiển thị một lần và bắt buộc đổi trước khi vào nghiệp vụ.
- MSSV là chuỗi duy nhất, giữ số 0 đầu. Email nếu có phải hợp lệ và không trùng. Import không ghi đè, không mở khóa và không tự duyệt một đăng ký trùng MSSV. Giảng viên đối chiếu danh tính trước khi xử lý xung đột.
- Giảng viên có thể khóa, mở khóa và đặt lại mật khẩu sau khi xác minh. Khóa hoặc đặt lại mật khẩu hủy phiên hiện tại, không xóa điểm hoặc bài nộp. Không lưu mật khẩu dạng rõ. Backend kiểm tra quyền và bảo vệ thao tác thay đổi dữ liệu dùng cookie; giới hạn tần suất đăng ký và đăng nhập.

## BR-PROBLEM. Đề bài và quyền xem

| Trạng thái | Luyện tập tự do | Bài thực hành | Lịch sử |
| --- | --- | --- | --- |
| `DRAFT` | Không | Không thêm vào bài mới | Không xuất bản |
| `PUBLIC` | Có, trong ứng dụng | Dùng được | Giữ |
| `PRIVATE` | Không | Chỉ qua bài thực hành được phép truy cập | Giữ |
| `ARCHIVED` | Không | Không thêm hoặc nhận bài mới | Giữ |

- Đề mới dùng trạng thái nháp, mặc định đề xuất khi xuất bản là riêng tư. "Công khai" nghĩa là hiển thị cho sinh viên có quyền trong ứng dụng, không phải công khai trên Internet.
- Không lưu trữ đề đang thuộc bài thực hành đã giao nhưng chưa kết thúc. Sau khi lưu trữ, không mời nộp mới; lịch sử hiển thị dữ liệu được phép xem, không cấp lại quyền mở đề. Khôi phục về riêng tư. Không xóa đề đã có bài nộp hoặc đang được tham chiếu.
- Sau khi đề có bài nộp tính điểm đã được nhận, khóa nội dung ảnh hưởng đến chấm, gồm bộ test, trọng số và giới hạn thực thi. Dùng bản nhân đôi nếu cần sửa để giao bài khác. Điểm và lịch sử cũ không thay đổi khi đề đổi trạng thái.
- Test công khai dùng làm ví dụ và chạy thử. Sinh viên không nhận input, đáp án, output thực tế, nhật ký hoặc ghi chú của test ẩn. Một đề phải có tổng trọng số dương để xuất bản.

## BR-DEADLINE. Thời hạn và lượt nộp

- Trạng thái lưu trữ gồm nháp, đã giao và lưu trữ. Với bài đã giao, server suy ra sắp mở, đang mở, nộp muộn hoặc đã đóng từ thời gian. Hạn nộp phải sau thời gian mở; hạn muộn nếu bật phải sau hạn nộp. Thời gian lưu nhất quán và giao diện phải ghi rõ múi giờ.
- Khoảng đúng hạn là `mở ≤ server nhận < hạn nộp`. Nếu bật nộp muộn, khoảng muộn là `hạn nộp ≤ server nhận < hạn muộn`. Sau hạn cuối không nhận bài tính điểm. Chấm xong sau hạn không làm bài đúng hạn thành nộp muộn.
- Mặc định: không giới hạn lượt theo nghiệp vụ, vẫn giới hạn tần suất; lấy điểm cao nhất; không nộp muộn; hiển thị kết quả ngay và cho xem lại đề sau hạn. Khi bật nộp muộn, đề xuất mức phạt 20%, với khoảng cấu hình 0–100%.
- Giới hạn lượt tính riêng theo sinh viên và đề trong mỗi bài thực hành. Một bài vừa được nhận giữ chỗ ngay, kể cả khi đang chờ chấm, để hai yêu cầu đồng thời không vượt giới hạn. Lỗi hệ thống trả lại chỗ; chạy thử, yêu cầu bị từ chối và chấm lại không tạo lượt mới.
- Gia hạn áp dụng toàn lớp. Giữ phân loại đúng hạn hay muộn và mức phạt đã ghi nhận cho bài cũ; thời hạn mới áp dụng cho bài nhận sau khi gia hạn. Cho gia hạn trước khi kết quả theo chính sách công bố trì hoãn đã được mở; không thu hồi dữ liệu đã công bố. Không tự chuyển lần nộp quá hạn sang luyện tập.
- Khi đang làm mà hết giờ, giữ code và giải thích lựa chọn còn lại. Đề riêng tư sau hạn chỉ xem lại khi được phép, không tự mở luyện tập. Đề công khai vẫn có ngữ cảnh luyện tập riêng.

## BR-SCORE. Điểm, kết quả và công bố

- Trọng số là số nguyên không âm; mặc định `1` và có thể chia đều. Chỉ test đạt mới góp trọng số. Test trọng số `0` là tham khảo, không ảnh hưởng điểm hoặc điều kiện AC. Đếm test và điểm theo trọng số là hai chỉ số khác nhau.
- Điểm gốc = tổng trọng số test đạt ÷ tổng trọng số × điểm tối đa. Điểm sau phạt = điểm gốc × (1 − tỷ lệ phạt). Ví dụ đạt `12/20` trọng số, bài tối đa `5`, phạt `20%`: điểm gốc `3`, điểm sau phạt `2,4`.
- Giảng viên phân bổ điểm tối đa từng đề, mặc định tổng bài thực hành là 10. Mỗi lần nộp tính độc lập, không cộng test đạt giữa các lần. Không làm tròn trung gian; hiển thị tối đa hai chữ số thập phân.
- Chế độ cao nhất chọn điểm sau phạt cao nhất; nếu bằng nhau chọn bài nhận sớm nhất, dùng thứ tự nhận do server ghi nếu trùng thời điểm. Chế độ lần cuối chọn theo thứ tự nhận, không theo thứ tự worker hoàn thành. Chỉ chọn từ bài đã chấm hoàn tất, không có lỗi hạ tầng. Trong lúc còn bài chờ chấm, điểm hiển thị là tạm thời.
- Luyện tập hiển thị tỷ lệ trên 100, không được nhập vào bảng điểm bài thực hành. Ô chưa nộp hiển thị dấu gạch, không nhầm với bài có điểm 0. Hàng có bài đang chấm hoặc lỗi hạ tầng có nhãn riêng; không suy diễn những trường hợp đó là điểm 0. Chưa nộp được tính 0 khi tổng kết.
- C++ biên dịch lỗi nhận `CE`. Worker tiếp tục chấm các test còn lại sau `WA`, `RE`, `TLE` hoặc `OLE` nếu còn ngân sách. `MLE` chỉ dùng nếu xác định được nguyên nhân. Nếu chưa chấm đủ test tính điểm do lỗi hạ tầng hoặc hết ngân sách toàn lượt, ghi `SYSTEM_ERROR`, không công bố điểm dở dang. Chấm lại nếu hỗ trợ giữ thời điểm nhận và không tạo thêm lượt.
- Nếu chọn công bố sau khi đóng, ẩn verdict, tiến trình test và điểm với sinh viên đến hết thời gian nhận bài, kể cả hạn muộn. Backend áp dụng cùng quy tắc cho lịch sử, dashboard và xếp hạng. Giảng viên xem được kết quả để theo dõi; sinh viên xem biên nhận và mã đã nộp của mình.

## BR-RANK. Xếp hạng và báo cáo

- Luyện tập: đếm mỗi đề công khai hiện tại một lần nếu có AC trong ngữ cảnh luyện tập; ưu tiên tổng số đề, rồi số đề khó, rồi số đề trung bình; đồng hạng nếu vẫn bằng nhau. Không tính giảng viên, tài khoản không hoạt động hoặc lượt chạy thử.
- Bài thực hành: xếp theo tổng điểm chính thức, rồi số đề đạt điểm tối đa, sau đó đồng hạng. Mặc định tắt, ẩn danh và chỉ mở sau khi đóng. Nếu bật xem trong thời gian làm bài, vẫn không được công bố sớm hơn chính sách kết quả. Mã hiển thị ẩn danh riêng cho từng bài, không dùng MSSV hoặc ID tài khoản. Không công khai mã nguồn hoặc bảng điểm định danh cho sinh viên.
- Dashboard sinh viên chỉ tổng hợp kết quả được phép xem. Tỷ lệ AC chia cho số lượt đã có verdict hợp lệ, không tính đang chờ, chạy thử hoặc lỗi hạ tầng. Khi chưa có mẫu số, hiển thị dấu gạch.
- Excel chỉ do giảng viên xuất theo từng bài thực hành. Điểm và dấu hiệu tạm thời lấy cùng nguồn với bảng điểm. MSSV xuất dưới dạng văn bản; điểm dưới dạng số; tên và dữ liệu văn bản không được diễn giải thành công thức.

Xem [đặc tả chức năng](functional_specification.md) để biết thao tác và tiêu chí nghiệm thu.