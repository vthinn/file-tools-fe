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

## Cập nhật G5b

FE đồng bộ riêng contract XLSX `structured-v1`, thêm `mergedCells` (số vùng gộp) và `multilineCells` (số ô nhiều dòng). Phạm vi hỗ trợ lấy từ capability `xlsxStructure` cùng `xlsxSmart`, mặc định không quảng bá khi thiếu một trong hai cờ. Bảng có đường kẻ rõ hỗ trợ ô gộp hình chữ nhật, nội dung nhiều dòng và tiêu đề nhiều cấp; bảng không viền giữ giới hạn căn hàng/cột và mỗi ô một dòng của G5a. Công cụ scan vẫn riêng, không thêm chế độ hoặc bước xác nhận. Summary Việt/Anh hiển thị metadata của kết quả, giữ nguyên dữ liệu dạng văn bản.

Typecheck/build đạt. Chrome thật với API 3201, FE `localhost:3101`, Redis/native worker/scan worker riêng đã tải và kiểm tra tám trường hợp G5b: mẫu G0 native Việt/Anh; mẫu độc lập 6 hàng × 4 cột có gộp dọc/ngang, tiêu đề hai cấp và multiline ở native/scan Việt/Anh; mẫu G0 scan tiếng Việt với cả `vie` và `vie+eng`. Test so sánh từng giá trị và địa chỉ ô, toàn bộ phạm vi gộp OOXML, kích thước hàng/cột, vị trí anchor và ô trống; xác nhận mã số 0 đầu, số điện thoại và `=1+1` vẫn là chuỗi, không có phần tử công thức. Scan G0 từng lộ lỗi dấu ở “Chi tiết”; backend sửa bằng phóng crop có giới hạn, không sửa theo chuỗi đáp án, sau đó kiểm chứng lại đạt toàn bộ giá trị. Năm trường hợp hồi quy G5a cũng đạt trên worker cuối.

Chrome kiểm tra bốn tổ hợp cờ smart/structure `00`, `01`, `10`, `11` với native và scan, đối chiếu capability, nội dung phạm vi hỗ trợ và marker job lưu trong Redis: `00`/`01` giữ legacy, `10` chỉ native `smart-v1`, `11` cả hai `structured-v1`. Job cũ giữ version đã lưu. Hash source trong hai worker cuối khớp checkout. Kiểm chứng chỉnh sửa và vòng chuyển LibreOffice do bước review tổng hợp ghi ở báo cáo backend `docs/benchmarks/pdf-quality-g5b.md`. Các mẫu tổng hợp không bảo đảm mọi tài liệu scan đều được OCR đúng; người dùng vẫn cần đối chiếu bản gốc. G5c nối bảng/kiểu dữ liệu chưa nằm trong thay đổi này. `next-env.d.ts` tiếp tục giữ ngoài commit nhiệm vụ.

## Cập nhật G5c · 26/12/2026

FE đồng bộ riêng contract XLSX `data-v1` và ba số đếm `joinedTables` (phần bảng nối thêm), `repeatedHeaders` (hàng tiêu đề lặp đã bỏ), `typedCells` (ô đã đổi kiểu). Capability `xlsxData` cùng hai capability smart/structure quyết định mô tả phạm vi hỗ trợ; chỉ quảng bá G5c khi cả ba cờ backend cùng bật. Giữ quy trình tự động và công cụ scan riêng. Giao diện Việt/Anh giải thích chỉ nối hoặc đổi kiểu khi đủ bằng chứng, chuỗi trước đổi kiểu giữ trong sheet `Dữ liệu gốc`, trang nguồn trong `Nguồn`; bảng chưa chắc giữ riêng. Không thêm lựa chọn hoặc bước duyệt bắt buộc.

Typecheck và production build đạt. Chrome thật với FE production `localhost:3102`, API `3202`, Redis/native worker/scan worker riêng đã kiểm tra 11 trường hợp G5c: sáu trang nối bảng có số tiền/phần trăm/ngày ở native và scan Việt/Anh; bảng tiếp trang G0; hai bảng độc lập cùng cột; mã/điện thoại/số dài/chuỗi công thức/ngày mơ hồ Việt/Anh; ô gộp nhiều dòng; tiêu đề hai cấp lặp và ô gộp qua trang ở native/scan. Đáp án dựng từ dữ liệu nguồn được viết trước và manifest G0, không đọc đầu ra converter để tạo kỳ vọng. Test đối chiếu mọi ô có giá trị, địa chỉ, kiểu OOXML, định dạng số/ngày/phần trăm, toàn bộ sheet, kích thước, vùng gộp, chuỗi gốc và trang/hàng nguồn; không có công thức phát sinh. Mẫu sáu trang giữ đủ hàng cuối, nối năm phần, bỏ năm hàng tiêu đề lặp, đổi đúng 18 ô. Mẫu tiêu đề hai cấp bỏ đúng hai hàng, giữ đủ sáu hàng và bốn vùng gộp cuối.

Tám ca G5b ở cấu hình `110` và năm ca G5a ở cấu hình `100` đạt trên cùng worker cuối; kiểm tra cả native và scan. Chrome kiểm tra tám tổ hợp cờ smart/structure/data và marker job thật trong Redis: chỉ `111` tạo `data-v1`, các tổ hợp còn lại giữ đúng legacy/`smart-v1`/`structured-v1`. Các cờ chỉ ảnh hưởng job mới; kiểm tra version backend bảo vệ marker đã lưu. Contract XLSX hai repo khớp, mã API và worker cuối khớp hash checkout (`data.py` SHA-256 `82e324f0dc61aced6c144f3522a0d17b2d68e267655721d5cff50a3bb3eea40b`). Đã quan sát giao diện kết quả desktop Việt/Anh và mobile 390 px, không tràn ngang.

Review tổng hợp độc lập mở 11 tệp tải trình duyệt cuối, sửa ô văn bản và ô số rồi roundtrip LibreOffice Calc: giữ mọi giá trị/kiểu/định dạng, kích thước/vùng gộp, xuống dòng, nguồn gốc và trang nguồn. Bằng chứng local ở `/tmp/mediakit-g5c-downloads` và `/tmp/mediakit-g5c-office/final/roundtrip`; báo cáo chuẩn backend `docs/benchmarks/pdf-quality-g5c.md`. Mẫu tổng hợp không bảo đảm OCR mọi tài liệu đều đúng; chưa kiểm chứng Microsoft Excel desktop hoặc dữ liệu người dùng thực. Giữ các cờ mặc định tắt, không tăng giới hạn; G6 chưa triển khai. `next-env.d.ts` đã khôi phục đúng từng byte từ bản có sẵn đầu nhiệm vụ, tiếp tục nằm ngoài commit.

Để chạy lại đối chiếu trình duyệt với PDF/đáp án nguồn do bộ dựng fixture BE cung cấp:

```sh
python3 tests/pdf-xlsx-data-expected.py /tmp/mediakit-g5c-artifacts
CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' TEST_BASE_URL=http://localhost:3102 TEST_G5C_FIXTURES=/tmp/mediakit-g5c-artifacts node --test tests/pdf-xlsx-data-workspace.mjs
```
