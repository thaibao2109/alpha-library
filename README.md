# Smart PDF Storage - ALPHA LIBRARY

Hệ thống quản lý PDF với AI chat box sử dụng Google Gemini API.

## Tính năng

- 📁 Upload và quản lý PDF files
- 🔍 Tìm kiếm PDF theo tên và danh mục
- 📄 Xem trước PDF trên mobile và desktop
- 🔗 Gộp nhiều PDF thành một file
- 🤖 AI Chat box đọc và trả lời câu hỏi về nội dung PDF
- 📊 Theo dõi số lượng request API hàng ngày

## Cài đặt

### Yêu cầu
- Node.js (v14 trở lên)
- npm

### Các bước

1. Clone repository:
```bash
git clone https://github.com/thaibao2109/alpha-library.git
cd alpha-library
```

2. Cài đặt dependencies:
```bash
npm install
```

3. Khởi động server:
```bash
node app.js
```

Hoặc trên macOS, double-click file `Start.command`

4. Mở trình duyệt:
- Trên máy này: http://localhost:3000
- Trên máy khác: http://[IP_CUA_MAY]:3000

## Cấu hình

### API Key Google Gemini

API key hiện tại được cấu hình trong `app.js`. Để thay đổi:

1. Mở file `app.js`
2. Tìm dòng: `const GOOGLE_API_KEY = '...'`
3. Thay thế bằng API key của bạn

Lấy API key tại: https://aistudio.google.com/apikey

## Sử dụng

### Upload PDF
1. Click nút "Upload PDF"
2. Chọn file PDF
3. Chọn danh mục
4. Click "Lưu"

### Chat với AI
1. Click nút chat ở góc phải dưới
2. Nhập câu hỏi về PDF
3. Có thể chọn PDF cụ thể hoặc để "Tất cả PDF"
4. AI sẽ đọc và trả lời dựa trên nội dung PDF

### Tìm kiếm thông minh
AI tự động tìm PDF phù hợp dựa trên từ khóa trong câu hỏi:
- Ví dụ: "lục giác bulong iso 4017 M24" → Tự động tìm PDF có tên chứa "4017"

## Cấu trúc thư mục

```
Smart-PDF-Storage/
├── app.js              # Backend server
├── index.html          # Frontend UI
├── script.js           # Client-side logic
├── package.json        # Dependencies
├── database.db         # SQLite database (tự động tạo)
├── uploads/            # Thư mục chứa PDF files
├── start.sh            # Script khởi động (Linux/Mac)
├── Start.command       # Shortcut macOS (double-click)
└── KhoiDong.bat        # Script khởi động (Windows)
```

## API Endpoints

- `GET /files` - Lấy danh sách PDF
- `POST /upload` - Upload PDF
- `POST /merge` - Gộp PDF
- `DELETE /delete/:id` - Xóa PDF
- `PUT /update/:id` - Cập nhật PDF
- `POST /api/chat` - Chat với AI
- `GET /api/request-count` - Lấy số request hôm nay

## License

ISC
