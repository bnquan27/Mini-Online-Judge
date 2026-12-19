\# Mini Online Judge: Tổng quan kiến trúc và công nghệ



\## 1. Mục tiêu và phạm vi



Mini Online Judge là bài tập lớn môn Phát triển phần mềm ứng dụng. Sinh viên đọc đề, viết mã, chạy thử trên test mẫu, nộp bài và xem kết quả chấm. Giảng viên chuẩn bị đề, bộ kiểm thử và xem bài nộp. Giao diện theo kiểu LeetCode: màn hình giải bài chia hai khung (đề bài và trình soạn thảo), có nút \*\*Run\*\* và \*\*Submit\*\* riêng. Chi tiết giao diện nằm trong `design.md`. Bản đầu hướng đến demo trên máy cá nhân trong môi trường có kiểm soát, không mở công khai trên Internet.



Ưu tiên luồng mà giảng viên có thể tự thao tác: tạo một đề có test mẫu và test ẩn, nộp một lời giải đúng, một lời giải sai và một lời giải chạy quá giờ, rồi kiểm tra kết quả `AC`, `WA`, `TLE`. Tài liệu này ghi lại lựa chọn công nghệ và kiến trúc. Danh sách chức năng mở rộng và quy tắc tính điểm sẽ được thảo luận riêng.



\## 2. Công nghệ lựa chọn



| Thành phần | Công nghệ và vai trò |

| --- | --- |

| Ngôn ngữ và công cụ | TypeScript cho giao diện, API và worker. Một repository, dùng npm. |

| Giao diện | React, Vite và React Router. Tailwind CSS v4, `shadcn/ui`, Lucide React và `react-resizable-panels` cho khung chia đôi. |

| Màn hình giải bài | Monaco Editor để viết mã. `react-markdown` (không bật `rehype-raw`) cùng `remark-math` và `rehype-katex` để hiển thị đề bài và công thức. |

| Biểu đồ | Recharts chỉ khi phạm vi chức năng có màn hình thống kê cần biểu đồ. |

| API và đăng nhập | Node.js, Fastify 5, REST, JSON Schema để kiểm tra đầu vào. Phiên đăng nhập dùng cookie `HttpOnly`, băm mật khẩu bằng argon2id, giới hạn tần suất bằng `@fastify/rate-limit`. |

| Dữ liệu | PostgreSQL và Drizzle ORM. PostgreSQL lưu dữ liệu nghiệp vụ, trạng thái bài nộp và hàng đợi chấm. |

| Cập nhật kết quả | Giao diện dùng `fetch` để hỏi API theo chu kỳ (giãn dần từ 0,5 s đến 2 s) và dừng khi lượt chấm kết thúc. |

| Chấm bài | Một worker Node.js dùng `dockerode` điều khiển Docker Engine. Bản đầu hỗ trợ C++ và Python. |

| Kiểm thử | Vitest cho logic và kiểm thử tích hợp. Playwright cho luồng cốt lõi trên trình duyệt. |

| Đóng gói | Docker Compose với ba dịch vụ thường trực: `app`, `postgres` và `worker`. |



\## 3. Kiến trúc tổng thể



Ứng dụng web dùng một backend chia theo nhóm chức năng. Khi đóng gói, Fastify phục vụ cả giao diện React đã build và API trên cùng một origin. Khi phát triển, Vite proxy `/api` sang Fastify để giữ cùng origin. Worker chấm bài chạy riêng để xử lý bài nộp mà không giữ kết nối HTTP của người dùng.



```mermaid

flowchart LR

&#x20;   Browser\[Trình duyệt] <-->|Giao diện và REST| App\[app: React và Fastify]

&#x20;   App <-->|Drizzle ORM| DB\[(postgres: dữ liệu và hàng đợi)]

&#x20;   Worker\[worker: tiến trình chấm bài] <-->|Nhận bài và lưu kết quả| DB

&#x20;   Worker -->|dockerode| Docker\[Docker Engine]

&#x20;   Docker --> Runner\[Container chấm C++ hoặc Python]

```



PostgreSQL là nguồn dữ liệu chính thức cho trạng thái chấm. API chỉ cần ghi bài nộp một lần để nhận bài vào hàng đợi. Bản đầu chấm tuần tự, không cần Redis hoặc BullMQ. Giao diện đọc trạng thái hiện tại qua HTTP polling, nên tải lại trang vẫn xem được kết quả mà không cần SSE hay WebSocket.



\## 4. Mô hình dữ liệu tối thiểu



| Bảng | Cột chính |

| --- | --- |

| `users` | id, email, password\_hash, role (`student` hoặc `instructor`), created\_at |

| `problems` | id, slug, title, statement\_md, difficulty, tags, time\_limit\_ms, memory\_limit\_mb, status (`draft` hoặc `published`), starter\_cpp, starter\_py |

| `test\_cases` | id, problem\_id, position, input, expected\_output, is\_sample |

| `submissions` | id, user\_id, problem\_id, language, source, kind (`RUN` hoặc `SUBMIT`), status, verdict, runtime\_ms, memory\_kb, compile\_output, lease\_expires\_at, attempts, created\_at, finished\_at |

| `submission\_results` | id, submission\_id, test\_index, verdict, runtime\_ms, memory\_kb, stdout\_tail, stderr\_tail |



Chỉ mục: `submissions (status, created\_at)` cho hàng đợi và `submissions (user\_id, problem\_id, created\_at desc)` cho lịch sử. Cột `stdout\_tail` và `stderr\_tail` chỉ lưu cho test mẫu; với test ẩn các cột này để trống để không thể lộ dữ liệu.



\## 5. Luồng chấm bài



Có hai loại lượt chấm dùng chung hàng đợi. `RUN` chạy trên test mẫu hoặc đầu vào tùy chọn và không vào lịch sử nộp bài. `SUBMIT` chạy toàn bộ test và được ghi lại. `RUN` được ưu tiên trong hàng đợi để vòng lặp viết và thử mã nhanh.



```mermaid

sequenceDiagram

&#x20;   participant UI as Trình duyệt

&#x20;   participant API as Fastify API

&#x20;   participant DB as PostgreSQL

&#x20;   participant W as Worker

&#x20;   participant D as Docker Engine



&#x20;   UI->>API: Nộp mã nguồn (Run hoặc Submit)

&#x20;   API->>DB: Lưu bài nộp ở trạng thái PENDING

&#x20;   API-->>UI: Trả 202 kèm mã bài nộp

&#x20;   W->>DB: Nhận bài, chuyển sang RUNNING, đặt thời hạn

&#x20;   W->>D: Tạo một container cho cả bài nộp, biên dịch nếu cần

&#x20;   loop Từng test

&#x20;       W->>D: Chạy test với giới hạn riêng

&#x20;       D-->>W: Trả kết quả thực thi

&#x20;       W->>DB: Gia hạn thời hạn, lưu kết quả test

&#x20;   end

&#x20;   W->>D: Xóa container

&#x20;   W->>DB: Lưu kết quả cuối

&#x20;   UI->>API: Đọc trạng thái bằng polling

&#x20;   API->>DB: Đọc bài nộp

&#x20;   API-->>UI: Trả trạng thái và kết quả được phép xem

```



\### 5.1 Nhận bài khỏi hàng đợi



Worker nhận bài và chuyển trạng thái trong một câu lệnh duy nhất, rồi kết thúc giao dịch trước khi gọi Docker:



```sql

UPDATE submissions

SET status = 'RUNNING', attempts = attempts + 1,

&#x20;   lease\_expires\_at = now() + interval '60 seconds'

WHERE id = (

&#x20; SELECT id FROM submissions

&#x20; WHERE status = 'PENDING'

&#x20; ORDER BY (kind = 'RUN') DESC, created\_at

&#x20; FOR UPDATE SKIP LOCKED

&#x20; LIMIT 1)

RETURNING \*;

```



`SKIP LOCKED` giữ thiết kế đúng nếu sau này thêm worker thứ hai.



\### 5.2 Thời hạn và dọn dẹp



\- Worker gia hạn thời hạn sau mỗi test. Mỗi container có nhãn `oj.submission=<id>`.

\- Khi khởi động và mỗi 10 giây, worker quét các lượt `RUNNING` đã quá hạn: đặt kết quả `SYSTEM\_ERROR` và xóa cưỡng bức các container mang nhãn tương ứng. Nhờ vậy một lượt bị bỏ dở không kẹt ở `RUNNING` và không tiếp tục chiếm CPU.

\- Mọi lệnh ghi kết quả có điều kiện `WHERE id = $1 AND status = 'RUNNING'`, nên kết quả đến muộn không ghi đè trạng thái đã kết thúc.



\### 5.3 Một container cho mỗi bài nộp



Tạo một container cho mỗi bài nộp, không tạo cho từng test, vì khởi động container nhiều lần làm bài có nhiều test chấm rất chậm.



1\. Tạo container và gắn một thư mục làm việc dạng `tmpfs` cho phép thực thi (không `noexec`).

2\. Với C++, biên dịch ngay trong container ra thư mục đó. Chạy tệp đã biên dịch từ chính thư mục này.

3\. Chạy từng test bằng `docker exec` hoặc một script chạy nhỏ trong container, mỗi test có giới hạn thời gian riêng.

4\. Xóa container trong khối `finally`.



\### 5.4 Quy tắc kết quả



\- Worker cấp dữ liệu từng test qua `stdin` và đối chiếu `stdout` với đáp án. Mặc định so sánh theo token, bỏ qua khoảng trắng và dòng trống ở cuối. Mỗi đề có thể bật chế độ so sánh chính xác.

\- Kết quả gồm `AC` (đúng), `WA` (sai), `CE` (lỗi biên dịch), `RE` (lỗi thực thi), `TLE` (quá thời gian) và `MLE` (quá bộ nhớ). `MLE` được xác định bằng cờ `OOMKilled` của container; bộ nhớ đỉnh lấy từ cgroup để hiển thị. `SYSTEM\_ERROR` chỉ lỗi hạ tầng, không phải lỗi của bài nộp.

\- Vượt giới hạn dung lượng đầu ra (ví dụ 1 MB) thì dừng tiến trình và báo `RE` kèm thông điệp "Output limit exceeded". Bản đầu không thêm kết quả riêng cho trường hợp này.

\- Với `SUBMIT`, dừng ở test đầu tiên không đạt. Các test còn lại hiển thị là "chưa chạy". Kết quả tổng là kết quả của test lỗi đầu tiên.

\- Thời gian tính theo đồng hồ thực kèm giới hạn CPU, để chương trình chỉ chờ (sleep) cũng bị dừng. Python có hệ số nhân thời gian (ví dụ ×3) để bù thời gian khởi động.

\- API kiểm tra quyền trước khi trả kết quả. Với test ẩn, API chỉ trả `{ index, verdict, hidden: true }`; sinh viên không thấy input, đáp án hay output của chương trình trên test đó. Giảng viên xem chi tiết test ẩn qua một đường dẫn riêng chỉ dành cho giảng viên.



\## 6. Giới hạn khi thực thi mã nguồn



Chỉ worker được cấp quyền điều khiển Docker Engine. API và container chấm không được cấp Docker socket. Container chấm không có mạng ngoài, không nhận thông tin xác thực hoặc đáp án ngoài dữ liệu của test đang chạy, và không chạy bằng quyền root.



Tùy chọn Docker cho container chấm:



\- `NetworkMode: none`, `ReadonlyRootfs: true`, `CapDrop: ALL`, `no-new-privileges`.

\- `Memory` và `MemorySwap` bằng nhau, `PidsLimit`, `NanoCpus`, `Ulimits` cho số tệp mở và kích thước tệp, `User` không phải root.

\- Thư mục `/tmp` và thư mục làm việc là `tmpfs` có kích thước giới hạn.

\- Image chấm được ghim theo digest và tải sẵn từ trước.



Thời hạn biên dịch và thực thi được kiểm tra riêng với giới hạn CPU. Worker dừng container khi quá hạn và dọn tài nguyên sau lượt chấm.



Quyền điều khiển Docker Engine tương đương quyền root trên máy chủ. Vì vậy buổi demo nên chạy trên máy ảo hoặc máy dùng riêng, hoặc dùng Docker rootless. Docker giảm rủi ro cho buổi demo có kiểm soát. Tài liệu này không coi Docker mặc định là ranh giới đủ an toàn để nhận mã nguồn tùy ý từ Internet.



\## 7. Bảo mật ứng dụng web



\- Cookie phiên: `HttpOnly`, `SameSite=Lax`, thêm `Secure` ngoài localhost. Kiểm tra header `Origin` với mọi yêu cầu thay đổi dữ liệu để chống CSRF.

\- Mật khẩu băm bằng argon2id. Giới hạn tần suất đăng nhập, và giới hạn nộp bài (ví dụ mỗi người một lượt đang chạy và tối đa 10 lượt mỗi phút).

\- Giới hạn kích thước mã nguồn (ví dụ 64 KB) và đầu vào tùy chọn của `RUN`. Kiểm tra bằng JSON Schema.

\- Đề bài hiển thị bằng `react-markdown` không bật `rehype-raw`, nên đề bài không thể chèn HTML.

\- Đăng ký luôn tạo tài khoản sinh viên. Tài khoản giảng viên được cấp thủ công qua dữ liệu khởi tạo.

\- Sinh viên không đọc được bài nộp của người khác, và không bao giờ nhận dữ liệu test ẩn. Các điều này được kiểm tra bằng kiểm thử tích hợp.



\## 8. Tổ chức mã nguồn dự kiến



| Đường dẫn trong repository | Trách nhiệm |

| --- | --- |

| `src/client/` | Giao diện React. |

| `src/server/` | API, phiên đăng nhập và truy cập dữ liệu của ứng dụng web. |

| `src/worker/` | Nhận bài, điều khiển Docker và ghi kết quả chấm. |

| `src/shared/` | Kiểu dữ liệu và schema dùng chung. Không chứa mã truy cập DB hoặc bí mật. |

| `drizzle/` | Migration PostgreSQL. |

| `tests/` | Kiểm thử tự động. |



\## 9. Phát triển, kiểm thử và demo



Khi phát triển, chạy giao diện, API và worker tại máy lập trình. Docker cung cấp PostgreSQL và môi trường chấm. Khi đóng gói, dùng Docker Compose cho `app`, `postgres` và `worker`. Container chấm chỉ tồn tại trong lúc xử lý bài nộp.



Kiểm thử worker bằng các bài mẫu cố ý gây lỗi: vòng lặp vô hạn, fork bomb, chiếm nhiều bộ nhớ, xuất dữ liệu rất lớn, lỗi biên dịch, biên dịch quá nặng (template lồng sâu), đọc `stdin` khi không có dữ liệu, và thoát với mã khác 0. Sau mỗi bài như vậy, một bài nộp bình thường vẫn phải được chấm `AC`. Thêm kiểm thử quyền truy cập cho dữ liệu test ẩn và cho bài nộp của người khác.



Trước buổi demo, cần kiểm tra kết nối Docker Engine, tải sẵn image chấm và chuẩn bị dữ liệu mẫu trong PostgreSQL. Đóng gói Monaco Editor, font và tài nguyên giao diện tại máy để không phụ thuộc CDN. Chạy thử trọn kịch bản: nộp bài đúng, nộp bài sai và nộp bài quá giờ; sau bài quá giờ, bài kế tiếp vẫn phải được chấm.



\## 10. Thứ tự triển khai



1\. Lược đồ, migration và dữ liệu mẫu (một giảng viên, một sinh viên, hai đề).

2\. Worker: nhận bài, chạy một test C++ trong container, ghi kết quả. Chứng minh được `AC`, `WA`, `TLE`, `CE` bằng script.

3\. API: đăng nhập, đọc đề, nộp bài, đọc trạng thái.

4\. Màn hình giải bài: Monaco, nút Submit, khung kết quả, polling.

5\. Danh sách đề và lịch sử nộp bài.

6\. `RUN` trên test mẫu và đầu vào tùy chọn.

7\. Màn hình giảng viên tạo đề và thêm test.

8\. Hỗ trợ Python, kiểm thử chịu lỗi, luồng Playwright.

9\. Chủ đề sáng/tối, giao diện thích ứng, kịch bản và dữ liệu demo.



Nếu thiếu thời gian, giữ các bước 1 đến 5 và 7. Có thể bỏ `RUN` với đầu vào tùy chọn, Python, chủ đề sáng/tối và giao diện di động mà không làm hỏng buổi demo.



\## 11. Quyết định để sau



Chưa đưa Java, Redis, BullMQ, SSE hoặc WebSocket vào bản đầu. Chỉ xem lại các lựa chọn này nếu yêu cầu môn học hoặc cách sử dụng thực tế cần đến. Dashboard, giao bài theo hạn, bảng điểm, bộ kiểm tra tùy biến (special checker) và nhiều worker là các ý tưởng để thảo luận trong bước chốt chức năng, chưa phải cam kết triển khai.

