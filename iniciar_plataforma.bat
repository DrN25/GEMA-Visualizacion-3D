@echo off
chcp 65001 >nul
setlocal EnableExtensions
title GEMA SIGEG 2.0 - Visualizacion 3D (Local)

set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"

echo =======================================================================
echo       GEMA - VISUALIZACION 3D (FastAPI + React Vite en Localhost)
echo =======================================================================
echo.

echo [1/4] Verificando Python y Node.js...
where python >nul 2>nul
if %errorlevel% neq 0 (
    echo ERROR: Python no esta instalado o no fue agregado al PATH.
    pause
    exit /b 1
)
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo ERROR: Node.js no esta instalado o no fue agregado al PATH.
    pause
    exit /b 1
)

echo [2/4] Verificando entorno Backend (venv, requirements.txt, .env)...
pushd "%ROOT%\backend"
if not exist ".env" if exist ".env.example" copy /y ".env.example" ".env" >nul
if not exist "venv\Scripts\python.exe" (
    echo Creando entorno virtual Python [venv]...
    python -m venv venv
    if %errorlevel% neq 0 (
        popd
        echo ERROR creando venv.
        pause
        exit /b 1
    )
    echo Instalando dependencias Python [requirements.txt]...
    call venv\Scripts\python.exe -m pip install --upgrade pip >nul 2>&1
    call venv\Scripts\python.exe -m pip install -r requirements.txt
    if %errorlevel% neq 0 (
        popd
        echo ERROR instalando requirements.txt.
        pause
        exit /b 1
    )
) else (
    call venv\Scripts\python.exe -c "import fastapi, uvicorn, pandas, scipy, openpyxl, pyodbc" >nul 2>nul
    if %errorlevel% neq 0 (
        echo Completando dependencias Python faltantes...
        call venv\Scripts\python.exe -m pip install -r requirements.txt
        if %errorlevel% neq 0 (
            popd
            echo ERROR instalando requirements.txt.
            pause
            exit /b 1
        )
    )
)
popd

echo [3/4] Verificando entorno Frontend (node_modules, .env)...
pushd "%ROOT%\frontend"
if not exist ".env" if exist ".env.example" copy /y ".env.example" ".env" >nul
if not exist "node_modules\.bin\vite.cmd" (
    echo Instalando dependencias Node.js [npm install]...
    call npm.cmd install --no-audit --no-fund
    if %errorlevel% neq 0 (
        popd
        echo ERROR instalando dependencias de frontend.
        pause
        exit /b 1
    )
)
popd

echo [4/4] Liberando puertos 8004 y 5176 e iniciando servidores...
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":8004 " ^| findstr LISTENING') do taskkill /t /f /pid %%a >nul 2>&1
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":5176 " ^| findstr LISTENING') do taskkill /t /f /pid %%a >nul 2>&1

start "GEMA Vis3D Backend (8004)" /D "%ROOT%\backend" cmd /k venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8004
start "GEMA Vis3D Frontend (5176)" /D "%ROOT%\frontend" cmd /k npm.cmd run dev -- --host 127.0.0.1 --port 5176

echo.
echo Servicios iniciados:
echo   - Frontend: http://127.0.0.1:5176
echo   - Backend:  http://127.0.0.1:8004/api/health
echo.
timeout /t 4 /nobreak >nul 2>&1
start "" "http://127.0.0.1:5176"

echo Presiona ENTER en esta ventana para apagar ambos servidores...
pause >nul

echo Apagando servidores locales...
taskkill /fi "WINDOWTITLE eq GEMA Vis3D Frontend (5176)*" /t /f >nul 2>&1
taskkill /fi "WINDOWTITLE eq GEMA Vis3D Backend (8004)*" /t /f >nul 2>&1
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":5176 " ^| findstr LISTENING') do taskkill /t /f /pid %%a >nul 2>&1
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":8004 " ^| findstr LISTENING') do taskkill /t /f /pid %%a >nul 2>&1
echo Listo.
