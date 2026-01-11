@echo off
title PDF Manager Server
echo Dang khoi dong ung dung... vui long doi!

:: Mở trình duyệt trước
start http://localhost:3000

:: Chạy server Node.js
:: Dấu chấm (.) nghĩa là chạy ngay tại thư mục này
node app.js

pause