# GEMA — Visualización 3D Geomecánica (React + FastAPI)

Plataforma web desacoplada de alto rendimiento para visualización 3D de sondajes diamantinos, logueo litológico (`LITO1 | LITO2 | LITO3`), topografía DXF/XYZ y caracterización geomecánica de ensayos especiales (`UCS`, `CE`, `TI`, `CD`, `TX`, `PF`).

## Arquitectura

- **`frontend/`**: React 19 + Vite 8 + Tailwind CSS 3.4 + TypeScript + Zustand + Three.js (`InstancedMesh` keep-alive). Desplegable en **Netlify** con cero carga sobre la VPS para UI/WebGL/gráficos.
- **`backend/`**: Python 3.11 + FastAPI + `pyodbc` + `pandas` + `scipy`. Rutas síncronas ejecutadas en threadpool, compresión `GZip`, caché compartido inmutable por proyecto y overrides aislados por sesión (`X-Session-Id` LRU). Desplegable en **AlphaVPS** con Docker (`msodbcsql17`) y Caddy (`gema_proxy`).

## Mapa de Puertos GEMA en AlphaVPS

| App GEMA | Puerto interno VPS | Contenedor | Dominio API |
|---|---|---|---|
| Logueo | `8000` | `gema-logueo-backend` | `https://api-logueo.mapeogema.dpdns.org` |
| Mapeo | `8001` | `gema-mapeo-backend` | `https://api-mapeo.mapeogema.dpdns.org` |
| Ensayos Especiales | `8002` *(reservado)* | — | — |
| Cinemático | `8003` | `gema-cinematico-backend` | `https://api-cinematico.mapeogema.dpdns.org` |
| **Visualización 3D** | **`8004`** | `gema-visualizacion-3d-backend` | `https://api-visualizacion-3d.mapeogema.dpdns.org` |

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

## Despliegue en Producción

### Frontend en Netlify
1. Conectar el repositorio GitHub a Netlify.
2. Tanto el [netlify.toml raíz](netlify.toml) (`base = "frontend"`) como [frontend/netlify.toml](frontend/netlify.toml) ya configuran `npm run build` y publicación `dist/` con fallback SPA.
3. [frontend/.env.production](frontend/.env.production) ya apunta por defecto a:
   - `VITE_API_BASE_URL=https://api-visualizacion-3d.mapeogema.dpdns.org`
   - `VITE_ENSAYOS_ESPECIALES_URL=https://gema-especiales.netlify.app`
   *(Si prefieres sobrescribir alguna en Netlify, configúrala en **Site configuration → Environment variables**).*

### Backend en AlphaVPS + GitHub Actions
- El workflow [deploy-backend.yml](.github/workflows/deploy-backend.yml) despliega automáticamente en cada `push` a `main` que modifique `backend/**` o `docker-compose.yml`.
- Configura en **GitHub → Settings → Secrets and variables → Actions** los secretos:
  - `VPS_HOST`: `165.140.241.21`
  - `VPS_USER`: `root`
  - `VPS_SSH_KEY`: llave privada (`gema_cicd_ed25519`, igual que Logueo/Mapeo)
- En `/var/www/GEMA-Visualizacion-3D/backend/.env` de la VPS deben vivir las variables reales de SQL Server (`DB_DRIVER=ODBC Driver 17 for SQL Server`, `PORT=8004`, `CORS_ORIGINS`, etc.).

## Pruebas

- **Backend (`pytest`)**: `cd backend && .\venv\Scripts\python.exe -m pytest -v tests\test_api.py`
- **Frontend (`vitest` + `tsc -b` + `vite build`)**: `cd frontend && npm run test && npm run build`
