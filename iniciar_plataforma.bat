@echo off
echo ========================================================
echo   GEMA SIGEG 2.0 - Visualizacion 3D (React + FastAPI)
echo ========================================================
echo.
start "GEMA Vis3D Backend (8004)" cmd /k "cd /d %~dp0backend && venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8004 --reload"
start "GEMA Vis3D Frontend (5176)" cmd /k "cd /d %~dp0frontend && npm run dev"
echo Servicios iniciados:
echo   - Frontend: http://127.0.0.1:5176
echo   - Backend:  http://127.0.0.1:8004/api/health
