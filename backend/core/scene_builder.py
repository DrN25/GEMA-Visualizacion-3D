"""Generador de escena 3D compacta en coordenadas locales WebGL (Float64 -> Float32)."""

from collections import OrderedDict
import threading
import numpy as np
import pandas as pd
from core.data_loader import build_logical_assays_summary
from core.desurvey import desurvey_minimum_curvature
from core.dxf_loader import build_topography_grid
from core.lithology_catalog import resolve_litho_combo

TEST_COLORS = {
    "UCS": "#1D4ED8",
    "TI": "#F59E0B",
    "CE": "#16A34A",
    "CD": "#9333EA",
    "TX": "#DC2626",
    "PF": "#0891B2",
}
TEST_ORDER = ["UCS", "TI", "CE", "CD", "TX", "PF"]

_SCENE_LOCK = threading.RLock()
_SCENE_CACHE = OrderedDict()

NO_LITHO_CODE = "SIN_LITO"
NO_LITHO_INFO = {
    "code": NO_LITHO_CODE,
    "name": "Sin logueo litológico",
    "bg": "#94A3B8",
    "border": "#475569",
    "text": "#0F172A",
}


def _to_local(e: float, n: float, rl: float, origin: tuple) -> tuple:
    """Convierte coordenadas UTM (Este, Norte, Elev) a espacio local Three.js Y-up."""
    x0, y0, z0 = origin
    return float(e - x0), float(rl - z0), float(-(n - y0))


def _pick_valid_litho(l1=None, l2=None, l3=None) -> str:
    """Devuelve la clave combinada LITO1 | LITO2 | LITO3 o cadena vacía si no hay registro."""
    info = resolve_litho_combo(l1, l2, l3)
    return "" if info["combo_key"] == NO_LITHO_CODE else info["combo_key"]


def _combo_info_from_key(combo_key: str) -> dict:
    if not combo_key or combo_key == NO_LITHO_CODE:
        return dict(NO_LITHO_INFO)
    parts = [p.strip() for p in str(combo_key).split("|")]
    while len(parts) < 3:
        parts.append("")
    info = resolve_litho_combo(parts[0], parts[1], parts[2])
    return {
        "code": combo_key,
        "name": info["group"],
        "bg": info["bg"],
        "border": info["border"],
        "text": info["text"],
    }


def _collapse_adjacent_spans(spans: list) -> list:
    """Colapsa tramos contiguos con igual combinación litológica (reduce ~90% de instancias 3D)."""
    if not spans:
        return []
    out = [spans[0]]
    for f, t, code in spans[1:]:
        pf, pt, pcode = out[-1]
        if code == pcode and abs(f - pt) <= 0.05:
            out[-1] = (pf, max(pt, t), pcode)
        else:
            out.append((f, t, code))
    return out


def _partition_litho_spans(l_sub: pd.DataFrame, eoh_end: float) -> list:
    """Divide [0, eoh_end] en intervalos contiguos [from, to, combo_key] sin huecos ni redundancias."""
    raw_spans = []
    if l_sub is not None and not l_sub.empty and {"FROM", "TO"}.issubset(l_sub.columns):
        cols = ["FROM", "TO"] + [c for c in ("LITO1", "LITO2", "LITO3") if c in l_sub.columns]
        work = l_sub[cols].copy()
        work["FROM"] = pd.to_numeric(work["FROM"], errors="coerce")
        work["TO"] = pd.to_numeric(work["TO"], errors="coerce")
        work = work.dropna(subset=["FROM", "TO"]).sort_values(by=["FROM", "TO"])
        f_vals = work["FROM"].to_numpy(dtype=float)
        t_vals = work["TO"].to_numpy(dtype=float)
        l1_vals = work["LITO1"].tolist() if "LITO1" in work.columns else [None] * len(work)
        l2_vals = work["LITO2"].tolist() if "LITO2" in work.columns else [None] * len(work)
        l3_vals = work["LITO3"].tolist() if "LITO3" in work.columns else [None] * len(work)

        for fv, tv, l1, l2, l3 in zip(f_vals, t_vals, l1_vals, l2_vals, l3_vals):
            f = max(0.0, float(fv))
            t = min(eoh_end, float(tv))
            if t <= f + 1e-4:
                continue
            code = _pick_valid_litho(l1, l2, l3) or NO_LITHO_CODE
            raw_spans.append((f, t, code))

    merged = []
    cur = 0.0
    for f, t, code in raw_spans:
        if f > cur + 1e-4:
            merged.append((cur, f, NO_LITHO_CODE))
            cur = f
        f_adj = max(cur, f)
        if t > f_adj + 1e-4:
            merged.append((f_adj, t, code))
            cur = t
    if cur < eoh_end - 1e-4:
        merged.append((cur, eoh_end, NO_LITHO_CODE))
    if not merged and eoh_end > 1e-4:
        merged.append((0.0, eoh_end, NO_LITHO_CODE))
    return _collapse_adjacent_spans(merged)


def _infer_litho_spans_from_ensayos(e_sub: pd.DataFrame, eoh_end: float) -> list:
    """Infiere tramos litológicos contiguos [from, to, code] desde ensayos cuando falta el logueo LGG."""
    if e_sub is None or e_sub.empty:
        return []
    has_from = "FROM" in e_sub.columns
    has_to = "TO" in e_sub.columns
    has_mid = "MID_DEPTH" in e_sub.columns
    if not (has_from or has_to or has_mid):
        return []

    has_l1 = "LITO1" in e_sub.columns
    has_l2 = "LITO2" in e_sub.columns
    has_l3 = "LITO3" in e_sub.columns
    if not (has_l1 or has_l2 or has_l3):
        return []

    samples = []
    for _, r in e_sub.iterrows():
        code = _pick_valid_litho(
            r["LITO1"] if has_l1 else None,
            r["LITO2"] if has_l2 else None,
            r["LITO3"] if has_l3 else None,
        )
        if not code:
            continue
        fv = pd.to_numeric(r["FROM"], errors="coerce") if has_from else np.nan
        tv = pd.to_numeric(r["TO"], errors="coerce") if has_to else np.nan
        mv = pd.to_numeric(r["MID_DEPTH"], errors="coerce") if has_mid else np.nan

        if np.isfinite(fv) and np.isfinite(tv):
            f_val, t_val = min(float(fv), float(tv)), max(float(fv), float(tv))
            mid = 0.5 * (f_val + t_val)
        elif np.isfinite(mv):
            mid = f_val = t_val = float(mv)
        elif np.isfinite(fv):
            mid = f_val = t_val = float(fv)
        elif np.isfinite(tv):
            mid = f_val = t_val = float(tv)
        else:
            continue
        samples.append((mid, max(0.0, f_val), max(0.0, t_val), code))

    if not samples:
        return []

    # Agrupar ensayos exactamente a la misma profundidad media tomando el código más frecuente
    samples.sort(key=lambda x: (x[0], x[1], x[2]))
    grouped = []
    for mid, f_val, t_val, code in samples:
        if grouped and abs(grouped[-1]["mid"] - mid) < 1e-3:
            g = grouped[-1]
            g["f"] = min(g["f"], f_val)
            g["t"] = max(g["t"], t_val)
            g["counts"][code] = g["counts"].get(code, 0) + 1
        else:
            grouped.append({"mid": mid, "f": f_val, "t": t_val, "counts": {code: 1}})

    collapsed = []
    for g in grouped:
        dom_code = max(g["counts"].items(), key=lambda kv: kv[1])[0]
        if collapsed and collapsed[-1][2] == dom_code:
            prev_f, prev_t, _ = collapsed[-1]
            collapsed[-1] = (min(prev_f, g["f"]), max(prev_t, g["t"]), dom_code)
        else:
            collapsed.append((g["f"], g["t"], dom_code))

    total_depth = max(float(eoh_end or 0.0), max(c[1] for c in collapsed), 1.0)
    spans = []
    n = len(collapsed)
    cur = 0.0
    for idx, (f_i, t_i, code_i) in enumerate(collapsed):
        if idx == n - 1:
            end_i = total_depth
        else:
            next_f = collapsed[idx + 1][0]
            mid_boundary = 0.5 * (t_i + next_f)
            # Evitar retrocesos si hay ligero solapamiento entre corridas vecinas
            end_i = max(cur + 0.05, min(total_depth, mid_boundary))
        if end_i > cur + 1e-4:
            spans.append((round(cur, 2), round(end_i, 2), code_i))
            cur = end_i
    if spans and spans[-1][1] < total_depth - 1e-4:
        lf, _, lc = spans[-1]
        spans[-1] = (lf, round(total_depth, 2), lc)
    return spans


def resolve_hole_lithology_from_subsets(
    l_sub: pd.DataFrame | None,
    e_sub: pd.DataFrame | None,
    eoh_end: float,
) -> tuple[list, str]:
    """
    Fuente única de verdad para resolver los intervalos litológicos de un sondaje:
    1) Logueo litológico directo (litologia), 2) Inferido desde ensayos (LITO1/2/3), 3) SIN_LITO.
    """
    target_eoh = max(float(eoh_end or 0.0), 1.0)
    if l_sub is not None and not l_sub.empty:
        spans = _partition_litho_spans(l_sub, target_eoh)
        if any(code != NO_LITHO_CODE for _, _, code in spans):
            return spans, "logueo"

    ens_spans = _infer_litho_spans_from_ensayos(e_sub, target_eoh)
    if ens_spans:
        return ens_spans, "ensayos"

    return [(0.0, target_eoh, NO_LITHO_CODE)], "none"


def resolve_hole_lithology_intervals(
    hole_id: str,
    lito_df: pd.DataFrame | None,
    ensayos_df: pd.DataFrame | None,
    eoh_end: float,
) -> tuple[list, str]:
    """Filtra por HOLEID (insensible a mayúsculas/espacios) y resuelve intervalos litológicos."""
    h_key = str(hole_id or "").strip().upper()
    if not h_key:
        return [(0.0, max(float(eoh_end or 0.0), 1.0), NO_LITHO_CODE)], "none"

    l_sub = pd.DataFrame()
    if lito_df is not None and not lito_df.empty and "HOLEID" in lito_df.columns:
        mask_l = lito_df["HOLEID"].astype(str).str.strip().str.upper() == h_key
        l_sub = lito_df[mask_l]

    e_sub = pd.DataFrame()
    if ensayos_df is not None and not ensayos_df.empty and "HOLEID" in ensayos_df.columns:
        mask_e = ensayos_df["HOLEID"].astype(str).str.strip().str.upper() == h_key
        e_sub = ensayos_df[mask_e]

    return resolve_hole_lithology_from_subsets(l_sub, e_sub, eoh_end)


def _empty_scene_payload(selected_hole: str = None, topo_meta: dict = None) -> dict:
    return {
        "origin": [0.0, 0.0, 0.0],
        "bounds": [-50.0, 50.0, -50.0, 50.0, -50.0, 50.0],
        "span": 100.0,
        "default_radius": 1.2,
        "selected_hole": selected_hole,
        "holes": [],
        "litho_palette": [],
        "test_palette": [],
        "tubes": [],
        "rings": [],
        "topography": topo_meta,
    }


def build_3d_scene_payload(datasets: dict, selected_hole: str = None) -> dict:
    """Construye el JSON compacto 3D con sondajes segmentados, anillos lógicos agrupados y topografía."""
    collar = datasets.get("collar", pd.DataFrame())
    survey = datasets.get("survey", pd.DataFrame())
    lito = datasets.get("litologia", pd.DataFrame())
    ensayos = datasets.get("ensayos", pd.DataFrame())
    topo = datasets.get("topografia")

    topo_sig = (topo.get("filename", ""), int(topo.get("points_count", 0))) if isinstance(topo, dict) else ("", 0)
    cache_key = (
        datasets.get("source_mode", "excel"),
        datasets.get("project", ""),
        len(collar), len(survey), len(lito), len(ensayos),
        topo_sig,
        id(collar), id(lito), id(ensayos),
    )
    with _SCENE_LOCK:
        if cache_key in _SCENE_CACHE:
            _SCENE_CACHE.move_to_end(cache_key)
            cached = dict(_SCENE_CACHE[cache_key])
            cached["selected_hole"] = selected_hole
            return cached

    desurv = datasets.get("desurvey")
    if desurv is None or not isinstance(desurv, pd.DataFrame) or desurv.empty:
        desurv = desurvey_minimum_curvature(collar, survey)
    has_holes = not desurv.empty

    has_topo = isinstance(topo, dict) and topo.get("points_count", 0) > 0
    if not has_holes and not has_topo:
        return _empty_scene_payload(selected_hole=selected_hole, topo_meta=None)

    # Centroide en Float64 para preservar precisión métrica en WebGL Float32
    if has_holes:
        collars_0 = desurv.groupby("HOLEID", sort=False).first()
        x0 = float(collars_0["X"].mean())
        y0 = float(collars_0["Y"].mean())
        z0 = float(collars_0["Z"].mean())
        h_xmin, h_xmax = float(desurv["X"].min()), float(desurv["X"].max())
        h_ymin, h_ymax = float(desurv["Y"].min()), float(desurv["Y"].max())
    else:
        tb = topo["bounds"]
        x0 = (tb["xmin"] + tb["xmax"]) / 2.0
        y0 = (tb["ymin"] + tb["ymax"]) / 2.0
        z0 = (tb["zmin"] + tb["zmax"]) / 2.0
        h_xmin = h_xmax = h_ymin = h_ymax = 0.0

    origin = (x0, y0, z0)

    # Pre-agrupar litología y ensayos por HOLEID normalizado (insensible a mayúsculas/espacios)
    lito_groups = {}
    if lito is not None and not lito.empty and "HOLEID" in lito.columns:
        for k, grp in lito.groupby(lito["HOLEID"].astype(str).str.strip().str.upper(), sort=False):
            lito_groups[k] = grp

    ensayos_groups = {}
    if ensayos is not None and not ensayos.empty and "HOLEID" in ensayos.columns:
        for k, grp in ensayos.groupby(ensayos["HOLEID"].astype(str).str.strip().str.upper(), sort=False):
            ensayos_groups[k] = grp

    holes = []
    hole_to_idx = {}
    litho_codes_order = []
    litho_to_idx = {}
    litho_meters = {}
    tubes = []

    pts_x, pts_y, pts_z = [], [], []

    def _get_lito_idx(code: str) -> int:
        if code not in litho_to_idx:
            litho_to_idx[code] = len(litho_codes_order)
            litho_codes_order.append(code)
        return litho_to_idx[code]

    desurv_cache = {}
    if has_holes:
        for raw_hole_id, h_df in desurv.groupby("HOLEID", sort=False):
            hole_id = str(raw_hole_id).strip()
            hole_key = hole_id.upper()
            h_df = h_df.sort_values("Depth")
            depths = h_df["Depth"].to_numpy(dtype=float)
            xs_u = h_df["X"].to_numpy(dtype=float)
            ys_u = h_df["Y"].to_numpy(dtype=float)
            zs_u = h_df["Z"].to_numpy(dtype=float)
            if len(depths) < 2:
                continue

            eoh_end = float(depths[-1])
            e_col, n_col, rl_col = float(xs_u[0]), float(ys_u[0]), float(zs_u[0])
            lx0, ly0, lz0 = _to_local(e_col, n_col, rl_col, origin)

            h_idx = len(holes)
            hole_to_idx[hole_key] = h_idx
            desurv_cache[hole_key] = (depths, xs_u, ys_u, zs_u, eoh_end)

            l_sub = lito_groups.get(hole_key)
            e_sub = ensayos_groups.get(hole_key)
            spans, lito_source = resolve_hole_lithology_from_subsets(l_sub, e_sub, eoh_end)

            code_len = {}
            for fa, fb, lc in spans:
                litho_meters[lc] = litho_meters.get(lc, 0.0) + max(0.0, fb - fa)
                if lc != NO_LITHO_CODE:
                    code_len[lc] = code_len.get(lc, 0.0) + max(0.0, fb - fa)

            dominant_lito = max(code_len.items(), key=lambda kv: kv[1])[0] if code_len else ""
            dominant_color = _combo_info_from_key(dominant_lito)["bg"] if dominant_lito else NO_LITHO_INFO["bg"]
            n_lito = sum(1 for _, _, lc in spans if lc != NO_LITHO_CODE)

            h_local_x, h_local_y, h_local_z = [], [], []
            for fa, fb, l_code in spans:
                l_idx = _get_lito_idx(l_code)
                cuts = [fa]
                for sd in depths:
                    if fa + 1e-4 < sd < fb - 1e-4:
                        cuts.append(float(sd))
                cuts.append(fb)

                interp_e = np.interp(cuts, depths, xs_u)
                interp_n = np.interp(cuts, depths, ys_u)
                interp_rl = np.interp(cuts, depths, zs_u)

                for i in range(len(cuts) - 1):
                    ax, ay, az = _to_local(interp_e[i], interp_n[i], interp_rl[i], origin)
                    bx, by, bz = _to_local(interp_e[i + 1], interp_n[i + 1], interp_rl[i + 1], origin)
                    if (bx - ax) ** 2 + (by - ay) ** 2 + (bz - az) ** 2 < 1e-6:
                        continue
                    tubes.append([
                        round(ax, 3), round(ay, 3), round(az, 3),
                        round(bx, 3), round(by, 3), round(bz, 3),
                        h_idx, l_idx, round(cuts[i], 2), round(cuts[i + 1], 2),
                    ])
                    h_local_x.extend((ax, bx))
                    h_local_y.extend((ay, by))
                    h_local_z.extend((az, bz))
                    pts_x.extend((ax, bx))
                    pts_y.extend((ay, by))
                    pts_z.extend((az, bz))

            if h_local_x:
                h_bbox = [
                    round(float(min(h_local_x)), 2), round(float(max(h_local_x)), 2),
                    round(float(min(h_local_y)), 2), round(float(max(h_local_y)), 2),
                    round(float(min(h_local_z)), 2), round(float(max(h_local_z)), 2),
                ]
            else:
                h_bbox = [round(lx0, 2), round(lx0, 2), round(ly0 - eoh_end, 2), round(ly0, 2), round(lz0, 2), round(lz0, 2)]

            holes.append({
                "id": hole_id,
                "collar": [round(lx0, 3), round(ly0, 3), round(lz0, 3)],
                "utm": [round(e_col, 2), round(n_col, 2), round(rl_col, 2)],
                "eoh": round(eoh_end, 2),
                "bbox": h_bbox,
                "n_tests": 0,
                "n_lito": int(n_lito),
                "lito_source": lito_source,
                "dominant_lito": dominant_lito,
                "dominant_color": dominant_color,
            })

    # Construir 1 anillo 3D por cada ensayo lógico (agrupando escalones CD y etapas TX)
    test_codes_order = []
    test_to_idx = {}
    test_counts = {}
    rings = []

    for hole_key, e_sub in ensayos_groups.items():
        if hole_key not in hole_to_idx:
            continue
        h_idx = hole_to_idx[hole_key]
        depths, xs_u, ys_u, zs_u, eoh_end = desurv_cache[hole_key]

        logical_items = [
            it for it in build_logical_assays_summary(e_sub, include_rows=False)
            if it["mid_m"] is not None and np.isfinite(it["mid_m"])
        ]
        if not logical_items:
            continue

        mids_c = np.clip(np.array([it["mid_m"] for it in logical_items], dtype=float), 0.0, eoh_end)
        d_prev = np.maximum(0.0, mids_c - 0.25)
        d_next = np.minimum(eoh_end, mids_c + 0.25)

        ce_a, cn_a, crl_a = np.interp(mids_c, depths, xs_u), np.interp(mids_c, depths, ys_u), np.interp(mids_c, depths, zs_u)
        pe_a, pn_a, prl_a = np.interp(d_prev, depths, xs_u), np.interp(d_prev, depths, ys_u), np.interp(d_prev, depths, zs_u)
        ne_a, nn_a, nrl_a = np.interp(d_next, depths, xs_u), np.interp(d_next, depths, ys_u), np.interp(d_next, depths, zs_u)

        cx_a = ce_a - x0
        cy_a = crl_a - z0
        cz_a = -(cn_a - y0)

        dx_a = ne_a - pe_a
        dy_a = nrl_a - prl_a
        dz_a = -(nn_a - pn_a)
        norms = np.sqrt(dx_a * dx_a + dy_a * dy_a + dz_a * dz_a)

        for k_pos, item in enumerate(logical_items):
            nm = float(norms[k_pos])
            if nm > 1e-6:
                dx, dy, dz = float(dx_a[k_pos] / nm), float(dy_a[k_pos] / nm), float(dz_a[k_pos] / nm)
            else:
                dx, dy, dz = 0.0, -1.0, 0.0

            t_code = item["test_code"] or "UCS"
            if t_code not in test_to_idx:
                test_to_idx[t_code] = len(test_codes_order)
                test_codes_order.append(t_code)
            t_idx = test_to_idx[t_code]
            test_counts[t_code] = test_counts.get(t_code, 0) + 1
            holes[h_idx]["n_tests"] += 1

            f_m = item["from_m"] if item["from_m"] is not None else float(mids_c[k_pos])
            t_m = item["to_m"] if item["to_m"] is not None else float(mids_c[k_pos])
            rings.append([
                round(float(cx_a[k_pos]), 3), round(float(cy_a[k_pos]), 3), round(float(cz_a[k_pos]), 3),
                round(dx, 4), round(dy, 4), round(dz, 4),
                h_idx, t_idx,
                round(float(f_m), 2), round(float(t_m), 2),
                item["assay_key"], item["summary_metric"] or "", int(item["n_stages"]),
            ])

    # Paleta ordenada de litologías activas (mayor longitud primero, SIN_LITO al final)
    sorted_lithos = sorted(
        litho_codes_order,
        key=lambda c: (1 if c == NO_LITHO_CODE else 0, -litho_meters.get(c, 0.0), c),
    )
    re_lito_map = {litho_to_idx[c]: new_i for new_i, c in enumerate(sorted_lithos)}
    for t in tubes:
        t[7] = re_lito_map[t[7]]

    litho_palette = []
    for code in sorted_lithos:
        meters_val = round(litho_meters.get(code, 0.0), 1)
        litho_palette.append({**_combo_info_from_key(code), "meters": meters_val})

    # Orden estable para tipos de ensayo en leyenda
    test_palette = [
        {"code": c, "color": TEST_COLORS.get(c, "#2563EB"), "count": test_counts[c]}
        for c in sorted(
            test_codes_order,
            key=lambda x: (TEST_ORDER.index(x) if x in TEST_ORDER else 99, x),
        )
    ]
    # Reindexar test_idx en rings según test_palette ordenado
    re_test_map = {test_to_idx[tp["code"]]: new_i for new_i, tp in enumerate(test_palette)}
    for r in rings:
        r[7] = re_test_map[r[7]]

    # Topografía DXF/XYZ en coordenadas locales
    topo_payload = None
    if has_topo:
        tb = topo["bounds"]
        overlap = True
        if has_holes:
            overlap = not (
                tb["xmax"] < h_xmin - 5000.0
                or tb["xmin"] > h_xmax + 5000.0
                or tb["ymax"] < h_ymin - 5000.0
                or tb["ymin"] > h_ymax + 5000.0
            )
        if overlap:
            pad_m = 450.0
            xb = (h_xmin - pad_m, h_xmax + pad_m) if has_holes else None
            yb = (h_ymin - pad_m, h_ymax + pad_m) if has_holes else None
            GX, GY, GZ = build_topography_grid(topo, x_bounds=xb, y_bounds=yb, nx=72, ny=72)
            t_xs = [round(float(v - x0), 2) for v in GX[0, :]]
            t_zs = [round(float(-(v - y0)), 2) for v in GY[:, 0]]
            t_ys = [
                None if np.isnan(val) else round(float(val - z0), 2)
                for row in GZ
                for val in row
            ]
            valid_y = [v for v in t_ys if v is not None]
            if valid_y:
                pts_x.extend((min(t_xs), max(t_xs)))
                pts_y.extend((min(valid_y), max(valid_y)))
                pts_z.extend((min(t_zs), max(t_zs)))
            topo_payload = {
                "overlap": True,
                "nx": int(len(t_xs)),
                "ny": int(len(t_zs)),
                "xs": t_xs,
                "zs": t_zs,
                "ys": t_ys,
                "filename": topo.get("filename", ""),
                "points_count": int(topo.get("points_count", 0)),
            }
        else:
            topo_payload = {
                "overlap": False,
                "filename": topo.get("filename", ""),
                "points_count": int(topo.get("points_count", 0)),
                "message": "Topografía fuera del rango UTM de los sondajes activos",
            }

    if pts_x:
        bxmin, bxmax = float(min(pts_x)), float(max(pts_x))
        bymin, bymax = float(min(pts_y)), float(max(pts_y))
        bzmin, bzmax = float(min(pts_z)), float(max(pts_z))
    else:
        bxmin = bymin = bzmin = -50.0
        bxmax = bymax = bzmax = 50.0

    span = max(bxmax - bxmin, bymax - bymin, bzmax - bzmin, 20.0)
    default_radius = round(max(1.0, min(span * 0.0042, 8.5)), 3)

    payload = {
        "origin": [round(x0, 2), round(y0, 2), round(z0, 2)],
        "bounds": [round(bxmin, 2), round(bxmax, 2), round(bymin, 2), round(bymax, 2), round(bzmin, 2), round(bzmax, 2)],
        "span": round(span, 2),
        "default_radius": default_radius,
        "selected_hole": selected_hole,
        "holes": holes,
        "litho_palette": litho_palette,
        "test_palette": test_palette,
        "tubes": tubes,
        "rings": rings,
        "topography": topo_payload,
    }
    with _SCENE_LOCK:
        if len(_SCENE_CACHE) >= 12:
            _SCENE_CACHE.popitem(last=False)
        _SCENE_CACHE[cache_key] = payload
    out = dict(payload)
    out["selected_hole"] = selected_hole
    return out
