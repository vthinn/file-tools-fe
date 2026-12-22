# MediaKit · Chọn ngôn ngữ và tạo phụ đề

**Trạng thái** · Đã triển khai và kiểm thử trên localhost
**Cập nhật** · 22/12/2026 · v1.0 · nhánh `feat/video-subtitles` · mốc `4261de1`
**Git** · Bản sửa đang ở cây làm việc. Commit cần duyệt riêng.

## Kết quả cần đạt

Người dùng mở `/video/subtitles`, chọn video, kiểm tra ngôn ngữ gốc và chọn tiếng cho phụ đề trong cùng một cụm thao tác. Với lựa chọn mặc định, người dùng có thể bấm ngay **Tạo phụ đề**. Giao diện hỗ trợ cả tiếng Việt và tiếng Anh.

Phạm vi gồm trang phụ đề, các ô chọn luồng, ngôn ngữ, mức dịch và cách trình bày tệp đã chọn trên trang này. Giữ hợp đồng upload, thời hạn, cách nhận diện lời hát, xử lý video và dịch hiện có. Các công cụ khác tiếp tục dùng bố cục mặc định.

## Hiện trạng và giải pháp

Ảnh người dùng gửi cho thấy hai ô rộng hơn 1.100 px xếp dọc. Nhãn đầu ra nằm sát mép dưới của ô nguồn. Sau khi chọn tệp, vùng tải lên vẫn cao khoảng 210 px, nút **Đổi tệp** nổi tương đương **Tạo phụ đề**.

Trong `src/features/media/subtitle-tool.tsx`, hai nhãn là phần tử liền kề. Lớp `.settings` chỉ áp dụng khi tác vụ chờ phản hồi. Quy tắc `.conversion-field` ở `src/app/styles.css` tạo khoảng cách trong từng nhãn. `ToolWorkspace` trải phần tùy chọn toàn chiều ngang khi thiếu khung xem trước. Rà soát tĩnh bằng Impeccable không báo lỗi bố cục tự động. Đánh giá khoảng cách dựa trên ảnh và mã hiện tại.

| Cách bố trí | Lợi ích | Đánh đổi |
|---|---|---|
| Hai danh sách cạnh nhau | Dễ bổ sung ngôn ngữ | Cần mở danh sách để thấy hai đích |
| Danh sách nguồn và hai lựa chọn đầu ra đặt cạnh nhau | Thấy ngay cả hai đích, đổi bằng một lần bấm | Cần xem lại nếu mở rộng số đích |

**Đề xuất phương án thứ hai** do hiện chỉ hỗ trợ hai ngôn ngữ đầu ra. Dùng nhóm nút radio chuẩn HTML trình bày thành hai phần liền nhau. Dấu chọn, nền xanh nhạt và viền xác định lựa chọn hiện tại. Nhãn nguồn và đích luôn hiển thị. Mũi tên giữa hai nhóm chỉ thể hiện chiều dịch.

### Phác thảo khi đã chọn tệp

```text
Máy tính

  Tạo và dịch phụ đề
  [video] xuanthi.mp4   ·   MP4   ·   dung lượng thực       [Đổi tệp]

  Ngôn ngữ gốc                      Ngôn ngữ phụ đề
  [ Tự động nhận diện     ▾ ]   →    [ ✓ Tiếng Việt | Tiếng Anh ]

  Phụ đề được in trực tiếp vào video MP4.              [Tạo phụ đề]

Điện thoại

  [video] xuanthi.mp4          [Đổi tệp]
          MP4 · dung lượng thực

  Ngôn ngữ gốc
  [ Tự động nhận diện                ▾ ]

  Ngôn ngữ phụ đề
  [ ✓ Tiếng Việt   |    Tiếng Anh     ]

  [           Tạo phụ đề               ]
```

- Giữ vùng kéo thả và giới hạn tệp lúc chưa chọn. Khi có video, chuyển thành hàng thông tin gọn, hỗ trợ kéo thả thay tệp và đọc tên dài. Đổi tệp là thao tác phụ. Giữ thông báo xử lý trên hạ tầng MediaKit và đặc tính in cố định vào MP4, tránh lặp mô tả.
- Giảm cỡ tiêu đề riêng của trang xuống khoảng 36–40 px trên máy tính và 28–32 px trên điện thoại. Căn tiêu đề và vùng thao tác theo cùng lề, giới hạn chiều rộng vùng làm việc khoảng 880 px. Dùng Inter, màu và bán kính bo hiện có trong `docs/ux-design.md`. Bỏ tiêu đề chung “Tùy chọn” nếu hai nhãn đã đủ nghĩa.
- Ô nguồn mặc định tự động, có Việt, Anh, Nhật. Giữ select gốc của trình duyệt cho bàn phím và thiết bị cảm ứng. Dùng biểu tượng mũi tên xuống có khoảng đệm riêng khi đóng. Danh sách mở theo thiết bị. Áp dụng cách trình bày này cho chọn luồng, xác nhận ngôn ngữ và chọn mức dịch.
- Hai nhóm cùng độ cao tối thiểu 44 px, chữ giá trị 16 px, nhãn cách ô 8 px. Khi thiếu chiều ngang, xếp dọc cách nhau 16–24 px, ẩn mũi tên nối và mở rộng nút chính. Hiển thị rõ focus, đang chọn, lỗi và khóa khi xử lý.
- Giữ đúng lựa chọn khi chờ xác nhận. Chỉ hiện một ô nguồn có thể chỉnh tại một thời điểm. Đặt thời hạn gần nút Tiếp tục. Khi có kết quả, ưu tiên Tải MP4, giữ cảnh báo và thao tác làm tệp khác.

## Quyết định và phạm vi được duyệt

| Mốc | Nội dung | Trạng thái |
|---|---|---|
| Chức năng trước v1.0 | Chọn nguồn và đích khi có tệp, tự nhận diện lời hát, giữ các cặp dịch hiện tại | Đã triển khai |
| v1.0 | Bố cục gọn và thay danh sách đích bằng nhóm hai lựa chọn | Đã duyệt |
| Git | Commit thay đổi | Cần duyệt riêng |

## Công việc

| Việc | Dự kiến | Phụ thuộc và kiểm chứng |
|---|---|---|
| T1 · Hoàn tất | FE kiểm tra hướng dẫn Next.js cục bộ, ghi ảnh trước khi sửa, bổ sung kiểm thử cho nhóm radio và ô nguồn | Chạy test mới để xác nhận khác biệt hiện tại |
| T2 · Hoàn tất | FE chỉnh `subtitle-tool.tsx`, `subtitle-tool.module.css` và `src/app/video/subtitles/page.tsx` | Sau T1. Giữ tên và mã ngôn ngữ gửi API, nhận diện tự động bỏ qua source_language |
| T3 · Hoàn tất | FE bổ sung tùy chọn hiển thị gọn trong `src/components/tool-workspace.tsx` nếu cần | Chỉ bật cho trang phụ đề. Kiểm tra trang video và PDF dùng chung, tránh sửa CSS toàn cục |
| T4 · Hoàn tất | Kiểm thử, review độc lập và bàn giao ảnh trước/sau | Sau T2–T3. Khắc phục và chạy lại các kiểm tra bị ảnh hưởng |

## Bằng chứng và bàn giao

- Đã đối chiếu ảnh desktop với CSS, cấu trúc trang và các kiểm thử hiện hữu. Các kiểm tra dưới đây được thực hiện sau khi duyệt.
- Chạy `npm run typecheck`, `npm run build` và bộ Playwright `tests/video-subtitles-workspace.mjs` với `TEST_SUBTITLES_URL=http://localhost:3000`. Kiểm tra cả tiếng Việt và Anh tại 320, 390, 768 và 1280 px, phóng to 200%, tên tệp và tên luồng dài. Không tràn ngang hoặc che nội dung điều khiển.
- Dùng Tab, phím mũi tên và chạm để đổi lựa chọn. Xác nhận chỉ một đích được chọn, có nhãn cho trình đọc màn hình, tiếng Nhật chỉ ở nguồn. Giữ khả năng chọn trùng ngôn ngữ cho video cần chép lời. Kiểm tra đổi tệp, hủy, chờ, lỗi, tiến trình, tải MP4 và đặt lại.
- Kiểm tra thực tế qua localhost với mẫu hội thoại và MKV có phụ đề nhúng. Đối chiếu dữ liệu upload với lựa chọn trên UI. Chụp ảnh trạng thái chính và rà lại phạm vi Git trước bàn giao. Nếu kiểu gọn ảnh hưởng trang khác, cô lập tại trang phụ đề trước khi bàn giao.

### Kết quả kiểm tra

- Build production trong bản sao tạm và kiểm tra TypeScript đạt. Không ảnh hưởng dev server đang mở.
- Chromium kiểm tra ở 320, 390, 768 và 1280 px bằng tiếng Việt và tiếng Anh. Kiểm tra chạm trên mobile mô phỏng, phím mũi tên cho radio, đổi tệp bằng bàn phím, tên dài và phóng to 200% bằng CSS trong Chromium. Không thấy tràn ngang. Các luồng chờ phản hồi, xác nhận ngôn ngữ, đổi mức dịch, hủy, thông báo dừng và tải tệp được kiểm tra bằng Playwright.
- Smoke test `/video/trim` và `/pdf/compress` xác nhận khung chọn tệp mặc định vẫn hiển thị. Review độc lập phát hiện vùng bấm mỗi lựa chọn đích cao 40 px. Đã sửa thành tối thiểu 44 px và thêm kiểm tra hồi quy.
- Qua API thật, mẫu hội thoại trên mobile mô phỏng xuất MP4 Anh → Việt và mẫu MKV trên desktop xuất MP4 Nhật → Anh. LinguaKit báo phân tích ngữ cảnh hạn chế ở mẫu Nhật → Anh. Hai tệp đã tải thành công từ giao diện.
