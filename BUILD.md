# Dựng bản quay Mini Online Judge

Chỉ chạy trên máy cá nhân, dùng mã tin cậy. Worker cần Docker socket. Không công khai bộ tài khoản mẫu. Dùng Docker Desktop ở chế độ Linux containers, Node.js 24 hoặc 26 và npm. Mở PowerShell tại thư mục chứa `package.json`.

## Máy mới

1. Khởi động Docker Desktop. Kiểm tra `docker --context desktop-linux info`.
2. Kiểm tra cổng 3047, project `mjfilm` và hai dải `10.247.74.0/28`, `10.247.74.16/28` chưa có ứng dụng khác sử dụng. Nếu trùng, không xóa dữ liệu đang có.
3. Chạy `npm ci` rồi `node scripts/film.mjs setup`. Lần đầu cần Internet. Script tải image, build các dịch vụ, tạo lớp, ghi bài tập và chờ Worker chấm. Nếu bị giới hạn đăng ký, chờ script tiếp tục.
4. Mở `http://localhost:3047/login`. Nhập email và mật khẩu. Hai tài khoản là `anhnm@email.com` và `huytg@email.com`, mật khẩu `MiniJudge@123`.
5. Mở lớp CSLT01, bài 01. Với đầu vào `2 3`, mã `print(sum(map(int,input().split())))` phải in `5`.

## Những lần sau

Chạy `node scripts/film.mjs start`. Dừng bằng `node scripts/film.mjs stop`. Giữ volume `mjfilm_database`. Trạng thái nạp dữ liệu ở `.harness/film-3047.json` không thuộc mã nguồn. Nếu đã có lớp thì không nạp thêm. Không dùng lệnh xóa volume. Môi trường demo không dùng cho kiểm thử tự động cả bộ.

## Desktop riêng

Sau `npm ci`, cài Rust MSVC và công cụ build C++ cho Windows nếu chưa có. Chạy `npm run desktop:build`. Bộ cài NSIS nằm trong `src-tauri/target/release/bundle/nsis`. Bản Film dùng Docker Desktop, WebView2, cổng 3049, project `mjfilmwin`, subnet `10.247.74.64/28` và `10.247.74.80/28`. Không dùng chung dữ liệu Web. Để tạo bộ lớp tương tự, mở Desktop, xác nhận đúng project `mjfilmwin` và chưa có lớp CSLT01, tạo thư mục `.harness` nếu thiếu, chạy `node --import tsx scripts/film-seed.mjs 3049` đúng một lần.

## Kiểm tra nguồn

Chạy `npm run build` và `npm test`. Kiểm thử trình duyệt cần `npx playwright install chromium`. Kiểm thử Live ghi dữ liệu nên chỉ dùng project thử riêng. Giữ giấy phép của bộ đề trong `src/server/samples`. Các tài liệu thiết kế ban đầu không thay thế hướng dẫn bản quay này.