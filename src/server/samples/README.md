# 300 bài LeetCode tiếng Việt

Trong **Ngân hàng đề**, tìm `LeetCode` để xem cả bộ hoặc nhập mã như `LC 1480` để tìm một bài. Mỗi đề có liên kết đến bài gốc. Các bài đều ở mức Dễ.

## Nguồn và cách biên soạn

Bộ bài dùng dữ liệu từ [newfacade/LeetCodeDataset](https://huggingface.co/datasets/newfacade/LeetCodeDataset/tree/215604aeed660029df7de2fea5a4d7b6ed476a08), tệp `LeetCodeDataset-train.jsonl`. Tác giả bộ dữ liệu công bố giấy phép [Apache 2.0](LICENSE). Tên LeetCode và các bài gốc thuộc về chủ sở hữu tương ứng.

Đề được biên soạn lại bằng tiếng Việt theo giao diện stdin/stdout của Mini Online Judge. Với những bài chấp nhận nhiều thứ tự kết quả như LC 349 và LC 350, đề tiếng Việt yêu cầu thứ tự tăng hoặc không giảm để máy chấm có thể so sánh. Danh sách liên kết được nhập theo thứ tự các nút.

Bộ bài có 746 ví dụ công khai. Mỗi bài còn có 5 test dùng để chấm, được chọn từ dữ liệu bổ sung hoặc tự soạn và đối chiếu bằng lời giải độc lập. Các test này không phải bộ test ẩn chính thức của LeetCode. Người có quyền đọc mã nguồn có thể xem chúng.

Khi máy chủ khởi động, ứng dụng chỉ thêm các mã đề còn thiếu. Nếu giảng viên đã sửa hoặc lưu trữ một bài và giữ nguyên mã, lần khởi động sau sẽ giữ nguyên thay đổi đó.
