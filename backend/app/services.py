"""Servicios puros para construir respuestas JSON limpias para React."""

import math
import numpy as np
import pandas as pd

from core.data_loader import (
    DATASET_CONFIGS,
    build_logical_assays_summary,
    count_logical_assays,
    get_available_holes,
    get_hole_subset,
)
from core.lithology_catalog import resolve_litho_combo
from core.scene_builder import NO_LITHO_CODE, TEST_COLORS, resolve_hole_lithology_from_subsets
from core.sql_loader import (
    VALID_PROJECTS,
    fetch_hole_structures_from_sql,
    get_sql_server_label,
)

TEST_ORDER_UI = ("UCS", "CE", "TI", "CD", "TX", "PF")


def sanitize_json(obj):
    """Convierte recursivamente valores Pandas/NumPy/NaN/Inf a JSON válido."""
    if obj is None:
        return None
    if isinstance(obj, bool):
        return obj
    if isinstance(obj, (np.bool_,)):
        return bool(obj)
    if isinstance(obj, (int, np.integer)):
        return int(obj)
    if isinstance(obj, (float, np.floating)):
        fv = float(obj)
        return fv if math.isfinite(fv) else None
    if isinstance(obj, str):
        return obj
    if isinstance(obj, dict):
        return {str(k): sanitize_json(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [sanitize_json(v) for v in obj]
    if isinstance(obj, np.ndarray):
        return [sanitize_json(v) for v in obj.tolist()]
    try:
        if pd.isna(obj):
            return None
    except Exception:
        pass
    return str(obj)


def _finite_or_none(val) -> float | None:
    if val is None:
        return None
    try:
        fv = float(val)
        return fv if math.isfinite(fv) else None
    except Exception:
        return None


def _combo_meta_from_key(combo_key: str) -> dict:
    if not combo_key or combo_key == NO_LITHO_CODE:
        return resolve_litho_combo(None, None, None)
    parts = [p.strip() for p in str(combo_key).split("|")]
    while len(parts) < 3:
        parts.append("")
    return resolve_litho_combo(parts[0], parts[1], parts[2])


def pick_default_hole(datasets: dict) -> str:
    avail = get_available_holes(datasets)
    if not avail:
        return "Sin sondaje"
    ensayos = datasets.get("ensayos", pd.DataFrame())
    if not ensayos.empty and "HOLEID" in ensayos.columns:
        holes_with_tests = set(ensayos["HOLEID"].dropna().astype(str).str.strip().str.upper())
        for preferred in ("FEGT25-001", "FEGT24-002", "CHGT25-002", "CREX25-033"):
            if preferred in avail:
                return preferred
        for h in avail:
            if h.upper() in holes_with_tests:
                return h
    return avail[0]


def format_source_status(datasets: dict) -> str:
    mode = datasets.get("source_mode", "excel")
    n_holes = len(get_available_holes(datasets))
    sql_st = datasets.get("sql_status") or {}
    if mode == "sql" and sql_st.get("connected", True):
        return f"SQL · {n_holes} taladros"
    if sql_st.get("error"):
        return f"Excel (sin SQL) · {n_holes} tal."
    return f"Excel · {n_holes} taladros"


def compute_litho_ucs_stats_payload(ensayos: pd.DataFrame) -> dict:
    """Estadísticas reales de UCS_LAB agrupadas por combinación (LITO1, LITO2, LITO3)."""
    if ensayos is None or ensayos.empty or "UCS_LAB" not in ensayos.columns:
        return {"rows": [], "values_by_combo": {}}

    work = ensayos.copy()
    work["_UCS"] = pd.to_numeric(work["UCS_LAB"], errors="coerce")
    work = work[work["_UCS"].notna() & (work["_UCS"] > 0)]
    if work.empty:
        return {"rows": [], "values_by_combo": {}}

    l1s = work["LITO1"] if "LITO1" in work.columns else [None] * len(work)
    l2s = work["LITO2"] if "LITO2" in work.columns else [None] * len(work)
    l3s = work["LITO3"] if "LITO3" in work.columns else [None] * len(work)

    combos, metas = [], {}
    for a, b, c in zip(l1s, l2s, l3s):
        meta = resolve_litho_combo(a, b, c)
        ck = meta["combo_key"]
        combos.append(ck)
        if ck not in metas:
            metas[ck] = meta
    work["_COMBO"] = combos
    work = work[work["_COMBO"] != "SIN_LITO"]
    if work.empty:
        return {"rows": [], "values_by_combo": {}}

    rows = []
    values_by_combo = {}
    for ck, grp in work.groupby("_COMBO", sort=False):
        vals = grp["_UCS"].to_numpy(dtype=float)
        n = int(len(vals))
        prom = float(np.mean(vals))
        p10 = float(np.percentile(vals, 10))
        q1 = float(np.percentile(vals, 25))
        median = float(np.percentile(vals, 50))
        q3 = float(np.percentile(vals, 75))
        p90 = float(np.percentile(vals, 90))
        std = float(np.std(vals, ddof=1)) if n > 1 else 0.0
        vmin = float(np.min(vals))
        vmax = float(np.max(vals))
        meta = metas[ck]

        values_by_combo[ck] = [round(float(v), 3) for v in vals]
        rows.append({
            "combo_key": ck,
            "familia": meta["group"],
            "n": n,
            "prom": round(prom, 2),
            "std": round(std, 2),
            "min": round(vmin, 2),
            "p10": round(p10, 2),
            "q1": round(q1, 2),
            "median": round(median, 2),
            "q3": round(q3, 2),
            "p90": round(p90, 2),
            "max": round(vmax, 2),
            "meta": meta,
        })

    rows.sort(key=lambda r: (-r["n"], r["combo_key"]))
    return {"rows": rows, "values_by_combo": values_by_combo}


def build_tables_summary(datasets: dict) -> dict:
    sources = datasets.get("sources", {})
    rows = []
    total_records = 0
    active_litos: dict[str, dict] = {}

    for key in ("collar", "survey", "ensayos", "litologia"):
        cfg = DATASET_CONFIGS[key]
        df = datasets.get(key, pd.DataFrame())
        src = sources.get(key, {})
        origin = src.get("origin", "Archivo base" if not df.empty else "Limpiado (vacío)")
        filename = src.get("filename", "—") if not df.empty else "—"
        total_records += len(df)

        if df.empty:
            status, status_label = "empty", "Vacío"
        elif "Importado" in origin:
            status, status_label = "memory", "En memoria"
        elif "SQL" in origin:
            status, status_label = "sql", "BD SQL"
        else:
            status, status_label = "base", "Base"

        sub_count_label = ""
        if not df.empty and "HOLEID" in df.columns:
            n_h = int(df["HOLEID"].dropna().astype(str).nunique())
            sub_count_label = f"({n_h:,} sond.)"
        if key == "ensayos" and not df.empty:
            n_log = count_logical_assays(df)
            sub_count_label = f"({n_log:,} ens. lógicos)"

        if not df.empty and "LITO1" in df.columns:
            lito_cols = [c for c in ("LITO1", "LITO2", "LITO3") if c in df.columns]
            uniq_lito_df = df[lito_cols].drop_duplicates()
            l1s = uniq_lito_df["LITO1"].tolist()
            l2s = uniq_lito_df["LITO2"].tolist() if "LITO2" in uniq_lito_df.columns else [None] * len(uniq_lito_df)
            l3s = uniq_lito_df["LITO3"].tolist() if "LITO3" in uniq_lito_df.columns else [None] * len(uniq_lito_df)
            for a, b, c in zip(l1s, l2s, l3s):
                m = resolve_litho_combo(a, b, c)
                if m["combo_key"] != "SIN_LITO" and m["combo_key"] not in active_litos:
                    active_litos[m["combo_key"]] = m

        cols_list = [str(c) for c in df.columns if c not in ("COLOR", "TEST_CODE", "MID_DEPTH")]
        cols_txt = ", ".join(cols_list[:6]) + (f" (+{len(cols_list) - 6})" if len(cols_list) > 6 else "") if cols_list else "—"

        rows.append({
            "key": key,
            "title": cfg["title"],
            "recognized_files": cfg["recognized_files"],
            "synonyms_hint": cfg["synonyms_hint"],
            "filename": filename,
            "status": status,
            "status_label": status_label,
            "rows_count": int(len(df)),
            "sub_count_label": sub_count_label,
            "columns_preview": cols_txt,
            "tooltip": f"Sinónimos aceptados: {cfg['synonyms_hint']}",
        })

    # Fila Topografía
    topo_cfg = DATASET_CONFIGS["topografia"]
    topo_data = datasets.get("topografia")
    topo_src = sources.get("topografia", {})
    topo_pts = int(topo_data.get("points_count", 0)) if isinstance(topo_data, dict) else 0
    total_records += topo_pts
    topo_file = topo_src.get("filename", "—") if topo_pts > 0 else "—"

    if topo_pts > 0:
        b = topo_data["bounds"]
        lays = ", ".join(topo_data.get("layers", [])[:2])
        topo_cols_txt = f"X, Y, Z ({b['zmin']:.0f}–{b['zmax']:.0f} m)" + (f" · {lays}" if lays else "")
        topo_tooltip = f"Extensión X: {b['xmin']:,.1f}–{b['xmax']:,.1f} | Y: {b['ymin']:,.1f}–{b['ymax']:,.1f} | Z: {b['zmin']:,.1f}–{b['zmax']:,.1f}"
        t_status, t_lbl = "memory", "En memoria"
    else:
        topo_cols_txt = "—"
        topo_tooltip = topo_cfg["synonyms_hint"]
        t_status, t_lbl = "empty", "Vacío"

    rows.append({
        "key": "topografia",
        "title": topo_cfg["title"],
        "recognized_files": topo_cfg["recognized_files"],
        "synonyms_hint": topo_cfg["synonyms_hint"],
        "filename": topo_file,
        "status": t_status,
        "status_label": t_lbl,
        "rows_count": topo_pts,
        "sub_count_label": f"{topo_pts:,} pts." if topo_pts > 0 else "0",
        "columns_preview": topo_cols_txt,
        "tooltip": topo_tooltip,
    })

    active_litho_list = [active_litos[k] for k in sorted(active_litos.keys())]
    return {
        "rows": rows,
        "total_records": int(total_records),
        "active_lithos": active_litho_list,
    }


def build_bootstrap_payload(datasets: dict, data_rev: int = 0) -> dict:
    avail_holes = get_available_holes(datasets)
    default_hole = pick_default_hole(datasets)
    ensayos = datasets.get("ensayos", pd.DataFrame())
    ucs_stats = compute_litho_ucs_stats_payload(ensayos)
    tables_summary = build_tables_summary(datasets)
    sql_st = datasets.get("sql_status") or {}

    return sanitize_json({
        "project": datasets.get("project", "Ferrobamba"),
        "valid_projects": list(VALID_PROJECTS),
        "source_mode": datasets.get("source_mode", "excel"),
        "source_status_text": format_source_status(datasets),
        "sql_connected": bool(datasets.get("source_mode") == "sql" and sql_st.get("connected", True)),
        "sql_error": sql_st.get("error"),
        "sql_server_label": get_sql_server_label(),
        "data_rev": int(data_rev),
        "available_holes": avail_holes,
        "default_hole": default_hole,
        "metrics": datasets.get("metrics", {}),
        "ucs_stats": ucs_stats,
        "tables_summary": tables_summary,
        "test_colors": TEST_COLORS,
    })


def build_hole_detail_payload(datasets: dict, hole_id: str) -> dict:
    hole_key = str(hole_id or "").strip().upper()
    if not hole_key or hole_key == "SIN SONDAJE":
        return sanitize_json({
            "hole_id": hole_id or "Sin sondaje",
            "meta": {
                "proyecto": datasets.get("project", "Ferrobamba"),
                "campania": "—",
                "sector": "—",
                "eoh": 100.0,
                "east": None,
                "north": None,
                "rl": None,
                "az": None,
                "dip": None,
            },
            "lito_source": "none",
            "spans": [],
            "lgg_rows": [],
            "logical_assays": [],
            "assay_counts": {tc: 0 for tc in (*TEST_ORDER_UI, "total")},
            "ensayos_rows": [],
            "ucs_depth_series": [],
            "elastic_series": [],
            "lgg_count": 0,
            "measurements_count": 0,
        })

    c_row = get_hole_subset(datasets, "collar", hole_key)
    s_sub = get_hole_subset(datasets, "survey", hole_key)
    if not s_sub.empty and "DEPTH" in s_sub.columns:
        s_sub = s_sub.sort_values("DEPTH")
    e_sub = get_hole_subset(datasets, "ensayos", hole_key)
    l_sub = get_hole_subset(datasets, "litologia", hole_key)
    if not l_sub.empty and "FROM" in l_sub.columns:
        l_sub = l_sub.sort_values("FROM")

    proyecto = datasets.get("project", "Ferrobamba")
    campania = "—"
    sector = "—"
    if not c_row.empty:
        cr0 = c_row.iloc[0]
        if "PROYECTO" in cr0 and pd.notna(cr0["PROYECTO"]) and str(cr0["PROYECTO"]).strip():
            proyecto = str(cr0["PROYECTO"]).strip()
        if "CAMPANIA" in cr0 and pd.notna(cr0["CAMPANIA"]) and str(cr0["CAMPANIA"]).strip():
            campania = str(cr0["CAMPANIA"]).strip()
    if not e_sub.empty:
        if campania == "—" and "CAMPANIA" in e_sub.columns:
            vals = e_sub["CAMPANIA"].dropna()
            if not vals.empty:
                campania = str(vals.iloc[0]).split(".")[0].strip() or "—"
        if "SECTOR" in e_sub.columns:
            vals = e_sub["SECTOR"].dropna()
            if not vals.empty:
                sector = str(vals.iloc[0]).strip() or "—"

    eoh_val = east_val = north_val = elev_val = None
    if not c_row.empty:
        row = c_row.iloc[0]
        eoh_val = _finite_or_none(row.get("EOH"))
        east_val = _finite_or_none(row.get("EAST"))
        north_val = _finite_or_none(row.get("NORTH"))
        elev_val = _finite_or_none(row.get("RL"))

    if (eoh_val is None or eoh_val <= 0) and not s_sub.empty and "DEPTH" in s_sub.columns:
        dmax = pd.to_numeric(s_sub["DEPTH"], errors="coerce").max()
        if pd.notna(dmax) and dmax > 0:
            eoh_val = float(dmax)
    if (eoh_val is None or eoh_val <= 0) and not e_sub.empty and "TO" in e_sub.columns:
        tmax = pd.to_numeric(e_sub["TO"], errors="coerce").max()
        if pd.notna(tmax) and tmax > 0:
            eoh_val = float(tmax)
    eoh_val = float(eoh_val) if eoh_val and eoh_val > 0 else 100.0

    az_val = dip_val = None
    if not s_sub.empty:
        row_s = s_sub.iloc[0]
        az_val = _finite_or_none(row_s.get("AZIM_UTM"))
        dip_raw = _finite_or_none(row_s.get("DIP"))
        if dip_raw is not None:
            dip_val = -abs(dip_raw) if dip_raw > 0 else dip_raw

    logical_assays_raw = build_logical_assays_summary(e_sub, include_rows=True)
    counts = {tc: 0 for tc in TEST_ORDER_UI}
    logical_assays = []
    for it in logical_assays_raw:
        tc = it["test_code"]
        if tc in counts:
            counts[tc] += 1
        combo_meta = resolve_litho_combo(it.get("l1"), it.get("l2"), it.get("l3"))
        logical_assays.append({**it, "combo_meta": combo_meta})
    counts["total"] = len(logical_assays)

    raw_spans, lito_source = resolve_hole_lithology_from_subsets(l_sub, e_sub, eoh_val)
    spans = []
    for f_d, t_d, code in raw_spans:
        spans.append({
            "from_m": round(float(f_d), 2),
            "to_m": round(float(t_d), 2),
            "combo_key": code,
            "meta": _combo_meta_from_key(code),
        })

    # Tramos LGG detallados para zoom exacto y tabla Litología
    lgg_rows = []
    if not l_sub.empty:
        for _, r in l_sub.iterrows():
            f_v = _finite_or_none(r.get("FROM"))
            t_v = _finite_or_none(r.get("TO"))
            meta = resolve_litho_combo(r.get("LITO1"), r.get("LITO2"), r.get("LITO3"))
            lgg_rows.append({
                "FROM": round(f_v, 2) if f_v is not None else None,
                "TO": round(t_v, 2) if t_v is not None else None,
                "LITO1": r.get("LITO1"),
                "LITO2": r.get("LITO2"),
                "LITO3": r.get("LITO3"),
                "COMBINACION": meta["display_text"],
                "FAMILIA": meta["group"],
                "RESISTENCIA": r.get("RESISTENCIA"),
                "FRAC_NAT": r.get("FRAC_NAT"),
                "meta": meta,
            })
    elif lito_source == "ensayos":
        for sp in spans:
            lgg_rows.append({
                "FROM": sp["from_m"],
                "TO": sp["to_m"],
                "LITO1": None,
                "LITO2": None,
                "LITO3": None,
                "COMBINACION": sp["meta"]["display_text"],
                "FAMILIA": sp["meta"]["group"],
                "RESISTENCIA": None,
                "FRAC_NAT": None,
                "meta": sp["meta"],
            })

    # Tabla plana de mediciones de laboratorio
    ensayos_rows = []
    ucs_depth_series = []
    elastic_series = []
    if not e_sub.empty:
        show_cols = [
            c for c in (
                "SAMPLE_ID", "FROM", "TO", "TEST_CODE", "LITO1", "LITO2", "LITO3",
                "UCS_LAB", "YOUNG_MODULUS", "POISSON_RATIO",
                "CD_COHESION", "CD_FRICCION", "SIGMA_3", "SIGMA_1",
            )
            if c in e_sub.columns
        ]
        ensayos_rows = e_sub[show_cols].to_dict("records")

        if "UCS_LAB" in e_sub.columns:
            work = e_sub.copy()
            work["_UCS"] = pd.to_numeric(work["UCS_LAB"], errors="coerce")
            d_col = "MID_DEPTH" if "MID_DEPTH" in work.columns else ("FROM" if "FROM" in work.columns else None)
            if d_col:
                work["_D"] = pd.to_numeric(work[d_col], errors="coerce")
                sub = work.dropna(subset=["_UCS", "_D"]).sort_values("_D")
                for _, r in sub.iterrows():
                    tc = str(r.get("TEST_CODE") or "UCS")
                    ucs_depth_series.append({
                        "sample_id": str(r.get("SAMPLE_ID") or "—"),
                        "test_code": tc,
                        "color": TEST_COLORS.get(tc, "#1D4ED8"),
                        "ucs": round(float(r["_UCS"]), 2),
                        "depth": round(float(r["_D"]), 2),
                    })

        if {"YOUNG_MODULUS", "POISSON_RATIO"}.issubset(e_sub.columns):
            work_el = e_sub.copy()
            work_el["_E"] = pd.to_numeric(work_el["YOUNG_MODULUS"], errors="coerce")
            work_el["_V"] = pd.to_numeric(work_el["POISSON_RATIO"], errors="coerce")
            sub_el = work_el.dropna(subset=["_E", "_V"])
            for _, r in sub_el.iterrows():
                elastic_series.append({
                    "sample_id": str(r.get("SAMPLE_ID") or "—"),
                    "young": round(float(r["_E"]), 2),
                    "poisson": round(float(r["_V"]), 4),
                })

    return sanitize_json({
        "hole_id": hole_id,
        "meta": {
            "proyecto": proyecto,
            "campania": campania,
            "sector": sector,
            "eoh": round(eoh_val, 2),
            "east": east_val,
            "north": north_val,
            "rl": elev_val,
            "az": az_val,
            "dip": dip_val,
        },
        "lito_source": lito_source,
        "spans": spans,
        "lgg_rows": lgg_rows,
        "logical_assays": logical_assays,
        "assay_counts": counts,
        "ensayos_rows": ensayos_rows,
        "ucs_depth_series": ucs_depth_series,
        "elastic_series": elastic_series,
        "lgg_count": int(len(l_sub)),
        "measurements_count": int(len(e_sub)),
    })


def build_hole_structures_payload(datasets: dict, hole_id: str, source_mode: str = "sql") -> list[dict]:
    hole_key = str(hole_id or "").strip().upper()
    if not hole_key or hole_key == "SIN SONDAJE":
        return []

    if source_mode == "sql":
        try:
            df = fetch_hole_structures_from_sql(hole_id)
        except Exception as exc:
            print(f"[SQL Struct Error] {hole_id}: {exc}")
            df = pd.DataFrame()
    else:
        df = get_hole_subset(datasets, "estructuras", hole_key)

    if df is None or df.empty:
        return []

    out = []
    for _, r in df.iterrows():
        f_v = _finite_or_none(r.get("FROM"))
        t_v = _finite_or_none(r.get("TO"))
        d_v = _finite_or_none(r.get("DEPTH"))
        if d_v is None and f_v is not None and t_v is not None:
            d_v = 0.5 * (f_v + t_v)
        if d_v is None:
            continue
        out.append({
            "from_m": f_v,
            "to_m": t_v,
            "depth_m": round(float(d_v), 3),
            "alpha": _finite_or_none(r.get("ALPHA")),
            "beta": _finite_or_none(r.get("BETA")),
            "dip": _finite_or_none(r.get("DIP")),
            "azimuth": _finite_or_none(r.get("AZIMUTH")),
            "tipo_estructura": str(r.get("TIPO_ESTRUCTURA") or "-"),
            "nombre_estructura": str(r.get("NOMBRE_ESTRUCTURA") or ""),
            "jrc10": _finite_or_none(r.get("JRC10")),
            "rugosidad": str(r.get("RUGOSIDAD") or "") if r.get("RUGOSIDAD") is not None else "",
            "tipo_relleno1": str(r.get("TIPO_RELLENO1") or "") if r.get("TIPO_RELLENO1") is not None else "",
        })
    out.sort(key=lambda item: item["depth_m"])
    return sanitize_json(out)
