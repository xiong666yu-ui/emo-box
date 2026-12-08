@echo off
chcp 65001 >nul
echo 正在启动 EMO-BOX 1:1 3D 双板自动直连主控服务 (http://localhost:8000)...
start "" "http://localhost:8000"
python "%~dp0server.py"
