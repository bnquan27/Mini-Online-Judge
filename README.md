# Mini Online Judge

Ứng dụng tiếng Việt cho một lớp học. React, Vite, Monaco và Fastify dùng chung origin. Drizzle truy vấn PostgreSQL. Worker nhận từng lượt chấm qua PostgreSQL và chạy mã trong container Docker Linux.

## Windows với Ubuntu 24.04 trong WSL 2

Mở PowerShell tại thư mục dự án. Docker Engine và Compose trên máy này chạy trong Ubuntu. Để mở lại bản demo đã build, chạy lệnh sau và giữ cửa sổ mở khi sử dụng.

```powershell
wsl -d Ubuntu-24.04 -u root -- docker compose up --no-build --pull never
```

Mở [Mini Judge](http://localhost:3000). Nhấn Ctrl+C để dừng. Dữ liệu vẫn nằm trong volume PostgreSQL.

Sau khi thay đổi mã nguồn, dùng `wsl -d Ubuntu-24.04 -u root -- docker compose up --build`. Nếu tạo bản sao mới của repo chưa có `.env`, chạy `npm ci` và `npm run prepare-images -- --wsl` trước lần build đầu. Lệnh chuẩn bị lưu digest GCC và Python vào `.env` trên máy.

### Điền sẵn tài khoản trên localhost

Trên máy demo này, `LOCAL_DEMO=true` trong `.env` bật hai nút **Sinh viên** và **Giảng viên** tại [trang đăng nhập](http://localhost:3000/login). Chọn vai trò rồi nhấn **Đăng nhập**. Hai nút dùng mật khẩu mẫu trong bảng dưới đây. API vẫn kiểm tra mật khẩu.

Chỉ dùng tùy chọn này trên máy demo riêng vì bản build chứa thông tin đăng nhập mẫu. Để tắt, đặt `LOCAL_DEMO=false` rồi build lại app. Kiểm tra cả hai vai trò bằng `npx tsx tests/demo-login.ts` khi đã bật chế độ demo và cài Chromium.

## Demo có chấm bài trên máy có Docker CLI

Dùng Node.js 24, npm và Docker Engine có Docker Compose v2 trở lên trên máy demo riêng. Worker có quyền điều khiển Docker qua socket, tương đương quyền quản trị trên máy chạy Engine. Chỉ dùng mã tin cậy trong môi trường nội bộ. Không đưa hệ thống lên Internet.

```sh
npm ci
npm run prepare-images
docker compose up --build -d
docker compose ps
```

Mở [localhost:3000](http://localhost:3000) bằng đúng tên miền này để khớp Origin. Lệnh chuẩn bị tải GCC và Python, ghi digest vào `.env` và dùng lại các digest đó trong các lần sau. Chuẩn bị cả image của app, worker và PostgreSQL trước khi ngắt mạng. Dùng `docker compose up -d --no-build --pull never` khi demo ngoại tuyến. Dừng bằng `docker compose down` để giữ volume.

| Vai trò | Email | Mật khẩu demo |
| --- | --- | --- |
| Giảng viên | teacher@demo.vn | MiniJudge@123 |
| Sinh viên | student@demo.vn | MiniJudge@123 |

Đặt `DEMO_PASSWORD` trong `.env` trước lần khởi tạo đầu nếu muốn thay giá trị mặc định. API tạo hai tài khoản và hai đề khi bảng người dùng còn trống. Tài khoản đăng ký mới cần giảng viên duyệt.

1. Giảng viên chọn **Ngân hàng đề → Tạo đề**. Thêm nội dung, một test công khai và một test ẩn. Đặt trọng số 12 và 8 rồi xuất bản riêng tư.
2. Chọn **Bài thực hành → Tạo bài thực hành**, thêm đề trên với 5 điểm. Chọn giờ mở, hạn nộp và thời điểm công bố theo UTC+7. Giao cho lớp.
3. Dùng cửa sổ riêng đăng nhập sinh viên. Mở bài thực hành, chạy mẫu và nộp mã. Nếu chỉ qua test công khai thì được 3 điểm, hoặc 2,4 điểm khi nộp muộn với mức phạt 20%.
4. Giảng viên mở bảng điểm, nhấn vào điểm để xem bài được chọn hoặc xuất Excel. Nộp trong **Luyện tập** không thay đổi điểm lớp.

## Chấm phương thức của Solution

Mở bài **Two Sum** và viết phần thân của `twoSum` trong IDE. Mỗi test tạo một đối tượng `Solution` mới. Hệ thống truyền tham số và chấm giá trị trả về. Bạn không cần viết `main`, đọc input hay in đáp án.

Trong **Tạo đề → Cách chấm → Phương thức của Solution**, giảng viên đặt tên phương thức, khai báo tham số theo thứ tự và chọn kiểu trả về. Mã mẫu C++ và Python 3 được tạo tự động. Hai kiểu hiện có là số nguyên 32 bit có dấu (`int`) và mảng một chiều (`int[]`).

Mỗi dòng Input chứa một giá trị JSON. Ví dụ với `twoSum(nums, target)`, nhập

```text
[2,7,11,15]
9
```

Output là `[0,1]`. Khi bật **Bỏ qua thứ tự kết quả**, `[1,0]` cũng đúng. Số lần xuất hiện của từng phần tử vẫn phải khớp. Các đề dùng stdin/stdout giữ nguyên cách chấm cũ.

## CI trên GitHub Actions

Workflow [CI](.github/workflows/ci.yml) chạy khi mở, mở lại hoặc cập nhật PR và khi push lên `main`. Mỗi nhóm chạy trên một máy Ubuntu riêng với Node.js 24, Chromium, PostgreSQL, app và worker Docker. Không cần đưa `.env` hoặc mật khẩu cá nhân lên GitHub.

- **Docker / live** chạy build, Vitest và toàn bộ `*.spec.ts`, `*.live.ts` qua `npm run e2e:live` trên app thật ở cổng 3010.
- **Docker / demo** bật `LOCAL_DEMO`, kiểm tra đăng nhập cả hai vai trò rồi chạy `npm run smoke` để kiểm tra kết quả chấm C++ và Python.

Khi có lỗi, mở tab **Actions** và xem bước thất bại cùng nhật ký **Diagnose failures**. Workflow dọn các container và volume kiểm thử sau mỗi lượt chạy.

## Phát triển và kiểm thử

```sh
npm ci
npm run dev
```

Mở [localhost:5173](http://localhost:5173). Khi thiếu `DATABASE_URL`, API dùng PGlite lưu trong `.data` để phát triển giao diện và API. Chế độ này không có worker. Sau khoảng 20 giây, lượt gửi được đánh dấu lỗi hệ thống và trả lại lượt, không tính điểm. Dữ liệu này tách biệt với volume PostgreSQL của Compose.

Để chạy các tiến trình phát triển với PostgreSQL riêng, cấu hình biến môi trường `DATABASE_URL` giống nhau cho API và worker, khởi động API trước rồi chạy `node --env-file=.env --import tsx src/worker/main.ts` trên máy có Docker và hai image đã chuẩn bị. Đặt `ORIGIN` phù hợp nếu thay đổi URL frontend.

```sh
npm run build
npm test
npx playwright install chromium
npm run e2e
```

Vitest và Playwright dùng cơ sở dữ liệu tạm riêng. Playwright phục vụ bản build trên cổng 4198. Có thể đặt `CHROMIUM` trỏ đến tệp thực thi Chromium đã có. Playwright kiểm tra đến bước xếp hàng. Vitest mô phỏng phản hồi của Docker để kiểm tra worker, không thực thi mã sinh viên.

Sau khi Compose sẵn sàng, chạy `npm run smoke` với dữ liệu demo gốc. Kịch bản tạo bài nộp thật bằng tài khoản giảng viên trên đề số 1, kiểm tra AC, WA, CE, TLE, RE và chấm lại lời giải đúng sau từng lỗi. Thiết lập cùng `DEMO_PASSWORD` trong môi trường chạy lệnh nếu đã đổi.

## Kiểm thử qua trình duyệt với worker thật

Bộ test tạo người dùng, đề, bài thực hành và bài nộp. Chạy riêng trên cổng 3010 với project Compose `mini-judge-tests` để tách dữ liệu khỏi demo. Giữ mật khẩu mặc định cho môi trường kiểm thử. Trên Windows, chạy ở thư mục dự án sau khi đã chuẩn bị hai image.

```powershell
wsl -d Ubuntu-24.04 -u root -- env APP_PORT=3010 docker compose -p mini-judge-tests up --build --wait -d
npx playwright install chromium --only-shell
npm run e2e:live
wsl -d Ubuntu-24.04 -u root -- env APP_PORT=3010 docker compose -p mini-judge-tests stop
```

Trên Linux, bỏ tiền tố `wsl -d Ubuntu-24.04 -u root --`. Các test `.spec.ts` dùng trình duyệt với API thật. Nhóm `tests/grading.live.ts` yêu cầu worker Docker và PostgreSQL. Nhóm này nộp mã, chờ kết quả, kiểm tra quyền xem test ẩn và đối chiếu ô điểm trong file Excel. Có thể chạy riêng bằng `npm run e2e:live -- tests/grading.live.ts`. Không chạy hai bộ trên cùng cơ sở dữ liệu kiểm thử cùng lúc.

## Cấu trúc

- `src/client` chứa trang quản lý, dashboard, workspace và giao diện di động.
- `src/server` chứa REST API, phiên, kiểm tra quyền, dữ liệu demo và quy tắc giao bài.
- `drizzle/0001.sql` lưu tài khoản, phiên, đề, bài thực hành và hàng đợi. Bộ test nằm trong JSONB của đề. Mỗi lượt có bản sao cấu hình chấm và kết quả JSONB để giữ lịch sử khi sửa đề.
- `src/worker` nhận việc, gia hạn, dọn container và ghi kết quả. Worker ưu tiên chạy thử và chấm test công khai trước test ẩn. Giới hạn tổng mỗi lượt là 5 phút, kiểm tra giữa các test.
- `src/shared` chứa kiểu dữ liệu, schema Zod và các hàm dùng chung. Quy tắc tính điểm trong [business_rules.md](docs/business_rules.md) và giao diện trong [ui_ux_guidelines.md](docs/ui_ux_guidelines.md) được ưu tiên khi có khác biệt với bản thiết kế ban đầu.
