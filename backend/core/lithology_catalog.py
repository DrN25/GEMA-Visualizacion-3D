import colorsys
import math
import re
import zlib
import pandas as pd

# Catálogo oficial sincronizado con GEMA-Logueo (frontend/src/utils/catalogData.ts)
LITHOLOGY_CATALOG = {
    "BX": {"name": "Brecha", "bg": "#FF0D00", "text": "#FFFFFF"},
    "EGT": {"name": "Exoskarn granate", "bg": "#C86432", "text": "#FFFFFF"},
    "ENDO": {"name": "Endo skarn", "bg": "#A020F0", "text": "#FFFFFF"},
    "EPG": {"name": "Monzonita epidótica", "bg": "#64A050", "text": "#FFFFFF"},
    "ESK": {"name": "Exoskarn", "bg": "#BADD5B", "text": "#000000"},
    "GD": {"name": "Granodiorita", "bg": "#B4B4B4", "text": "#000000"},
    "GSK": {"name": "Garnet skarn", "bg": "#D25028", "text": "#FFFFFF"},
    "HBX": {"name": "Brecha hidrotermal", "bg": "#DC5050", "text": "#FFFFFF"},
    "HFL": {"name": "Hornfels", "bg": "#A0A0A0", "text": "#000000"},
    "LMT": {"name": "Caliza", "bg": "#4E708F", "text": "#FFFFFF"},
    "LMT_C": {"name": "Caliza Carbonosa", "bg": "#354A5F", "text": "#FFFFFF"},
    "LMT_M": {"name": "Caliza micrítica", "bg": "#4E708F", "text": "#FFFFFF"},
    "LMT_MG": {"name": "Caliza Magnésica", "bg": "#8B6914", "text": "#FFFFFF"},
    "LMT_S1": {"name": "Caliza Sucia 1", "bg": "#D1C29B", "text": "#000000"},
    "LMT_S2": {"name": "Caliza Sucia 2", "bg": "#D1C29B", "text": "#000000"},
    "LMT_S3": {"name": "Caliza Sucia 3", "bg": "#D1C29B", "text": "#000000"},
    "LMT_S4": {"name": "Caliza Sucia 4", "bg": "#D1C29B", "text": "#000000"},
    "MARA": {"name": "Caliza Mara", "bg": "#5C7C99", "text": "#FFFFFF"},
    "MARA_BX": {"name": "Brecha Mara", "bg": "#F25555", "text": "#FFFFFF"},
    "MBC": {"name": "Mármol con calcosita", "bg": "#2EAEA8", "text": "#FFFFFF"},
    "MBF": {"name": "Monzonita biotítica félsica", "bg": "#FEC85A", "text": "#000000"},
    "MBF_1": {"name": "Monzonita biotítica félsica 1", "bg": "#FECE65", "text": "#000000"},
    "MBF_2": {"name": "Monzonita biotítica félsica 2", "bg": "#FDC178", "text": "#000000"},
    "MBF_P": {"name": "Monzonita biotítica félsica p", "bg": "#FFA500", "text": "#000000"},
    "MBL": {"name": "Mármol biotítico", "bg": "#66B2FF", "text": "#000000"},
    "MBX": {"name": "Brecha mármol", "bg": "#F25555", "text": "#FFFFFF"},
    "MSK": {"name": "Magnetite skarn", "bg": "#782828", "text": "#FFFFFF"},
    "MZB": {"name": "Monzonita biotítica", "bg": "#FFC896", "text": "#000000"},
    "MZB_EQ": {"name": "Monzonita biotítica equigranular", "bg": "#FEE5CE", "text": "#000000"},
    "MZB_P": {"name": "Monzonita biotítica porfírica", "bg": "#FFD8B5", "text": "#000000"},
    "MZD": {"name": "Monzonita Diorítico", "bg": "#3E9C3E", "text": "#FFFFFF"},
    "MZH": {"name": "Monzonita hornbléndica", "bg": "#FF78B4", "text": "#000000"},
    "MZH_1": {"name": "Monzonita hornbléndica 1", "bg": "#FF6294", "text": "#FFFFFF"},
    "MZH_2": {"name": "Monzonita hornbléndica 2", "bg": "#FF62F1", "text": "#000000"},
    "MZM": {"name": "Monzonita máfica", "bg": "#FED2F0", "text": "#000000"},
    "MZM_M": {"name": "Monzonita máfica masiva", "bg": "#FEDCFC", "text": "#000000"},
    "MZQ": {"name": "Monzonita cuarzosa", "bg": "#D4C848", "text": "#000000"},
    "NR": {"name": "No recuperado", "bg": "#DCDCDC", "text": "#000000"},
    "OVD": {"name": "Óxidos y venas", "bg": "#B45A00", "text": "#FFFFFF"},
    "PSK": {"name": "Pyroxene skarn", "bg": "#A0B43C", "text": "#000000"},
    "QT": {"name": "Cuarcita", "bg": "#F5F5F5", "text": "#000000"},
    "SKARN": {"name": "Skarn", "bg": "#BADD5B", "text": "#000000"},
    "TBX": {"name": "Brecha tectónica", "bg": "#FF6464", "text": "#FFFFFF"},
}

DEFAULT_OTHER_COLOR = "#B0BEC5"

# Variantes de formato y typos confirmados en archivos Excel de entrada
LITHO_NORMALIZATION_MAP = {
    "MBF1": "MBF_1",
    "MBF2": "MBF_2",
    "MBFP": "MBF_P",
    "MFB1": "MBF_1",
    "MFB2": "MBF_2",
    "MZBP": "MZB_P",
    "MZBEQ": "MZB_EQ",
    "MZMM": "MZM_M",
    "MZH1": "MZH_1",
    "MZH2": "MZH_2",
    "LMTC": "LMT_C",
    "LMTM": "LMT_M",
    "LMTMG": "LMT_MG",
    "LMTS1": "LMT_S1",
    "LMTS2": "LMT_S2",
    "LMTS3": "LMT_S3",
    "LMTS4": "LMT_S4",
    "MARABX": "MARA_BX",
    "LTM": "LMT",
    "MLT": "LMT",
    "QZT": "QT",
}

_EMPTY_MARKERS = {"", "-", "-1", "NAN", "NONE", "NULL", "S/D", "N/A", "NA", "OTRO"}

# Registro en memoria para litologías nuevas no contempladas en los 43 oficiales
_DYNAMIC_CATALOG = {}


def _hex_to_rgb(hex_color: str) -> tuple:
    h = hex_color.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))


def _rgb_to_hex(rgb: tuple) -> str:
    return "#{:02X}{:02X}{:02X}".format(
        max(0, min(255, int(rgb[0]))),
        max(0, min(255, int(rgb[1]))),
        max(0, min(255, int(rgb[2]))),
    )


def _perceptual_distance(c1: tuple, c2: tuple) -> float:
    """Distancia perceptual ponderada (redmean) entre dos colores RGB."""
    r_mean = (c1[0] + c2[0]) / 2.0
    dr = c1[0] - c2[0]
    dg = c1[1] - c2[1]
    db = c1[2] - c2[2]
    return math.sqrt(
        (2.0 + r_mean / 256.0) * (dr * dr)
        + 4.0 * (dg * dg)
        + (2.0 + (255.0 - r_mean) / 256.0) * (db * db)
    )


def _wcag_luminance(rgb: tuple) -> float:
    """Luminancia relativa WCAG 2.2 para sRGB (0..255)."""
    def _lin(c):
        v = c / 255.0
        return v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4
    return 0.2126 * _lin(rgb[0]) + 0.7152 * _lin(rgb[1]) + 0.0722 * _lin(rgb[2])


def _contrast_ratio(rgb1: tuple, rgb2: tuple) -> float:
    """Calcula la razón de contraste WCAG entre dos colores RGB."""
    l1, l2 = _wcag_luminance(rgb1), _wcag_luminance(rgb2)
    hi, lo = max(l1, l2), min(l1, l2)
    return (hi + 0.05) / (lo + 0.05)


def _contrast_text_color(rgb: tuple) -> str:
    """Elige texto negro o blanco maximizando contraste WCAG AA."""
    dark = (0, 0, 0)        # #000000
    light = (255, 255, 255) # #FFFFFF
    return "#000000" if _contrast_ratio(rgb, dark) >= _contrast_ratio(rgb, light) else "#FFFFFF"


def get_litho_border_color(color_or_code: str) -> str:
    """
    Calcula un contorno de alto contraste (WCAG 1.4.11 >= 4.2:1 sobre blanco y
    diferenciado del relleno) preservando el matiz de cada litología.
    """
    if not color_or_code:
        return "#334155"
    s_in = str(color_or_code).strip()
    if s_in.startswith("#") and len(s_in) == 7:
        bg_hex = s_in.upper()
    else:
        bg_hex = get_litho_color(s_in)

    bg_rgb = _hex_to_rgb(bg_hex)
    r, g, b = (bg_rgb[0] / 255.0, bg_rgb[1] / 255.0, bg_rgb[2] / 255.0)
    h, l, s = colorsys.rgb_to_hls(r, g, b)

    # Para tonos pastel/claros aumentar saturación para no apagar el matiz al oscurecer
    sat_target = max(s, 0.68) if s > 0.06 else 0.10
    white = (255, 255, 255)

    for step_idx in range(1, 35):
        l_cand = max(0.10, min(l - 0.12, 0.48) - step_idx * 0.02)
        cr, cg, cb = colorsys.hls_to_rgb(h, l_cand, sat_target)
        cand_rgb = (int(round(cr * 255)), int(round(cg * 255)), int(round(cb * 255)))
        if _contrast_ratio(cand_rgb, white) >= 4.5 and _contrast_ratio(cand_rgb, bg_rgb) >= 1.85:
            return _rgb_to_hex(cand_rgb)

    return "#1E293B"


def _build_candidate_palette() -> list:
    """Genera una malla determinista de colores legibles sobre fondo blanco."""
    candidates = []
    for h_deg in range(0, 360, 10):
        for sat in (0.58, 0.76, 0.92):
            for val in (0.48, 0.68, 0.86):
                r, g, b = colorsys.hsv_to_rgb(h_deg / 360.0, sat, val)
                rgb = (int(round(r * 255)), int(round(g * 255)), int(round(b * 255)))
                luma = (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255.0
                if 0.14 <= luma <= 0.82:
                    candidates.append(rgb)
    return candidates


_CANDIDATE_RGB = _build_candidate_palette()
_REGISTERED_RGB_SET = [_hex_to_rgb(item["bg"]) for item in LITHOLOGY_CATALOG.values()] + [
    _hex_to_rgb(c) for c in (
        "#FAE6CE", "#FFDD99", "#FFDDFF", "#FF6699", "#FFFFD8", "#FFC000",
        "#BBFFFF", "#0080FF", "#BBDD55", "#0070FF", "#00FFFF", "#757171",
        "#FFFF99", "#6600FF",
    )
]
_UI_GUARD_RGB = [
    (255, 255, 255),
    (0, 0, 0),
    (248, 250, 252),
    (220, 230, 238),
    (176, 190, 197),  # DEFAULT_OTHER_COLOR
]


def normalize_litho_code(raw_code) -> str:
    """
    Normaliza un código litológico proveniente de Excel/CSV para hacerlo coincidir
    con el catálogo oficial cuando difiere solo por espacios, guiones o typos conocidos.
    """
    if raw_code is None or (isinstance(raw_code, float) and pd.isna(raw_code)):
        return ""
    text = str(raw_code).strip().upper()
    if text in _EMPTY_MARKERS:
        return ""

    standardized = re.sub(r"[\s\-]+", "_", text)
    standardized = re.sub(r"_+", "_", standardized).strip("_")

    if standardized in LITHOLOGY_CATALOG:
        return standardized

    compact = re.sub(r"[^A-Z0-9]", "", standardized)
    if standardized in LITHO_NORMALIZATION_MAP:
        return LITHO_NORMALIZATION_MAP[standardized]
    if compact in LITHO_NORMALIZATION_MAP:
        return LITHO_NORMALIZATION_MAP[compact]

    # Buscar coincidencia exacta ignorando guiones bajos contra claves del catálogo
    for cat_code in LITHOLOGY_CATALOG:
        if cat_code.replace("_", "") == compact:
            return cat_code

    return standardized


def assign_distinct_color(code: str) -> dict:
    """
    Asigna de forma determinista un color único para una litología no registrada,
    maximizando la distancia perceptual respecto a todos los colores del catálogo
    oficial y a todas las litologías nuevas ya asignadas.
    """
    raw_up = str(code or "").strip().upper()
    if "|" in raw_up:
        norm = re.sub(r"\s+", " ", raw_up)
    else:
        norm = normalize_litho_code(code)
    if not norm:
        return {"name": "Otro / Sin dato", "bg": DEFAULT_OTHER_COLOR, "text": "#000000", "registered": False}
    if norm in LITHOLOGY_CATALOG:
        entry = LITHOLOGY_CATALOG[norm]
        return {"name": entry["name"], "bg": entry["bg"], "text": entry["text"], "registered": True}
    if norm in _DYNAMIC_CATALOG:
        return _DYNAMIC_CATALOG[norm]

    used_rgbs = (
        list(_REGISTERED_RGB_SET)
        + [_hex_to_rgb(v["bg"]) for v in _DYNAMIC_CATALOG.values()]
        + _UI_GUARD_RGB
    )

    seed = zlib.crc32(norm.encode("utf-8"))
    best_rgb = None
    best_score = -1.0

    # Rotar punto de inicio determinista para evitar empates sesgados por orden angular
    offset = seed % len(_CANDIDATE_RGB)
    ordered_candidates = _CANDIDATE_RGB[offset:] + _CANDIDATE_RGB[:offset]

    for cand in ordered_candidates:
        min_d = min(_perceptual_distance(cand, u) for u in used_rgbs)
        if min_d > best_score:
            best_score = min_d
            best_rgb = cand

    hex_bg = _rgb_to_hex(best_rgb)
    entry = {
        "name": norm,
        "bg": hex_bg,
        "text": _contrast_text_color(best_rgb),
        "registered": False,
    }
    _DYNAMIC_CATALOG[norm] = entry
    return entry


def get_litho_info(lito_name) -> dict:
    """Retorna metadatos completos (name, bg, border, text, registered) para un código litológico."""
    norm = normalize_litho_code(lito_name)
    if not norm:
        return {
            "name": "Otro / Sin dato",
            "bg": DEFAULT_OTHER_COLOR,
            "border": "#475569",
            "text": "#0F172A",
            "registered": False,
        }
    if norm in LITHOLOGY_CATALOG:
        item = LITHOLOGY_CATALOG[norm]
        bg = item["bg"]
        return {
            "name": item["name"],
            "bg": bg,
            "border": get_litho_border_color(bg),
            "text": _contrast_text_color(_hex_to_rgb(bg)),
            "registered": True,
        }
    dyn = assign_distinct_color(norm)
    return {
        "name": dyn["name"],
        "bg": dyn["bg"],
        "border": get_litho_border_color(dyn["bg"]),
        "text": _contrast_text_color(_hex_to_rgb(dyn["bg"])),
        "registered": False,
    }


def get_litho_color(lito_name) -> str:
    """Retorna el color hexadecimal asignado al código litológico (oficial o nuevo único)."""
    return get_litho_info(lito_name)["bg"]


def get_litho_color_map(codes=None) -> dict:
    """Retorna un diccionario {codigo: hex_bg} listo para color_discrete_map de Plotly."""
    if codes is None:
        result = {k: v["bg"] for k, v in LITHOLOGY_CATALOG.items()}
        for k, v in _DYNAMIC_CATALOG.items():
            result[k] = v["bg"]
        result["OTRO"] = DEFAULT_OTHER_COLOR
        return result

    result = {}
    for c in sorted({str(x).strip() for x in codes if pd.notna(x) and str(x).strip()}):
        norm = normalize_litho_code(c) or c
        col = get_litho_color(norm)
        result[c] = col
        result[norm] = col
    return result


def normalize_lithology_dataframe(df: pd.DataFrame, columns=("LITO1", "LITO2", "LITO3")) -> pd.DataFrame:
    """
    Normaliza columnas litológicas de un DataFrame importado (Excel/CSV),
    registra en orden determinista cualquier litología nueva para asignarle
    un color distinto y actualiza la columna COLOR cuando existe LITO1.
    """
    if df is None or df.empty:
        return df

    df = df.copy()
    present_cols = [c for c in columns if c in df.columns]
    unregistered = set()

    for col in present_cols:
        col_vals = df[col].tolist()
        col_norm_cache = {}
        normalized_vals = []
        for val in col_vals:
            if val is None or (isinstance(val, float) and math.isnan(val)) or val is pd.NA:
                normalized_vals.append(val)
                continue
            cache_k = val if isinstance(val, (str, int, float, bool)) else str(val)
            if cache_k in col_norm_cache:
                normalized_vals.append(col_norm_cache[cache_k])
                continue
            norm = normalize_litho_code(val)
            if norm:
                col_norm_cache[cache_k] = norm
                normalized_vals.append(norm)
                if norm not in LITHOLOGY_CATALOG:
                    unregistered.add(norm)
            else:
                col_norm_cache[cache_k] = None
                normalized_vals.append(None)
        df[col] = normalized_vals

    # Registrar en orden alfabético para garantizar reproducibilidad cromática
    for code in sorted(unregistered):
        assign_distinct_color(code)

    color_source_col = "LITO1" if "LITO1" in df.columns else (present_cols[0] if present_cols else None)
    if color_source_col:
        c_vals = df[color_source_col].tolist()
        col_color_cache = {}
        colors = []
        for val in c_vals:
            if val is None or (isinstance(val, float) and math.isnan(val)) or val is pd.NA:
                colors.append(DEFAULT_OTHER_COLOR)
                continue
            cache_k = val if isinstance(val, (str, int, float, bool)) else str(val)
            if cache_k not in col_color_cache:
                col_color_cache[cache_k] = get_litho_color(val)
            colors.append(col_color_cache[cache_k])
        df["COLOR"] = colors

    return df


# Mapa plano de compatibilidad {codigo: hex}
LITHO_COLORS = {k: v["bg"] for k, v in LITHOLOGY_CATALOG.items()}
LITHO_COLORS["OTRO"] = DEFAULT_OTHER_COLOR


# =============================================================================
# PALETA JERÁRQUICA POR COMBINACIÓN (LITO1, LITO2, LITO3)
# =============================================================================
_COMBO_EMPTY_SET = {"", "-", "-1", "-1.0", "NAN", "NONE", "NULL", "N/A", "NA", "S/D", "OTRO"}

_COMBO_GROUPS = {
    "INTRUSIVO_MZB": ("Intrusivos (MZB)", "#FAE6CE"),
    "INTRUSIVO_MBF": ("Intrusivos (MBF)", "#FFDD99"),
    "INTRUSIVO_MZM": ("Intrusivos (MZM)", "#FFDDFF"),
    "INTRUSIVO_MZH_MZD": ("Intrusivos (MZH/MZD)", "#FF6699"),
    "INTRUSIVO_MZQ": ("Intrusivos (MZQ)", "#FFFFD8"),
    "INTRUSIVO_AN": ("Intrusivos (AN/LAM)", "#FFC000"),
    "SEDIMENTARIO_LMT": ("Sedimentarios (LMT)", "#BBFFFF"),
    "SEDIMENTARIO_SHL": ("Sedimentarios (SHL/HFL)", "#0080FF"),
    "METAMORFICA_SKARN": ("Metamórficas (Skarn)", "#BBDD55"),
    "METAMORFICA_MBC": ("Metamórficas (MBC)", "#0070FF"),
    "METAMORFICA_MBL": ("Metamórficas (MBL)", "#00FFFF"),
    "METAMORFICA_SHL": ("Metamórficas (SHL/HFL)", "#757171"),
    "METAMORFICA_QZT": ("Metamórficas (SND/QZT)", "#FFFF99"),
    "BRECHA": ("Brechas", "#FFDD99"),
    "ENDOSKARN": ("Endoskarn", "#6600FF"),
}

_INTRUSIVE_L1_FAMILIES = {
    "MZB", "MBF", "MBF1", "MBF2", "MZM", "MZH", "MZD", "MZQ", "AN", "LAM",
    "GD", "DIO", "INTRUSIVO", "INTRUSIVOS",
}

_COMBO_CACHE = {}
_RAW_PART_CACHE = {}
_COMBO_RAW_CACHE = {}


def _clean_combo_part(raw) -> str:
    if raw is None or raw is pd.NA:
        return ""
    if isinstance(raw, float):
        if math.isnan(raw):
            return ""
        raw_str = str(raw)
    elif isinstance(raw, str):
        cached = _RAW_PART_CACHE.get(raw)
        if cached is not None:
            return cached
        raw_str = raw
    else:
        raw_str = str(raw)

    text = raw_str.strip().upper()
    if text in _COMBO_EMPTY_SET:
        out = ""
    else:
        std = re.sub(r"[\s\-]+", "_", text)
        std = re.sub(r"_+", "_", std).strip("_")
        if std in _COMBO_EMPTY_SET:
            out = ""
        elif std in ("LTM", "MLT"):
            out = "LMT"
        else:
            out = std

    if isinstance(raw, str):
        if len(_RAW_PART_CACHE) > 25000:
            _RAW_PART_CACHE.clear()
        _RAW_PART_CACHE[raw] = out
    return out


def format_litho_combo_text(l1=None, l2=None, l3=None) -> str:
    """Formatea textualmente la combinación LITO1 | LITO2 | LITO3."""
    p1 = _clean_combo_part(l1)
    p2 = _clean_combo_part(l2)
    p3 = _clean_combo_part(l3)
    if not (p1 or p2 or p3):
        return "SIN_LITO"
    return f"{p1 or '-'} | {p2 or '-'} | {p3 or '-'}"


def _is_intrusive_l1(p1: str) -> bool:
    if not p1:
        return False
    if p1 in _INTRUSIVE_L1_FAMILIES:
        return True
    return p1.startswith(("MZB", "MBF", "MFB", "MZM", "MZH", "MZD", "MZQ", "DIO", "GD"))


def _match_combo_rule(p1: str, p2: str, p3: str):
    """
    Aplica las reglas exactas de la tabla de combinaciones (LITO1, LITO2, LITO3)
    con herencia controlada por familia litológica.
    """
    q_p1 = "QT" if p1 == "QZT" else p1
    q_p2 = "QT" if p2 == "QZT" else p2
    q_p3 = "QT" if p3 == "QZT" else p3

    # 1. ENDOSKARN: Intrusivo | EPG / EGT | *
    if p2 in ("EPG", "EGT", "ENDO") and (_is_intrusive_l1(p1) or not p1):
        return _COMBO_GROUPS["ENDOSKARN"]
    if p1 in ("EPG", "EGT", "ENDO") and p2 in ("", p1) and p3 in ("", p1):
        return _COMBO_GROUPS["ENDOSKARN"]

    # 2. SHL | HFL (Sedimentario SHL_MA vs Metamórfica)
    if p1 == "SHL" and p2 == "HFL":
        if p3 == "SHL_MA":
            return _COMBO_GROUPS["SEDIMENTARIO_SHL"]
        return _COMBO_GROUPS["METAMORFICA_SHL"]

    # 3. SND | QZT / QT
    if (p1 == "SND" and q_p2 == "QT") or (q_p1 == "QT" and q_p2 in ("", "QT") and q_p3 in ("", "QT")):
        return _COMBO_GROUPS["METAMORFICA_QZT"]

    # 4. METAMÓRFICAS sobre Caliza (LMT | GSK/PSK/MSK/ESK / MBC / MBL | Varios)
    if p1.startswith("LMT") and p2 in ("GSK", "PSK", "MSK", "ESK", "SKARN"):
        return _COMBO_GROUPS["METAMORFICA_SKARN"]
    if p1.startswith("LMT") and p2 == "MBC":
        return _COMBO_GROUPS["METAMORFICA_MBC"]
    if p1.startswith("LMT") and p2 == "MBL":
        return _COMBO_GROUPS["METAMORFICA_MBL"]

    # 5. SEDIMENTARIOS Caliza (LMT | LMT | LMT_M / LMT_Mg / LMT_S / LMT_C / LMT_U + variantes LMT*)
    if p1.startswith("LMT") and p2 in ("", "LMT") and (p3 == "" or p3.startswith("LMT")):
        return _COMBO_GROUPS["SEDIMENTARIO_LMT"]

    # 6. BRECHAS (TBX, HBX, MBX)
    if (p1 == "TBX" and p2 in ("", "TBX")) or (p1 == "HBX" and p2 in ("", "HBX")):
        return _COMBO_GROUPS["BRECHA"]
    if (p2 == "MBX" and p3 in ("", "MBX")) or (p1 == "MBX" and p2 in ("", "MBX")):
        return _COMBO_GROUPS["BRECHA"]

    # 7. INTRUSIVOS (con herencia controlada dentro de la misma familia cuando L2 no cambia de roca)
    if p1.startswith("MZB") and p2 in ("", "MZB") and (p3 == "" or p3.startswith("MZB")):
        return _COMBO_GROUPS["INTRUSIVO_MZB"]

    if p1.startswith(("MBF", "MFB")) and p2 in ("", "MBF", p1) and (p3 == "" or p3.startswith(("MBF", "MFB"))):
        return _COMBO_GROUPS["INTRUSIVO_MBF"]

    if p1.startswith("MZM") and p2 in ("", "MZM") and (p3 == "" or p3.startswith("MZM")):
        return _COMBO_GROUPS["INTRUSIVO_MZM"]

    if (p1.startswith("MZH") and p2 in ("", "MZH") and (p3 == "" or p3.startswith("MZH"))) or (
        p1.startswith("MZD") and p2 in ("", "MZD") and (p3 == "" or p3.startswith("MZD"))
    ):
        return _COMBO_GROUPS["INTRUSIVO_MZH_MZD"]

    if p1.startswith("MZQ") and p2 in ("", "MZQ") and (p3 == "" or p3.startswith("MZQ")):
        return _COMBO_GROUPS["INTRUSIVO_MZQ"]

    if p1 in ("AN", "LAM") and p2 in ("", "AN", "LAM") and p3 in ("", "LAM", "AN"):
        return _COMBO_GROUPS["INTRUSIVO_AN"]

    return None


def resolve_litho_combo(l1=None, l2=None, l3=None) -> dict:
    """
    Resuelve metadatos visuales completos para una combinación (LITO1, LITO2, LITO3):
    1) Tabla oficial de combinaciones y herencia controlada por familia.
    2) Auto-color perceptual determinista para cualquier otra litología/combinación.
    """
    can_fast_key = (
        (l1 is None or isinstance(l1, (str, int)))
        and (l2 is None or isinstance(l2, (str, int)))
        and (l3 is None or isinstance(l3, (str, int)))
    )
    if can_fast_key:
        raw_key = (l1, l2, l3)
        fast_hit = _COMBO_RAW_CACHE.get(raw_key)
        if fast_hit is not None:
            return fast_hit

    p1 = _clean_combo_part(l1)
    p2 = _clean_combo_part(l2)
    p3 = _clean_combo_part(l3)
    cache_key = (p1, p2, p3)
    if cache_key in _COMBO_CACHE:
        res = _COMBO_CACHE[cache_key]
        if can_fast_key:
            if len(_COMBO_RAW_CACHE) > 25000:
                _COMBO_RAW_CACHE.clear()
            _COMBO_RAW_CACHE[raw_key] = res
        return res

    if not (p1 or p2 or p3):
        res = {
            "combo_key": "SIN_LITO",
            "display_text": "Sin logueo litológico",
            "l1": "", "l2": "", "l3": "",
            "group": "Sin registro",
            "bg": "#94A3B8",
            "border": "#475569",
            "text": "#0F172A",
            "matched_rule": False,
        }
        _COMBO_CACHE[cache_key] = res
        if can_fast_key:
            if len(_COMBO_RAW_CACHE) > 25000:
                _COMBO_RAW_CACHE.clear()
            _COMBO_RAW_CACHE[raw_key] = res
        return res

    combo_key = format_litho_combo_text(p1, p2, p3)
    matched = _match_combo_rule(p1, p2, p3)
    if matched is not None:
        group_name, bg = matched
        border = get_litho_border_color(bg)
        text_col = _contrast_text_color(_hex_to_rgb(bg))
        res = {
            "combo_key": combo_key,
            "display_text": combo_key,
            "l1": p1, "l2": p2, "l3": p3,
            "group": group_name,
            "bg": bg,
            "border": border,
            "text": text_col,
            "matched_rule": True,
        }
        _COMBO_CACHE[cache_key] = res
        if can_fast_key:
            if len(_COMBO_RAW_CACHE) > 25000:
                _COMBO_RAW_CACHE.clear()
            _COMBO_RAW_CACHE[raw_key] = res
        return res

    # Fallback: autocolor existente (si es código único en catálogo oficial conserva coherencia, sino perceptual único)
    is_single_code = (p2 in ("", p1)) and (p3 in ("", p1))
    if is_single_code:
        info = get_litho_info(p1)
        group_name = f"Catálogo ({info['name']})" if info["registered"] else f"Auto-color ({p1})"
    else:
        dyn = assign_distinct_color(combo_key)
        info = {
            "bg": dyn["bg"],
            "border": get_litho_border_color(dyn["bg"]),
            "text": dyn["text"],
        }
        group_name = "Combinación (Auto-color)"

    res = {
        "combo_key": combo_key,
        "display_text": combo_key,
        "l1": p1, "l2": p2, "l3": p3,
        "group": group_name,
        "bg": info["bg"],
        "border": info["border"],
        "text": info["text"],
        "matched_rule": False,
    }
    _COMBO_CACHE[cache_key] = res
    if can_fast_key:
        if len(_COMBO_RAW_CACHE) > 25000:
            _COMBO_RAW_CACHE.clear()
        _COMBO_RAW_CACHE[raw_key] = res
    return res
