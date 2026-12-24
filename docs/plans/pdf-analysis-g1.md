# Bàn giao PDF Analyzer G1

Backend triển khai thư viện Python phân tích PDF trên nhánh `feat/pdf-analysis-g1`. Frontend dùng cùng tên nhánh để bàn giao. G1 chưa thay hợp đồng API hoặc hành vi giao diện, chưa bật analyzer trong chuyển đổi. Tài liệu này là thay đổi duy nhất thuộc G1 ở frontend.

Đã kiểm chứng 26 test G1 và 17 test G0. Bộ tổng hợp dev phát hiện 4/4 trang cần OCR, holdout hồi quy phát hiện 3/3, không đề nghị thừa. Ca dấu chữ ngắn chồng nội dung đã được sửa với mẫu phát triển độc lập và review chống mất chữ đen khi tách kênh màu. Holdout đã được quan sát, kết quả này chưa thay thế tập nghiệm thu độc lập mới hoặc số đo VPS.

Kế hoạch chuẩn và báo cáo nằm trong repo backend tại `docs/plans/mediakit-pdf-office-upgrade.md` và `docs/benchmarks/pdf-quality-g1.md`. G2 chưa triển khai. Giữ các quyết định về xử lý tự động, bảo toàn nội dung, Tesseract và Firecrawl chỉ dùng benchmark. Thay đổi có sẵn ở `next-env.d.ts` không thuộc G1 và không đưa vào commit này.
