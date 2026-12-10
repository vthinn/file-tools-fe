# MediaKit · Thiết kế trải nghiệm và hệ thống giao diện

## 1. Kiến trúc thông tin và điều hướng

```mermaid
flowchart TD
    Entry["Mở ứng dụng"] --> Beta{"Cần mã mời?"}
    Beta -->|"Có, phiên chưa hợp lệ"| Gate["Nhập mã mời"]
    Beta -->|"Phiên hợp lệ hoặc local mở"| Hub["Tool Hub"]
    Gate -->|"Mã hợp lệ"| Hub
    Hub --> Search["Tìm kiếm, nhóm, công cụ gần đây"]
    Search --> Workspace["Workspace của công cụ"]
    Workspace --> Output["Kết quả và hành động tiếp theo"]
    Output -->|"Tiếp tục với kết quả này"| Workspace
    Hub -.-> Quota["Quota phiên"]
    Workspace -.-> Jobs["Ngăn trạng thái tác vụ"]
    Entry -.-> Admin["Quản lý mã mời · quyền quản trị"]
```

| Điểm đến | Vai trò và đường dẫn |
|---|---|
| Tool Hub `/` | Tìm tên và mục đích, lọc PDF, Office, ảnh, OCR, video. Hiện nhóm dùng gần đây sau lần mở công cụ đầu tiên. |
| Tool Workspace | Giữ URL hiện có. Mỗi trang có chọn tệp, cài đặt, trạng thái và tải. URL chế độ PPTX chỉnh sửa mang `?mode=editable`. |
| Quota và tác vụ | Hiện quota tại Hub. Kế hoạch mở rộng là drawer dùng chung khi có dữ liệu để hiện danh sách tác vụ, có nút đóng và trả focus về nút mở. |
| Beta Access Gate `/invite` | Một trường nhập mã, thông báo lỗi cạnh trường và chuyển về URL công cụ đã yêu cầu khi xác thực. |
| Quản lý mã mời `/admin/invites` (thiết kế) | Màn hình quản trị riêng với xác thực quản trị. Mã mời thông thường chỉ cấp quyền dùng công cụ. Hiện thao tác quản trị có qua CLI backend. |

### Chuyển tiếp công cụ

Kết quả PDF có thể đề xuất **một** bước tiếp theo phù hợp với định dạng, chẳng hạn `Ghép → Đánh số → Nén → Bảo vệ`. Nút chính luôn là **Tải xuống**. Nút phụ **Dùng kết quả cho bước tiếp theo** mở một danh sách đích hợp lệ. Trang đích cho xem tên tệp nhận được, đổi tệp và xác nhận nếu cần đưa tệp từ xử lý local lên máy chủ.

- **Local → local.** Giữ Blob trong bộ nhớ của phiên điều hướng cùng tab. Truyền tham chiếu qua store cấp app, thu hồi object URL khi không còn cần. Lần tải lại làm mất tệp bộ nhớ, giao diện hiện lại dropzone.
- **Local → server.** Chuyển Blob thành File trong bộ nhớ, rồi upload qua API hiện có sau khi người dùng xác nhận.
- **Server → server.** Thiết kế ưu tiên tham chiếu kết quả nội bộ có TTL, gắn phiên và công cụ đích, bắt buộc kiểm tra quyền, định dạng, quota và hạn ở backend. Phương án tương thích API hiện tại là tải Blob qua API có quyền rồi upload ở đích, không cần lưu file trung gian xuống máy. Dùng thông báo riêng nếu kết quả đã hết hạn.
- **Server → local.** Tải Blob khi còn quyền rồi đưa vào bộ nhớ ở công cụ local. Token tải nằm trong bộ nhớ, không đi qua query string, localStorage hay telemetry.

## 2. Design system

| Token | Giá trị | Vị trí |
|---|---|---|
| Canvas | `#F8FAFC` | Nền app và khu nhập liệu |
| Surface | `#FFFFFF` | Header, card, phần cài đặt |
| Border | `#DCE3ED` | Đường phân khu, card và input |
| Text | `#0F172A` | Tiêu đề, nội dung chính |
| Muted | `#526176` | Mô tả, thông số, tên trường phụ |
| Brand | `#3348C9` | CTA, vòng focus, tiến trình |
| Brand hover / soft | `#293BAE` / `#EEF0FF` | CTA hover, nhóm đang chọn |
| Danger | `#A61B33` / `#FFF1F2` | Thông báo lỗi |
| Success | `#236343` / `#DEF4E5` | Kết quả sẵn sàng |
| Thử nghiệm | `#77450C` / `#FFF4D7` | Nhãn có chữ đi kèm màu |

| Nhóm | Màu icon / nền tint |
|---|---|
| PDF | `#AB352C` / `#FFF0ED` |
| Office | `#234FBD` / `#E8F0FF` |
| Excel | `#216241` / `#E6F8EC` |
| Ảnh | `#8F4B12` / `#FFEFD9` |
| OCR | `#08655B` / `#E1F7F4` |
| Video | `#6037BA` / `#F0EBFF` |

**Chữ.** Inter Variable tự phục vụ từ bundle và hỗ trợ dấu tiếng Việt, dự phòng bằng font hệ thống. Tiêu đề co giãn từ 34 đến khoảng 58 px. Tiêu đề nhóm 22 px, card 16 px, mô tả 13–16 px. Dùng chữ số tabular cho quota, dung lượng và đếm ngược.

**Khoảng cách và hình khối.** Lưới 4 px, ưu tiên các khoảng 8, 12, 16, 24, 32 và 48 px. Điều khiển cao tối thiểu 44 px, bo khoảng 10 px. Card bo 16 px. Đổ bóng lớp nhẹ cho ô tìm kiếm và card khi hover. Hover 150 ms cùng dịch chuyển 1 px. Tắt chuyển động khi người dùng chọn giảm chuyển động.

**Tiếp cận.** Focus nhìn thấy được, nút và trường có nhãn rõ, lỗi và trạng thái dùng vùng thông báo cho trình đọc màn hình. Màu luôn đi cùng chữ hoặc biểu tượng. Trang 3 cột trên màn hình lớn, 2 cột trên tablet, 1 cột trên mobile. Điều hướng bàn phím giữ thứ tự DOM.

## 3. Bốn nhóm màn hình và tương tác

### 3.1 Tool Hub

Tất cả công cụ và tên MediaKit dẫn về trang tổng hợp. Công cụ PDF, Công cụ Video và Chuyển đổi định dạng mở từng danh mục. Hero chứa tiêu đề, ô tìm kiếm và quota theo phiên. `Cmd/Ctrl+K` đưa focus vào tìm kiếm, `Escape` xóa từ khóa. Tra cứu bỏ dấu và chuyển đ → d, hỗ trợ nhiều từ gõ rời như “giữ số 0”, “mật khẩu”, “cắt video”. Bộ lọc thay đổi cùng bộ kết quả khi gõ. Công cụ gần đây lưu chỉ URL trong trình duyệt và hiện khi không tìm/lọc. Tối đa chín card ở lượt đầu, nút hiện thêm mở nhóm tiếp. Riêng chế độ chỉnh sửa PPTX và OCR bảng scan chỉ hiện khi API công bố cờ tương ứng.

### 3.2 Workspace PDF trực quan

- **Ghép.** Dropzone nhận nhiều PDF. Rail bên trái hiển thị thứ tự tệp, tên, số trang và thumbnail theo nhu cầu. Kéo-thả hoặc nút Lên/Xuống để đổi thứ tự. Hiển thị vị trí nguồn và số trang dự kiến trước khi xuất.
- **Tách.** Nhập phạm vi và đánh dấu trang trên preview. Cú pháp nhiều vùng `1-3, 5, 8-10` đã có trong Workspace Tách PDF. Kiểm tra trang vượt giới hạn và vùng trùng trước khi xuất.
- **Chữ ký, watermark, số trang.** Giữ khung preview ở trái và control ở phải, preview xuống trước tùy chọn trên mobile. Dùng tọa độ chuẩn hóa theo CropBox hiển thị để zoom và xoay không làm đổi điểm neo. Cung cấp giá trị vị trí/kích cỡ qua control bàn phím, cùng nút xóa dấu. Watermark có mờ và góc. Đánh số xem trước số đầu và số cuối. Ghi rõ chữ ký này là hình hiển thị.
- **Nén.** Chọn mức Giữ chất lượng hoặc Nén mạnh khi máy chủ bật preset này. Thẻ kết quả hiển thị dung lượng trước/sau và thời hạn tải.
- **PDF và ảnh.** PDF sang JPG/PNG tự xem trước trang đầu của khoảng chọn. Xuất một trang tải ảnh riêng, xuất nhiều trang tải ZIP. JPG/PNG sang PDF hiển thị ảnh thu nhỏ theo thứ tự trang, có kéo thả và nút lên/xuống. Cả hai chiều xử lý tại trình duyệt.
- **Bảo vệ.** Hai trường mật khẩu xác nhận trùng, nút hiện/ẩn và gợi ý độ mạnh dựa trên độ dài, tính lặp. Độ mạnh là gợi ý giao diện. Giữ quy tắc đầu vào backend và không lưu mật khẩu trong trạng thái bền vững.
- **Mở khóa.** Nhập mật khẩu hiện tại. Workspace báo lỗi nếu mật khẩu sai và cho nhập lại trên cùng tệp.

### 3.3 Workspace chuyển đổi nâng cao

- **Word, Excel, PPTX → PDF.** Dùng Workspace chung cho chọn tệp, trạng thái job LibreOffice và tải PDF có thời hạn. Excel dùng cột trái để hiển thị và chọn sheet theo thứ tự tệp. Cột phải cho chọn vừa chiều ngang hoặc dùng thiết lập in sẵn. Xem trước nội dung ô và chỉnh vùng in trực tiếp là các bước mở rộng.
- **OCR và PDF scan → Excel.** Xem trước ảnh hoặc trang PDF ngay trên thiết bị. Chọn tiếng Việt hoặc tiếng Việt và tiếng Anh. Với scan → Excel, bản xem trước hiện trang đầu của phạm vi sẽ gửi. Thông tin trang bỏ qua chỉ hiện khi có dữ liệu. Thử nghiệm Excel scan đặt badge ngay ở tiêu đề và liên kết cách đối chiếu ô trên sheet *Cần rà soát* với trang nguồn. OCR ảnh cho phép dán ảnh nếu dropzone công cụ bật hỗ trợ ảnh.
- **PDF → Word, Excel và PPTX.** Workspace xem trước trang đầu của PDF, hoặc trang đầu trong phạm vi đã chọn với Excel. PPTX giữ lựa chọn chế độ và khổ slide. Kết quả job có thẻ tải xuống và thời hạn.
- **Video.** Xem video ở trái, phạm vi cắt hoặc preset ở phải. Timeline hiển thị đoạn được giữ, có hai điều khiển bàn phím và hai ô nhập giây thập phân. Nút lấy vị trí đang phát làm mốc phục vụ thao tác chính xác. Có thể bổ sung nhập `mm:ss` trong adapter và truyền giây cho API. Khi chạy, hiển thị phần trăm backend gửi và nút Hủy job. Kết quả có kích thước trước/sau, tỷ lệ giảm khi phù hợp và đếm ngược quyền tải.

### 3.4 Quota, Job Queue và Beta Gate

- **Quota.** Git chứa cấu hình UI; số lượt đến từ `GET /api/quota`, sử dụng cookie phiên. Khung có lượt còn lại trong cửa sổ một giờ, số job đang hoạt động, nút làm mới và thông báo khi chưa đọc được. HTTP 429 và Retry-After vẫn quyết định việc chờ gửi lại.
- **Job Queue.** Hợp nhất nhãn Chờ, Đang xử lý, Hoàn thành, Lỗi, Đã hủy, Hết hạn. Job thiếu phần trăm dùng chỉ báo đang chạy. Hủy chỉ xuất hiện ở adapter có hỗ trợ. Drawer tương lai dùng trạng thái phiên và token giữ trong bộ nhớ, tránh tái tạo thao tác đã chạy. TTL hiển thị dưới dạng quyền tải, còn tác vụ dọn ổ đĩa chạy theo lịch backend.
- **Beta Gate.** Mời người dùng nhập mã với trạng thái gửi và thông báo lỗi có thể đọc bằng trình trợ năng. Không in mã vào URL. Điều hướng về công cụ yêu cầu qua allowlist.
- **Admin.** Thiết kế drawer tạo mã với số lượt/hạn, kết quả cho sao chép mã một lần, danh sách theo trạng thái và xác nhận thu hồi. Cần xác thực quản trị, phân quyền phía server và nhật ký thao tác trước khi mở UI. Dữ liệu mã gốc không được liệt kê lại.

## 4. Code và cấu trúc component đang chạy

| Thành phần | Vị trí | Triển khai |
|---|---|---|
| Tool Hub | [tool-hub.tsx](../src/features/tool-hub/tool-hub.tsx) | Tìm kiếm trực tiếp, lọc, recent, card, tải thêm và cờ thử nghiệm. |
| Danh mục | [catalog.ts](../src/features/tool-hub/catalog.ts) | URL, từ khóa, màu nhóm và icon Lucide. |
| Quota | [quota.tsx](../src/features/tool-hub/quota.tsx) | Đọc API theo phiên, làm mới khi quay về tab và theo chu kỳ 30 giây. |
| Tool Workspace | [tool-workspace.tsx](../src/components/tool-workspace.tsx) | Dropzone hỗ trợ single/multiple và tùy chọn dán ảnh, preview/settings responsive, trạng thái và nút hủy tùy adapter, card kết quả và TTL. |
| Adapter video | [video-tool.tsx](../src/features/media/video-tool.tsx) | Cắt và nén video thực tế qua API, giữ xác thực và các đường dẫn hiện có. |
| Token CSS | [styles.css](../src/app/styles.css) | Màu, kiểu chữ, nhóm icon, focus, chuyển động và responsive. |

Phạm vi đã tích hợp gồm Tool Hub, Workspace cắt/nén video, Workspace Ghép/Tách PDF, Chèn chữ ký, Watermark, Đánh số trang, Nén, Bảo vệ, Mở khóa, chuyển đổi PDF ↔ JPG/PNG, Office → PDF và chuyển tiếp Ghép → Đánh số → Nén trong một tab. Hai bước đầu ở trên trình duyệt. Bước Nén gửi bản đã đánh số khi người dùng bấm nút nén. Drawer tổng hợp tác vụ, màn quản trị mã mời và các Workspace còn lại được thiết kế ở trên.

### Chạy local

Backend cần build lại image API sau khi thêm `GET /api/quota`. Dùng `yarn dev --build` trong repo backend, rồi `npm ci` và `npm run dev` trong repo frontend. Trang chủ có thể dùng khi backend chưa sẵn sàng, đồng thời báo trạng thái quota tương ứng.
