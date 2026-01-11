const express = require('express');
const multer = require('multer');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();
const PDFMerger = require('pdf-merger-js'); // Thư viện gộp file
const os = require('os'); // Thêm thư viện hệ thống để lấy IP
const pdfParse = require('pdf-parse'); // Thư viện trích xuất text từ PDF
const { GoogleGenerativeAI } = require('@google/generative-ai'); // Google Gemini AI

const app = express();
const PORT = 3000;
const UPLOADS_DIR = './uploads';

// --- THÊM ĐOẠN NÀY ĐỂ TỰ ĐỘNG TẠO THƯ MỤC NẾU THIẾU ---
if (!fs.existsSync(UPLOADS_DIR)){
    console.log("Thư mục uploads chưa có, đang tạo mới...");
    fs.mkdirSync(UPLOADS_DIR);
}
const DB_FILE = './database.db';

// 1. Cấu hình Database (Thêm cột category)
// --- TỐI ƯU: WRAPPER ĐỂ DÙNG ASYNC/AWAIT VỚI SQLITE ---
const db = new sqlite3.Database(DB_FILE);

const dbRun = (sql, params = []) => new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
        if (err) reject(err);
        else resolve(this);
    });
});

const dbAll = (sql, params = []) => new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
    });
});

const dbGet = (sql, params = []) => new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
        if (err) reject(err);
        else resolve(row);
    });
});

// Khởi tạo Google Gemini AI
const GOOGLE_API_KEY = 'AIzaSyBXH9Zr-RGUB5871okG633jbwwBanQ2rZo';
const genAI = new GoogleGenerativeAI(GOOGLE_API_KEY);

// Danh sách model đang sử dụng và quota limit của từng model (theo Google Gemini Free tier 2024)
// Nguồn: https://ai.google.dev/gemini-api/docs/quota
// Lưu ý: Quota có thể thay đổi, cần kiểm tra lại trên Google AI Studio
const MODEL_QUOTAS = {
    'gemini-2.5-flash': 250,        // 250 requests/day (giảm từ 500)
    'gemini-2.5-flash-lite': 250,   // Ước tính (thường tương tự flash)
    'gemini-2.5-pro': 100,          // 100 requests/day (giảm từ 200)
    'gemini-2.0-flash-lite': 250,   // Ước tính
    'gemini-1.5-flash': 250,        // Ước tính
    'gemini-1.5-flash-lite': 250,   // Ước tính
    'gemini-1.5-pro': 100,          // Ước tính (tương tự pro)
    'gemini-pro': 250               // Ước tính (model cũ)
};

// Danh sách model đang sử dụng trong code
const MODELS_IN_USE = [
    'gemini-2.5-flash',
    'gemini-2.5-flash-lite',
    'gemini-2.0-flash-lite',
    'gemini-1.5-flash',
    'gemini-1.5-flash-lite',
    'gemini-1.5-pro',
    'gemini-pro'
];

// Tính limit thực tế dựa trên tổng quota của tất cả model đang sử dụng
// Trong free tier, mỗi model có quota riêng, nhưng Google có thể giới hạn tổng
// Tính tổng quota của tất cả model để hiển thị limit thực tế
const calculateDailyLimit = () => {
    // Tính tổng quota của tất cả model đang sử dụng
    let totalQuota = 0;
    const modelDetails = [];
    
    MODELS_IN_USE.forEach(modelName => {
        const quota = MODEL_QUOTAS[modelName] || 250; // Default 250 nếu không tìm thấy
        totalQuota += quota;
        modelDetails.push(`${modelName}: ${quota}/day`);
    });
    
    console.log(`📊 Model quotas: ${modelDetails.join(', ')}`);
    console.log(`📊 Tổng quota của ${MODELS_IN_USE.length} model: ${totalQuota} requests/ngày`);
    
    // Trả về tổng quota của tất cả model (limit thực tế từ tổng các model)
    // Lưu ý: Google có thể có giới hạn tổng chung, nhưng hiển thị tổng quota model để người dùng biết
    return totalQuota;
};

const DAILY_REQUEST_LIMIT = calculateDailyLimit();

db.serialize(() => {
    db.run(`CREATE TABLE IF NOT EXISTS files (id INTEGER PRIMARY KEY AUTOINCREMENT, originalName TEXT, storageName TEXT, category TEXT, uploadDate TEXT, fileSize INTEGER, textContent TEXT)`);
    // --- TỐI ƯU: THÊM INDEX ĐỂ TÌM KIẾM NHANH HƠN ---
    db.run(`CREATE INDEX IF NOT EXISTS idx_category ON files(category)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_name ON files(originalName)`);
    
    // Tạo bảng để lưu request count theo ngày
    db.run(`CREATE TABLE IF NOT EXISTS api_requests (date TEXT PRIMARY KEY, count INTEGER DEFAULT 0, lastUpdated TEXT)`);
    
    // Kiểm tra và thêm cột textContent nếu chưa có (cho database cũ)
    db.get(`PRAGMA table_info(files)`, [], (err, rows) => {
        if (!err) {
            db.all(`PRAGMA table_info(files)`, [], (err, columns) => {
                if (!err) {
                    const hasTextContent = columns.some(col => col.name === 'textContent');
                    if (!hasTextContent) {
                        db.run(`ALTER TABLE files ADD COLUMN textContent TEXT`, (err) => {
                            if (err) {
                                console.log('Cột textContent đã tồn tại hoặc có lỗi:', err.message);
                            } else {
                                console.log('Đã thêm cột textContent vào database');
                            }
                        });
                    }
                }
            });
        }
    });
});

// Helper function để lấy và tăng request count
const getTodayDate = () => {
    const today = new Date();
    return today.toISOString().split('T')[0]; // Format: YYYY-MM-DD
};

const incrementRequestCount = async () => {
    const today = getTodayDate();
    try {
        const existing = await dbGet(`SELECT count FROM api_requests WHERE date = ?`, [today]);
        if (existing) {
            await dbRun(`UPDATE api_requests SET count = count + 1, lastUpdated = ? WHERE date = ?`, 
                [new Date().toISOString(), today]);
            return existing.count + 1;
        } else {
            await dbRun(`INSERT INTO api_requests (date, count, lastUpdated) VALUES (?, 1, ?)`, 
                [today, new Date().toISOString()]);
            return 1;
        }
    } catch (err) {
        console.error('Lỗi cập nhật request count:', err.message);
        return null;
    }
};

const getRequestCount = async () => {
    const today = getTodayDate();
    try {
        const row = await dbGet(`SELECT count FROM api_requests WHERE date = ?`, [today]);
        return row ? row.count : 0;
    } catch (err) {
        console.error('Lỗi lấy request count:', err.message);
        return 0;
    }
};

const getRemainingRequests = async () => {
    const count = await getRequestCount();
    const limit = calculateDailyLimit(); // Tính lại limit mỗi lần
    const remaining = Math.max(0, limit - count);
    
    // Tính tổng quota của tất cả model
    let totalModelQuota = 0;
    MODELS_IN_USE.forEach(modelName => {
        totalModelQuota += MODEL_QUOTAS[modelName] || 250;
    });
    
    return {
        used: count,
        limit: limit,
        remaining: remaining,
        modelsCount: MODELS_IN_USE.length,
        totalModelQuota: totalModelQuota,
        note: `Tổng ${MODELS_IN_USE.length} model (limit: ${limit} requests/ngày)`
    };
};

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

// --- API Routes (phải đặt trước static middleware) ---

// Upload file kèm danh mục
app.post('/merge', async (req, res) => {
    const fileIds = req.body.ids; // Ví dụ nhận được: [5, 10, 2] (Thứ tự người dùng chọn)
    
    if (!fileIds || fileIds.length < 2) return res.status(400).json({ message: 'Cần ít nhất 2 file để gộp.' });

    console.log("Thứ tự gộp yêu cầu:", fileIds); 

    const placeholders = fileIds.map(() => '?').join(',');
    
    try {
        const rows = await dbAll(`SELECT * FROM files WHERE id IN (${placeholders})`, fileIds);
        if (rows.length < 2) {
             return res.status(400).json({ message: 'Không tìm thấy đủ file trong CSDL để gộp.' });
        }
        
        const merger = new PDFMerger();

            // --- ĐOẠN CODE MỚI QUAN TRỌNG: SẮP XẾP LẠI ---
            // Database trả về lộn xộn, ta phải xếp lại theo đúng thứ tự của fileIds
            const orderedRows = fileIds.map(id => {
                // Tìm dòng dữ liệu có id khớp với id trong danh sách chọn
                // Dùng parseInt để đảm bảo so sánh đúng giữa chuỗi và số
                return rows.find(row => row.id === parseInt(id));
            }).filter(item => item !== undefined); // Loại bỏ các file null (nếu có lỗi)
            // ----------------------------------------------

            for (const row of orderedRows) {
                const filePath = path.resolve(__dirname, 'uploads', row.storageName);
                
                if (fs.existsSync(filePath)) {
                    console.log("Đang thêm file (theo thứ tự):", row.originalName);
                    await merger.add(filePath);
                } else {
                    console.error("File không tồn tại:", filePath);
                }
            }

            const newFileName = `Merged-${Date.now()}.pdf`;
            const newFilePath = path.resolve(__dirname, 'uploads', newFileName);

            await merger.save(newFilePath);

            const newFile = {
                originalName: 'File_Gop_' + new Date().getTime() + '.pdf',
                storageName: newFileName,
                category: 'Merged',
                uploadDate: new Date().toISOString(),
                fileSize: fs.statSync(newFilePath).size
            };

            await dbRun(`INSERT INTO files (originalName, storageName, category, uploadDate, fileSize, textContent) VALUES (?, ?, ?, ?, ?, ?)`, 
                [newFile.originalName, newFile.storageName, newFile.category, newFile.uploadDate, newFile.fileSize, '']);
            
            res.json({ message: 'Gộp thành công!', file: newFile });
    } catch (error) {
        console.error("LỖI GỘP:", error);
        res.status(500).json({ message: 'Lỗi xử lý: ' + error.message });
    }
});

// Lấy danh sách (có lọc theo danh mục)
app.get('/files', async (req, res) => {
    const search = req.query.search || '';
    const category = req.query.category || 'All';
    
    let sql = `SELECT * FROM files`;
    let params = [];

    if (category !== 'All') {
        sql += ` WHERE category = ?`;
        params.push(category);
    }
    
    sql += ` ORDER BY id DESC`;

    try {
        let rows = await dbAll(sql, params);
        
        if (search) {
            const normalize = (str) => {
                return (str || '')
                    .toLowerCase()
                    .normalize('NFD')
                    .replace(/[\u0300-\u036f]/g, '') // Xóa dấu thanh (sắc, huyền, hỏi...)
                    .replace(/đ/g, 'd')              // Chuyển đ -> d
                    .replace(/[^a-z0-9]/g, '');      // Xóa HẾT các ký tự đặc biệt (khoảng trắng, -, ., _, ...), chỉ giữ lại chữ và số
            };
            const searchNormalized = normalize(search);
            rows = rows.filter(row => normalize(row.originalName).includes(searchNormalized));
        }
        
        res.json(rows);
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// Xóa file
app.delete('/delete/:id', async (req, res) => {
    const id = req.params.id;
    try {
        const row = await dbGet(`SELECT storageName FROM files WHERE id = ?`, [id]);
        if (!row) return res.status(404).json({ message: 'Không tìm thấy file' });
        
        const filePath = path.join(__dirname, UPLOADS_DIR, row.storageName);
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath); // Xóa file vật lý
        
        await dbRun(`DELETE FROM files WHERE id = ?`, [id]);
        res.json({ message: 'Đã xóa file' });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});
app.post('/upload', upload.single('pdfFile'), async (req, res) => {
    // 1. Kiểm tra xem file có đến nơi không
    if (!req.file) {
        return res.status(400).json({ message: 'Lỗi: Chưa chọn file hoặc sai tên trường dữ liệu.' });
    }

    const category = req.body.category || 'Uncategorized';
    
    const fileInfo = {
        originalName: req.file.originalname,
        storageName: req.file.filename,
        category: category,
        uploadDate: new Date().toISOString(),
        fileSize: req.file.size,
        textContent: '' // Sẽ được điền sau khi trích xuất
    };

    // 2. Trích xuất text từ PDF
    try {
        const filePath = path.join(__dirname, UPLOADS_DIR, req.file.filename);
        if (!fs.existsSync(filePath)) {
            console.error(`File không tồn tại: ${filePath}`);
            fileInfo.textContent = '';
        } else {
            const dataBuffer = fs.readFileSync(filePath);
            const pdfData = await pdfParse(dataBuffer);
            fileInfo.textContent = (pdfData.text || '').trim();
            console.log(`Đã trích xuất ${fileInfo.textContent.length} ký tự từ PDF: ${fileInfo.originalName}`);
            if (fileInfo.textContent.length === 0) {
                console.warn(`⚠️ PDF "${fileInfo.originalName}" không có text content (có thể là PDF scan hình ảnh)`);
            }
        }
    } catch (pdfErr) {
        console.error("Lỗi trích xuất PDF:", pdfErr.message);
        console.error("Stack:", pdfErr.stack);
        fileInfo.textContent = ''; // Tiếp tục lưu file dù không trích xuất được text
    }

    // 3. Lưu vào Database (bao gồm textContent)
    const sql = `INSERT INTO files (originalName, storageName, category, uploadDate, fileSize, textContent) VALUES (?, ?, ?, ?, ?, ?)`;

    try {
        const result = await dbRun(sql, [fileInfo.originalName, fileInfo.storageName, fileInfo.category, fileInfo.uploadDate, fileInfo.fileSize, fileInfo.textContent]);
        res.json({ message: 'Tải file thành công!', file: { id: result.lastID, ...fileInfo } });
    } catch (err) {
        console.error("Lỗi SQL Upload:", err.message);
        return res.status(500).json({ message: 'Lỗi khi lưu vào CSDL.' });
    }
});

app.put('/update/:id', async (req, res) => {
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
    
    try {
        const result = await dbRun(sql, [finalName, newCategory, id]);
        if (result.changes === 0) {
            return res.status(404).json({ message: 'Không tìm thấy file để sửa.' });
        }
        res.json({ message: 'Cập nhật thành công!' });
    } catch (err) {
        console.error("Lỗi SQL:", err.message);
        return res.status(500).json({ message: 'Lỗi CSDL: ' + err.message });
    }
});

// API endpoint để lấy request count và remaining
app.get('/api/request-count', async (req, res) => {
    try {
        const stats = await getRemainingRequests();
        res.json(stats);
    } catch (err) {
        res.json({ used: 0, limit: DAILY_REQUEST_LIMIT, remaining: DAILY_REQUEST_LIMIT });
    }
});

// Chat API endpoint với Google Gemini (phải đặt trước static middleware)
app.post('/api/chat', async (req, res) => {
    console.log('Chat API được gọi:', req.body);
    const { message, fileId } = req.body;
    
    if (!message) {
        return res.status(400).json({ message: 'Thiếu tin nhắn' });
    }

    try {
        // Helper function để kiểm tra xem câu hỏi có phải là câu chào hỏi không
        const isGreeting = (msg) => {
            const greetingKeywords = ['xin chào', 'hello', 'hi', 'hey'];
            const msgLower = msg.toLowerCase().trim();
            // Chỉ nhận diện là chào hỏi nếu:
            // 1. Chứa từ khóa chào hỏi VÀ
            // 2. Độ dài ngắn (< 30 ký tự) VÀ
            // 3. Không chứa từ khóa câu hỏi (có, bao nhiêu, gì, như thế nào, v.v.)
            const questionKeywords = ['có', 'bao nhiêu', 'gì', 'như thế nào', 'là gì', 'ở đâu', 'khi nào', 'tại sao', 'pdf', 'file', 'tài liệu'];
            const hasQuestionKeyword = questionKeywords.some(keyword => msgLower.includes(keyword));
            const hasGreetingKeyword = greetingKeywords.some(keyword => msgLower.includes(keyword));
            
            return hasGreetingKeyword && msgLower.length < 30 && !hasQuestionKeyword;
        };

        // Helper function để trích xuất text từ PDF nếu chưa có
        const extractTextFromPDF = async (fileId, storageName) => {
            try {
                const filePath = path.join(__dirname, UPLOADS_DIR, storageName);
                if (!fs.existsSync(filePath)) {
                    console.error(`File không tồn tại: ${filePath}`);
                    return null;
                }
                const dataBuffer = fs.readFileSync(filePath);
                const pdfData = await pdfParse(dataBuffer);
                const textContent = (pdfData.text || '').trim();
                
                // Cập nhật textContent vào database (kể cả khi rỗng để đánh dấu đã thử)
                await dbRun(`UPDATE files SET textContent = ? WHERE id = ?`, [textContent, fileId]);
                
                if (textContent.length > 0) {
                    console.log(`✅ Đã trích xuất ${textContent.length} ký tự từ PDF: ${storageName}`);
                } else {
                    console.warn(`⚠️ PDF "${storageName}" không có text content (có thể là PDF scan hình ảnh)`);
                }
                
                return textContent;
            } catch (err) {
                console.error(`❌ Lỗi trích xuất PDF ${storageName}:`, err.message);
                console.error('Stack:', err.stack);
                // Vẫn cập nhật database với textContent rỗng để đánh dấu đã thử
                try {
                    await dbRun(`UPDATE files SET textContent = ? WHERE id = ?`, ['', fileId]);
                } catch (dbErr) {
                    console.error('Lỗi cập nhật database:', dbErr.message);
                }
                return null;
            }
        };

        // Kiểm tra nếu là câu chào hỏi, trả lời ngay không cần PDF
        if (isGreeting(message)) {
            const greetingPrompt = `Bạn là AI trợ lý thân thiện của hệ thống quản lý PDF ALPHA LIBRARY. 

Người dùng vừa chào bạn. Hãy chào lại một cách thân thiện và giới thiệu ngắn gọn về khả năng của bạn:
- Đọc và phân tích nội dung từ các PDF đã tải lên
- Trả lời các câu hỏi về thông tin trong PDF
- Hướng dẫn sử dụng hệ thống

Trả lời bằng tiếng Việt, ngắn gọn, thân thiện.`;
            
            // Gọi Gemini để có câu trả lời tự nhiên hơn
            try {
                const modelsToTry = ['gemini-2.5-flash', 'gemini-1.5-flash', 'gemini-1.5-pro', 'gemini-pro'];
                let aiResponse = null;
                
                for (const modelName of modelsToTry) {
                    try {
                        const model = genAI.getGenerativeModel({ model: modelName });
                        const result = await model.generateContent(greetingPrompt);
                        const response = await result.response;
                        aiResponse = response.text();
                        console.log(`✅ Sử dụng model: ${modelName}`);
                        break;
                    } catch (modelErr) {
                        console.log(`❌ Model ${modelName} không khả dụng: ${modelErr.message}`);
                        if (modelName === modelsToTry[modelsToTry.length - 1]) {
                            throw modelErr;
                        }
                    }
                }
                
                return res.json({ response: aiResponse });
            } catch (err) {
                // Nếu Gemini lỗi, trả về câu trả lời mặc định
                const defaultResponse = `Xin chào! 👋 Tôi là AI trợ lý của hệ thống quản lý PDF ALPHA LIBRARY. 

Tôi có thể giúp bạn:
- Đọc và phân tích nội dung từ các PDF bạn đã tải lên
- Trả lời các câu hỏi về thông tin trong PDF
- Hướng dẫn sử dụng hệ thống

Bạn muốn hỏi gì về các PDF trong hệ thống?`;
                return res.json({ response: defaultResponse });
            }
        }

        // Helper function để tìm từ khóa tiêu chuẩn trong câu hỏi
        const findStandardKeywords = (question) => {
            const keywords = [];
            const questionLower = question.toLowerCase();
            
            // Tìm các pattern tiêu chuẩn:
            // - ISO 4017, ISO 4014, v.v. (ISO + số)
            const isoPattern = /iso\s*(\d{4,5})/gi;
            let match;
            while ((match = isoPattern.exec(question)) !== null) {
                keywords.push(match[1]); // Lấy số sau ISO
                keywords.push(`ISO${match[1]}`); // ISO4017
                keywords.push(`ISO ${match[1]}`); // ISO 4017
            }
            
            // - Số tiêu chuẩn đơn giản: 4017, 4014, v.v. (4-5 chữ số)
            const numberPattern = /\b(\d{4,5})\b/g;
            while ((match = numberPattern.exec(question)) !== null) {
                if (!keywords.includes(match[1])) {
                    keywords.push(match[1]);
                }
            }
            
            // - Kích thước bulong: M24, M20, M16, v.v.
            const sizePattern = /m\s*(\d+)/gi;
            while ((match = sizePattern.exec(question)) !== null) {
                keywords.push(`M${match[1]}`);
                keywords.push(`M ${match[1]}`);
            }
            
            // - Từ khóa loại: bulong, bolt, nut, washer, v.v.
            const typeKeywords = ['bulong', 'bolt', 'nut', 'washer', 'đai ốc', 'long đen'];
            typeKeywords.forEach(keyword => {
                if (questionLower.includes(keyword)) {
                    keywords.push(keyword);
                }
            });
            
            console.log(`🔍 Tìm thấy từ khóa trong câu hỏi: ${keywords.join(', ')}`);
            return keywords;
        };

        // Lấy nội dung từ PDF(s) cho các câu hỏi khác
        let pdfContext = '';
        let hasPdfContent = false;
        
        if (fileId) {
            // Chat về một file cụ thể
            const file = await dbGet(`SELECT id, originalName, storageName, textContent FROM files WHERE id = ?`, [fileId]);
            if (!file) {
                return res.status(404).json({ message: 'Không tìm thấy PDF với ID này.' });
            }
            
            let textContent = file.textContent;
            // Nếu chưa có textContent, tự động trích xuất
            if (!textContent || textContent.trim() === '') {
                textContent = await extractTextFromPDF(file.id, file.storageName);
            }
            
            if (textContent && textContent.trim() !== '') {
                hasPdfContent = true;
                pdfContext = `\n\n=== NỘI DUNG PDF: ${file.originalName} ===\n${textContent}\n=== HẾT NỘI DUNG PDF ===\n`;
            } else {
                // PDF không có text (có thể là scan)
                pdfContext = `\n\nLưu ý: PDF "${file.originalName}" không có nội dung text (có thể là PDF scan hình ảnh). Tôi không thể đọc được nội dung từ PDF này.`;
            }
        } else {
            // Tìm kiếm PDF dựa trên từ khóa trong câu hỏi
            const keywords = findStandardKeywords(message);
            
            if (keywords.length > 0) {
                // Tìm PDF khớp với từ khóa trong tên file (case-insensitive)
                console.log(`🔍 Tìm kiếm PDF với từ khóa: ${keywords.join(', ')}`);
                
                // Tạo query SQL để tìm PDF có tên chứa từ khóa (case-insensitive)
                const keywordConditions = keywords.map(() => 'LOWER(originalName) LIKE LOWER(?)').join(' OR ');
                const keywordParams = keywords.map(kw => `%${kw}%`);
                
                const matchedFiles = await dbAll(
                    `SELECT id, originalName, storageName, textContent FROM files 
                     WHERE ${keywordConditions} 
                     ORDER BY id DESC 
                     LIMIT 20`,
                    keywordParams
                );
                
                console.log(`📄 Tìm thấy ${matchedFiles.length} PDF khớp với từ khóa`);
                
                if (matchedFiles.length > 0) {
                    // Sắp xếp PDF theo độ khớp (PDF có nhiều từ khóa khớp nhất trước)
                    matchedFiles.sort((a, b) => {
                        const aMatches = keywords.filter(kw => a.originalName.toLowerCase().includes(kw.toLowerCase())).length;
                        const bMatches = keywords.filter(kw => b.originalName.toLowerCase().includes(kw.toLowerCase())).length;
                        return bMatches - aMatches;
                    });
                    
                    pdfContext = '\n\n=== NỘI DUNG TỪ PDF KHỚP VỚI TỪ KHÓA ===\n';
                    
                    // Chỉ lấy top 5 PDF khớp nhất để tránh quá tải
                    const topMatchedFiles = matchedFiles.slice(0, 5);
                    
                    for (const file of topMatchedFiles) {
                        let textContent = file.textContent;
                        // Nếu chưa có textContent, tự động trích xuất
                        if (!textContent || textContent.trim() === '') {
                            console.log(`  ⚙️  Trích xuất text từ PDF: ${file.storageName}`);
                            textContent = await extractTextFromPDF(file.id, file.storageName);
                        }
                        
                        if (textContent && textContent.trim() !== '') {
                            hasPdfContent = true;
                            // Giới hạn độ dài text mỗi PDF để tránh vượt token limit
                            const maxTextPerPDF = 3000;
                            const truncatedText = textContent.length > maxTextPerPDF 
                                ? textContent.substring(0, maxTextPerPDF) + '...' 
                                : textContent;
                            pdfContext += `\n[PDF: ${file.originalName}]\n${truncatedText}\n`;
                            console.log(`  ✅ Đã thêm nội dung từ PDF: ${file.originalName} (${truncatedText.length} ký tự)`);
                        }
                    }
                    
                    if (matchedFiles.length > topMatchedFiles.length) {
                        pdfContext += `\n[Lưu ý: Còn ${matchedFiles.length - topMatchedFiles.length} PDF khác khớp với từ khóa nhưng không được hiển thị. Nếu cần, hãy hỏi cụ thể hơn.]\n`;
                    }
                    
                    pdfContext += '\n=== HẾT NỘI DUNG PDF ===\n';
                } else {
                    // Không tìm thấy PDF khớp, thử tìm trong tất cả PDF
                    console.log(`⚠️  Không tìm thấy PDF khớp với từ khóa "${keywords.join(', ')}", sẽ tìm trong tất cả PDF`);
                }
            }
            
            // Nếu không tìm thấy PDF khớp hoặc không có từ khóa, đọc tất cả PDF
            if (!hasPdfContent) {
                console.log(`📚 Không tìm thấy PDF khớp với từ khóa, sẽ đọc tất cả PDF`);
                
                // Lấy TẤT CẢ các PDF (không giới hạn số lượng)
                const allFiles = await dbAll(`SELECT id, originalName, storageName, textContent FROM files ORDER BY id DESC`);
                
                console.log(`📚 Tìm thấy ${allFiles.length} PDF trong database (đọc tất cả)`);
                
                if (allFiles.length === 0) {
                    // Không có PDF nào, nhưng vẫn cho phép chat chung
                    pdfContext = '\n\nLưu ý: Hiện tại chưa có PDF nào trong hệ thống. Tôi có thể trả lời các câu hỏi chung về hệ thống hoặc hướng dẫn sử dụng.';
                } else {
                    pdfContext = '\n\n=== NỘI DUNG TỪ TẤT CẢ CÁC PDF TRONG HỆ THỐNG ===\n';
                    let pdfsWithContent = [];
                    let pdfsWithoutContent = [];
                    
                    console.log(`🔄 Bắt đầu trích xuất text từ ${allFiles.length} PDF...`);
                    
                    // Giới hạn độ dài text mỗi PDF để tránh quá tải (3000 ký tự mỗi PDF - giảm để tránh vượt token limit)
                    const maxTextPerPDF = 3000;
                    // Giới hạn tổng số PDF có text để gửi cho AI (giảm xuống để tránh vượt token limit)
                    const maxPDFsToInclude = 20;
                    
                    for (let i = 0; i < allFiles.length; i++) {
                        const file = allFiles[i];
                        console.log(`📄 [${i+1}/${allFiles.length}] Xử lý: ${file.originalName}`);
                        
                        let textContent = file.textContent;
                        // Nếu chưa có textContent hoặc textContent rỗng, tự động trích xuất
                        if (!textContent || textContent.trim() === '') {
                            console.log(`  ⚙️  Trích xuất text từ PDF: ${file.storageName}`);
                            textContent = await extractTextFromPDF(file.id, file.storageName);
                        } else {
                            console.log(`  ✅ Đã có text content (${textContent.length} ký tự)`);
                        }
                        
                        if (textContent && textContent.trim() !== '') {
                            hasPdfContent = true;
                            pdfsWithContent.push({
                                name: file.originalName,
                                text: textContent
                            });
                            console.log(`  ✅ Đã thêm nội dung từ PDF: ${file.originalName}`);
                        } else {
                            pdfsWithoutContent.push(file.originalName);
                            console.log(`  ⚠️  PDF không có text: ${file.originalName}`);
                        }
                    }
                    
                    // Sắp xếp PDF theo độ dài text (PDF dài nhất trước) và chỉ lấy top PDFs
                    pdfsWithContent.sort((a, b) => b.text.length - a.text.length);
                    const selectedPDFs = pdfsWithContent.slice(0, maxPDFsToInclude);
                    
                    // Thêm nội dung từ các PDF đã chọn
                    for (const pdf of selectedPDFs) {
                        const truncatedText = pdf.text.length > maxTextPerPDF 
                            ? pdf.text.substring(0, maxTextPerPDF) + '...' 
                            : pdf.text;
                        pdfContext += `\n[PDF: ${pdf.name}]\n${truncatedText}\n`;
                    }
                    
                    // Thông báo nếu có PDF bị bỏ qua do giới hạn
                    if (pdfsWithContent.length > maxPDFsToInclude) {
                        pdfContext += `\n[Lưu ý: Còn ${pdfsWithContent.length - maxPDFsToInclude} PDF khác có nội dung nhưng không được hiển thị đầy đủ do giới hạn. Tôi vẫn có thể trả lời câu hỏi về các PDF này nếu bạn hỏi cụ thể.]\n`;
                    }
                    
                    pdfContext += '\n=== HẾT NỘI DUNG PDF ===\n';
                    
                    console.log(`📊 Kết quả: ${pdfsWithContent.length} PDF có text (hiển thị ${selectedPDFs.length}), ${pdfsWithoutContent.length} PDF không có text`);
                    
                    if (pdfsWithoutContent.length > 0 && pdfsWithContent.length > 0) {
                        pdfContext += `\nLưu ý: ${pdfsWithoutContent.length} PDF không có nội dung text (có thể là PDF scan hình ảnh).`;
                    }
                    
                    if (!hasPdfContent && pdfsWithContent.length === 0) {
                        // Không có PDF nào có text, nhưng vẫn cho phép chat
                        pdfContext = `\n\nLưu ý: Các PDF trong hệ thống không có nội dung text (có thể là PDF scan hình ảnh). Tôi không thể đọc được nội dung từ các PDF này. Tuy nhiên, tôi vẫn có thể trả lời các câu hỏi chung về hệ thống hoặc hướng dẫn sử dụng.`;
                    } else if (hasPdfContent) {
                        // Thêm thông tin tổng quan về số lượng PDF
                        pdfContext += `\n\nTổng quan: Hệ thống có ${allFiles.length} PDF, trong đó ${pdfsWithContent.length} PDF có nội dung text có thể đọc được.`;
                    }
                }
            }
        }

        // Tạo system prompt tùy theo có PDF content hay không
        let systemPrompt = '';
        if (hasPdfContent) {
            systemPrompt = `Bạn là trợ lý AI thông minh của hệ thống quản lý PDF ALPHA LIBRARY. 
Nhiệm vụ của bạn là đọc và phân tích nội dung từ các file PDF được tải lên hệ thống, sau đó trả lời các câu hỏi của người dùng dựa trên nội dung đó.

QUY TẮC QUAN TRỌNG:
1. Ưu tiên sử dụng thông tin từ nội dung PDF được cung cấp
2. Nếu câu hỏi không liên quan đến nội dung PDF, hãy nói rõ ràng nhưng vẫn cố gắng giúp đỡ
3. Trả lời ngắn gọn, chính xác, dễ hiểu bằng tiếng Việt
4. Nếu có nhiều PDF, hãy chỉ rõ thông tin đến từ PDF nào
5. Nếu không tìm thấy thông tin trong PDF, hãy nói rõ và đưa ra gợi ý khác nếu có thể`;
        } else {
            systemPrompt = `Bạn là trợ lý AI thông minh của hệ thống quản lý PDF ALPHA LIBRARY. 
Hiện tại hệ thống chưa có PDF với nội dung text (có thể các PDF là hình ảnh scan).

Bạn vẫn có thể:
- Trả lời các câu hỏi chung về hệ thống
- Hướng dẫn sử dụng các chức năng
- Giải thích cách upload PDF, tìm kiếm, gộp file, v.v.
- Trả lời các câu hỏi khác trong khả năng của bạn

Trả lời ngắn gọn, thân thiện, dễ hiểu bằng tiếng Việt.`;
        }

        const fullPrompt = systemPrompt + pdfContext + `\n\nCÂU HỎI CỦA NGƯỜI DÙNG: ${message}\n\nHãy trả lời câu hỏi một cách hữu ích:`;

        // Kiểm tra độ dài prompt để tránh vượt quá token limit
        const promptLength = fullPrompt.length;
        console.log(`📊 Độ dài prompt: ${promptLength} ký tự (khoảng ${Math.ceil(promptLength / 4)} tokens)`);
        
        // Gemini có giới hạn context window, nếu quá dài sẽ cắt bớt
        const maxPromptLength = 800000; // ~200k tokens (an toàn cho gemini-2.5-flash với 1M token limit)
        if (promptLength > maxPromptLength) {
            console.warn(`⚠️  Prompt quá dài (${promptLength}), sẽ cắt bớt để tránh vượt token limit`);
            // Giữ lại phần đầu (system prompt + một phần PDF context)
            const systemPromptPart = fullPrompt.substring(0, fullPrompt.indexOf('=== NỘI DUNG'));
            const pdfContentPart = fullPrompt.substring(fullPrompt.indexOf('=== NỘI DUNG'));
            const availableLength = maxPromptLength - systemPromptPart.length - 500; // Để lại buffer
            const truncatedContent = pdfContentPart.substring(0, availableLength) + '\n\n[... Nội dung đã được cắt bớt do quá dài ...]';
            fullPrompt = systemPromptPart + truncatedContent;
            console.log(`✂️  Đã cắt prompt xuống còn: ${fullPrompt.length} ký tự`);
        }
        
        // Gọi Google Gemini API - thử các model theo thứ tự ưu tiên
        // Thêm các model lite vào danh sách để fallback khi gặp quota limit
        let aiResponse = null;
        const modelsToTry = [
            'gemini-2.5-flash',      // Model chính (ưu tiên cao nhất)
            'gemini-2.5-flash-lite', // Model lite (fallback khi quota limit)
            'gemini-2.0-flash-lite', // Model lite khác
            'gemini-1.5-flash',      // Fallback
            'gemini-1.5-flash-lite', // Lite version
            'gemini-1.5-pro',        // Pro version
            'gemini-pro'             // Model cũ nhất
        ];
        
        let lastQuotaError = null;
        let triedAllModels = false;
        
        for (let i = 0; i < modelsToTry.length; i++) {
            const modelName = modelsToTry[i];
            try {
                console.log(`🔄 Đang thử model: ${modelName} (${i+1}/${modelsToTry.length})`);
                const model = genAI.getGenerativeModel({ model: modelName });
                const result = await model.generateContent(fullPrompt);
                const response = await result.response;
                aiResponse = response.text();
                console.log(`✅ Thành công với model: ${modelName}`);
                break; // Thành công, thoát vòng lặp
            } catch (modelError) {
                const errorMsg = (modelError.message || '').toLowerCase();
                const errorStatus = modelError.status || (modelError.response && error.response.status);
                const errorCode = modelError.code || (modelError.response && error.response.status);
                
                console.error(`❌ Model ${modelName} lỗi:`, modelError.message);
                console.error(`   Status: ${errorStatus}, Code: ${errorCode}`);
                
                // Kiểm tra lỗi quota/rate limit (429)
                const isQuotaError = errorStatus === 429 || errorCode === 429 || 
                                   errorMsg.includes('quota') || 
                                   errorMsg.includes('rate limit') || 
                                   errorMsg.includes('rate_limit') ||
                                   errorMsg.includes('resource_exhausted');
                
                // Kiểm tra lỗi permission (401/403)
                const isPermissionError = errorStatus === 401 || errorStatus === 403 || 
                                        errorCode === 401 || errorCode === 403 ||
                                        errorMsg.includes('permission denied') ||
                                        errorMsg.includes('forbidden') ||
                                        errorMsg.includes('unauthorized');
                
                // Kiểm tra lỗi model not found (404)
                const isModelNotFound = errorStatus === 404 || errorCode === 404 ||
                                       errorMsg.includes('not found') ||
                                       errorMsg.includes('model');
                
                if (isQuotaError) {
                    console.log(`⚠️  Model ${modelName} đạt quota/rate limit, thử model khác...`);
                    lastQuotaError = modelError;
                    // Tiếp tục thử model tiếp theo
                    if (i === modelsToTry.length - 1) {
                        triedAllModels = true;
                    }
                    continue;
                } else if (isPermissionError) {
                    console.log(`⚠️  Model ${modelName} không có quyền truy cập, thử model khác...`);
                    // Tiếp tục thử model tiếp theo
                    if (i === modelsToTry.length - 1) {
                        triedAllModels = true;
                    }
                    continue;
                } else if (isModelNotFound) {
                    console.log(`⚠️  Model ${modelName} không tồn tại, thử model khác...`);
                    // Tiếp tục thử model tiếp theo
                    if (i === modelsToTry.length - 1) {
                        triedAllModels = true;
                    }
                    continue;
                } else {
                    // Lỗi khác (500, network, v.v.), thử model tiếp theo nhưng log lỗi
                    console.error(`⚠️  Model ${modelName} lỗi khác: ${modelError.message}`);
                    if (i === modelsToTry.length - 1) {
                        triedAllModels = true;
                        // Nếu là model cuối cùng và vẫn lỗi, ném lỗi
                        throw modelError;
                    }
                    continue;
                }
            }
        }
        
        // Nếu không có model nào thành công
        if (!aiResponse) {
            if (lastQuotaError && triedAllModels) {
                // Tất cả model đều đạt quota limit
                throw { ...lastQuotaError, isQuotaError: true, allModelsExhausted: true };
            }
            throw new Error('Không có model Gemini nào khả dụng sau khi thử tất cả model');
        }
        
        // Tăng request count khi thành công
        const requestCount = await incrementRequestCount();
        const remainingStats = await getRemainingRequests();
        console.log(`📊 Request count hôm nay: ${requestCount}/${DAILY_REQUEST_LIMIT} (còn lại: ${remainingStats.remaining})`);
        
        res.json({ 
            response: aiResponse,
            requestCount: requestCount, // Số request đã dùng
            requestLimit: DAILY_REQUEST_LIMIT, // Giới hạn
            remainingRequests: remainingStats.remaining // Số còn lại
        });
    } catch (error) {
        console.error("Lỗi Google Gemini API:", error);
        console.error("Error status:", error.status);
        console.error("Error code:", error.code);
        console.error("Error message:", error.message);
        
        let errorMessage = 'Đã xảy ra lỗi khi kết nối với AI. Vui lòng thử lại sau.';
        let statusCode = 500;

        const errorMsg = (error.message || '').toLowerCase();
        const errorStatus = error.status || (error.response && error.response.status) || error.code;
        
        if (error.isQuotaError || error.allModelsExhausted || errorStatus === 429 || errorMsg.includes('quota') || errorMsg.includes('rate limit') || errorMsg.includes('rate_limit') || errorMsg.includes('resource_exhausted')) {
            if (error.allModelsExhausted) {
                errorMessage = '⚠️ Tất cả các model đã đạt giới hạn quota/rate limit.\n\n📋 Vui lòng:\n1. Đợi vài phút rồi thử lại (hệ thống đã tự động thử nhiều model khác nhau)\n2. Kiểm tra quota trên Google AI Studio: https://aistudio.google.com/apikey\n3. Nâng cấp plan nếu cần\n4. Hoặc giảm số lượng PDF được đọc cùng lúc';
            } else {
                errorMessage = '⚠️ Đã vượt quá hạn mức sử dụng API (quota/rate limit). Hệ thống đang tự động thử model khác...\n\n📋 Nếu vẫn lỗi, vui lòng:\n1. Đợi vài phút rồi thử lại\n2. Kiểm tra quota trên Google AI Studio: https://aistudio.google.com/apikey\n3. Nâng cấp plan nếu cần';
            }
            statusCode = 429;
        } else if (errorStatus === 401 || errorMsg.includes('api_key') || errorMsg.includes('invalid api key') || errorMsg.includes('unauthorized')) {
            errorMessage = '⚠️ API key không hợp lệ hoặc đã hết hạn. Vui lòng kiểm tra lại API key Google tại: https://aistudio.google.com/apikey';
            statusCode = 401;
        } else if (errorStatus === 403 || errorMsg.includes('permission denied') || errorMsg.includes('forbidden')) {
            errorMessage = '⚠️ Không có quyền truy cập API. Vui lòng kiểm tra API key và quyền truy cập tại Google AI Studio.';
            statusCode = 403;
        } else if (errorMsg.includes('model') && errorMsg.includes('not found')) {
            errorMessage = '⚠️ Model AI không khả dụng. Vui lòng kiểm tra model name trong code.';
            statusCode = 404;
        }

        res.status(statusCode).json({ 
            message: errorMessage,
            error: process.env.NODE_ENV === 'development' ? error.message : undefined
        });
    }
});

// Helper function để format bytes (đã có trong frontend, cần thêm vào backend)
function formatBytes(bytes, decimals = 2) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(decimals)) + ' ' + sizes[i];
}

// 1. Cho phép server đọc các file tĩnh (css, js, html) trong thư mục hiện tại (đặt sau API routes)
app.use(express.static(__dirname)); 

// 2. Khi vào trang chủ, gửi file index.html ra
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});
app.use('/uploads', express.static(path.join(__dirname, 'uploads'))); // Để xem trước file

app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server đang chạy!`);
    console.log(`- Trên máy này: http://localhost:${PORT}`);
    
    // Tự động tìm và hiển thị IP của máy
    try {
        const interfaces = os.networkInterfaces();
        let lanIP = '[IP_Cua_May_Ban]';
        for (const name of Object.keys(interfaces)) {
            for (const iface of interfaces[name]) {
                if (iface.family === 'IPv4' && !iface.internal) {
                    // Ưu tiên hiển thị IP 192.168... để dễ truy cập từ điện thoại
                    if (iface.address.startsWith('192.168') || lanIP === '[IP_Cua_May_Ban]') {
                        lanIP = iface.address;
                    }
                }
            }
        }
        if (lanIP !== '[IP_Cua_May_Ban]') {
            console.log(`- Trên máy khác: http://${lanIP}:${PORT}`);
        }
    } catch (error) {
        // Bỏ qua lỗi nếu không thể lấy network interfaces (có thể do sandbox)
        console.log(`- Để truy cập từ máy khác, sử dụng IP của máy này và port ${PORT}`);
    }
});
