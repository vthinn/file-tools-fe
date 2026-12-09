# Xưởng Tệp Frontend

Giao diện Next.js và các công cụ xử lý PDF trên thiết bị. Các công cụ dùng worker gọi /api trên cùng địa chỉ qua Caddy.

Chạy dev khi API local đã sẵn sàng:

```sh
npm ci
BACKEND_DEV_ORIGIN=http://127.0.0.1:3179 BACKEND_INTERNAL_ORIGIN=http://127.0.0.1:3179 npm run dev
```

Build image bằng `docker build -t file-tools-frontend:local .`. Cấu hình chạy cùng API, worker và Redis thuộc checkout backend. Kiểu API v1 được đồng bộ từ backend. Chạy `npm run test:pdf-images` và `npm run test:pdf-marks` với `TEST_BASE_URL` trỏ đến stack thử.
