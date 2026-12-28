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

## Cập nhật G6 · 26/12/2026

FE đồng bộ riêng contract PPTX `smart-v1` và các số đếm `editableSlides`, `fallbackPages`, `fallbackRegions`, `editableTables`, `editableShapes`. Capability `pptxSmart` yêu cầu cả `EDITABLE_PPTX_ENABLED` và `PPTX_SMART_ENABLED`; chỉ quảng bá tái dựng thông minh khi đủ hai cờ. Giữ chế độ ảnh mặc định, chế độ chỉnh sửa hiện có và ba khổ slide 16:9, 4:3, 3:4. Không thêm chế độ, lựa chọn hoặc bước duyệt bắt buộc. Summary Việt/Anh cho biết đối tượng sửa được và nội dung giữ bằng ảnh; mô tả không hứa OCR hoặc chỉnh sửa mọi vùng. Sửa mô tả tiếng Anh của công cụ để đúng cả hai chế độ và bổ sung hai nhãn khổ ngang tiếng Anh.

Typecheck và production build đạt. Chrome thật với FE production `localhost:3103`, API `3203`, Redis và hai worker tách biệt đã kiểm tra **21 trường hợp**: ba nguồn có đáp án được viết từ dữ liệu dựng PDF (đối tượng/văn bản hai cột/hình đơn giản, bảng gộp nhiều dòng, tài liệu hỗn hợp năm trang) × ba khổ slide × hai chế độ, cộng ba trường hợp tiếng Anh. Test đối chiếu toàn bộ chữ và thứ tự, giá trị mọi ô bảng, vùng gộp, số ảnh/hình, màu chữ nguồn, giới hạn tọa độ đối tượng, kích thước slide và metadata kết quả. Chế độ ảnh mỗi trang đúng một ảnh, không có textbox/bảng/hình chỉnh sửa hoặc metadata smart. Mẫu hỗn hợp smart có năm slide: hai slide có đối tượng sửa được, ba trang giữ bằng ảnh, một vùng giữ bằng ảnh; không lặp chữ scan lên ảnh nguồn. Các đáp án được tạo từ `expected.json` của bộ dựng nguồn, không đọc kết quả converter để tạo kỳ vọng.

Bốn tổ hợp cờ editable/smart được kiểm tra qua giao diện, capability và tám request thật: sáu request được nhận có marker Redis được đối chiếu, hai request editable khi tắt công cụ trả 404. Chế độ ảnh vẫn nhận job ở cả bốn cấu hình và không lưu marker smart; chỉ editable khi cả hai cờ bật lưu `smart-v1`. Kiểm tra bổ sung trên worker cuối: job smart hoàn thành vẫn tải byte-identical sau khi tắt cờ smart; job native mới đi đường editable cũ và thành công không có metadata smart; scan theo đường cũ bị từ chối và không tải được tệp dở. Cờ chỉ ảnh hưởng job mới. Source đang chạy được đối chiếu với checkout, `smart.py` SHA-256 cuối `fb575a575cdb98329e0f2b1932e33f974f8f2ec7466a16d0ced21a3de30470a1`.

Đã quan sát giao diện kết quả desktop Việt/Anh và viewport 768/390 px, không tràn ngang, thao tác tải và làm lại vẫn dùng workspace hiện có. Mẫu tổng hợp không thay thế nghiệm thu tài liệu người dùng thực hoặc thử tải VPS; chưa kiểm chứng Microsoft PowerPoint desktop. Bằng chứng cuối tại `/tmp/mediakit-g6-downloads`; các lần trước sửa vị trí/paint được giữ riêng, không dùng làm bằng chứng cuối. Báo cáo chuẩn và kiểm chứng Office/Impress độc lập của bước tổng hợp ở backend `docs/benchmarks/pdf-quality-g6.md`. `next-env.d.ts` đã khôi phục đúng từng byte từ bản có sẵn đầu nhiệm vụ, tiếp tục nằm ngoài commit. Cờ mới mặc định tắt; chưa tăng giới hạn hoặc triển khai G7.

Review tổng hợp độc lập đã mở–sửa–lưu 21 tệp tải cuối qua LibreOffice Impress 7.4.7: tiêu đề ở 11 tệp, ô bảng ở 3 tệp và màu/độ dày vector ở 4 tệp vẫn sửa được sau mở lại. Chữ, giá trị ô/vùng gộp, số ảnh, số slide và khổ slide được giữ. Render đủ 53 trang PDF; 52 anchor vị trí đạt sai lệch ngang tối đa 0,113 pt và dọc 0,689 pt. Bằng chứng `/tmp/mediakit-g6-office/final/{rendered,roundtrip,render-metrics.json}`. Đây là kiểm chứng LibreOffice, chưa phải Microsoft PowerPoint desktop.

Để dựng lại đáp án trình duyệt từ fixture nguồn và chạy kiểm tra:

```sh
python3 tests/pdf-pptx-smart-expected.py /tmp/mediakit-g6-artifacts
CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' TEST_BASE_URL=http://localhost:3103 TEST_G6_FIXTURES=/tmp/mediakit-g6-artifacts node --test tests/pdf-pptx-smart-workspace.mjs
```

## Cập nhật G7 · 27/12/2026

FE lấy `pdfResources` phiên bản `resource-v1` từ capabilities, áp dụng riêng giới hạn byte/trang/ô cho OCR, Word, Excel native/scan và hai chế độ PowerPoint. Trần FE chỉ nhận giá trị nguyên dương không vượt giới hạn cũ; backend cũ, capability thiếu/sai hoặc phiên bản chưa biết đều giữ fallback cũ. Kiểm tra kích thước tệp, hướng dẫn và lỗi Việt/Anh theo cấu hình hiện tại; không thêm điều khiển tài nguyên hoặc bước duyệt. Backend vẫn quyết định giới hạn thật. Thông báo vượt ngân sách yêu cầu chia nhỏ hoặc chọn ít trang hơn được dịch Việt/Anh. Lỗi byte chấp nhận cả giới hạn MB thập phân khi backend công bố trần byte nhỏ hơn. Hai test capability/fallback/copy, typecheck và production build đạt. `next-env.d.ts` khôi phục đúng từng byte từ bản đầu nhiệm vụ, giữ ngoài commit.

Chrome production tại `localhost:3104`, API `3204` kiểm tra 12 lượt thành công (sáu luồng × Việt/Anh) với trần công bố 1 MB, 2 trang, scan 24 ô. Mỗi luồng chặn tệp trên trần ở FE, nhận tệp hợp lệ, xử lý và tải kết quả. Hai ca PDF nhiều trang bị worker từ chối với thông báo ngân sách đúng ngôn ngữ, không có nút tải và result trả 409. Giao diện 390 px không tràn ngang. Tắt cờ tài nguyên thật trên API và kiểm tra lại 12 trang/giao diện (sáu luồng × Việt/Anh) xác nhận capability vắng vẫn hiển thị các trần cũ, sau đó khôi phục API QA về resource-v1 mặc định không override. Sáu ca HTTP gần/đúng/vượt byte ở cả Content-Length biết trước và chunked đều đạt; ngắt upload và chữ ký tệp sai không để source/stage/quota bị giữ, không phát hành kết quả. Bằng chứng `/tmp/mediakit-g7/{browser/report.json,byte-boundaries.json,abort.json}`.

Thử tải local có 16 submission đồng thời, hai job mỗi hàng đợi OCR/Word/Excel native/Excel scan/PPTX ảnh/PPTX chỉnh sửa/video FFmpeg/Office LibreOffice, mỗi phiên riêng. Một nửa request không có Content-Length. Sáu PDF giữ nội dung nhiều trang nhưng thêm stream PDF hợp lệ để đạt đúng trần byte hiện hành: OCR 20 MB, năm luồng PDF khác 30 MB; tổng 170 MB, không tăng trần. Cả 16 thành công; cao nhất tám job active, concurrency từng worker vẫn 1. XLSX native/scan giữ đủ sáu trang nối, năm phần nối, năm tiêu đề lặp đã bỏ, 18 ô có kiểu và hàng cuối đúng. Video đầu ra đủ 12 giây; Office xuất đủ 12 trang. Marker G2–G6 giữ độc lập với policy tài nguyên mới; video/Office không bị gắn policy PDF.

N=16: tổng thời gian p50 3.353 ms, p95 29.612 ms; queue p50 4 ms/p95 14.889 ms, chạy p50 1.583 ms/p95 16.356 ms. API/PDF/Office dùng cgroup 2 CPU/768 MiB; media 2 CPU/1.024 MiB, Redis 128 MiB. Docker local 10 CPU/8.319.430.656 byte RAM, không phải xác nhận năng lực VPS. Thu 88 mẫu cgroup, chu kỳ mục tiêu 250 ms nhưng thực tế 342–529 ms (trung vị 364 ms), có kernel peak và memory.events để ghi cả đỉnh giữa mẫu. Không có OOM/oom_kill. Đỉnh tổng memory.current lấy cùng mẫu 2.276.769.792 byte; tổng các đỉnh riêng lẻ 2.900.074.496 byte là phép đo khác. API đỉnh mẫu 285.200.384 byte, kernel peak 349.130.752 byte, anon peak 170.856.448 byte và file peak 93.302.784 byte; không gọi memory.current là RSS. API baseline 99.659.776 byte, sau idle 3 giây 177.455.104 byte; chưa phải số đo chứng minh RAM trở về baseline hoặc giảm bao nhiêu so với đường Buffer cũ. Artifacts `/tmp/mediakit-g7/{load.json,images.json,results}` chứa mẫu, p50/p95, CPU, policy, output và cgroup từng container.

Các kiểm chứng timeout, kill nhóm tiến trình, RAM thấp, pixel, hủy OCR, stop worker và TTL do bước tổng hợp độc lập ghi trong báo cáo backend `docs/benchmarks/pdf-quality-g7.md`. Root đã đạt năm ca guard Linux và 15 tình huống API riêng, gồm snapshot qua đổi cờ, budget/ảnh 20 MP/UserUnit, worker 256 MiB không OOM, hủy OCR, stop và dọn vật lý sau TTL; không phát hành kết quả dở. Vòng hồi quy Python cuối root đạt 114/115: một ca OCR không ổn định cũng xuất hiện trên toàn bộ cây HEAD cũ, chưa rõ nguyên nhân gốc. Giữ nguyên đáp án/ngưỡng, ghi là điểm G8/trước phát hành phải đóng; không gọi toàn bộ hồi quy là xanh. Giữ cờ mới mặc định tắt, không công bố tăng trần 50 MB/50–100 trang hoặc năng lực production khi chưa đo trên cấu hình tương đương VPS.

Lệnh tái lập với stack QA đã cấu hình đúng origin lúc build:

```sh
BACKEND_API_ORIGIN=http://127.0.0.1:3204 npm run build
node --test tests/pdf-resource-limits.mjs
node tests/pdf-resource-load.mjs load
node tests/pdf-resource-load.mjs bytes
node tests/pdf-resource-load.mjs abort
CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' TEST_BASE_URL=http://localhost:3104 TEST_RESOURCE_FIXTURES=/tmp/mediakit-g7/fixtures node --test tests/pdf-resource-workspace.mjs
```

## Cập nhật G8 · 27/12/2026

FE không đổi luồng sản phẩm. Bổ sung kiểm chứng trình duyệt và API tích hợp, helper dựng fixture từ đáp án nguồn, stack QA riêng và diễn tập tắt cờ. Các cờ production vẫn mặc định tắt; không tăng giới hạn, không push/deploy. `next-env.d.ts` được lưu trước build và khôi phục đúng từng byte sau QA, nằm ngoài commit.

Trên FE production `localhost:3106`, API `3206`, Redis và worker cuối, **58 ca Chrome** đạt: 10 OCR (tám PDF Việt/Anh gồm scan, mixed-page, mixed-region và font lỗi; hai PNG với `vie`/`vie+eng`), ba Word, 11 Excel `data-v1`, 21 PowerPoint ở hai chế độ/ba tỷ lệ, tám Excel `structured-v1` và năm Excel `smart-v1`. Ca OCR so TXT tải thật với đáp án nguồn NFC/whitespace và giữ nguyên ngưỡng CER 0,02/0,05; cả mười mẫu cuối có CER 0. Mixed-region có mã và tiêu đề đúng một lần. Ca từng không ổn định `mixed_pages` đã chạy qua worker OCR cuối. Các suite Office đối chiếu từng ô/kiểu/định dạng, vùng gộp, thứ tự, nguồn gốc, số ảnh/hình và khổ slide, không chỉ kiểm tra chữ ký tệp. Không tính lần test bị hủy do selector QA sai là pass; không thay đổi đáp án hoặc nới ngưỡng.

Diễn tập rollback thật tạo sáu job khi cờ chất lượng/tài nguyên bật rồi pause queue, tắt các cờ trên API và resume: toàn bộ job dùng đúng marker chất lượng và snapshot đã lưu, hoàn thành và tải lại nguyên byte. PPTX ảnh không có marker smart. Sau đó sáu ca API legacy xác nhận Word/bảng có viền/PPTX native/ảnh vẫn thành công, bảng không viền và scan editable vẫn từ chối như phiên bản cũ; không trả metadata mới hoặc tệp dở. Các tool scan/editable được giữ bật trong diễn tập này để truy cập job cũ; không khẳng định tải còn mở khi chính công cụ bị tắt.

`tests/pdf-release-matrix.mjs` còn kiểm tra hai job active trên hai queue, job thứ ba trả 429; phiên khác trả 404 cho status/result; PPTX sai mode trả 404; tải lại cùng job có SHA-256 trùng. Trạng thái quota giờ được điền **12 phần tử synthetic trong Redis QA**, request tiếp theo trả 429; đây là kiểm tra admission theo bộ đếm, không phải chạy 12 job. Saved expiry của mẫu hoàn thành được đặt quá khứ để status expired/result 410; kiểm chứng TTL vật lý và hủy/timeout/RAM nằm trong harness fault riêng của root, không suy ra từ ca này.

Tương thích được kiểm tra có giới hạn: FE checkout **`74bc68b`** trước G7 dùng API/worker mới, ba ca Word Chrome Việt/Anh đạt; FE hiện tại dùng API image **G7** với worker Word không đổi, cùng ba ca Word đạt. Tổng sáu ca tương thích này tách riêng 58 ca chính. Không tuyên bố đã kiểm mọi phiên bản FE/BE hoặc mọi tổ hợp công cụ. Contract PDF không sửa, khác biệt media có sẵn tiếp tục giữ ngoài phạm vi.

Bộ co-load chạy lại trên worker OCR cuối: 16 submission đồng thời, hai mỗi queue của sáu PDF + FFmpeg + LibreOffice, cao nhất tám active và không OOM/oom_kill. Sáu input PDF lớn đạt trần byte hiện hành, tổng 170 MB. p50/p95 tổng 3.052/29.788 ms; queue 1/14.968 ms; chạy 1.469/16.124 ms. Max tổng memory.current cùng mẫu 2.451.005.440 byte (~2,28 GiB), tổng đỉnh riêng 3.020.546.048 byte là phép đo khác; API kernel peak 443.494.400 byte. Có 91 mẫu, khoảng thực tế 79–540 ms, trung vị 358 ms; kernel peak ghi thêm đỉnh giữa mẫu. Stack Docker local 10 CPU/8.319.430.656 byte, per-container như G7; không phải SLA/VPS hoặc chứng minh không rò bộ nhớ. Harness giữ kiểm giá trị/XLSX sáu trang, nguồn và kiểu dữ liệu; video 12 giây, Office 12 trang. Không dùng job sleep thay engine thật.

Bằng chứng `/tmp/mediakit-g8/{load.json,results,downloads,ocr-hashes.json}`; OCR `/downloads/ocr/report.json` có mười kết quả CER. Root độc lập ghi kết quả toàn bộ Python/Node, lỗi OCR và nguyên nhân, kiểm chứng Office mở–sửa–lưu và fault API vào BE `docs/benchmarks/pdf-quality-g8.md`. Thiếu tài liệu người dùng thực được phép dùng, Microsoft Office desktop và VPS tương đương vẫn là giới hạn phát hành; không tự bật cờ hoặc tuyên bố sẵn sàng production.

Các helper QA không gửi tài liệu trước khi bấm chuyển đổi, không thêm endpoint điều khiển policy. `tests/pdf-release-stack.py` chỉ dựng container prefix `mediakit-g8-*`, dùng network/dữ liệu riêng. `tests/pdf-release-fixtures.py` dựng corpus/XLSX/PPTX và đáp án từ dữ liệu nguồn trong benchmark image; không đọc converter output để tạo kỳ vọng. Ví dụ chạy sau khi dựng stack và fixture:

```sh
BACKEND_API_ORIGIN=http://127.0.0.1:3206 npm run build
CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' TEST_BASE_URL=http://localhost:3106 TEST_RELEASE_FIXTURES=/tmp/mediakit-g8/fixtures/xlsx/g0 node --test tests/ocr-release-workspace.mjs
node tests/pdf-release-matrix.mjs security
node tests/pdf-release-matrix.mjs retain-create
# Tắt cờ quality/resource trên API QA, giữ tool scan/editable để truy cập job cũ.
node tests/pdf-release-matrix.mjs retain-check
node tests/pdf-release-matrix.mjs legacy
TEST_RESOURCE_PREFIX=mediakit-g8 TEST_RESOURCE_API=http://127.0.0.1:3206 TEST_RESOURCE_DIR=/tmp/mediakit-g8 node tests/pdf-resource-load.mjs load
```
