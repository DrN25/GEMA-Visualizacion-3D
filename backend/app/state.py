"""Gestión thread-safe de cachés inmutables base y overrides aislados por sesión de usuario."""

from collections import OrderedDict
import threading
import pandas as pd

from core.data_loader import (
    DATASET_CONFIGS,
    filter_datasets_by_project,
    load_default_datasets,
    recompute_datasets_state,
    update_dataset_in_memory,
    update_topography_in_memory,
)
from core.sql_loader import (
    VALID_PROJECTS,
    clear_sql_cache,
    load_project_datasets_from_sql,
)

_STATE_LOCK = threading.RLock()
_EXCEL_MASTER = None
_EXCEL_PROJECT_CACHE: dict[str, dict] = {}
_SESSION_OVERLAYS: OrderedDict[str, dict] = OrderedDict()
_MAX_SESSIONS = 12


def normalize_project(project: str | None) -> str:
    if project and project in VALID_PROJECTS:
        return project
    return "Ferrobamba"


def normalize_source_mode(source: str | None) -> str:
    return "excel" if (source or "").strip().lower() == "excel" else "sql"


def get_excel_master(force_reload: bool = False) -> dict:
    global _EXCEL_MASTER
    with _STATE_LOCK:
        if _EXCEL_MASTER is None or force_reload:
            _EXCEL_MASTER = load_default_datasets(use_cache=not force_reload)
            _EXCEL_PROJECT_CACHE.clear()
        return _EXCEL_MASTER


def get_excel_project_base(project: str) -> dict:
    proj = normalize_project(project)
    with _STATE_LOCK:
        if proj not in _EXCEL_PROJECT_CACHE:
            master = get_excel_master()
            ds = filter_datasets_by_project(master, proj)
            ds["source_mode"] = "excel"
            ds["sql_status"] = None
            _EXCEL_PROJECT_CACHE[proj] = ds
        return _EXCEL_PROJECT_CACHE[proj]


def get_base_datasets(project: str, source_mode: str = "sql", force_refresh: bool = False) -> dict:
    proj = normalize_project(project)
    mode = normalize_source_mode(source_mode)
    if mode == "sql":
        try:
            return load_project_datasets_from_sql(proj, force_refresh=force_refresh)
        except Exception as exc:
            ds = get_excel_project_base(proj)
            out = dict(ds)
            out["source_mode"] = "excel"
            out["sql_status"] = {"connected": False, "project": proj, "error": str(exc)}
            return out
    return get_excel_project_base(proj)


def _get_session_overlay(session_id: str | None, create: bool = False) -> dict | None:
    sid = (session_id or "").strip()[:80]
    if not sid:
        return None
    with _STATE_LOCK:
        if sid in _SESSION_OVERLAYS:
            _SESSION_OVERLAYS.move_to_end(sid)
            return _SESSION_OVERLAYS[sid]
        if not create:
            return None
        if len(_SESSION_OVERLAYS) >= _MAX_SESSIONS:
            _SESSION_OVERLAYS.popitem(last=False)
        overlay = {
            "rev": 0,
            "tables": {},       # key -> DataFrame (excel/uploaded override)
            "estructuras": None,
            "cleared": set(),   # keys cleared by user
            "topografia": None,
            "sources": {},      # key -> source meta
            "forced_excel": False,
        }
        _SESSION_OVERLAYS[sid] = overlay
        return overlay


def bump_session_rev(session_id: str | None) -> int:
    with _STATE_LOCK:
        ov = _get_session_overlay(session_id, create=True)
        if ov is None:
            return 0
        ov["rev"] = int(ov.get("rev", 0)) + 1
        return ov["rev"]


def get_session_rev(session_id: str | None) -> int:
    with _STATE_LOCK:
        ov = _get_session_overlay(session_id, create=False)
        return int(ov.get("rev", 0)) if ov else 0


def resolve_datasets(project: str, source_mode: str = "sql", session_id: str | None = None, force_refresh: bool = False) -> dict:
    """
    Combina el dataset base inmutable compartido (SQL o Excel) con los overrides
    aislados de la sesión del usuario, sin mutar los cachés compartidos.
    """
    proj = normalize_project(project)
    base = get_base_datasets(proj, source_mode=source_mode, force_refresh=force_refresh)

    with _STATE_LOCK:
        ov = _get_session_overlay(session_id, create=False)
        if not ov:
            return base

        has_changes = bool(
            ov["tables"] or ov["cleared"] or ov["topografia"] is not None or ov["estructuras"] is not None
        )
        if not has_changes:
            return base

        # Construir una vista aislada solo para esta sesión sin tocar base
        combined = {
            "collar": base.get("collar", pd.DataFrame()),
            "survey": base.get("survey", pd.DataFrame()),
            "litologia": base.get("litologia", pd.DataFrame()),
            "ensayos": base.get("ensayos", pd.DataFrame()),
            "estructuras": base.get("estructuras", pd.DataFrame()),
            "desurvey": base.get("desurvey", pd.DataFrame()),
            "topografia": base.get("topografia"),
            "source_mode": "excel" if (ov["forced_excel"] and source_mode == "excel") else base.get("source_mode", source_mode),
            "project": proj,
            "sql_status": base.get("sql_status"),
            "sources": dict(base.get("sources", {})),
        }

        need_recompute = False
        for key in ("collar", "survey", "ensayos", "litologia"):
            if key in ov["cleared"]:
                combined[key] = pd.DataFrame(columns=DATASET_CONFIGS[key]["default_cols"])
                combined["sources"][key] = dict(ov["sources"].get(key, {"filename": "Sin archivo", "origin": "Limpiado (vacío)", "rows": 0}))
                need_recompute = True
            elif key in ov["tables"]:
                df_proj = _filter_df_single_project(ov["tables"][key], proj)
                combined[key] = df_proj
                src_meta = dict(ov["sources"].get(key, {}))
                src_meta["rows"] = len(df_proj)
                combined["sources"][key] = src_meta
                need_recompute = True

        if "estructuras" in ov["cleared"]:
            combined["estructuras"] = pd.DataFrame()
        elif isinstance(ov.get("estructuras"), pd.DataFrame) and not ov["estructuras"].empty:
            combined["estructuras"] = ov["estructuras"]

        if "topografia" in ov["cleared"]:
            combined["topografia"] = None
            combined["sources"]["topografia"] = dict(ov["sources"].get("topografia", {"filename": "Sin archivo", "origin": "Limpiado (vacío)", "rows": 0}))
        elif ov["topografia"] is not None:
            combined["topografia"] = ov["topografia"]
            combined["sources"]["topografia"] = dict(ov["sources"].get("topografia", {
                "filename": ov["topografia"].get("filename", "DXF"),
                "origin": "Importado en memoria",
                "rows": int(ov["topografia"].get("points_count", 0)),
            }))

        if need_recompute:
            recompute_datasets_state(combined)
        else:
            combined["_hole_idx"] = base.get("_hole_idx", {})

        return combined


def _filter_df_single_project(df: pd.DataFrame, project: str) -> pd.DataFrame:
    if df is None or df.empty or "PROYECTO" not in df.columns:
        return df
    p_vals = df["PROYECTO"].fillna("").astype(str).str.strip().str.upper()
    if not p_vals.ne("").any():
        return df
    m = p_vals == project.strip().upper()
    return df[m].reset_index(drop=True) if m.any() else df


def apply_tabular_upload_to_session(session_id: str, key: str, df: pd.DataFrame, filename: str) -> int:
    with _STATE_LOCK:
        ov = _get_session_overlay(session_id, create=True)
        ov["cleared"].discard(key)
        ov["tables"][key] = df
        ov["forced_excel"] = True
        ov["sources"][key] = {"filename": filename, "origin": "Importado en memoria", "rows": len(df)}
        if key == "litologia" and isinstance(df, pd.DataFrame) and "estructuras" in df.attrs:
            ov["estructuras"] = df.attrs["estructuras"]
            ov["cleared"].discard("estructuras")
        ov["rev"] = int(ov.get("rev", 0)) + 1
        return ov["rev"]


def apply_topography_upload_to_session(session_id: str, topo_data: dict, filename: str) -> int:
    with _STATE_LOCK:
        ov = _get_session_overlay(session_id, create=True)
        ov["cleared"].discard("topografia")
        ov["topografia"] = topo_data
        ov["sources"]["topografia"] = {
            "filename": filename,
            "origin": "Importado en memoria",
            "rows": int(topo_data.get("points_count", 0)) if topo_data else 0,
        }
        ov["rev"] = int(ov.get("rev", 0)) + 1
        return ov["rev"]


def apply_session_action(session_id: str, action: str) -> tuple[dict, str]:
    """Ejecuta acciones de restauración o limpieza aisladas a la sesión. Retorna (feedback, next_source_mode)."""
    act = (action or "").strip()
    with _STATE_LOCK:
        if act == "restore-defaults":
            get_excel_master(force_reload=True)
            ov = _get_session_overlay(session_id, create=True)
            ov["tables"].clear()
            ov["cleared"].clear()
            ov["estructuras"] = None
            ov["topografia"] = None
            ov["sources"].clear()
            ov["forced_excel"] = True
            ov["rev"] = int(ov.get("rev", 0)) + 1
            return {"level": "info", "message": "Se restauraron los archivos Excel base en memoria."}, "excel"

        ov = _get_session_overlay(session_id, create=True)
        if act == "clear-all":
            for k in DATASET_CONFIGS.keys():
                ov["tables"].pop(k, None)
                ov["cleared"].add(k)
                ov["sources"][k] = {"filename": "Sin archivo", "origin": "Limpiado (vacío)", "rows": 0}
            ov["topografia"] = None
            ov["estructuras"] = None
            ov["cleared"].add("estructuras")
            ov["forced_excel"] = True
            ov["rev"] = int(ov.get("rev", 0)) + 1
            return {"level": "warning", "message": "Se limpiaron todos los datasets de la memoria de esta sesión."}, "excel"

        if act.startswith("clear-"):
            target_key = act.replace("clear-", "", 1)
            if target_key in DATASET_CONFIGS:
                ov["tables"].pop(target_key, None)
                ov["cleared"].add(target_key)
                ov["sources"][target_key] = {"filename": "Sin archivo", "origin": "Limpiado (vacío)", "rows": 0}
                if target_key == "topografia":
                    ov["topografia"] = None
                    next_mode = "sql" if not ov["forced_excel"] else "excel"
                else:
                    ov["forced_excel"] = True
                    next_mode = "excel"
                ov["rev"] = int(ov.get("rev", 0)) + 1
                return {"level": "warning", "message": f"Se limpió '{target_key}' de la memoria."}, next_mode

    return {"level": "info", "message": "Acción no reconocida."}, "excel"


def reload_sql_project(project: str) -> dict:
    proj = normalize_project(project)
    clear_sql_cache(proj)
    return get_base_datasets(proj, source_mode="sql", force_refresh=True)
