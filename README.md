# GEMA SIGEG 2.0 — Visualización 3D Geomecánica (React + FastAPI)

Plataforma web desacoplada de alto rendimiento para visualización 3D de sondajes diamantinos, logueo litológico (`LITO1 | LITO2 | LITO3`), topografía DXF/XYZ y caracterización geomecánica de ensayos especiales (`UCS`, `CE`, `TI`, `CD`, `TX`, `PF`), alineada visual y funcionalmente al estándar **GEMA SIGEG 2.0** (`GEMA-Ensayos_Especiales`).

## Arquitectura

- **`frontend/`**: React 19 + Vite 8 + Tailwind CSS 3.4 + TypeScript + Zustand + Three.js (`InstancedMesh` keep-alive). Desplegable en **Netlify** con cero carga sobre el VPS para UI/WebGL/gráficos.
- **`backend/`**: Python 3.11 + FastAPI + `pyodbc` + `pandas` + `scipy`. Rutas síncronas ejecutadas en threadpool, compresión `GZip`, caché compartido inmutable por proyecto y overrides aislados por sesión (`X-Session-Id` LRU). Desplegable en **AlphaVPS** con Docker (`msodbcsql17`) y Caddy (`gema_proxy`).

## Inicio Rápido en Local

### 1. Backend FastAPI (`:8004`)
```powershell
cd backend
copy .env.example .env   # Configurar credenciales SQL Server
.\venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8004 --reload
```

### 2. Frontend Vite (`:5176`)
```powershell
cd frontend
copy .env.example .env   # Configurar VITE_ENSAYOS_ESPECIALES_URL si aplica
npm install --legacy-peer-deps
npm run dev
```

O ejecutar directamente `iniciar_plataforma.bat` en Windows.

## Pruebas

- **Backend (`pytest`)**: `cd backend && .\venv\Scripts\python.exe -m pytest -v tests\test_api.py`
- **Frontend (`vitest` + `tsc -b` + `vite build`)**: `cd frontend && npm run test && npm run build`

## Despliegue

- **Frontend (Netlify)**: carpeta base `frontend/`, comando `npm run build`, publicación `dist/` (`frontend/netlify.toml` incluido). Configurar en Netlify:
  - `VITE_API_BASE_URL=https://visualizacion-3d.mapeogema.dpdns.org`
  - `VITE_ENSAYOS_ESPECIALES_URL=<url-ensayos-especiales>`
- **Backend (AlphaVPS)**: `docker-compose.yml` expone `127.0.0.1:8004:8004` conectado a la red `gema_proxy` y automatizado mediante `.github/workflows/deploy-backend.yml`. Configurar en `backend/.env` del VPS `CORS_ORIGINS` con la URL de producción de Netlify.
