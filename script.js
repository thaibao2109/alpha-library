const API_URL = '';

// --- QUẢN LÝ STATE (TRẠNG THÁI) ---
const State = {
    files: [],
    selectedIds: [],
    category: 'All',
    searchQuery: ''
};

// --- QUẢN LÝ API ---
const API = {
    async getFiles(search = '', category = 'All') {
        try {
            const res = await fetch(`${API_URL}/files?search=${encodeURIComponent(search)}&category=${encodeURIComponent(category)}`);
            return await res.json();
        } catch (error) { console.error(error); return []; }
    },
    async mergeFiles(ids) {
        const res = await fetch(`${API_URL}/merge`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ids })
        });
        return { ok: res.ok, data: await res.json() };
    },
    async deleteFile(id) {
        await fetch(`${API_URL}/delete/${id}`, { method: 'DELETE' });
    },
    async updateFile(id, newName, newCategory) {
        const res = await fetch(`${API_URL}/update/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ newName, newCategory })
        });
        return res.ok;
    }
};

// --- UTILS ---
const debounce = (func, wait) => {
    let timeout;
    return function executedFunction(...args) {
        const later = () => {
            clearTimeout(timeout);
            func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
};

document.addEventListener('DOMContentLoaded', () => {
    App.init();
    
    // Hiển thị tên file khi chọn uploads
    const fileInput = document.getElementById('pdfFile');
    if (fileInput) {
        fileInput.addEventListener('change', (e) => {
            const count = e.target.files.length;
            const display = document.getElementById('fileNameDisplay');
            display.textContent = count > 0 ? `Đã chọn ${count} file` : '';
        });
    }

    // Tìm kiếm
    // Tối ưu: Debounce tìm kiếm để giảm request
    document.getElementById('searchInput').addEventListener('input', debounce((e) => {
        App.handleSearch(e.target.value);
    }, 300));

    // Khởi tạo Dark Mode
    if (localStorage.getItem('theme') === 'dark' || (!('theme' in localStorage) && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
        document.documentElement.classList.add('dark');
    } else {
        document.documentElement.classList.remove('dark');
    }
    updateDarkModeIcon();
});

// --- APP LOGIC ---
const App = {
    async init() {
        await this.loadFiles();
    },

    async loadFiles() {
        State.files = await API.getFiles(State.searchQuery, State.category);
        this.renderFiles();
    },

    handleSearch(query) {
        State.searchQuery = query;
        this.loadFiles();
    },

    // --- VẼ GIAO DIỆN (RENDER) ---
    renderFiles() {
        const grid = document.getElementById('fileGrid');
        grid.className = 'grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 p-2 pb-24';
        grid.innerHTML = '';
        
        this.updateMergeButton();

        if (State.files.length === 0) {
            grid.innerHTML = '<div class="col-span-full text-center text-gray-500 py-10">Không có dữ liệu.</div>';
            return;
        }

        // Tối ưu: Sử dụng DocumentFragment để giảm Reflow
        const fragment = document.createDocumentFragment();

        State.files.forEach(file => {
            const selectionIndex = State.selectedIds.indexOf(file.id);
            const isSelected = selectionIndex > -1;
            
            let tagColor = 'bg-gray-600';
            if(file.category === 'Washer' || file.category === 'Bolt' || file.category === 'Nut') tagColor = 'bg-yellow-600';
            if(file.category === 'TieuChuan') tagColor = 'bg-blue-600';
            if(file.category === 'Merged') tagColor = 'bg-purple-600';

            const card = document.createElement('div');
            card.className = `bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 shadow-lg hover:shadow-secondary/20 transition relative group overflow-hidden active:scale-95 duration-200 ${isSelected ? 'ring-2 ring-secondary bg-blue-50 dark:bg-gray-700' : ''}`;
            
            let checkboxHTML;
            if (isSelected) {
                checkboxHTML = `<div class="w-10 h-10 rounded-full bg-secondary text-white flex items-center justify-center font-bold shadow-lg cursor-pointer hover:bg-red-500 transition" onclick="toggleSelection(${file.id})">${selectionIndex + 1}</div>`;
            } else {
                checkboxHTML = `<div class="w-10 h-10 rounded-full border-2 border-gray-300 dark:border-gray-500 hover:border-secondary cursor-pointer transition" onclick="toggleSelection(${file.id})"></div>`;
            }

            card.innerHTML = `
                <div class="absolute top-2 left-2 z-10">${checkboxHTML}</div>
                <div class="p-4 cursor-pointer pt-10" onclick="openPreview('${file.storageName}', '${file.originalName}')">
                    <div class="flex items-center justify-center h-24 bg-gray-100 dark:bg-gray-700 rounded bolt-hole mb-3 text-gray-400 group-hover:text-gray-600 dark:group-hover:text-gray-300 transition">
                        <i class="fas fa-file-pdf text-4xl"></i>
                    </div>
                    <h4 class="text-primary dark:text-white font-bold truncate mb-1 text-base" title="${file.originalName}">${file.originalName}</h4>
                    <div class="flex justify-between items-center mt-2">
                        <span class="text-xs text-white px-2 py-0.5 rounded ${tagColor}">${file.category}</span>
                        <span class="text-xs text-gray-500">${formatBytes(file.fileSize)}</span>
                    </div>
                </div>
                <div class="bg-gray-50 dark:bg-gray-700 p-2 flex justify-between items-center border-t border-gray-200 dark:border-gray-600">
                    <button onclick="openEditModal(${file.id}, '${file.originalName}', '${file.category}')" class="text-gray-400 hover:text-yellow-400 text-base p-3 flex-1 text-center" title="Sửa"><i class="fas fa-pen"></i></button>
                    <button onclick="deleteFile(${file.id})" class="text-gray-400 hover:text-red-500 text-base p-3 flex-1 text-center" title="Xóa"><i class="fas fa-trash"></i></button>
                    <a href="${API_URL}/uploads/${file.storageName}" download="${file.originalName}" class="text-blue-500 hover:text-primary dark:hover:text-white text-base p-3 flex-1 text-center" title="Tải xuống"><i class="fas fa-download"></i></a>
                </div>
            `;
            fragment.appendChild(card);
        });
        grid.appendChild(fragment);
    },

    toggleSelection(id) {
        id = parseInt(id);
        const index = State.selectedIds.indexOf(id);
        if (index > -1) State.selectedIds.splice(index, 1);
        else State.selectedIds.push(id);
        this.renderFiles();
    },

    clearSelection() {
        State.selectedIds = [];
        this.renderFiles();
    },

    updateMergeButton() {
        const btnMerge = document.getElementById('mergeBtn');
        const btnClear = document.getElementById('clearSelectionBtn');
        
        if (btnClear) {
            if (State.selectedIds.length >= 1) btnClear.classList.remove('hidden');
            else btnClear.classList.add('hidden');
        }

        if (btnMerge) {
            if (State.selectedIds.length >= 2) {
                btnMerge.classList.remove('hidden');
                btnMerge.innerHTML = `<i class="fas fa-object-group md:mr-2"></i> <span class="hidden md:inline">Gộp ${State.selectedIds.length} File</span>`;
            } else {
                btnMerge.classList.add('hidden');
            }
        }
    },

    async mergeSelectedFiles() {
        if (!confirm(`Bạn có chắc chắn muốn gộp ${State.selectedIds.length} file theo thứ tự 1, 2, 3...?`)) return;
        showNotification('Đang tiến hành gộp file...', 'success');
        const result = await API.mergeFiles(State.selectedIds);
        if (result.ok) {
            showNotification('Gộp thành công! File mới đã được tạo.', 'success');
            this.clearSelection();
            filterCategory('Merged');
        } else {
            showNotification('Lỗi: ' + result.data.message, 'error');
        }
    },

    async deleteFile(id) {
        if (confirm('Xóa vĩnh viễn?')) {
            await API.deleteFile(id);
            const index = State.selectedIds.indexOf(id);
            if (index > -1) State.selectedIds.splice(index, 1);
            this.loadFiles();
        }
    }
};

// --- EXPOSE GLOBAL FUNCTIONS FOR HTML ONCLICK ---
// Giữ lại các hàm global để tương thích với HTML hiện tại, nhưng trỏ vào App object
window.toggleSelection = (id) => App.toggleSelection(id);
window.clearSelection = () => App.clearSelection();
window.mergeSelectedFiles = () => App.mergeSelectedFiles();
window.deleteFile = (id) => App.deleteFile(id);

// --- XỬ LÝ UPLOAD (1 FILE) ---
const uploadForm = document.getElementById('uploadForm');
if (uploadForm) {
    uploadForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const fileInput = document.getElementById('pdfFile');
        const formData = new FormData();
        // Upload 1 file theo ý bạn
        formData.append('pdfFile', fileInput.files[0]); 
        formData.append('category', document.getElementById('categorySelect').value);

        try {
            const res = await fetch(`${API_URL}/upload`, { method: 'POST', body: formData });
            const result = await res.json();
            
            if (res.ok) {
                showNotification(`Đã lưu: ${result.file.originalName}`, 'success');
                closeUploadModal();
                await App.loadFiles();
                loadFilesForChat(); // Reload files cho chat dropdown
                uploadForm.reset();
                document.getElementById('fileNameDisplay').textContent = '';
            } else {
                showNotification(result.message, 'error');
            }
        } catch (err) { 
            console.error(err);
            showNotification('Lỗi kết nối đến server!', 'error');
        }
    });
}

// --- CÁC HÀM PHỤ TRỢ KHÁC ---

function filterCategory(cat) {
    State.category = cat;
    const label = document.getElementById('currentFilterLabel');
    if (label) label.innerText = cat === 'All' ? 'Tất cả tài liệu' : `Danh mục: ${cat}`;
    
    document.querySelectorAll('.cat-btn').forEach(btn => {
        btn.classList.remove('text-secondary', 'border-secondary', 'bg-gray-100', 'dark:bg-gray-700', 'border-r-4');
        btn.classList.add('border-transparent');
    });
    // Tìm button đang được click (nếu có) để highlight
    // Lưu ý: Khi gọi hàm tự động (như sau khi gộp), event có thể null
    if (event && event.currentTarget && event.currentTarget.classList) {
        event.currentTarget.classList.remove('border-transparent');
        event.currentTarget.classList.add('text-secondary', 'border-r-4', 'border-secondary', 'bg-gray-100', 'dark:bg-gray-700');
    }
    
    // Mobile: Tự động đóng sidebar khi chọn danh mục
    if (window.innerWidth < 768) {
        const sidebar = document.getElementById('sidebar');
        const overlay = document.getElementById('sidebarOverlay');
        if (sidebar && !sidebar.classList.contains('-translate-x-full')) {
            toggleSidebar();
        }
    }

    App.loadFiles();
}

// Notification Toast
function showNotification(message, type = 'success') {
    const container = document.getElementById('toast-container');
    if (!container) return; // Tránh lỗi nếu chưa có container HTML

    const toast = document.createElement('div');
    const colorClass = type === 'success' ? 'border-l-4 border-green-500' : 'border-l-4 border-red-500';
    const icon = type === 'success' ? '<i class="fas fa-check-circle text-green-500 text-xl"></i>' : '<i class="fas fa-exclamation-circle text-red-500 text-xl"></i>';
    
    toast.className = `flex items-center w-80 p-4 mb-2 text-primary dark:text-white bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-2xl transform transition-all duration-500 translate-x-full opacity-0 ${colorClass}`;
    toast.innerHTML = `
        <div class="flex-shrink-0 mr-3">
            ${icon}
        </div>
        <div class="text-sm font-bold">${message}</div>
    `;

    container.appendChild(toast);
    setTimeout(() => { toast.classList.remove('translate-x-full', 'opacity-0'); }, 100);
    setTimeout(() => { toast.classList.add('translate-x-full', 'opacity-0'); setTimeout(() => { toast.remove(); }, 500); }, 3000);
}

// Edit Modal Functions
function openEditModal(id, currentName, currentCategory) {
    document.getElementById('editFileId').value = id;
    document.getElementById('editFileName').value = currentName;
    document.getElementById('editFileCategory').value = currentCategory;
    document.getElementById('editModal').classList.remove('hidden');
    document.getElementById('editModal').classList.add('flex');
}
function closeEditModal() {
    document.getElementById('editModal').classList.add('hidden');
    document.getElementById('editModal').classList.remove('flex');
}
const editForm = document.getElementById('editForm');
if (editForm) {
    editForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const id = document.getElementById('editFileId').value;
        const newName = document.getElementById('editFileName').value;
        const newCategory = document.getElementById('editFileCategory').value;
        const success = await API.updateFile(id, newName, newCategory);
        if (success) {
            showNotification('Cập nhật thành công!', 'success');
            closeEditModal();
            App.loadFiles();
        } else { showNotification('Lỗi cập nhật', 'error'); }
    });
}

// Upload & Preview Modal Helpers
function openUploadModal() { document.getElementById('uploadModal').classList.remove('hidden'); document.getElementById('uploadModal').classList.add('flex'); }
function closeUploadModal() { document.getElementById('uploadModal').classList.add('hidden'); document.getElementById('uploadModal').classList.remove('flex'); }

// --- CONVERTER TOOL ---
let isInchToMm = true;

function openConverterModal() {
    document.getElementById('converterModal').classList.remove('hidden');
    document.getElementById('converterModal').classList.add('flex');
    document.getElementById('convertInput').focus();
}

function closeConverterModal() {
    document.getElementById('converterModal').classList.add('hidden');
    document.getElementById('converterModal').classList.remove('flex');
}

function swapUnits() {
    isInchToMm = !isInchToMm;
    const labelFrom = document.getElementById('unitLabelFrom');
    const labelTo = document.getElementById('unitLabelTo');
    const fractionContainer = document.getElementById('fractionContainer');
    
    if (isInchToMm) {
        labelFrom.innerText = 'INCH';
        labelTo.innerText = 'MM';
        fractionContainer.classList.remove('hidden');
    } else {
        labelFrom.innerText = 'MM';
        labelTo.innerText = 'INCH';
        fractionContainer.classList.add('hidden');
        document.getElementById('fractionInput').value = '';
    }
    performConversion();
}

function convertFraction() {
    performConversion();
}

function performConversion() {
    // Lấy giá trị phần nguyên/thập phân
    let input = parseFloat(document.getElementById('convertInput').value);
    if (isNaN(input)) input = 0;

    // Lấy và xử lý giá trị phần phân số
    const fractionVal = document.getElementById('fractionInput').value.trim();
    let fractionDecimal = 0;

    if (fractionVal) {
        // Xử lý dạng hỗn số: 1-1/2 hoặc 1 1/2
        if (fractionVal.includes('-') || fractionVal.includes(' ')) {
            const parts = fractionVal.split(/[- ]/);
            if (parts.length === 2 && parts[1].includes('/')) {
                const integerPart = parseFloat(parts[0]);
                const fractionPart = parts[1].split('/');
                if (fractionPart.length === 2) {
                    fractionDecimal = integerPart + (parseFloat(fractionPart[0]) / parseFloat(fractionPart[1]));
                }
            }
        } 
        // Xử lý dạng phân số thường: 1/2
        else if (fractionVal.includes('/')) {
            const parts = fractionVal.split('/');
            if (parts.length === 2) {
                fractionDecimal = parseFloat(parts[0]) / parseFloat(parts[1]);
            }
        } else {
            fractionDecimal = parseFloat(fractionVal);
        }
    }
    
    if (isNaN(fractionDecimal)) fractionDecimal = 0;

    // Cộng hưởng hai giá trị
    const total = input + fractionDecimal;

    const resultDisplay = document.getElementById('convertResult');
    
    const result = isInchToMm ? total * 25.4 : total / 25.4;
    resultDisplay.innerText = parseFloat(result.toFixed(4)).toString();
}

// --- CALCULATOR MODAL ---
function openCalculatorModal() {
    document.getElementById('calculatorModal').classList.remove('hidden');
    document.getElementById('calculatorModal').classList.add('flex');
    
    // Đồng bộ theme cho iframe Calculator
    const calculatorFrame = document.querySelector('#calculatorModal iframe');
    if (calculatorFrame && calculatorFrame.contentWindow) {
        calculatorFrame.contentWindow.postMessage({ type: 'theme', theme: localStorage.getItem('theme') }, '*');
    }
}

function closeCalculatorModal() {
    document.getElementById('calculatorModal').classList.add('hidden');
    document.getElementById('calculatorModal').classList.remove('flex');
}

// --- HARDNESS CONVERTER ---
const hardnessTable = [
    { hrc: null, hb: 80, hv: 80, hrb: 41 }, { hrc: null, hb: 85, hv: 85, hrb: 45 },
    { hrc: null, hb: 90, hv: 90, hrb: 48 }, { hrc: null, hb: 95, hv: 95, hrb: 52 },
    { hrc: null, hb: 100, hv: 100, hrb: 56 }, { hrc: null, hb: 105, hv: 105, hrb: 59 },
    { hrc: null, hb: 110, hv: 110, hrb: 62 }, { hrc: null, hb: 115, hv: 115, hrb: 65 },
    { hrc: null, hb: 120, hv: 120, hrb: 68 }, { hrc: null, hb: 125, hv: 125, hrb: 71 },
    { hrc: null, hb: 130, hv: 130, hrb: 73 }, { hrc: null, hb: 135, hv: 135, hrb: 76 },
    { hrc: null, hb: 140, hv: 140, hrb: 78 }, { hrc: null, hb: 145, hv: 145, hrb: 80 },
    { hrc: null, hb: 150, hv: 150, hrb: 82 }, { hrc: null, hb: 155, hv: 155, hrb: 84 },
    { hrc: null, hb: 160, hv: 160, hrb: 86 }, { hrc: null, hb: 165, hv: 165, hrb: 87 },
    { hrc: null, hb: 170, hv: 170, hrb: 89 }, { hrc: null, hb: 175, hv: 175, hrb: 90 },
    { hrc: null, hb: 180, hv: 180, hrb: 91 }, { hrc: null, hb: 185, hv: 185, hrb: 92 },
    { hrc: null, hb: 190, hv: 190, hrb: 93 }, { hrc: null, hb: 195, hv: 195, hrb: 94 },
    { hrc: null, hb: 200, hv: 200, hrb: 95 }, { hrc: 20, hb: 226, hv: 226, hrb: 98 },
    { hrc: 22, hb: 237, hv: 237, hrb: 100 }, { hrc: 24, hb: 248, hv: 248, hrb: null },
    { hrc: 26, hb: 258, hv: 258, hrb: null }, { hrc: 28, hb: 271, hv: 271, hrb: null },
    { hrc: 30, hb: 286, hv: 286, hrb: null }, { hrc: 32, hb: 301, hv: 301, hrb: null },
    { hrc: 34, hb: 317, hv: 317, hrb: null }, { hrc: 36, hb: 333, hv: 333, hrb: null },
    { hrc: 38, hb: 351, hv: 351, hrb: null }, { hrc: 40, hb: 371, hv: 372, hrb: null },
    { hrc: 42, hb: 390, hv: 392, hrb: null }, { hrc: 44, hb: 412, hv: 416, hrb: null },
    { hrc: 46, hb: 436, hv: 446, hrb: null }, { hrc: 48, hb: 464, hv: 477, hrb: null },
    { hrc: 50, hb: 495, hv: 513, hrb: null }, { hrc: 52, hb: 525, hv: 550, hrb: null },
    { hrc: 54, hb: 555, hv: 590, hrb: null }, { hrc: 56, hb: 585, hv: 630, hrb: null },
    { hrc: 58, hb: 615, hv: 670, hrb: null }, { hrc: 60, hb: 654, hv: 720, hrb: null },
    { hrc: 62, hb: 688, hv: 760, hrb: null }, { hrc: 64, hb: 722, hv: 800, hrb: null },
    { hrc: 66, hb: 757, hv: 840, hrb: null }, { hrc: 68, hb: 793, hv: 880, hrb: null }
];

function openHardnessModal() {
    document.getElementById('hardnessModal').classList.remove('hidden');
    document.getElementById('hardnessModal').classList.add('flex');
    document.getElementById('hardnessInput').focus();
}

function closeHardnessModal() {
    document.getElementById('hardnessModal').classList.add('hidden');
    document.getElementById('hardnessModal').classList.remove('flex');
}

function convertHardness() {
    const val = parseFloat(document.getElementById('hardnessInput').value);
    const unit = document.getElementById('hardnessUnit').value;
    
    const targets = ['hrc', 'hb', 'hv', 'hrb'];
    
    if (isNaN(val)) {
        targets.forEach(t => document.getElementById('res' + t.toUpperCase()).innerText = '-');
        return;
    }

    // Hàm nội suy tuyến tính
    const interpolate = (targetUnit) => {
        if (unit === targetUnit) return val;
        const sorted = hardnessTable.filter(r => r[unit] !== null).sort((a, b) => a[unit] - b[unit]);
        if (sorted.length === 0) return '-';
        
        for (let i = 0; i < sorted.length - 1; i++) {
            if (val >= sorted[i][unit] && val <= sorted[i+1][unit]) {
                const t = (val - sorted[i][unit]) / (sorted[i+1][unit] - sorted[i][unit]);
                const v1 = sorted[i][targetUnit];
                const v2 = sorted[i+1][targetUnit];
                if (v1 === null || v2 === null) return '-';
                return Math.round(v1 + t * (v2 - v1));
            }
        }
        return '-';
    };

    targets.forEach(t => document.getElementById('res' + t.toUpperCase()).innerText = interpolate(t));
}

// --- QUẢN LÝ VẼ (MOBILE) ---
let toolbarUpdateHandler = null;
let undoStack = [];
let redoStack = [];
let drawingState = {
    isDrawing: false,
    tool: null, // 'pen', 'highlight', 'eraser'
    lastX: 0,
    lastY: 0,
    snapshot: null,
    hasDrawn: false,
    color: '#ef4444',
    size: 3
};
async function openPreview(storageName, originalName) {
    const url = `${API_URL}/uploads/${storageName}`;
    const modal = document.getElementById('previewModal');
    const iframe = document.getElementById('pdfPreviewFrame');
    const mobileViewer = document.getElementById('mobilePdfViewer');
    const mobileTools = document.getElementById('mobileTools');

    document.getElementById('previewTitle').innerText = originalName;
    modal.classList.remove('hidden');
    modal.classList.add('flex');

    // Kiểm tra nếu là mobile (< 768px) thì dùng PDF.js để render
    if (window.innerWidth < 768) {
        iframe.classList.add('hidden');
        mobileViewer.classList.remove('hidden');
        mobileTools.classList.remove('hidden'); // Hiện thanh công cụ
        mobileViewer.innerHTML = '';
        setTool(null); // Reset công cụ về chế độ tay và cập nhật UI

        // --- SETUP VISUAL VIEWPORT FOR TOOLBAR (Đồng bộ thanh công cụ khi zoom) ---
        if (window.visualViewport) {
            toolbarUpdateHandler = () => {
                const vv = window.visualViewport;
                const tool = document.getElementById('mobileTools');
                if (!tool || tool.classList.contains('hidden')) return;

                const scale = 1 / vv.scale; 
                const margin = 24; // Khoảng cách lề dưới (bottom-6 = 24px)
                const distFromBottom = window.innerHeight - (vv.offsetTop + vv.height);

                tool.style.position = 'absolute';
                tool.style.left = `${vv.offsetLeft + vv.width / 2}px`;
                tool.style.top = 'auto';
                tool.style.bottom = `${distFromBottom + (margin * scale)}px`;
                tool.style.transform = `translate(-50%, 0) scale(${scale})`;
                tool.style.transformOrigin = 'bottom center';
            };
            window.visualViewport.addEventListener('resize', toolbarUpdateHandler);
            window.visualViewport.addEventListener('scroll', toolbarUpdateHandler);
            toolbarUpdateHandler(); // Gọi ngay lần đầu
        }

        const loadingIndicator = document.createElement('div');
        loadingIndicator.innerHTML = '<div class="text-white text-center mt-10"><i class="fas fa-spinner fa-spin text-3xl text-safety-orange"></i><br>Đang tải tài liệu...</div>';
        mobileViewer.appendChild(loadingIndicator);

        try {
            const loadingTask = pdfjsLib.getDocument(url);
            const pdf = await loadingTask.promise;
            
            loadingIndicator.remove(); // Xóa loading

            // Render tất cả các trang
            for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
                const page = await pdf.getPage(pageNum);
                
                // Tăng scale (tối thiểu 2.0) để render độ phân giải cao, giúp chữ nét trên màn hình mobile/retina
                const scale = Math.max(window.devicePixelRatio || 1.5, 2.0);
                const viewport = page.getViewport({ scale: scale }); 
                
                // Tạo wrapper chứa cả PDF và lớp vẽ
                const wrapper = document.createElement('div');
                wrapper.className = 'relative shadow-lg mb-4 max-w-full';

                const canvas = document.createElement('canvas');
                const context = canvas.getContext('2d');
                canvas.height = viewport.height;
                canvas.width = viewport.width;
                canvas.className = 'shadow-lg max-w-full h-auto bg-white block'; // Style cho canvas

                // Tạo lớp Canvas để vẽ lên trên
                const drawCanvas = document.createElement('canvas');
                drawCanvas.className = 'drawing-layer absolute inset-0 w-full h-full touch-none pointer-events-none'; // Mặc định không chặn touch để scroll được
                drawCanvas.width = viewport.width;
                drawCanvas.height = viewport.height;
                setupDrawingEvents(drawCanvas); // Gắn sự kiện vẽ

                wrapper.appendChild(canvas);
                wrapper.appendChild(drawCanvas);
                mobileViewer.appendChild(wrapper); // Thêm trực tiếp vào viewer
                
                await page.render({ canvasContext: context, viewport: viewport }).promise;
            }
        } catch (error) {
            console.error(error);
            mobileViewer.innerHTML = '<div class="text-red-500 text-center mt-10">Không thể hiển thị file này.<br>Vui lòng tải về để xem.</div>';
        }
    } else {
        // Desktop: Dùng iframe như cũ
        mobileViewer.classList.add('hidden');
        mobileTools.classList.add('hidden');
        iframe.classList.remove('hidden');
        iframe.src = url;
    }
}

function closePreviewModal() {
    document.getElementById('previewModal').classList.add('hidden');
    document.getElementById('previewModal').classList.remove('flex');
    document.getElementById('pdfPreviewFrame').src = '';
    const mobileViewer = document.getElementById('mobilePdfViewer');
    if (mobileViewer) mobileViewer.innerHTML = ''; // Xóa nội dung để giải phóng bộ nhớ
    
    // Reset công cụ vẽ
    setTool(null);
    document.getElementById('mobileTools').classList.add('hidden');
    undoStack = [];
    redoStack = [];
    document.getElementById('drawingSettings').classList.add('hidden');

    // Cleanup Visual Viewport listeners (Dọn dẹp sự kiện khi đóng)
    if (window.visualViewport && toolbarUpdateHandler) {
        window.visualViewport.removeEventListener('resize', toolbarUpdateHandler);
        window.visualViewport.removeEventListener('scroll', toolbarUpdateHandler);
        toolbarUpdateHandler = null;
    }
    const tool = document.getElementById('mobileTools');
    if (tool) {
        tool.style.position = '';
        tool.style.left = '';
        tool.style.top = '';
        tool.style.bottom = '';
        tool.style.transform = '';
    }
    const btnSettings = document.getElementById('btnSettings');
    if (btnSettings) {
        btnSettings.classList.remove('border-safety-orange', 'bg-gray-600');
        btnSettings.classList.add('border-transparent');
    }
}
function formatBytes(bytes, decimals = 2) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(decimals)) + ' ' + sizes[i];
}

// --- LOGIC VẼ TRÊN MOBILE ---
function toggleDrawingSettings() {
    const panel = document.getElementById('drawingSettings');
    const btn = document.getElementById('btnSettings');
    if (panel.classList.contains('hidden')) {
        panel.classList.remove('hidden');
        btn.classList.add('border-safety-orange', 'bg-gray-600');
        btn.classList.remove('border-transparent');
    } else {
        panel.classList.add('hidden');
        btn.classList.remove('border-safety-orange', 'bg-gray-600');
        btn.classList.add('border-transparent');
    }
}

function updateDrawingSettings() {
    const colorInput = document.getElementById('penColor');
    const sizeInput = document.getElementById('penSize');
    const sizeLabel = document.getElementById('penSizeLabel');

    drawingState.color = colorInput.value;
    drawingState.size = parseInt(sizeInput.value);
    sizeLabel.innerText = `${drawingState.size}px`;
}

function setTool(tool) {
    // Nếu chọn lại công cụ đang dùng thì tắt đi (về chế độ cuộn trang)
    if (drawingState.tool === tool) {
        drawingState.tool = null;
    } else {
        drawingState.tool = tool;
    }

    // Cập nhật UI nút bấm
    const tools = [
        { id: 'btnHand', type: null },
        { id: 'btnPen', type: 'pen' },
        { id: 'btnHighlight', type: 'highlight' },
        { id: 'btnEraser', type: 'eraser' }
    ];
    tools.forEach(t => {
        const btn = document.getElementById(t.id);
        if (btn) {
            if (drawingState.tool === t.type) {
                btn.classList.add('border-safety-orange', 'bg-gray-600');
                btn.classList.remove('border-transparent');
            } else {
                btn.classList.remove('border-safety-orange', 'bg-gray-600');
                btn.classList.add('border-transparent');
            }
        }
    });

    // Cập nhật trạng thái các lớp vẽ (cho phép vẽ hay cho phép cuộn)
    const layers = document.querySelectorAll('.drawing-layer');
    layers.forEach(layer => {
        if (drawingState.tool) {
            layer.classList.remove('pointer-events-none'); // Bật nhận cảm ứng để vẽ
            layer.style.touchAction = 'manipulation'; // Cho phép trình duyệt xử lý Zoom/Pan, nhưng vẫn bắt được sự kiện click/draw
        } else {
            layer.classList.add('pointer-events-none'); // Tắt nhận cảm ứng để cuộn trang
            layer.style.touchAction = 'auto';
        }
    });
}

function undo() {
    if (undoStack.length === 0) return;
    const action = undoStack.pop();
    const ctx = action.canvas.getContext('2d');
    
    // Lưu trạng thái hiện tại vào Redo trước khi Undo
    const currentData = ctx.getImageData(0, 0, action.canvas.width, action.canvas.height);
    redoStack.push({ canvas: action.canvas, data: currentData });

    // Khôi phục
    ctx.putImageData(action.data, 0, 0);
}

function redo() {
    if (redoStack.length === 0) return;
    const action = redoStack.pop();
    const ctx = action.canvas.getContext('2d');

    // Lưu trạng thái hiện tại vào Undo trước khi Redo
    const currentData = ctx.getImageData(0, 0, action.canvas.width, action.canvas.height);
    undoStack.push({ canvas: action.canvas, data: currentData });

    // Khôi phục
    ctx.putImageData(action.data, 0, 0);
}

function setupDrawingEvents(canvas) {
    const ctx = canvas.getContext('2d');

    // Hàm lấy tọa độ chính xác trên canvas đã bị scale CSS
    const getPos = (e) => {
        const rect = canvas.getBoundingClientRect();
        const scaleX = canvas.width / rect.width;
        const scaleY = canvas.height / rect.height;
        
        const clientX = e.touches ? e.touches[0].clientX : e.clientX;
        const clientY = e.touches ? e.touches[0].clientY : e.clientY;

        return {
            x: (clientX - rect.left) * scaleX,
            y: (clientY - rect.top) * scaleY
        };
    };

    const startDraw = (e) => {
        if (!drawingState.tool) return;

        // Nếu là cảm ứng và có nhiều hơn 1 ngón tay (đang zoom/pan), bỏ qua để trình duyệt xử lý
        if (e.touches && e.touches.length > 1) {
            drawingState.isDrawing = false;
            return;
        }

        // Lưu trạng thái trước khi vẽ để Undo
        drawingState.snapshot = ctx.getImageData(0, 0, canvas.width, canvas.height);
        drawingState.hasDrawn = false;

        // Không gọi e.preventDefault() ở đây để trình duyệt vẫn có thể nhận diện cử chỉ zoom (2 ngón) lúc bắt đầu
        drawingState.isDrawing = true;
        const pos = getPos(e);
        drawingState.lastX = pos.x;
        drawingState.lastY = pos.y;
    };

    const draw = (e) => {
        if (!drawingState.isDrawing || !drawingState.tool) return;

        // Nếu đang vẽ mà đặt thêm ngón tay thứ 2 -> dừng vẽ để zoom
        if (e.touches && e.touches.length > 1) {
            drawingState.isDrawing = false;
            return;
        }

        if (e.cancelable) e.preventDefault(); // Chỉ chặn scroll khi chắc chắn đang vẽ (di chuyển 1 ngón)
        
        drawingState.hasDrawn = true; // Đánh dấu là đã có vẽ
        const pos = getPos(e);
        ctx.beginPath();
        ctx.moveTo(drawingState.lastX, drawingState.lastY);
        ctx.lineTo(pos.x, pos.y);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        if (drawingState.tool === 'pen') {
            ctx.strokeStyle = drawingState.color;
            ctx.lineWidth = drawingState.size;
            ctx.globalCompositeOperation = 'source-over';
        } else if (drawingState.tool === 'highlight') {
            // Chuyển hex sang rgba để có độ trong suốt
            const hex = drawingState.color;
            const r = parseInt(hex.slice(1, 3), 16);
            const g = parseInt(hex.slice(3, 5), 16);
            const b = parseInt(hex.slice(5, 7), 16);
            ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, 0.4)`;
            ctx.lineWidth = drawingState.size * 5; // Highlight to hơn bút thường
            ctx.globalCompositeOperation = 'multiply'; // Chế độ hòa trộn để không che chữ
        } else if (drawingState.tool === 'eraser') {
            ctx.lineWidth = drawingState.size * 5;
            ctx.globalCompositeOperation = 'destination-out'; // Xóa pixel
        }

        ctx.stroke();
        drawingState.lastX = pos.x;
        drawingState.lastY = pos.y;
    };

    const stopDraw = () => { 
        if (drawingState.isDrawing && drawingState.hasDrawn && drawingState.snapshot) {
            undoStack.push({ canvas: canvas, data: drawingState.snapshot });
            redoStack = []; // Xóa lịch sử Redo khi có hành động mới
        }
        drawingState.isDrawing = false; 
        drawingState.snapshot = null;
    };

    // Hỗ trợ cả Touch (Mobile) và Mouse (PC giả lập)
    canvas.addEventListener('touchstart', startDraw, { passive: false });
    canvas.addEventListener('touchmove', draw, { passive: false });
    canvas.addEventListener('touchend', stopDraw);
    
    canvas.addEventListener('mousedown', startDraw);
    canvas.addEventListener('mousemove', draw);
    canvas.addEventListener('mouseup', stopDraw);
    canvas.addEventListener('mouseout', stopDraw);
}

// --- SIDEBAR MOBILE ---
function toggleSidebar() {
    const sidebar = document.getElementById('sidebar');
    const overlay = document.getElementById('sidebarOverlay');
    
    if (sidebar.classList.contains('-translate-x-full')) {
        sidebar.classList.remove('-translate-x-full');
        overlay.classList.remove('hidden');
    } else {
        sidebar.classList.add('-translate-x-full');
        overlay.classList.add('hidden');
    }
}

// --- SỰ KIỆN PHÍM ESC (BACK / CLOSE / UNSELECT) ---
document.addEventListener('keydown', (e) => {
    // Chỉ xử lý khi nhấn phím ESC
    if (e.key === 'Escape') {
        
        // 0. Ưu tiên: Đóng Modal Converter
        const converterModal = document.getElementById('converterModal');
        if (converterModal && !converterModal.classList.contains('hidden')) {
            closeConverterModal();
            return;
        }

        // 0.0.1 Đóng Modal Hardness
        const hardnessModal = document.getElementById('hardnessModal');
        if (hardnessModal && !hardnessModal.classList.contains('hidden')) {
            closeHardnessModal();
            return;
        }

        // 0.1. Đóng Modal Calculator
        const calculatorModal = document.getElementById('calculatorModal');
        if (calculatorModal && !calculatorModal.classList.contains('hidden')) {
            closeCalculatorModal();
            return;
        }

        // 1. Ưu tiên cao nhất: Đóng Modal Xem trước (Preview)
        const previewModal = document.getElementById('previewModal');
        if (previewModal && !previewModal.classList.contains('hidden')) {
            closePreviewModal();
            return; // Dừng lại, không làm các việc bên dưới
        }

        // 2. Đóng Modal Upload
        const uploadModal = document.getElementById('uploadModal');
        if (uploadModal && !uploadModal.classList.contains('hidden')) {
            closeUploadModal();
            return;
        }

        // 3. Đóng Modal Chỉnh sửa
        const editModal = document.getElementById('editModal');
        if (editModal && !editModal.classList.contains('hidden')) {
            closeEditModal();
            return;
        }

        // 4. Nếu không có Modal nào mở -> Hủy chọn file (Clear Selection)
        if (State.selectedIds.length > 0) {
            App.clearSelection();
            return;
        }

        // 5. Nếu đang gõ ở ô Tìm kiếm -> Thoát ra (Blur)
        const searchInput = document.getElementById('searchInput');
        if (document.activeElement === searchInput) {
            searchInput.blur(); // Bỏ trỏ chuột khỏi ô tìm kiếm
            return;
        }
    }
});

// --- DARK MODE ---
function toggleDarkMode() {
    if (document.documentElement.classList.contains('dark')) {
        document.documentElement.classList.remove('dark');
        localStorage.setItem('theme', 'light');
    } else {
        document.documentElement.classList.add('dark');
        localStorage.setItem('theme', 'dark');
    }
    
    // Đồng bộ theme cho iframe Calculator
    const calculatorFrame = document.querySelector('#calculatorModal iframe');
    if (calculatorFrame && calculatorFrame.contentWindow) {
        calculatorFrame.contentWindow.postMessage({ type: 'theme', theme: localStorage.getItem('theme') }, '*');
    }

    updateDarkModeIcon();
}

function updateDarkModeIcon() {
    const icon = document.getElementById('darkModeIcon');
    if (icon) {
        if (document.documentElement.classList.contains('dark')) icon.className = 'fas fa-sun text-yellow-400';
        else icon.className = 'fas fa-moon';
    }
}

// --- CHAT BOX FUNCTIONALITY với Google Gemini AI ---
let isChatBoxOpen = false;

// Function để load và hiển thị request count
async function loadRequestCount() {
    try {
        const response = await fetch(`${API_URL}/api/request-count`);
        const data = await response.json();
        
        const countElement = document.getElementById('requestCount');
        const limitElement = document.getElementById('requestLimit');
        const remainingElement = document.getElementById('remainingRequests');
        const badgeElement = document.getElementById('requestCountBadge');
        
        if (countElement) {
            countElement.textContent = data.used || 0;
        }
        if (limitElement) {
            limitElement.textContent = data.limit || 1500;
        }
        if (remainingElement) {
            const remaining = data.remaining || data.limit || 1500;
            remainingElement.textContent = remaining;
            
            // Đổi màu badge dựa trên số còn lại
            if (badgeElement) {
                const baseClasses = 'text-white text-xs px-3 py-1.5 rounded-full flex items-center gap-1.5 cursor-default';
                
                if (remaining <= 0) {
                    badgeElement.className = `bg-red-500 hover:bg-red-600 ${baseClasses}`;
                    badgeElement.title = `⚠️ Đã hết quota! Đã dùng ${data.used || 0}/${data.limit || 1500} requests hôm nay`;
                } else if (remaining < 100) {
                    badgeElement.className = `bg-yellow-500 hover:bg-yellow-600 ${baseClasses}`;
                    badgeElement.title = `⚠️ Còn ${remaining} request. Sắp hết quota! Đã dùng ${data.used || 0}/${data.limit || 1500}`;
                } else if (remaining < 300) {
                    badgeElement.className = `bg-orange-500 hover:bg-orange-600 ${baseClasses}`;
                    badgeElement.title = `Còn ${remaining} request. Đã dùng ${data.used || 0}/${data.limit || 1500}`;
                } else {
                    badgeElement.className = `bg-secondary/80 hover:bg-secondary ${baseClasses}`;
                    badgeElement.title = `Request API hôm nay: Đã dùng ${data.used || 0}/${data.limit || 1500} (còn lại: ${remaining})`;
                }
            }
        }
    } catch (err) {
        console.error('Lỗi load request count:', err);
    }
}

// Update request count mỗi 30 giây
setInterval(loadRequestCount, 30000);

function toggleChatBox() {
    const chatBox = document.getElementById('chatBox');
    const chatToggleBtn = document.getElementById('chatToggleBtn');
    const chatNotification = document.getElementById('chatNotification');
    
    if (isChatBoxOpen) {
        chatBox.classList.add('hidden');
        chatToggleBtn.classList.remove('hidden');
        isChatBoxOpen = false;
    } else {
        chatBox.classList.remove('hidden');
        chatToggleBtn.classList.add('hidden');
        isChatBoxOpen = true;
        chatNotification?.classList.add('hidden');
        // Load danh sách file vào dropdown
        loadFilesForChat();
        // Focus vào input khi mở chat box
        setTimeout(() => {
            document.getElementById('chatInput')?.focus();
        }, 100);
    }
}

// Load danh sách file vào dropdown chat
function loadFilesForChat() {
    const select = document.getElementById('chatFileSelect');
    if (!select) return;
    
    fetch(`${API_URL}/files`)
        .then(res => res.json())
        .then(files => {
            // Giữ lại option "Tất cả PDF"
            select.innerHTML = '<option value="">Tất cả PDF</option>';
            // Thêm các file có textContent
            files.filter(f => f.textContent && f.textContent.trim() !== '').forEach(file => {
                const option = document.createElement('option');
                option.value = file.id;
                option.textContent = file.originalName;
                select.appendChild(option);
            });
        })
        .catch(err => console.error('Lỗi load files cho chat:', err));
}

async function sendChatMessage(event) {
    event.preventDefault();
    
    const chatInput = document.getElementById('chatInput');
    const chatMessages = document.getElementById('chatMessages');
    const chatSendBtn = document.getElementById('chatSendBtn');
    const fileSelect = document.getElementById('chatFileSelect');
    const message = chatInput.value.trim();
    
    if (!message) return;
    
    // Hiển thị message của user
    const userMessageDiv = document.createElement('div');
    userMessageDiv.className = 'flex items-start gap-2 justify-end';
    const selectedFile = fileSelect?.value ? fileSelect.options[fileSelect.selectedIndex].text : 'Tất cả PDF';
    userMessageDiv.innerHTML = `
        <div class="flex-1 bg-secondary text-white p-3 rounded-lg shadow-sm max-w-[80%] text-right">
            ${fileSelect?.value ? `<div class="text-xs opacity-75 mb-1">📄 ${escapeHtml(selectedFile)}</div>` : ''}
            <p class="text-sm">${escapeHtml(message)}</p>
        </div>
        <div class="w-8 h-8 rounded-full bg-gray-400 flex items-center justify-center flex-shrink-0">
            <i class="fas fa-user text-white text-xs"></i>
        </div>
    `;
    chatMessages.appendChild(userMessageDiv);
    
    // Clear input và disable button
    chatInput.value = '';
    chatSendBtn.disabled = true;
    chatSendBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i>';
    
    // Scroll xuống cuối
    chatMessages.scrollTop = chatMessages.scrollHeight;
    
    // Hiển thị typing indicator
    const typingDiv = document.createElement('div');
    typingDiv.id = 'typingIndicator';
    typingDiv.className = 'flex items-start gap-2';
    typingDiv.innerHTML = `
        <div class="w-8 h-8 rounded-full bg-primary flex items-center justify-center flex-shrink-0">
            <i class="fas fa-robot text-white text-sm"></i>
        </div>
        <div class="flex-1 bg-white dark:bg-gray-800 p-3 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700">
            <div class="flex gap-1">
                <div class="w-2 h-2 bg-gray-400 rounded-full animate-bounce"></div>
                <div class="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style="animation-delay: 0.2s"></div>
                <div class="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style="animation-delay: 0.4s"></div>
            </div>
        </div>
    `;
    chatMessages.appendChild(typingDiv);
    chatMessages.scrollTop = chatMessages.scrollHeight;
    
    try {
        // Gọi API chat với fileId nếu có
        const requestBody = { message: message };
        if (fileSelect?.value) {
            requestBody.fileId = parseInt(fileSelect.value);
        }
        
        const response = await fetch(`${API_URL}/api/chat`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(requestBody)
        });
        
        const data = await response.json();
        
        // Xóa typing indicator
        typingDiv.remove();
        
        // Kiểm tra nếu response không thành công
        if (!response.ok) {
            throw new Error(data.message || `Lỗi ${response.status}: ${response.statusText}`);
        }
        
        // Cập nhật request count nếu có
        if (data.requestCount !== undefined || data.remainingRequests !== undefined) {
            // Reload toàn bộ stats để đảm bảo đồng bộ
            await loadRequestCount();
        }
        
        // Hiển thị response từ AI
        const aiMessageDiv = document.createElement('div');
        aiMessageDiv.className = 'flex items-start gap-2';
        aiMessageDiv.innerHTML = `
            <div class="w-8 h-8 rounded-full bg-primary flex items-center justify-center flex-shrink-0">
                <i class="fas fa-robot text-white text-sm"></i>
            </div>
            <div class="flex-1 bg-white dark:bg-gray-800 p-3 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700">
                <p class="text-sm text-primary dark:text-white whitespace-pre-wrap">${escapeHtml(data.response || 'Xin lỗi, tôi không thể trả lời lúc này.')}</p>
            </div>
        `;
        chatMessages.appendChild(aiMessageDiv);
        
        // Scroll xuống cuối
        chatMessages.scrollTop = chatMessages.scrollHeight;
        
        // Hiển thị notification nếu chat box đang đóng
        if (!isChatBoxOpen) {
            const chatNotification = document.getElementById('chatNotification');
            if (chatNotification) chatNotification.classList.remove('hidden');
        }
    } catch (error) {
        console.error('Lỗi chat:', error);
        
        // Xóa typing indicator
        typingDiv.remove();
        
        // Lấy thông báo lỗi chi tiết
        let errorMessage = 'Xin lỗi, đã xảy ra lỗi khi kết nối với AI. Vui lòng thử lại sau.';
        if (error.message) {
            errorMessage = error.message;
        }
        
        // Hiển thị lỗi với thông báo cụ thể
        const errorDiv = document.createElement('div');
        errorDiv.className = 'flex items-start gap-2';
        errorDiv.innerHTML = `
            <div class="w-8 h-8 rounded-full bg-red-500 flex items-center justify-center flex-shrink-0">
                <i class="fas fa-exclamation-triangle text-white text-sm"></i>
            </div>
            <div class="flex-1 bg-red-50 dark:bg-red-900/20 p-3 rounded-lg shadow-sm border border-red-200 dark:border-red-800">
                <p class="text-sm text-red-600 dark:text-red-400 font-bold mb-1">⚠️ Lỗi kết nối</p>
                <p class="text-sm text-red-600 dark:text-red-400 whitespace-pre-wrap">${escapeHtml(errorMessage)}</p>
            </div>
        `;
        chatMessages.appendChild(errorDiv);
        chatMessages.scrollTop = chatMessages.scrollHeight;
    } finally {
        // Re-enable button
        chatSendBtn.disabled = false;
        chatSendBtn.innerHTML = '<i class="fas fa-paper-plane"></i>';
        chatInput.focus();
    }
}

// Helper function để escape HTML
function escapeHtml(text) {
    const map = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    };
    return text.replace(/[&<>"']/g, m => map[m]);
}

// Expose functions to global scope for HTML onclick handlers
window.toggleChatBox = toggleChatBox;
window.sendChatMessage = sendChatMessage;

// Load files khi load trang và sau mỗi lần upload file mới
document.addEventListener('DOMContentLoaded', () => {
    // Load files cho chat dropdown
    loadFilesForChat();
    
    // Load request count khi mở trang
    loadRequestCount();
    
    // Cho phép gửi message bằng Enter
    const chatInput = document.getElementById('chatInput');
    if (chatInput) {
        chatInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendChatMessage(e);
            }
        });
    }
});
