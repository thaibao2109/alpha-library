const express = require('express');
const multer = require('multer');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();
const PDFMerger = require('pdf-merger-js'); // Thư viện gộp file

const app = express();
const PORT = 3000;
const UPLOADS_DIR = './uploads';
const DB_FILE = './database.db';

// 1. Cấu hình Database (Thêm cột category)
const db = new sqlite3.Database(DB_FILE);
db.serialize(() => {
    db.run(`
        CREATE TABLE IF NOT EXISTS files (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            originalName TEXT,
            storageName TEXT,
            category TEXT,
            uploadDate TEXT,
            fileSize INTEGER
        )
    `);
});

if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR);

// 2. Cấu hình Multer (Upload)
const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, UPLOADS_DIR),
    filename: (req, file, cb) => {
        // Giữ đuôi file, thêm timestamp để không trùng
        cb(null, Date.now() + '-' + file.originalname);
    }
});
const upload = multer({ storage: storage });

app.use(cors());
app.use(express.json());
// 1. Cho phép server đọc các file tĩnh (css, js, html) trong thư mục hiện tại
app.use(express.static(__dirname)); 

// 2. Khi vào trang chủ, gửi file index.html ra
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});
app.use('/uploads', express.static(path.join(__dirname, 'uploads'))); // Để xem trước file

// --- API ---

// Upload file kèm danh mục
app.post('/upload', upload.single('pdfFile'), (req, res) => {
    if (!req.file) return res.status(400).json({ message: 'Chưa chọn file.' });
    
    const category = req.body.category || 'Uncategorized'; // Lấy danh mục từ form
    const fileInfo = {
        originalName: req.file.originalname,
        storageName: req.file.filename,
        category: category,
        uploadDate: new Date().toISOString(),
        fileSize: req.file.size
    };

    db.run(
        `INSERT INTO files (originalName, storageName, category, uploadDate, fileSize) VALUES (?, ?, ?, ?, ?)`,
        [fileInfo.originalName, fileInfo.storageName, fileInfo.category, fileInfo.uploadDate, fileInfo.fileSize],
        function(err) {
            if (err) return res.status(500).json({ message: err.message });
            res.json({ message: 'Lưu thành công!', file: { id: this.lastID, ...fileInfo } });
        }
    );
});

// Lấy danh sách (có lọc theo danh mục)
app.get('/files', (req, res) => {
    const search = req.query.search || '';
    const category = req.query.category || 'All';
    
    let sql = `SELECT * FROM files WHERE originalName LIKE ?`;
    let params = [`%${search}%`];

    if (category !== 'All') {
        sql += ` AND category = ?`;
        params.push(category);
    }
    
    sql += ` ORDER BY id DESC`;

    db.all(sql, params, (err, rows) => {
        if (err) return res.status(500).json({ message: err.message });
        res.json(rows);
    });
});

// Xóa file
app.delete('/delete/:id', (req, res) => {
    const id = req.params.id;
    db.get(`SELECT storageName FROM files WHERE id = ?`, [id], (err, row) => {
        if (!row) return res.status(404).json({ message: 'Không tìm thấy file' });
        
        const filePath = path.join(__dirname, UPLOADS_DIR, row.storageName);
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath); // Xóa file vật lý
        
        db.run(`DELETE FROM files WHERE id = ?`, [id], (err) => {
            if (err) return res.status(500).json({ message: err.message });
            res.json({ message: 'Đã xóa file' });
        });
    });
});

// TÍNH NĂNG MỚI: GỘP FILE (MERGE)
app.post('/merge', async (req, res) => {
    const fileIds = req.body.ids;
    if (!fileIds || fileIds.length < 2) return res.status(400).json({ message: 'Cần ít nhất 2 file để gộp.' });

    console.log("Đang yêu cầu gộp các ID:", fileIds); // Log để kiểm tra

    const placeholders = fileIds.map(() => '?').join(',');
    const sql = `SELECT storageName FROM files WHERE id IN (${placeholders})`;

    db.all(sql, fileIds, async (err, rows) => {
        if (err) {
            console.error("Lỗi DB:", err);
            return res.status(500).json({ message: err.message });
        }

        if (rows.length < 2) {
             return res.status(400).json({ message: 'Không tìm thấy đủ file trong CSDL để gộp.' });
        }

        try {
            const merger = new PDFMerger();

            for (const row of rows) {
                // SỬ DỤNG path.resolve ĐỂ LẤY ĐƯỜNG DẪN TUYỆT ĐỐI CHÍNH XÁC
                const filePath = path.resolve(__dirname, 'uploads', row.storageName);
                
                // Kiểm tra file có thật sự tồn tại không trước khi add
                if (fs.existsSync(filePath)) {
                    console.log("Đang thêm file:", filePath);
                    await merger.add(filePath);
                } else {
                    console.error("File không tồn tại:", filePath);
                    // Nếu thiếu file thì bỏ qua hoặc báo lỗi tùy bạn, ở đây ta bỏ qua
                }
            }

            const newFileName = `Merged-${Date.now()}.pdf`;
            const newFilePath = path.resolve(__dirname, 'uploads', newFileName);

            console.log("Đang lưu file mới tại:", newFilePath);
            await merger.save(newFilePath);

            const newFile = {
                originalName: 'File_Gop_' + new Date().getTime() + '.pdf',
                storageName: newFileName,
                category: 'Merged',
                uploadDate: new Date().toISOString(),
                fileSize: fs.statSync(newFilePath).size
            };

            db.run(
                `INSERT INTO files (originalName, storageName, category, uploadDate, fileSize) VALUES (?, ?, ?, ?, ?)`,
                [newFile.originalName, newFile.storageName, newFile.category, newFile.uploadDate, newFile.fileSize],
                function(err) {
                    if (err) {
                        console.error("Lỗi lưu DB file gộp:", err);
                        return res.status(500).json({ message: 'Lỗi lưu thông tin file gộp.' });
                    }
                    res.json({ message: 'Gộp thành công!', file: newFile });
                }
            );

        } catch (error) {
            console.error("LỖI KHI GỘP FILE (CRASH):", error); // In lỗi ra terminal để xem
            res.status(500).json({ message: 'Lỗi xử lý file PDF: ' + error.message });
        }
    });
});

app.put('/update/:id', (req, res) => {
    const id = req.params.id;
    const { newName, newCategory } = req.body;

    console.log(`Đang cập nhật ID: ${id} -> Tên: ${newName}, Mục: ${newCategory}`); // In ra để kiểm tra

    if (!newName || !newCategory) {
        return res.status(400).json({ message: 'Thiếu thông tin cập nhật.' });
    }

    // Tự động thêm đuôi .pdf nếu người dùng quên
    let finalName = newName;
    if (!finalName.toLowerCase().endsWith('.pdf')) {
        finalName += '.pdf';
    }

    // Cập nhật vào Cơ sở dữ liệu
    const sql = `UPDATE files SET originalName = ?, category = ? WHERE id = ?`;
    
    db.run(sql, [finalName, newCategory, id], function(err) {
        if (err) {
            console.error("Lỗi SQL:", err.message);
            return res.status(500).json({ message: 'Lỗi CSDL: ' + err.message });
        }
        
        // this.changes là số dòng bị thay đổi (nếu = 0 nghĩa là không tìm thấy ID)
        if (this.changes === 0) {
            return res.status(404).json({ message: 'Không tìm thấy file để sửa.' });
        }

        res.json({ message: 'Cập nhật thành công!' });
    });
});
app.listen(PORT, () => console.log(`Server chạy tại http://localhost:${PORT}`));
// --- TÍNH NĂNG: CẬP NHẬT THÔNG TIN FILE (RENAME / MOVE) ---
app.put('/update/:id', (req, res) => {
    const id = req.params.id;
    const { newName, newCategory } = req.body;

    if (!newName || !newCategory) {
        return res.status(400).json({ message: 'Thiếu thông tin cập nhật.' });
    }

    // Cần đảm bảo tên file có đuôi .pdf
    let finalName = newName;
    if (!finalName.toLowerCase().endsWith('.pdf')) {
        finalName += '.pdf';
    }

    db.run(
        `UPDATE files SET originalName = ?, category = ? WHERE id = ?`,
        [finalName, newCategory, id],
        function(err) {
            if (err) return res.status(500).json({ message: err.message });
            res.json({ message: 'Cập nhật thành công!', file: { id, originalName: finalName, category: newCategory } });
        }
    );
});