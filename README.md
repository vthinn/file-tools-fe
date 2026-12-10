# MediaKit · Frontend

Giao diện Next.js và các công cụ PDF chạy trên thiết bị.

## Test tay

Chạy `yarn dev` trong repo backend và đợi API local sẵn sàng. Từ thư mục frontend, chuẩn bị một lần rồi chạy:

```sh
cp -n .env.local.example .env.local
npm ci
npm run dev
```

Mở [localhost:3000](http://localhost:3000). API chạy riêng tại [127.0.0.1:3179](http://127.0.0.1:3179/api/health).

- `BACKEND_API_ORIGIN=http://127.0.0.1:3179` chọn địa chỉ backend. Trình duyệt gọi `/api/*` ở cổng frontend. Next.js chuyển tiếp sang địa chỉ này và dùng cùng địa chỉ khi kiểm tra phiên, trạng thái tính năng. Đổi biến rồi khởi động lại frontend.
- `BETA_INVITES_REQUIRED=0` cho phép mở công cụ ngay. Khi thử mã mời, đặt `1` ở cả frontend và backend.

Build image bằng `docker build -t file-tools-frontend:local .`. Cấu hình chạy cùng API, worker và Redis thuộc checkout backend. Kiểu API v1 được đồng bộ từ backend. Chạy `npm run test:pdf-images` và `npm run test:pdf-marks` với `TEST_BASE_URL` trỏ đến stack thử.

## Kiểm thử Office → PDF

Khi FE và BE đã chạy local, dùng các tệp mẫu do `tests/word_to_pdf.py` và `tests/office_to_pdf.py` trong repo backend tạo ra. Đặt bốn tệp `mau-tieng-viet.docx`, `workbook.xlsx`, `slides-wide.pptx` và `slides-tall.pptx` trong cùng thư mục rồi chạy:

```sh
TEST_OFFICE_FIXTURES=/duong-dan/mau-office node --test tests/office-workspace.mjs
```

Dùng `TEST_BASE_URL` nếu frontend chạy khác cổng 3000. Đặt `CHROME_PATH` nếu dùng bản Chrome cài sẵn thay cho Chromium của Playwright.

## Thiết kế giao diện

[Xem kiến trúc UX, token giao diện và component mẫu](docs/ux-design.md). Tool Hub đọc quota qua API backend mới. Để kiểm tra quota trên stack local, build lại backend sau khi cập nhật mã.
