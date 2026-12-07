# Guía de Ingeniería y Buenas Prácticas — GEMA Visualización 3D

Este repositorio contiene la plataforma **Ensayos · Visualización 3D** (`backend/` en FastAPI + `frontend/` en React + Vite + TypeScript + Tailwind + Three.js). Todo cambio futuro debe respetar estrictamente las siguientes reglas.

---

## 1. Arquitectura Modular (Cero Monolitos)
- **Backend (`backend/`)**:
  - `app/main.py`: únicamente rutas FastAPI, cabeceras de sesión y esquemas HTTP. Sin lógica geomecánica pesada.
  - `app/services.py` y `app/state.py`: orquestación por sesión (`X-Session-Id`) aislada y caché segura para concurrencia.
  - `core/`: cálculos puros de desurvey 3D, parseo DXF, geomecánica, catálogo oficial LITO1|2|3 y carga SQL/Excel.
- **Frontend (`frontend/src/`)**:
  - `config/`: constantes compartidas (`PROJECTS`, `SUBTABS`, `TEST_ORDER`, `TEST_COLORS`, paletas). Nunca duplicar estos mapas en componentes.
  - `utils/`: funciones puras (formateo numérico, zoom LGG / cálculo estructural `α`, exportación SVG/PNG, persistencia de tema).
  - `services/` y `store/`: cliente HTTP único (`api.ts`) y estado global Zustand (`useAppStore.ts`).
  - `components/ui/`: primitivas reutilizables (`ChartModal`, `ExpandableChartCard`, `FloatingTooltip`).
  - `components/viewer3d/`: motor Three.js (`ThreeSceneEngine.ts`) desacoplado de React, más subcomponentes UI (`Viewer3DCard`, `Viewer3DToolbar`, `Viewer3DLegend`, `Viewer3DHolePicker`).
  - Mantener cada componente enfocado (< ~300 líneas siempre que sea posible) y extraer helpers compartidos antes de duplicar JSX o lógica.

---

## 2. Sistema de Diseño, Modo Claro/Oscuro y WCAG 2.2 AA
- **Modo Claro por defecto**: la clave local es `gema_vis3d_theme` (`src/utils/theme.ts`), con `<html class="light notranslate">` en `index.html`.
- **Paleta Azul Marino Estructural + Azure Vivo (Regla 60-30-10)**:
  - **Modo Claro (30% estructura / 60% lienzo / 10% acento)**: sidebar y cabeceras principales en azul marino `#0F2942` (texto blanco/`#CBD5E1`, barra lateral inferior `#0A1E33`), fondo canvas `#F4F7FA`, tarjetas `.surface-card` `#FFFFFF` con borde `#D8E2EC`, botones de acción en azul azure vivo `#006AE6` (`--accent`, hover `#0055BD`, contraste `5.00:1` con texto blanco) y botón destacado `Registro de Ensayos Especiales` con degradado océano-azure (`#0369A1` → `#006AE6`).
  - **Modo Oscuro Negro Obsidiana** (alineado a *Ensayos Especiales*): fondo app `#02040A`, tarjetas `#090F1D`, sidebar `#050914`, borde `#1E293B` y acento vivo `#006DE8` (`--accent`) con texto e íconos técnicos `#38BDF8`.
  - **Estados activos diferenciados por tema (`--active-*`)**: usar `bg-[var(--active-bg)] text-[var(--active-text)] border-[var(--active-border)]` para ítems seleccionados (sólido `#006AE6` en claro; tinte translúcido `rgba(14, 165, 233, 0.18)` + `#38BDF8` en oscuro). Usar `.lito-chip` y `.lito-chart-surface` en chips/SVG litológicos para suavizar ligeramente el brillo en modo oscuro.
  - **Modales con tira de `badges`**: usar pills tintados explícitos con variantes claro/oscuro (p. ej. `bg-purple-100 text-purple-950 dark:bg-purple-950/75 dark:text-purple-100`), nunca `bg-white/15 text-white`.
- **Variables CSS semánticas (`src/index.css`)**:
  - Usar `bg-[var(--accent)]`, `hover:bg-[var(--accent-hover)]`, `text-[var(--accent-text)]` y `border-[var(--accent)]` para los controles primarios.
  - Precaución con tokens invertidos (`slate-*` y `navy-*`): dentro de cabeceras oscuras fijas (`bg-[#163A5F]` o `#0F2942`), usar colores **literales** (`text-white` / `text-[#E2E8F0]`), nunca `text-slate-100`, para evitar texto oscuro en modo claro.
- **Contraste WCAG 2.2 AA**: mínimo **4.5:1** en texto normal y **3.0:1** en texto grande o controles UI en **ambos** temas.

---

## 3. Gráficos, Modales y Tooltips Flotantes
- **Pantalla Completa en Todos los Gráficos**: todo gráfico SVG debe ir envuelto en `ExpandableChartCard` o `ChartModal` con exportación a **PNG** y **SVG**.
- **Botones de Acción Icon-Only / Sin Contornos Blancos**:
  - Botones de pantalla completa (`Maximize2` / `Minimize2`) y cierre de modal (`X`) sin texto redundante, siempre con `aria-label` y `title`.
  - Botones de exportación compactos (`Download` + `PNG` / `SVG`).
  - No usar `border-white` ni `border-sky-*` llamativos sobre fondos oscuros; preferir superficies limpias (`border-0` o `ring-1 ring-black/20 dark:ring-white/10`).
- **Tooltips sin Recorte ni Pegado (`FloatingTooltip.tsx`)**:
  - Todo tooltip interactivo de gráficos SVG debe renderizarse vía `createPortal(..., document.body)` con `position: fixed`, `pointer-events: none` y reubicación automática dentro del viewport (`clientX`/`clientY` con flip si desborda).
  - Limpiar estado de hover obligatoriamente en `onMouseLeave` (SVG y contenedor), `window scroll` (`capture: true`), `blur` y cambios de apertura de modal.

---

## 4. Motor 3D (`ThreeSceneEngine.ts`) y Dominio Geomecánico
- **Fidelidad de Color 3D**: mantener `THREE.SRGBColorSpace`, `THREE.NoToneMapping`, iluminación calibrada (`AmbientLight` + `HemisphereLight` + `DirectionalLight`) y `MeshLambertMaterial` para preservar exactamente los 15 colores litológicos oficiales sin oscurecimiento excesivo.
- **Rendimiento**: cero `setState` de React en `requestAnimationFrame` o `pointermove`; actualizar brújula, barra de escala y tooltip mediante referencias DOM directas. Mantener el visor montado (*Keep-Alive*) al cambiar entre `Visualización 3D` y `Análisis por Taladro`.
- **Buscador de Taladros y Litologías**: mostrar siempre los chips `LITO1 | LITO2 | LITO3` con sus colores oficiales (`bg`, `border`, `text`), nunca en gris neutro.
- **Zoom LGG y Corte Directo (`CD`)**: en perfiles de ensayo, hacer zoom exclusivo al intervalo LGG padre del ensayo seleccionado y dibujar estructuras (`LG EST.`) inclinadas según `Alpha (α)`.

---

## 5. Flujo Obligatorio de Verificación y Seguridad
- **Secretos**: jamás subir ni commitear `.env`, contraseñas SQL/SSH ni credenciales reales.
- **Checks antes de cerrar cualquier cambio**:
  1. Backend: `.\venv\Scripts\python.exe -m pytest -v tests\test_api.py`
  2. Frontend tests: `npm run test -- --run`
  3. Tipado + Bundle: `npm run build` (`tsc -b && vite build`)
  4. Navegador real (Playwright Chromium): verificar 0 errores de consola/red, contraste WCAG AA en modo claro y oscuro, colores 3D/buscador, cierre de tooltips y modales.
