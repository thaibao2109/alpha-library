const API_URL = 'http://localhost:3000';
let currentFiles = [];
let selectedFileIds = new Set(); // Lưu các ID file được chọn để gộp
let currentCategory = 'All';

// --- INIT ---
document.addEventListener('DOMContentLoaded', () => {
    fetchFiles();
    
    // Hiển thị tên file khi chọn trong modal
    document.getElementById('pdfFile').addEventListener('change', (e) => {
        const name = e.target.files[0]?.name || '';
        document.getElementById('fileNameDisplay').textContent = name;
    });

    // Tìm kiếm
    document.getElementById('searchInput').addEventListener('input', (e) => {
        fetchFiles(e.target.value, currentCategory);
    });
});

// --- FETCH DATA ---
async function fetchFiles(search = '', category = 'All') {
    try {
        const res = await fetch(`${API_URL}/files?search=${search}&category=${category}`);
        currentFiles = await res.json();
        renderFiles();
    } catch (error) {
        console.error(error);
    }
}

// --- RENDER (HIỂN THỊ) ---
// --- RENDER (HIỂN THỊ) - ĐÃ CẬP NHẬT NÚT SỬA ---
function renderFiles() {
    const grid = document.getElementById('fileGrid');
    grid.innerHTML = '';
    
    // Lưu ý: Ta KHÔNG dùng selectedFileIds.clear() để giữ lại các file đã chọn khi chuyển tab
    
    updateMergeButton(); // Cập nhật nút Gộp

    if (currentFiles.length === 0) {
        grid.innerHTML = '<div class="col-span-full text-center text-gray-500 py-10">Không có dữ liệu.</div>';
        return;
    }

    currentFiles.forEach(file => {
        const isSelected = selectedFileIds.has(file.id);
        
        // Màu sắc tag
        let tagColor = 'bg-gray-600';
        if(file.category === 'Washer' || file.category === 'Bolt' || file.category === 'Nut') tagColor = 'bg-yellow-600';
        if(file.category === 'TieuChuan') tagColor = 'bg-blue-600';
        if(file.category === 'Merged') tagColor = 'bg-purple-600';

        const card = document.createElement('div');
        card.className = `bg-industrial-800 rounded-lg border border-gray-700 shadow-lg hover:shadow-orange-500/20 transition relative group overflow-hidden ${isSelected ? 'ring-2 ring-purple-500' : ''}`;
        
        card.innerHTML = `
            <div class="absolute top-2 left-2 z-10">
                <input type="checkbox" class="w-5 h-5 cursor-pointer accent-purple-500" 
                    onchange="toggleSelection(${file.id}, this)" ${isSelected ? 'checked' : ''}>
            </div>

            <div class="p-4 cursor-pointer" onclick="openPreview('${file.storageName}', '${file.originalName}')">
                <div class="flex items-center justify-center h-32 bg-industrial-900 rounded bolt-hole mb-3 text-gray-600 group-hover:text-gray-400 transition">
                    <i class="fas fa-file-pdf text-5xl"></i>
                </div>
                <h4 class="text-white font-bold truncate mb-1" title="${file.originalName}">${file.originalName}</h4>
                <div class="flex justify-between items-center mt-2">
                    <span class="text-xs text-white px-2 py-1 rounded ${tagColor}">${file.category}</span>
                    <span class="text-xs text-gray-500">${formatBytes(file.fileSize)}</span>
                </div>
                <div class="text-xs text-gray-600 mt-1">${new Date(file.uploadDate).toLocaleDateString()}</div>
            </div>

            <div class="bg-industrial-700 p-2 flex justify-between items-center border-t border-gray-600">
                
                <button onclick="openEditModal(${file.id}, '${file.originalName}', '${file.category}')" class="text-gray-400 hover:text-yellow-400 text-sm px-2" title="Sửa thông tin">
                    <i class="fas fa-pen"></i>
                </button>

                <button onclick="deleteFile(${file.id})" class="text-gray-400 hover:text-red-500 text-sm px-2" title="Xóa">
                    <i class="fas fa-trash"></i>
                </button>
                
                <a href="${API_URL}/uploads/${file.storageName}" download="${file.originalName}" class="text-tech-blue hover:text-white text-sm px-2" title="Tải xuống">
                    <i class="fas fa-download"></i>
                </a>
            </div>
        `;
        grid.appendChild(card);
    });
}

// --- ACTIONS ---

// 1. Filter Category
function filterCategory(cat) {
    currentCategory = cat;
    document.getElementById('currentFilterLabel').innerText = cat === 'All' ? 'Tất cả tài liệu' : `Danh mục: ${cat}`;
    
    // Active style cho sidebar
    document.querySelectorAll('.cat-btn').forEach(btn => {
        btn.classList.remove('text-safety-orange', 'border-safety-orange', 'bg-gray-700', 'border-r-4');
        btn.classList.add('border-transparent');
    });
    event.currentTarget.classList.remove('border-transparent');
    event.currentTarget.classList.add('text-safety-orange', 'border-r-4', 'border-safety-orange', 'bg-gray-700');

    fetchFiles('', cat);
}

// 2. Upload
const uploadForm = document.getElementById('uploadForm');
uploadForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const formData = new FormData();
    formData.append('pdfFile', document.getElementById('pdfFile').files[0]);
    formData.append('category', document.getElementById('categorySelect').value);

    try {
        const res = await fetch(`${API_URL}/upload`, { method: 'POST', body: formData });
        if (res.ok) {
            closeUploadModal();
            fetchFiles('', currentCategory);
            uploadForm.reset();
            document.getElementById('fileNameDisplay').textContent = '';
        } else {
            alert('Lỗi upload!');
        }
    } catch (err) { console.error(err); }
});

// 3. Gộp file (Merge)
function toggleSelection(id, checkbox) {
    if (checkbox.checked) selectedFileIds.add(id);
    else selectedFileIds.delete(id);
    updateMergeButton();
}

function updateMergeButton() {
    const btnMerge = document.getElementById('mergeBtn');
    const btnClear = document.getElementById('clearSelectionBtn');
    
    if (selectedFileIds.size >= 1) {
        // Hiện nút Hủy chọn nếu có ít nhất 1 file
        btnClear.classList.remove('hidden');
    } else {
        btnClear.classList.add('hidden');
    }

    if (selectedFileIds.size >= 2) {
        // Hiện nút Gộp nếu có ít nhất 2 file
        btnMerge.classList.remove('hidden');
        btnMerge.innerText = `Gộp ${selectedFileIds.size} File`;
    } else {
        btnMerge.classList.add('hidden');
    }
}

async function mergeSelectedFiles() {
    if (!confirm(`Bạn muốn gộp ${selectedFileIds.size} file đã chọn thành 1 file mới?`)) return;

    try {
        const res = await fetch(`${API_URL}/merge`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ids: Array.from(selectedFileIds) })
        });
        const data = await res.json();
        if (res.ok) {
            alert('Gộp thành công! File mới nằm trong mục "File đã gộp".');
            selectedFileIds.clear();
            updateMergeButton();
            fetchFiles('', 'Merged'); // Chuyển sang tab Merged để xem
            
            // Kích hoạt tab Merged trên sidebar (UI trick)
            filterCategory('Merged'); 
        } else {
            alert('Lỗi: ' + data.message);
        }
    } catch (err) { alert('Lỗi kết nối'); }
}

// 4. Delete
async function deleteFile(id) {
    if (confirm('Xóa vĩnh viễn file này?')) {
        await fetch(`${API_URL}/delete/${id}`, { method: 'DELETE' });
        
        // THÊM DÒNG NÀY: Xóa ID khỏi danh sách chọn nếu có
        selectedFileIds.delete(id);
        
        fetchFiles('', currentCategory);
    }
}

// --- MODALS & UTILS ---
function openUploadModal() { document.getElementById('uploadModal').classList.remove('hidden'); document.getElementById('uploadModal').classList.add('flex'); }
function closeUploadModal() { document.getElementById('uploadModal').classList.add('hidden'); document.getElementById('uploadModal').classList.remove('flex'); }

function openPreview(storageName, originalName) {
    const url = `${API_URL}/uploads/${storageName}`;
    document.getElementById('pdfPreviewFrame').src = url;
    document.getElementById('previewTitle').innerText = originalName;
    document.getElementById('previewModal').classList.remove('hidden');
    document.getElementById('previewModal').classList.add('flex');
}
function closePreviewModal() {
    document.getElementById('previewModal').classList.add('hidden');
    document.getElementById('previewModal').classList.remove('flex');
    document.getElementById('pdfPreviewFrame').src = '';
}

function formatBytes(bytes, decimals = 2) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(decimals)) + ' ' + sizes[i];
}
// Hàm mới: Hủy chọn tất cả
function clearSelection() {
    selectedFileIds.clear();
    renderFiles(); // Vẽ lại giao diện để bỏ các dấu tick
}
// --- CHỨC NĂNG EDIT (SỬA) ---

// 1. Mở Modal và điền thông tin cũ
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

// 2. Xử lý khi bấm Lưu
document.getElementById('editForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const id = document.getElementById('editFileId').value;
    const newName = document.getElementById('editFileName').value;
    const newCategory = document.getElementById('editFileCategory').value;

    try {
        const res = await fetch(`${API_URL}/update/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ newName, newCategory })
        });

        if (res.ok) {
            alert('Cập nhật thành công!');
            closeEditModal();
            fetchFiles('', currentCategory); // Tải lại danh sách
        } else {
            alert('Lỗi cập nhật!');
        }
    } catch (error) {
        console.error(error);
        alert('Lỗi kết nối server');
    }
});