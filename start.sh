#!/bin/bash

# Script khởi động Smart PDF Storage trên macOS
# Double-click file này hoặc chạy: ./start.sh

# Lấy đường dẫn thư mục chứa script
DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
cd "$DIR"

echo "🚀 Đang khởi động Smart PDF Storage..."
echo "📁 Thư mục: $DIR"
echo ""

# Kiểm tra Node.js
if ! command -v node &> /dev/null; then
    echo "❌ Node.js chưa được cài đặt!"
    echo "📥 Vui lòng cài đặt Node.js từ: https://nodejs.org/"
    read -p "Nhấn Enter để thoát..."
    exit 1
fi

echo "✅ Node.js version: $(node --version)"
echo ""

# Kiểm tra node_modules
if [ ! -d "node_modules" ]; then
    echo "📦 Đang cài đặt dependencies..."
    npm install
    echo ""
fi

# Kiểm tra port 3000 có đang được sử dụng không
if lsof -Pi :3000 -sTCP:LISTEN -t >/dev/null 2>&1 ; then
    echo "⚠️  Port 3000 đang được sử dụng. Đang dừng process cũ..."
    pkill -f "node app.js" 2>/dev/null
    sleep 2
fi

# Khởi động server
echo "🌐 Đang khởi động server..."
echo ""
node app.js &

# Đợi server khởi động
sleep 3

# Mở browser
echo "🌍 Đang mở trình duyệt..."
open http://localhost:3000

echo ""
echo "✅ Server đã khởi động!"
echo "📍 URL: http://localhost:3000"
echo ""
echo "💡 Để dừng server, nhấn Ctrl+C hoặc đóng terminal này"
echo ""

# Giữ terminal mở để xem logs
wait
