@echo off

echo Starting Docker container...
docker start mysql-db

echo Starting Flask backend...
start cmd /k "cd /d D:\code\nurodesk\server && venv\Scripts\activate.bat && python3 index.py"

echo Starting React frontend...
start cmd /k "cd /d D:\code\nurodesk\client && npm run dev"

echo All startup commands executed!
pause