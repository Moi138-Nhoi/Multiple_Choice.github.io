# SmartQuiz — Luyện Thi Trắc Nghiệm Thông Minh

Trang web luyện thi trắc nghiệm thông minh chạy trực tiếp trên trình duyệt (React + TypeScript + Vite + Tailwind CSS), hỗ trợ tiếng Việt đầy đủ và lưu trữ ngoại tuyến bằng IndexedDB.

**Truy cập trực tuyến (GitHub Pages):**
https://moi138-nhoi.github.io/Multiple_Choice.github.io/

## Tính năng chính
- **Tải lên đa định dạng (ưu tiên `.docx`):** Hỗ trợ Word (`.docx`), PDF (`.pdf`), Ảnh OCR (`.png`, `.jpg` với Tesseract.js offline hoặc Gemini Interactions API), Text & JSON.
- **Smart Parser lọc đáp án 4 kiểu:** Dòng `ANSWER:` / `Đáp án:`, chữ in đậm / tô màu / highlight / gạch chân, bảng đáp án cuối đề, tự động dọn bìa/mục lục/header/footer lặp lại, ghép liền mạch qua trang và tự tách chương.
- **Xem trước & Sửa nhanh:** Cảnh báo câu thiếu đáp án, sửa trực tiếp nội dung và chọn đáp án đúng trước khi lưu.
- **Tạo đề & Trộn đáp án thông minh:** Random số lượng câu tùy chọn, lọc theo chương / câu chưa làm / câu từng sai, đảo đáp án A/B/C/D kèm ghim cố định đáp án tổng hợp (*"Cả ba phương án kia đều đúng"*, *"Tất cả các phương án trên"*...) ở cuối.
- **Chế độ Luyện tập & Thi thử:** Phản hồi tức thì (đỏ `✕` + xanh lá `✓`), tự chuyển câu khi chọn đúng, đồng hồ đếm ngược, bảng điều hướng câu hỏi, gắn cờ và phím tắt (`A-D` / `1-4`, `←`/`→`, `Enter`, `F`).
- **Lưu trữ Offline (IndexedDB) & Lịch sử:** Xem lại chi tiết, làm lại đúng bộ câu hỏi đã random, ôn tập riêng các câu đã làm sai.

## Chạy cục bộ
```bash
npm install
npm run dev
```
