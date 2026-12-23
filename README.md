# Mini Online Judge

**Bản quay Mini Judge Film:** xem [BUILD.md](BUILD.md) để dựng Web tại cổng 3047 hoặc Desktop tại 3049. Các lệnh Web dùng cổng 3000 ở dưới dành cho môi trường phát triển khác.

React, Vite, Monaco và Fastify dùng chung origin. Drizzle truy vấn PostgreSQL. Worker nhận từng lượt chấm qua PostgreSQL và chạy mã trong container Docker Linux.

## Mini Judge cho Windows x64 (Tauri 2)

Chạy `Mini Judge Film_1.1.1_x64-setup.exe`, sau đó mở **Mini Judge Film** từ Start. Máy cần WebView2 và Docker Desktop cho Windows ở chế độ Linux containers. Hoàn tất thiết lập Docker Desktop lần đầu. Mini Judge tự mở Docker Desktop khi cần và dùng context `desktop-linux`. Không cần cài Ubuntu riêng. Lần đầu cần Internet để tải image và build app. Các lần sau dùng lại image đã có. Không cần cài Node.js hoặc Rust để sử dụng bộ cài.

Bản desktop chạy ở `http://localhost:3049` và dùng project Compose `mjfilmwin` cùng volume PostgreSQL riêng. Hai tài khoản demo giống bảng bên dưới. Không nhập dữ liệu từ bản web ở cổng 3000. Chỉ dùng trên máy demo với mã tin cậy vì worker dùng Docker socket. Đóng cửa sổ không xóa dữ liệu. Khi cần dừng dịch vụ, đóng Mini Judge rồi dừng nhóm `mjfilmwin` trong Docker Desktop. Dữ liệu của bản cũ chạy Docker Engine trong Ubuntu vẫn nằm trong volume của Ubuntu và chưa được chuyển tự động sang Docker Desktop. Nhật ký khởi động ở `%LOCALAPPDATA%\vn.minijudge.film\logs\startup.log`.

Để tạo lại bộ cài từ mã nguồn, dùng Node.js 24, Rust stable MSVC x64, Visual Studio Build Tools với Desktop development with C++ và Windows SDK.

```powershell
npm ci
npm run desktop:build
```

Bộ cài nằm trong `src-tauri/target/release/bundle/nsis/`. Dùng `npm run desktop:dev` khi phát triển. Đóng mọi cửa sổ Mini Judge trước khi chạy `node scripts/test-desktop.mjs`. Kiểm thử mở bản release với hồ sơ WebView2 riêng, đăng nhập sinh viên demo và chạy mẫu Two Sum bằng C++ và Python trên dữ liệu desktop.

## Windows với Ubuntu 24.04 trong WSL 2

Mở PowerShell tại thư mục dự án. Docker Engine và Compose trên máy này chạy trong Ubuntu. Để mở lại bản demo đã build, chạy lệnh sau và giữ cửa sổ mở khi sử dụng.

```powershell
wsl -d Ubuntu-24.04 -u root -- docker compose up --no-build --pull never
```

Mở [Mini Judge](http://localhost:3000). Nhấn Ctrl+C để dừng. Dữ liệu vẫn nằm trong volume PostgreSQL.

Sau khi thay đổi mã nguồn, dùng `wsl -d Ubuntu-24.04 -u root -- docker compose up --build`. Nếu `.env` chưa có `TOOLS_IMAGE`, chạy `npm ci` và `npm run prepare-images -- --wsl` trước lần build đầu. Lệnh chuẩn bị lưu digest GCC, Python và ID image của bộ công cụ vào `.env` trên máy.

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

Mở [localhost:3000](http://localhost:3000) bằng đúng tên miền này để khớp Origin. Lệnh chuẩn bị tải GCC và Python, build image `tools`, ghi định danh vào `.env` và dùng lại các digest đó trong các lần sau. Chuẩn bị cả image của app, worker và PostgreSQL trước khi ngắt mạng. Dùng `docker compose up -d --no-build --pull never` khi demo ngoại tuyến. Dừng bằng `docker compose down` để giữ volume.

| Vai trò | Email | Mật khẩu demo |
| --- | --- | --- |
| Giảng viên | teacher@demo.vn | MiniJudge@123 |
| Sinh viên | student@demo.vn | MiniJudge@123 |

Đặt `DEMO_PASSWORD` trong `.env` trước lần khởi tạo đầu nếu muốn thay giá trị mặc định. API tạo hai tài khoản và hai đề khi bảng người dùng còn trống. Tài khoản đăng ký mới cần giảng viên duyệt.

1. Giảng viên chọn **Ngân hàng đề → Tạo đề**. Thêm nội dung, một test công khai và một test ẩn. Đặt trọng số 12 và 8 rồi xuất bản riêng tư.
2. Chọn **Bài thực hành → Tạo bài thực hành**, thêm đề trên với 5 điểm. Chọn giờ mở, hạn nộp và thời điểm công bố theo UTC+7. Giao cho lớp.
3. Dùng cửa sổ riêng đăng nhập sinh viên. Mở bài thực hành, chạy mẫu và nộp mã. Nếu chỉ qua test công khai thì được 3 điểm, hoặc 2,4 điểm khi nộp muộn với mức phạt 20%.
4. Giảng viên mở bảng điểm, nhấn vào điểm để xem bài được chọn hoặc xuất Excel. Nộp trong **Luyện tập** không thay đổi điểm lớp.

## Vim và gợi ý mã

Trong IDE, mở **Cài đặt** trên thanh công cụ. Hai tùy chọn được lưu theo tài khoản trên từng trình duyệt hoặc trong ứng dụng desktop.

- **Chế độ Vim** mặc định tắt. Khi bật, thanh dưới trình soạn thảo hiển thị chế độ hiện tại. Dùng `h j k l` để di chuyển, `w` để sang từ kế tiếp, `dw` để xóa từ, `o` để mở dòng bên dưới, `O` để mở dòng bên trên, `A` để nhập cuối dòng, `v` để chọn, `i` để nhập và `Esc` để về Normal. Dùng `Esc` rồi `Tab` để chuyển tiêu điểm ra khỏi trình soạn thảo.
- **Gợi ý mã từ LSP** bật mặc định trong Docker. Khi nhập mã, dùng `Ctrl + Space` để yêu cầu gợi ý hoặc gõ dấu chấm sau tên biến. Chọn mục bằng phím mũi tên và nhấn Enter. Khi dùng Vim, nhập trong chế độ Insert. Ví dụ, thử `nums.pus` với `std::vector<int> nums` trong C++ sau khi thêm `#include <vector>`, hoặc `nums.app` với `nums = []` trong Python.

Mỗi yêu cầu gợi ý gửi nội dung bản nháp và vị trí con trỏ tới API Mini Judge. Dịch vụ Docker `lsp` chạy các máy chủ ngôn ngữ trong bảng dưới đây, không gắn Docker socket, không kết nối PostgreSQL và không mở cổng ra máy chủ. Khi bật LSP, IDE gửi tên ngôn ngữ lúc mở đề hoặc chuyển ngôn ngữ để máy chủ chuẩn bị thư viện bằng mã mẫu nội bộ. Rust và Java báo trạng thái sẵn sàng. Với C#, dịch vụ chờ kết quả phân tích tài liệu đầu tiên. Sau tối đa 8,5 giây chờ tín hiệu, dịch vụ thử yêu cầu gợi ý trực tiếp.

Mỗi tài khoản có phiên riêng cho từng ngôn ngữ. Sau 90 giây không hoạt động, máy chủ đóng tài liệu và giữ tiến trình cùng dữ liệu thư viện đã phân tích tối đa 10 phút tính từ lần dùng cuối. Dịch vụ giữ tối đa 10 phiên, ưu tiên thu hồi phiên đã đóng tài liệu rồi tới phiên rảnh lâu nhất khi đầy hoặc khi bộ nhớ sử dụng vượt 78% giới hạn cgroup v2 sau khi trừ bộ nhớ đệm tệp không hoạt động. Dịch vụ không thu hồi phiên đang xử lý để nhường chỗ. C++ tắt chỉ mục thư viện chuẩn của clangd nên hãy khai báo các tệp tiêu đề cần dùng.

Bản chạy với PGlite không có LSP. Để cập nhật bản web cũ, chạy `docker compose up -d --build --wait` sau khi chuẩn bị các image chấm bài.

## Ngôn ngữ và mã nguồn

| Ngôn ngữ | Tệp nộp | Máy chủ gợi ý | Thời gian |
|---|---|---|---|
| C++17 | main.cpp | clangd | ×1 |
| Python 3 | main.py | Pyright | ×3 |
| C17 | main.c | clangd | ×1 |
| Rust 2021 | main.rs | rust-analyzer | ×1 |
| Go | main.go | gopls | ×1 |
| C# (.NET 8) | Main.cs | csharp-ls | ×3 |
| JavaScript (Node.js 24) | main.js | typescript-language-server | ×3 |
| TypeScript (CommonJS) | main.ts | typescript-language-server | ×3 |
| Java 21 | Main.java | Eclipse JDT LS | ×3 |

Với Java, dùng lớp `Main`. Mỗi bài nộp gồm một tệp và chạy ngoại tuyến. Lần đầu mở gợi ý, máy chủ cần thời gian nạp thư viện chuẩn. Khi thay đổi bộ biên dịch trong Dockerfile, chạy lại `npm run prepare-images` trước khi khởi động Compose.

Giảng viên chọn **Ngôn ngữ cho phép** khi tạo đề. Có thể cho phép cả 9 ngôn ngữ hoặc giới hạn một ngôn ngữ. Các ô mã mẫu mặc định để trống. Sinh viên viết chương trình hoàn chỉnh, đọc từ stdin và in ra stdout.

Khi tạo bài thực hành, chọn ngôn ngữ bên cạnh từng đề hoặc để **Sinh viên tự chọn** trong số ngôn ngữ đề cho phép. Lựa chọn riêng này chỉ áp dụng trong bài thực hành. IDE khóa bộ chọn khi chỉ có một ngôn ngữ hợp lệ. Máy chủ kiểm tra cả chạy thử và nộp bài.

Bài **Two Sum** nhận số lượng phần tử và số đích ở dòng đầu, dãy số ở dòng thứ hai. Với dữ liệu sau, chương trình cần in `0 1` theo thứ tự tăng dần.

```text
4 9
2 7 11 15
```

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
