# Bàn giao PDF Analyzer G1

Backend triển khai thư viện Python phân tích PDF trên nhánh `feat/pdf-analysis-g1`. Frontend dùng cùng tên nhánh để bàn giao. G1 chưa thay hợp đồng API hoặc hành vi giao diện, chưa bật analyzer trong chuyển đổi. Tài liệu này là thay đổi duy nhất thuộc G1 ở frontend.

Đã kiểm chứng 26 test G1 và 17 test G0. Bộ tổng hợp dev phát hiện 4/4 trang cần OCR, holdout hồi quy phát hiện 3/3, không đề nghị thừa. Ca dấu chữ ngắn chồng nội dung đã được sửa với mẫu phát triển độc lập và review chống mất chữ đen khi tách kênh màu. Holdout đã được quan sát, kết quả này chưa thay thế tập nghiệm thu độc lập mới hoặc số đo VPS.

Kế hoạch chuẩn và báo cáo nằm trong repo backend tại `docs/plans/mediakit-pdf-office-upgrade.md` và `docs/benchmarks/pdf-quality-g1.md`. G2 chưa triển khai. Giữ các quyết định về xử lý tự động, bảo toàn nội dung, Tesseract và Firecrawl chỉ dùng benchmark. Thay đổi có sẵn ở `next-env.d.ts` không thuộc G1 và không đưa vào commit này.

## Cập nhật G2

G2 đã tích hợp OCR theo trang sau cờ mặc định tắt, job mới lưu version `page-v1`. FE đồng bộ riêng contract OCR và hiển thị các trang đã OCR, trang hỗn hợp giữ bản gốc chờ G3 và trang cần đối chiếu. Không thêm bước xác nhận hoặc điều khiển trang. Chrome với API/Redis/worker thật đã kiểm tra summary và tải PDF thật, typecheck và build FE đạt. Báo cáo backend tại `docs/benchmarks/pdf-quality-g2.md`. G3 chưa triển khai. `next-env.d.ts` tiếp tục nằm ngoài commit nhiệm vụ.

## Cập nhật G3

G3 đã bổ sung `region-v1` khi hai cờ OCR theo trang và vùng cùng bật, mặc định tắt. FE chỉ đồng bộ `regionPages` và thêm thông tin kết quả Việt/Anh, không có thao tác xác nhận mới. Một trang có thể vừa được thêm chữ vùng vừa cần đối chiếu nếu còn phần không chắc. Chrome với API thật đã kiểm tra hợp nhất bảng scan, tải PDF có lớp chữ Unicode. Typecheck và build đạt. Báo cáo chuẩn ở backend `docs/benchmarks/pdf-quality-g3.md`. G4 chưa triển khai. Thay đổi ngoài nhiệm vụ tiếp tục được giữ riêng.

## Cập nhật G5a

FE đồng bộ riêng contract XLSX, hiển thị số bảng không viền khi backend trả metadata. Phạm vi hỗ trợ lấy từ capability `xlsxSmart`, chỉ hiển thị hỗ trợ căn hàng/cột khi cờ smart bật. Giữ công cụ scan riêng và quy trình tự động hiện có, không thêm nút xác nhận. Các thông tin bỏ qua và ô cần rà soát được hiển thị Việt/Anh.

Typecheck/build đạt. Chrome với API/Redis/native worker/scan worker thật đã tải XLSX từ năm trường hợp gồm bảng có viền, không viền, scan, dữ liệu mã/công thức dạng chuỗi và giao diện tiếng Anh. Kiểm tra từng giá trị và địa chỉ ô trên toàn lưới, không chỉ kiểm tra tệp mở được. Source trong native image sau rebuild khớp hash checkout. G5b ô gộp/multiline và G5c nối bảng/kiểu dữ liệu chưa nằm trong thay đổi này. `next-env.d.ts` tiếp tục giữ ngoài commit nhiệm vụ. QA local dùng API 3200, FE 3100, cờ smart và scan bật riêng, không thay cấu hình production.

## Cập nhật G4

FE đồng bộ contract DOCX `smart-v1`, thêm `fallbackPages` và `reviewPages` tùy chọn để thông báo phần phức tạp giữ bằng ảnh và trang cần đối chiếu. Mọi xử lý vẫn tự động sau nút Tạo Word, không thêm chế độ hoặc bước xác nhận. Cờ backend `DOCX_SMART_ENABLED` mặc định tắt, job cũ giữ luồng cũ.

Typecheck và build FE đạt. Test Chrome `tests/pdf-docx-smart-workspace.mjs` dùng API/Redis/worker thật, kiểm tra tiếng Việt và tiếng Anh, tải DOCX có đoạn/bảng native và ảnh fallback. Contract DOCX hai repo khớp. Báo cáo và tiêu chí chỉnh sửa/thứ tự đọc nằm trong backend `docs/benchmarks/pdf-quality-g4.md`. `next-env.d.ts` được giữ ngoài phần thay đổi G4.
