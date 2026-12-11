import os
import io
import re
import math
import pickle
import base64
import threading
import unicodedata
import numpy as np
import pandas as pd
from core.desurvey import desurvey_minimum_curvature, interpolate_drillhole_point
from core.dxf_loader import (
    parse_dxf_bytes,
    parse_dxf_stream,
    parse_gtopo_bytes,
    parse_xyz_bytes,
    interpolate_topography_z,
)
from core.lithology_catalog import (
    LITHOLOGY_CATALOG,
    LITHO_COLORS,
    normalize_litho_code,
    get_litho_color,
    get_litho_border_color,
    get_litho_info,
    get_litho_color_map,
    normalize_lithology_dataframe,
    resolve_litho_combo,
)
from core.sql_loader import compute_assay_key, map_test_code_sql, VALID_PROJECTS

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(BASE_DIR, "data")
CACHE_DIR = os.path.join(DATA_DIR, ".cache")
EXCEL_CACHE_PATH = os.path.join(CACHE_DIR, "excel_master_v2.pkl")
_DATA_LOCK = threading.RLock()

FALLBACK_PATHS = {
    "collar": r"c:\Users\DrN\UNSA\TRABAJO\GEMA\Logueo\Material\2026\Collar_ferrob_chalco.xlsx",
    "survey": r"c:\Users\DrN\UNSA\TRABAJO\GEMA\Logueo\Material\2026\Survey_Ferrob_chalco.xlsx",
    "ensayos": r"c:\Users\DrN\UNSA\TRABAJO\GEMA\Ensayos_Especiales\Material\ENSAYOS_ESPECIALES.xlsx",
    "litologia": r"c:\Users\DrN\UNSA\TRABAJO\GEMA\Logueo\Material\2026\BD_SONDAJES_LOGUEO_2026_Rev1.xlsx",
}


def resolve_data_path(filename: str, key: str) -> str:
    local_p = os.path.join(DATA_DIR, filename)
    if os.path.exists(local_p):
        return local_p
    fallback_p = FALLBACK_PATHS.get(key, "")
    if os.path.exists(fallback_p):
        return fallback_p
    return local_p


DEFAULT_PATHS = {
    "collar": resolve_data_path("Collar_ferrob_chalco.xlsx", "collar"),
    "survey": resolve_data_path("Survey_Ferrob_chalco.xlsx", "survey"),
    "ensayos": resolve_data_path("ENSAYOS_ESPECIALES.xlsx", "ensayos"),
    "litologia": resolve_data_path("BD_SONDAJES_LOGUEO_2026_Rev1.xlsx", "litologia"),
}


# Definición centralizada de esquemas, archivos reconocidos y sinónimos tolerados
DATASET_CONFIGS = {
    "collar": {
        "title": "Collar (Coordenadas de Sondajes)",
        "recognized_files": "Collar_ferrob_chalco.xlsx · collar*.xlsx / .csv",
        "synonyms_hint": "HOLEID (HOLE, SONDAJE, TALADRO) · EAST (ESTE, X) · NORTH (NORTE, Y) · RL (ELEV, COTA, Z) · EOH (DEPTH, PROF)",
        "required_cols": ["HOLEID", "EAST", "NORTH", "RL"],
        "numeric_cols": ["EAST", "NORTH", "RL", "EOH"],
        "default_cols": ["HOLEID", "EAST", "NORTH", "RL", "EOH"],
        "preferred_sheets": [],
        "column_synonyms": {
            "HOLEID": ["HOLEID", "HOLE_ID", "HOLE", "SONDAJE", "TALADRO", "BHID", "ID_SONDAJE", "POZO", "SONDAJE DIAMANTINO"],
            "EAST": ["EAST", "ESTE", "EASTING", "COORD_X", "COORDENADA_X", "UTM_E", "X"],
            "NORTH": ["NORTH", "NORTE", "NORTHING", "COORD_Y", "COORDENADA_Y", "UTM_N", "Y"],
            "RL": ["RL", "ELEV", "ELEVACION", "ELEVATION", "COTA", "ALTITUD", "COLLAR_Z", "MSNM", "Z"],
            "EOH": ["EOH", "DEPTH", "PROF", "PROFUNDIDAD", "TOTAL_DEPTH", "LONGITUD", "L_TOTAL"],
        },
    },
    "survey": {
        "title": "Survey (Trayectorias e Inclinaciones)",
        "recognized_files": "Survey_Ferrob_chalco.xlsx · survey*.xlsx / .csv",
        "synonyms_hint": "HOLEID (HOLE, SONDAJE) · DEPTH (PROF, MD) · AZIM_UTM (AZIM_AMG, AZIMUT, AZ) · DIP (INCLINACION, PLUNGE)",
        "required_cols": ["HOLEID", "DEPTH", "DIP", "AZIM_UTM"],
        "numeric_cols": ["DEPTH", "DIP", "AZIM_UTM"],
        "default_cols": ["HOLEID", "DEPTH", "DIP", "AZIM_UTM"],
        "preferred_sheets": ["Hoja1"],
        "column_synonyms": {
            "HOLEID": ["HOLEID", "HOLE_ID", "HOLE", "SONDAJE", "TALADRO", "BHID"],
            "DEPTH": ["DEPTH", "PROF", "PROFUNDIDAD", "DISTANCIA", "MD", "AT"],
            "DIP": ["DIP", "INCLINACION", "PLUNGE", "BUZAMIENTO"],
            "AZIM_UTM": ["AZIM_UTM", "AZIM_AMG", "AZIMUT", "AZIMUTH", "AZM", "BEARING", "BRG", "RUMBO", "AZ"],
        },
    },
    "ensayos": {
        "title": "Ensayos Especiales (UCS, TI, TX, CD, CE)",
        "recognized_files": "ENSAYOS_ESPECIALES.xlsx (hoja Base_Datos (2)) · ensayos*.xlsx / .csv",
        "synonyms_hint": "HOLEID (SONDAJE, HOLE) · SAMPLE_ID (MUESTRA) · FROM (DESDE) · TO (HASTA) · TEST_TYPE (TIPO DE ENSAYO) · LITO1 (LITO 1, SIMPLE_LITH) · UCS / E / ν / σ1 / σ3 / σn / τ",
        "required_cols": ["HOLEID"],
        "numeric_cols": [
            "FROM", "TO", "UCS_LAB", "UCS_DIAMETRO", "UCS_CARGA",
            "YOUNG_MODULUS", "POISSON_RATIO",
            "TI_CARGA", "TI_MPA", "TI_KGCM2",
            "CD_AREA", "NORMAL_STRESS", "SHEAR_STRESS", "CD_COHESION", "CD_FRICCION",
            "SIGMA_3", "SIGMA_1", "TX_RESISTENCIA", "TX_MI", "TX_COHESION", "TX_FRICCION",
            "PESO_UNITARIO",
        ],
        "default_cols": ["HOLEID", "SAMPLE_ID", "FROM", "TO", "TEST_CODE", "ASSAY_KEY", "LITO1", "LITO2", "LITO3", "UCS_LAB"],
        "preferred_sheets": ["Base_Datos (2)"],
        "column_synonyms": {
            "HOLEID": ["SONDAJE DIAMANTINO", "SONDAJE", "TALADRO", "HOLEID", "HOLE_ID", "HOLE", "BHID"],
            "SAMPLE_ID": ["CODIGO DE MUESTRA", "MUESTRA", "SAMPLE_ID", "SAMPLE"],
            "FROM": ["DESDE (M)", "DESDE_M", "FROM_M", "DESDE", "FROM"],
            "TO": ["HASTA (M)", "HASTA_M", "TO_M", "HASTA", "TO"],
            "TEST_TYPE": ["TIPO DE ENSAYO", "TEST_TYPE", "TIPO_ENSAYO", "ENSAYO"],
            "LITO1": ["LITO 1", "LITO1", "LITOLOGIA 1", "SIMPLE_LITH", "LITOLOGIA", "LITHOLOGY", "LITH"],
            "LITO2": ["LITO 2", "LITO2", "LITOLOGIA 2"],
            "LITO3": ["LITO 3", "LITO3", "LITOLOGIA 3"],
            "UCS_LAB": ["RESISTENCIA A LA COMPRESION UNIAXIAL (MPA)", "UCS_LAB", "UCS (MPA)", "UCS_MPA", "UCS"],
            "UCS_DIAMETRO": ["DIAMETRO (MM)", "DIAMETRO", "UCS_DIAMETRO"],
            "UCS_CARGA": ["CARGA DE ROTURA", "UCS_CARGA"],
            "UCS_ROTURA": ["TIPO DE ROTURA", "UCS_ROTURA"],
            "YOUNG_MODULUS": ["MODULO DE YOUNG (GPA)", "YOUNG_MODULUS", "MODULO YOUNG", "E (GPA)"],
            "POISSON_RATIO": ["RELACION DE POISSON", "POISSON_RATIO", "POISSON"],
            "TI_MPA": ["TRACCION RESISTENCIA (MPA)", "RESISTENCIA TRACCION (MPA)", "TI_MPA"],
            "TI_CARGA": ["CARGA PROMEDIO", "TI_CARGA"],
            "CD_FRACTURA": ["TIPO DE FRACTURA", "CD_FRACTURA"],
            "CD_AREA": ["AREA (CM2)", "AREA", "CD_AREA"],
            "NORMAL_STRESS": ["ESFUERZO NORMAL (MPA)", "ESF NORMAL (MPA)", "ESF NORMAL (KPA)", "NORMAL_STRESS", "SIGMA_N"],
            "SHEAR_STRESS": ["ESFUERZO DE CORTE (MPA)", "ESF CORTE (MPA)", "ESF CORTE (KPA)", "SHEAR_STRESS", "TAU"],
            "CD_COHESION": ["COHESION CD", "CORTE COHESION", "CD_COHESION"],
            "CD_FRICCION": ["ANGULO FRICCION CD", "CORTE FRICCION", "CD_FRICCION"],
            "SIGMA_3": ["CARGA DE CONFINAMIENTO (MPA)", "SIGMA_3", "SIGMA3"],
            "SIGMA_1": ["ESFUERZO MAXIMO (MPA)", "SIGMA_1", "SIGMA1"],
            "TX_RESISTENCIA": ["RESISTENCIA TRIAXIAL", "TX_RESISTENCIA"],
            "TX_MI": ["MI TRIAXIAL", "TX_MI"],
            "TX_COHESION": ["COHESION TX", "TRIAXIAL COHESION", "TX_COHESION"],
            "TX_FRICCION": ["ANGULO FRICCION TX", "TRIAXIAL FRICCION", "TX_FRICCION"],
            "PESO_UNITARIO": ["PESO UNITARIO", "PESO_UNITARIO"],
            "LABORATORIO": ["LABORATORIO", "LAB"],
            "PROYECTO": ["PROYECTO", "PROJECT"],
            "SECTOR": ["SECTORES", "SECTOR", "DOMINIO"],
            "CAMPANIA": ["CAMPANA DE PERFORACION", "CAMPANA", "CAMPANIA", "CAMPAIGN"],
        },
    },
    "litologia": {
        "title": "Logueo Litológico (Intervalos Desde-Hasta)",
        "recognized_files": "BD_SONDAJES_LOGUEO_2026_Rev1.xlsx (hoja Litologia) · asay*.csv / .xlsx",
        "synonyms_hint": "HOLEID (HOLE, SONDAJE) · FROM (DESDE) · TO (HASTA) · LITO1 (LITO 1, SIMPLE_LITH, LITOLOGIA, LITH) · LITO2 · LITO3",
        "required_cols": ["HOLEID", "FROM", "TO", "LITO1"],
        "numeric_cols": ["FROM", "TO"],
        "default_cols": ["HOLEID", "FROM", "TO", "LITO1", "LITO2", "LITO3"],
        "preferred_sheets": ["LGG", "Litologia", "Assay", "Asay"],
        "column_synonyms": {
            "HOLEID": ["HOLEID", "HOLE_ID", "HOLE", "SONDAJE", "TALADRO", "BHID"],
            "FROM": ["FROM", "FROM_M", "DESDE", "DESDE (M)", "DESDE_M", "INICIO"],
            "TO": ["TO", "TO_M", "HASTA", "HASTA (M)", "HASTA_M", "FIN"],
            "LITO1": ["LITO 1", "LITO1", "LITOLOGIA 1", "LITOLOGIA_1", "SIMPLE_LITH", "LITOLOGIA", "LITHOLOGY", "LITH", "ROCK", "ROCA"],
            "LITO2": ["LITO 2", "LITO2", "LITOLOGIA 2", "LITOLOGIA_2"],
            "LITO3": ["LITO 3", "LITO3", "LITOLOGIA 3", "LITOLOGIA_3"],
        },
    },
    "topografia": {
        "title": "Topografía 3D (DXF / XYZ)",
        "recognized_files": "*.dxf (POINT, 3DFACE, POLYLINE) · *.xyz / .csv",
        "synonyms_hint": "Entidades DXF (10/20/30) · CSV/XYZ: X (EAST, ESTE), Y (NORTH, NORTE), Z (ELEV, COTA, RL)",
        "required_cols": ["X", "Y", "Z"],
        "numeric_cols": ["X", "Y", "Z"],
        "default_cols": ["X", "Y", "Z"],
        "preferred_sheets": [],
        "column_synonyms": {},
    },
}

TABULAR_DATASET_KEYS = ("collar", "survey", "ensayos", "litologia")


def _norm_header(text: str) -> str:
    """Convierte encabezados a ASCII en mayúsculas sin tildes ni espacios repetidos."""
    raw = unicodedata.normalize("NFKD", str(text).strip())
    ascii_txt = raw.encode("ascii", "ignore").decode("ascii").upper()
    return re.sub(r"\s+", " ", ascii_txt).strip()


def _compact_header(text: str) -> str:
    return re.sub(r"[^A-Z0-9]", "", _norm_header(text))


def _deduplicate_columns(cols) -> list:
    seen = {}
    res = []
    for c in cols:
        base = str(c).strip()
        if base in seen:
            seen[base] += 1
            res.append(f"{base}_{seen[base]}")
        else:
            seen[base] = 0
            res.append(base)
    return res


def _map_columns_with_synonyms(df: pd.DataFrame, synonym_map: dict) -> pd.DataFrame:
    """
    Mapea nombres de columnas hacia el esquema estándar usando primero coincidencia exacta
    (normalizada / compactada) y luego coincidencia parcial para sinónimos largos.
    """
    df = df.copy()
    df.columns = _deduplicate_columns(df.columns)
    norm_cols = {c: _norm_header(c) for c in df.columns}
    comp_cols = {c: _compact_header(c) for c in df.columns}

    rename_dict = {}
    used_targets = set()

    # Pasada 1: coincidencia exacta contra sinónimos
    for target, aliases in synonym_map.items():
        norm_aliases = [_norm_header(a) for a in aliases]
        comp_aliases = [_compact_header(a) for a in aliases]
        for orig_col, nc in norm_cols.items():
            if orig_col in rename_dict:
                continue
            if nc in norm_aliases or comp_cols[orig_col] in comp_aliases:
                rename_dict[orig_col] = target
                used_targets.add(target)
                break

    # Pasada 2: coincidencia por subcadena para sinónimos descriptivos (>= 3 caracteres)
    for target, aliases in synonym_map.items():
        if target in used_targets:
            continue
        long_aliases = [_norm_header(a) for a in aliases if len(_compact_header(a)) >= 3]
        for orig_col, nc in norm_cols.items():
            if orig_col in rename_dict:
                continue
            if any(alias in nc for alias in long_aliases):
                rename_dict[orig_col] = target
                used_targets.add(target)
                break

    df.rename(columns=rename_dict, inplace=True)
    return df


def standardize_test_type(test_str: str) -> str:
    return map_test_code_sql(test_str)


def _read_tabular_bytes(decoded: bytes, filename: str, preferred_sheets=None) -> pd.DataFrame:
    """Lee .xlsx / .xls / .csv desde bytes manejando cabeceras dobles (ej. ENSAYOS_ESPECIALES)."""
    low = (filename or "").lower()
    if low.endswith(".csv"):
        text = decoded.decode("utf-8-sig", errors="replace")
        try:
            df = pd.read_csv(io.StringIO(text), sep=None, engine="python")
        except Exception:
            df = pd.read_csv(io.StringIO(text))
        return df

    xl = pd.ExcelFile(io.BytesIO(decoded))
    sheet = xl.sheet_names[0]
    if preferred_sheets:
        for pref in preferred_sheets:
            for s in xl.sheet_names:
                if pref.lower() == s.lower() or pref.lower() in s.lower():
                    sheet = s
                    break
            else:
                continue
            break

    df = pd.read_excel(xl, sheet_name=sheet)
    unnamed_ratio = sum(1 for c in df.columns if str(c).startswith("Unnamed:")) / max(len(df.columns), 1)
    if sheet.lower() == "base_datos (2)" or unnamed_ratio > 0.5:
        df_h1 = pd.read_excel(xl, sheet_name=sheet, header=1)
        unnamed_h1 = sum(1 for c in df_h1.columns if str(c).startswith("Unnamed:")) / max(len(df_h1.columns), 1)
        if unnamed_h1 < unnamed_ratio:
            df = df_h1
    return df


def _process_dataframe_for_key(df: pd.DataFrame, key: str) -> pd.DataFrame:
    """Aplica mapeo de sinónimos, tipado numérico y normalización litológica según el tipo."""
    cfg = DATASET_CONFIGS[key]
    df = _map_columns_with_synonyms(df, cfg["column_synonyms"])
    df = df.dropna(how="all")

    if "HOLEID" in df.columns:
        df["HOLEID"] = df["HOLEID"].astype(str).str.strip()
        df = df[~df["HOLEID"].str.upper().isin(["", "NAN", "NONE"])]

    for col in cfg["numeric_cols"]:
        if col in df.columns and isinstance(df[col], pd.Series):
            df[col] = pd.to_numeric(df[col], errors="coerce")

    if key == "ensayos":
        if "TEST_TYPE" in df.columns:
            df["TEST_CODE"] = df["TEST_TYPE"].apply(standardize_test_type)
        else:
            df["TEST_CODE"] = "UCS"
        sids = df["SAMPLE_ID"] if "SAMPLE_ID" in df.columns else [None] * len(df)
        df["ASSAY_KEY"] = [
            compute_assay_key(sid, tc, idx)
            for idx, (sid, tc) in enumerate(zip(sids, df["TEST_CODE"]), 1)
        ]
        if "FROM" in df.columns and "TO" in df.columns:
            df["MID_DEPTH"] = (df["FROM"] + df["TO"]) / 2.0
        elif "FROM" in df.columns:
            df["MID_DEPTH"] = df["FROM"]
        df = normalize_lithology_dataframe(df)
        if {"LITO1", "LITO2", "LITO3"}.intersection(df.columns):
            l1s = df["LITO1"] if "LITO1" in df.columns else [None] * len(df)
            l2s = df["LITO2"] if "LITO2" in df.columns else [None] * len(df)
            l3s = df["LITO3"] if "LITO3" in df.columns else [None] * len(df)
            df["COLOR"] = [resolve_litho_combo(a, b, c)["bg"] for a, b, c in zip(l1s, l2s, l3s)]
    elif key == "litologia":
        df = normalize_lithology_dataframe(df)
        if {"LITO1", "LITO2", "LITO3"}.intersection(df.columns):
            l1s = df["LITO1"] if "LITO1" in df.columns else [None] * len(df)
            l2s = df["LITO2"] if "LITO2" in df.columns else [None] * len(df)
            l3s = df["LITO3"] if "LITO3" in df.columns else [None] * len(df)
            df["COLOR"] = [resolve_litho_combo(a, b, c)["bg"] for a, b, c in zip(l1s, l2s, l3s)]

    return df.reset_index(drop=True)


def _read_merged_litologia_excel(decoded: bytes, filename: str) -> pd.DataFrame | None:
    """Combina hojas válidas de logueo litológico (p. ej. Litologia + Validación_Logueo) sin duplicados."""
    low = (filename or "").lower()
    if low.endswith(".csv"):
        return None
    try:
        xl = pd.ExcelFile(io.BytesIO(decoded))
    except Exception:
        return None

    def _sheet_priority(name: str) -> tuple[int, str]:
        n = _norm_header(name)
        if n == "LGG":
            return (0, n)
        if n == "LITOLOGIA":
            return (1, n)
        if "LITOLOG" in n or "ASSAY" in n or "ASAY" in n:
            return (2, n)
        if "VALIDACION" in n and "LOGUEO" in n:
            return (3, n)
        return (99, n)

    candidates = sorted(
        [(prio, s) for s in xl.sheet_names for prio, _ in [_sheet_priority(s)] if prio < 99],
        key=lambda x: x[0],
    )
    if len(candidates) <= 1 and not any(_norm_header(s) == "LGG" for _, s in candidates):
        return None

    frames = []
    for _, sheet_name in candidates:
        try:
            df_s = pd.read_excel(xl, sheet_name=sheet_name)
            unnamed_ratio = sum(1 for c in df_s.columns if str(c).startswith("Unnamed:")) / max(len(df_s.columns), 1)
            if _norm_header(sheet_name) == "LGG" and unnamed_ratio > 0.3:
                for hdr_row in (3, 2, 1):
                    df_try = pd.read_excel(xl, sheet_name=sheet_name, header=hdr_row)
                    u2 = sum(1 for c in df_try.columns if str(c).startswith("Unnamed:")) / max(len(df_try.columns), 1)
                    if u2 < unnamed_ratio:
                        df_s = df_try
                        break
            df_proc = _process_dataframe_for_key(df_s, "litologia")
            req = {"HOLEID", "FROM", "TO", "LITO1"}
            if req.issubset(df_proc.columns):
                valid = df_proc.dropna(subset=["HOLEID", "FROM", "TO"])
                valid = valid[valid["TO"] > valid["FROM"]]
                if not valid.empty:
                    frames.append(valid)
        except Exception:
            continue

    if not frames:
        return None

    combined = pd.concat(frames, ignore_index=True)
    combined["_HOLE_KEY"] = combined["HOLEID"].astype(str).str.strip().str.upper()
    combined = combined.drop_duplicates(subset=["_HOLE_KEY", "FROM", "TO"], keep="first")
    combined = combined.drop(columns=["_HOLE_KEY"]).reset_index(drop=True)
    return normalize_lithology_dataframe(combined)


def detect_dataset_key(filename: str, df_raw: pd.DataFrame) -> str:
    """Detecta automáticamente a qué tabla corresponde un archivo Excel/CSV."""
    scores = {k: 0 for k in TABULAR_DATASET_KEYS}
    for key in TABULAR_DATASET_KEYS:
        cfg = DATASET_CONFIGS[key]
        mapped = _map_columns_with_synonyms(df_raw.head(5), cfg["column_synonyms"])
        cols = set(mapped.columns)
        req_hits = sum(1 for r in cfg["required_cols"] if r in cols)
        scores[key] += req_hits * 10
        if key == "ensayos" and any(c in cols for c in ("UCS_LAB", "SIGMA_1", "TEST_TYPE", "YOUNG_MODULUS", "NORMAL_STRESS")):
            scores[key] += 25
        if key == "survey" and "DIP" in cols and "AZIM_UTM" in cols:
            scores[key] += 25
        if key == "collar" and "EAST" in cols and "NORTH" in cols:
            scores[key] += 25
        if key == "litologia" and "FROM" in cols and "TO" in cols and "LITO1" in cols:
            scores[key] += 22

    low = (filename or "").lower()
    if "collar" in low:
        scores["collar"] += 15
    if "survey" in low:
        scores["survey"] += 15
    if "ensay" in low or "special" in low:
        scores["ensayos"] += 15
    if "asay" in low or "assay" in low or "logueo" in low or "lito" in low:
        scores["litologia"] += 15

    return max(scores, key=lambda k: scores[k])


def import_dataset_from_bytes(decoded: bytes, filename: str, target_key: str = None) -> tuple:
    """
    Decodifica y procesa un archivo tabular o de topografía a partir de sus bytes crudos.
    Retorna: (detected_key, data_obj, info_msg, is_ok)
    """
    if not decoded:
        return target_key, pd.DataFrame(), "Contenido de archivo vacío o inválido.", False

    low_name = (filename or "").lower()
    if target_key == "topografia" or low_name.endswith((".dxf", ".dxf.gz", ".xyz", ".xyz.gz", ".gtopo", ".gtopo.gz")):
        try:
            if low_name.endswith((".gtopo", ".gtopo.gz")):
                topo = parse_gtopo_bytes(decoded, fallback_filename=filename)
            elif low_name.endswith((".dxf", ".dxf.gz")):
                orig_name = filename[:-3] if low_name.endswith(".gz") else filename
                topo = parse_dxf_bytes(decoded, orig_name)
            else:
                orig_name = filename[:-3] if low_name.endswith(".gz") else filename
                topo = parse_xyz_bytes(decoded, orig_name)
            eff_name = topo.get("filename") or filename
            b = topo["bounds"]
            return (
                "topografia",
                topo,
                f"Cargado '{eff_name}' como Topografía 3D ({topo['points_count']:,} puntos · Z: {b['zmin']:.1f}–{b['zmax']:.1f} m).",
                True,
            )
        except Exception as exc:
            return "topografia", None, f"Error procesando topografía '{filename}': {exc}", False

    try:
        pref_sheets = DATASET_CONFIGS[target_key]["preferred_sheets"] if target_key in DATASET_CONFIGS else ["Base_Datos (2)", "Litologia"]
        df_raw = _read_tabular_bytes(decoded, filename, preferred_sheets=pref_sheets)
    except Exception as exc:
        return target_key, pd.DataFrame(), f"No se pudo leer '{filename}': {exc}", False

    key = target_key if target_key in TABULAR_DATASET_KEYS else detect_dataset_key(filename, df_raw)
    if key == "litologia":
        merged_lito = _read_merged_litologia_excel(decoded, filename)
        df_clean = merged_lito if merged_lito is not None else _process_dataframe_for_key(df_raw, key)
        est_df = _read_estructuras_excel(decoded, filename)
        if est_df is not None and not est_df.empty:
            df_clean.attrs["estructuras"] = est_df
    else:
        df_clean = _process_dataframe_for_key(df_raw, key)

    missing_req = [r for r in DATASET_CONFIGS[key]["required_cols"] if r not in df_clean.columns]
    if missing_req or df_clean.empty:
        hint = DATASET_CONFIGS[key]["synonyms_hint"]
        return (
            key,
            pd.DataFrame(columns=DATASET_CONFIGS[key]["default_cols"]),
            f"Archivo '{filename}' incompatible con {DATASET_CONFIGS[key]['title']}. Faltan columnas {missing_req or ['filas válidas']}. Esperadas: {hint}",
            False,
        )

    return key, df_clean, f"Cargado '{filename}' como {DATASET_CONFIGS[key]['title']} ({len(df_clean):,} registros).", True


def import_dataset_from_upload(contents: str, filename: str, target_key: str = None) -> tuple:
    """
    Decodifica y procesa un archivo subido en base64.
    Retorna: (detected_key, data_obj, info_msg, is_ok)
    """
    if not contents or "," not in contents:
        return target_key, pd.DataFrame(), "Contenido de archivo vacío o inválido.", False

    try:
        _, content_string = contents.split(",", 1)
        decoded = base64.b64decode(content_string)
    except Exception as exc:
        return target_key, pd.DataFrame(), f"No se pudo decodificar '{filename}': {exc}", False

    return import_dataset_from_bytes(decoded, filename, target_key=target_key)


def recompute_datasets_state(datasets: dict, skip_desurvey: bool = False) -> dict:
    """Recalcula desurveying 3D y métricas globales KPI tras cualquier carga o limpieza."""
    datasets.pop("_hole_idx", None)
    collar = datasets.get("collar", pd.DataFrame())
    survey = datasets.get("survey", pd.DataFrame())
    ensayos = datasets.get("ensayos", pd.DataFrame())
    litologia = datasets.get("litologia", pd.DataFrame())

    if not skip_desurvey:
        if not collar.empty and not survey.empty and {"HOLEID", "EAST", "NORTH", "RL"}.issubset(collar.columns) and {"HOLEID", "DEPTH", "DIP", "AZIM_UTM"}.issubset(survey.columns):
            try:
                datasets["desurvey"] = desurvey_minimum_curvature(collar, survey)
            except Exception:
                datasets["desurvey"] = pd.DataFrame()
        else:
            datasets["desurvey"] = pd.DataFrame()

    holes_set = set()
    if not collar.empty and "HOLEID" in collar.columns:
        holes_set.update(collar["HOLEID"].dropna().astype(str).str.strip().unique())
    n_holes = len(holes_set)

    n_samples = len(ensayos) if not ensayos.empty else len(litologia)
    n_special = len(ensayos) if not ensayos.empty else 0

    litos_set = set()
    if not ensayos.empty and "LITO1" in ensayos.columns:
        litos_set.update(ensayos["LITO1"].dropna().astype(str).str.strip().unique())
    if not litologia.empty and "LITO1" in litologia.columns:
        litos_set.update(litologia["LITO1"].dropna().astype(str).str.strip().unique())

    datasets["metrics"] = {
        "sondajes": n_holes,
        "muestras": n_samples,
        "ensayos_especiales": n_special,
        "litologias": len(litos_set),
    }
    build_hole_indices(datasets)
    return datasets


def build_hole_indices(datasets: dict) -> dict:
    """Precalcula de forma thread-safe índices O(1) por HOLEID para lecturas concurrentes rápidas."""
    idx_cache = {}
    for table_key in ("collar", "survey", "litologia", "ensayos", "estructuras"):
        df = datasets.get(table_key)
        if df is None or not isinstance(df, pd.DataFrame) or df.empty or "HOLEID" not in df.columns:
            continue
        df_sig = (id(df), len(df))
        hole_series = df["HOLEID"].astype(str).str.strip().str.upper()
        groups = {}
        for pos, h in enumerate(hole_series.tolist()):
            if h not in groups:
                groups[h] = [pos]
            else:
                groups[h].append(pos)
        idx_map = {k: np.asarray(v, dtype=np.int64) for k, v in groups.items()}
        idx_cache[table_key] = (df_sig, idx_map)
    datasets["_hole_idx"] = idx_cache
    return idx_cache


def get_hole_subset(datasets: dict, table_key: str, hole_id: str) -> pd.DataFrame:
    """Obtiene rápidamente las filas de una tabla para un HOLEID usando índice O(1) thread-safe."""
    df = datasets.get(table_key, pd.DataFrame())
    if df is None or not isinstance(df, pd.DataFrame) or df.empty or "HOLEID" not in df.columns or not hole_id:
        return pd.DataFrame()
    h_key = str(hole_id).strip().upper()
    if not h_key:
        return pd.DataFrame()

    df_sig = (id(df), len(df))
    idx_cache = datasets.get("_hole_idx")
    entry = idx_cache.get(table_key) if isinstance(idx_cache, dict) else None
    if entry is None or entry[0] != df_sig:
        with _DATA_LOCK:
            idx_cache = datasets.setdefault("_hole_idx", {})
            entry = idx_cache.get(table_key)
            if entry is None or entry[0] != df_sig:
                hole_series = df["HOLEID"].astype(str).str.strip().str.upper()
                groups = {}
                for pos, h in enumerate(hole_series.tolist()):
                    if h not in groups:
                        groups[h] = [pos]
                    else:
                        groups[h].append(pos)
                idx_map = {k: np.asarray(v, dtype=np.int64) for k, v in groups.items()}
                entry = (df_sig, idx_map)
                idx_cache[table_key] = entry

    pos_arr = entry[1].get(h_key)
    if pos_arr is None or len(pos_arr) == 0:
        return df.iloc[0:0]
    return df.iloc[pos_arr]


def _read_estructuras_excel(decoded: bytes, filename: str) -> pd.DataFrame | None:
    """Extrae la hoja LG EST. (si existe en el Excel de Logueo) para trazado estructural de Corte Directo."""
    if (filename or "").lower().endswith(".csv"):
        return None
    try:
        xl = pd.ExcelFile(io.BytesIO(decoded))
    except Exception:
        return None
    target_sheet = next((s for s in xl.sheet_names if "LG EST" in _norm_header(s)), None)
    if not target_sheet:
        return None
    try:
        df_s = pd.read_excel(xl, sheet_name=target_sheet)
        unnamed_ratio = sum(1 for c in df_s.columns if str(c).startswith("Unnamed:")) / max(len(df_s.columns), 1)
        if unnamed_ratio > 0.3:
            for hdr_row in (3, 2, 1):
                df_try = pd.read_excel(xl, sheet_name=target_sheet, header=hdr_row)
                u2 = sum(1 for c in df_try.columns if str(c).startswith("Unnamed:")) / max(len(df_try.columns), 1)
                if u2 < unnamed_ratio:
                    df_s = df_try
                    break
        df_s.columns = _deduplicate_columns(df_s.columns)
        syn = {
            "HOLEID": ["TALADRO", "SONDAJE", "HOLEID", "HOLE"],
            "FROM": ["DE:", "DE", "FROM", "DESDE"],
            "TO": ["A:", "A", "TO", "HASTA"],
            "DEPTH": ["PROFUNDIDAD", "PROF", "DEPTH"],
            "TIPO_ESTRUCTURA": ["TIPO DE ESTRUCTURA", "TIPO ESTRUCTURA", "TIPO_ESTRUCTURA"],
            "ALPHA": ["ALFA", "ALPHA"],
            "BETA": ["BETA"],
            "DIP": ["DIP", "BUZAMIENTO"],
            "AZIMUTH": ["AZIMUT", "AZIMUTH", "DIP DIR", "DIPDIR"],
            "FORMA": ["FORMA"],
            "RUGOSIDAD": ["RUGOSIDAD"],
            "JRC10": ["JRC10", "JRC"],
            "ABERTURA": ["ABERTURA"],
            "TIPO_RELLENO1": ["TIPO RELLENO 1", "RELLENO 1", "TIPO_RELLENO1"],
        }
        mapped = _map_columns_with_synonyms(df_s, syn)
        if not {"HOLEID", "FROM", "TO"}.issubset(mapped.columns):
            return None
        mapped["HOLEID"] = mapped["HOLEID"].astype(str).str.strip()
        for nc in ("FROM", "TO", "DEPTH", "ALPHA", "BETA", "DIP", "AZIMUTH", "JRC10"):
            if nc in mapped.columns:
                mapped[nc] = pd.to_numeric(mapped[nc], errors="coerce")
        return mapped.dropna(subset=["HOLEID", "FROM", "TO"]).reset_index(drop=True)
    except Exception:
        return None


def update_dataset_in_memory(datasets: dict, key: str, df: pd.DataFrame, filename: str, origin: str = "Importado en memoria") -> dict:
    """Reemplaza un dataset específico en memoria y actualiza metadatos y métricas."""
    datasets[key] = df
    if key == "litologia" and isinstance(df, pd.DataFrame) and "estructuras" in df.attrs:
        datasets["estructuras"] = df.attrs["estructuras"]
    sources = datasets.setdefault("sources", {})
    sources[key] = {
        "filename": filename,
        "origin": origin,
        "rows": len(df),
    }
    return recompute_datasets_state(datasets)


def update_topography_in_memory(datasets: dict, topo_data: dict, filename: str, origin: str = "Importado en memoria") -> dict:
    """Guarda puntos e índice espacial DXF/XYZ de topografía en memoria local."""
    datasets["topografia"] = topo_data
    datasets.setdefault("sources", {})["topografia"] = {
        "filename": filename,
        "origin": origin,
        "rows": int(topo_data.get("points_count", 0)) if topo_data else 0,
    }
    return recompute_datasets_state(datasets)


def clear_dataset_in_memory(datasets: dict, key: str) -> dict:
    """Vacía un dataset (o todos si key == 'all') en la sesión actual en memoria."""
    keys = list(DATASET_CONFIGS.keys()) if key == "all" else [key]
    for k in keys:
        if k == "topografia":
            datasets["topografia"] = None
        else:
            datasets[k] = pd.DataFrame(columns=DATASET_CONFIGS[k]["default_cols"])
        datasets.setdefault("sources", {})[k] = {
            "filename": "Sin archivo",
            "origin": "Limpiado (vacío)",
            "rows": 0,
        }
    return recompute_datasets_state(datasets)


def get_available_holes(datasets: dict) -> list:
    """Obtiene la lista ordenada de sondajes disponibles desde Collar, Logueo o Ensayos."""
    for src in ("collar", "litologia", "ensayos"):
        df = datasets.get(src, pd.DataFrame())
        if not df.empty and "HOLEID" in df.columns:
            holes = sorted({str(x).strip() for x in df["HOLEID"].dropna() if str(x).strip()})
            if holes:
                return holes
    return []


def _default_files_signature() -> tuple:
    sig = []
    for key in sorted(DEFAULT_PATHS.keys()):
        path = DEFAULT_PATHS[key]
        if os.path.exists(path):
            st = os.stat(path)
            sig.append((key, path, int(st.st_mtime_ns), int(st.st_size)))
        else:
            sig.append((key, path, None, None))
    return tuple(sig)


def load_default_datasets(use_cache: bool = True):
    with _DATA_LOCK:
        sig = _default_files_signature()
        if use_cache and os.path.exists(EXCEL_CACHE_PATH):
            try:
                with open(EXCEL_CACHE_PATH, "rb") as f:
                    cached = pickle.load(f)
                if isinstance(cached, dict) and cached.get("signature") == sig and isinstance(cached.get("datasets"), dict):
                    ds_cached = cached["datasets"]
                    build_hole_indices(ds_cached)
                    return ds_cached
            except Exception:
                pass

        datasets = {"sources": {}, "topografia": None, "estructuras": pd.DataFrame(), "source_mode": "excel", "project": "Ferrobamba"}
        datasets["sources"]["topografia"] = {"filename": "Sin archivo", "origin": "Sin archivo", "rows": 0}

        for key, path in DEFAULT_PATHS.items():
            if os.path.exists(path):
                try:
                    with open(path, "rb") as f:
                        raw_bytes = f.read()
                    df_clean = _read_merged_litologia_excel(raw_bytes, os.path.basename(path)) if key == "litologia" else None
                    if df_clean is None:
                        df_raw = _read_tabular_bytes(raw_bytes, os.path.basename(path), preferred_sheets=DATASET_CONFIGS[key]["preferred_sheets"])
                        df_clean = _process_dataframe_for_key(df_raw, key)
                    datasets[key] = df_clean
                    datasets["sources"][key] = {
                        "filename": os.path.basename(path),
                        "origin": "Archivo base",
                        "rows": len(df_clean),
                    }
                except Exception as e:
                    print(f"Error cargando {key}: {e}")
                    datasets[key] = pd.DataFrame(columns=DATASET_CONFIGS[key]["default_cols"])
                    datasets["sources"][key] = {"filename": os.path.basename(path), "origin": "Error al cargar", "rows": 0}
            else:
                datasets[key] = pd.DataFrame(columns=DATASET_CONFIGS[key]["default_cols"])
                datasets["sources"][key] = {"filename": "Sin archivo", "origin": "No encontrado", "rows": 0}

        recompute_datasets_state(datasets)
        if use_cache:
            try:
                os.makedirs(CACHE_DIR, exist_ok=True)
                with open(EXCEL_CACHE_PATH, "wb") as f:
                    pickle.dump({"signature": sig, "datasets": datasets}, f, protocol=pickle.HIGHEST_PROTOCOL)
            except Exception as cache_exc:
                print(f"[Cache Excel] No se pudo escribir caché: {cache_exc}")
        return datasets


def infer_hole_project(hole_id: str) -> str:
    """Infiere el proyecto cuando el archivo Excel no incluye columna PROYECTO."""
    h = str(hole_id or "").strip().upper()
    if h.startswith(("CR", "DDGT-CBIS", "CBIS")):
        return "Charcas"
    if h.startswith("CH"):
        return "Chalcobamba"
    return "Ferrobamba"


def filter_datasets_by_project(datasets: dict, project: str) -> dict:
    """Filtra un diccionario DATASETS de Excel por proyecto único sin mutar el original."""
    if not datasets or project not in VALID_PROJECTS:
        return datasets
    proj_up = project.strip().upper()
    collar = datasets.get("collar", pd.DataFrame())
    allowed_holes = set()
    if not collar.empty and "HOLEID" in collar.columns:
        if "PROYECTO" in collar.columns:
            p_vals = collar["PROYECTO"].fillna("").astype(str).str.strip().str.upper()
            mask = p_vals == proj_up
        else:
            mask = collar["HOLEID"].astype(str).apply(lambda h: infer_hole_project(h).upper() == proj_up)
        allowed_holes = set(collar.loc[mask, "HOLEID"].astype(str).str.strip().str.upper())

    filtered = {
        "sources": dict(datasets.get("sources", {})),
        "topografia": datasets.get("topografia"),
        "source_mode": datasets.get("source_mode", "excel"),
        "project": project,
        "sql_status": datasets.get("sql_status"),
    }
    for key in ("collar", "survey", "ensayos", "litologia", "estructuras"):
        df = datasets.get(key, pd.DataFrame())
        if df is None or df.empty or "HOLEID" not in df.columns:
            filtered[key] = df.copy() if isinstance(df, pd.DataFrame) else pd.DataFrame()
            continue
        if "PROYECTO" in df.columns and df["PROYECTO"].notna().any():
            m = df["PROYECTO"].fillna("").astype(str).str.strip().str.upper() == proj_up
            if not m.any() and allowed_holes:
                m = df["HOLEID"].astype(str).str.strip().str.upper().isin(allowed_holes)
        else:
            m = df["HOLEID"].astype(str).str.strip().str.upper().isin(allowed_holes)
        filtered[key] = df[m].reset_index(drop=True)

    master_desurv = datasets.get("desurvey")
    if isinstance(master_desurv, pd.DataFrame) and not master_desurv.empty and "HOLEID" in master_desurv.columns:
        if allowed_holes:
            m_des = master_desurv["HOLEID"].astype(str).str.strip().str.upper().isin(allowed_holes)
            filtered["desurvey"] = master_desurv[m_des].reset_index(drop=True)
        else:
            filtered["desurvey"] = master_desurv.iloc[0:0].copy()
        return recompute_datasets_state(filtered, skip_desurvey=True)
    return recompute_datasets_state(filtered)


def _first_finite(series_or_vals):
    for v in series_or_vals:
        try:
            fv = float(v)
            if np.isfinite(fv):
                return fv
        except Exception:
            continue
    return None


def _first_nonblank(series_or_vals) -> str:
    for v in series_or_vals:
        if v is None or (isinstance(v, float) and pd.isna(v)):
            continue
        s = str(v).strip()
        if s and s.upper() not in ("NAN", "NONE", "NULL"):
            return s
    return ""


def count_logical_assays(e_sub: pd.DataFrame) -> int:
    """Cuenta ensayos lógicos únicos en O(N) sin materializar diccionarios de filas."""
    if e_sub is None or e_sub.empty:
        return 0
    if {"TEST_CODE", "ASSAY_KEY"}.issubset(e_sub.columns):
        return int(len(e_sub[["TEST_CODE", "ASSAY_KEY"]].dropna().drop_duplicates()))
    return len(build_logical_assays_summary(e_sub, include_rows=False))


def build_logical_assays_summary(e_sub: pd.DataFrame, include_rows: bool = True) -> list:
    """
    Agrupa ensayos especiales por clave lógica (TEST_CODE, ASSAY_KEY) para unificar
    múltiples escalones de Corte Directo (CD) o etapas de Triaxial (TX) en 1 entidad
    interactiva por ensayo real.
    """
    if e_sub is None or e_sub.empty:
        return []

    need_tc = "TEST_CODE" not in e_sub.columns
    need_ak = "ASSAY_KEY" not in e_sub.columns
    if include_rows or need_tc or need_ak:
        work = e_sub.copy()
        if need_tc:
            work["TEST_CODE"] = work["TEST_TYPE"].apply(standardize_test_type) if "TEST_TYPE" in work.columns else "UCS"
        if need_ak:
            sids = work["SAMPLE_ID"] if "SAMPLE_ID" in work.columns else [None] * len(work)
            work["ASSAY_KEY"] = [
                compute_assay_key(sid, tc, idx)
                for idx, (sid, tc) in enumerate(zip(sids, work["TEST_CODE"]), 1)
            ]
        for c in ("FROM", "TO", "MID_DEPTH"):
            if c in work.columns:
                work[c] = pd.to_numeric(work[c], errors="coerce")
    else:
        work = e_sub

    cols = set(work.columns)
    tc_list = work["TEST_CODE"].tolist()
    akey_list = work["ASSAY_KEY"].tolist()

    groups = {}
    for idx, (tc, akey) in enumerate(zip(tc_list, akey_list)):
        if tc is None or akey is None:
            continue
        if (isinstance(tc, float) and math.isnan(tc)) or (isinstance(akey, float) and math.isnan(akey)):
            continue
        k = (tc, akey)
        if k not in groups:
            groups[k] = [idx]
        else:
            groups[k].append(idx)

    if not groups:
        return []

    def _num_col(name: str):
        if name not in cols:
            return None
        s = work[name]
        if pd.api.types.is_numeric_dtype(s):
            return s.tolist()
        return pd.to_numeric(s, errors="coerce").tolist()

    def _raw_col(name: str):
        return work[name].tolist() if name in cols else None

    from_vals = _num_col("FROM")
    to_vals = _num_col("TO")
    mid_vals = _num_col("MID_DEPTH")
    l1_vals = _raw_col("LITO1")
    l2_vals = _raw_col("LITO2")
    l3_vals = _raw_col("LITO3")
    sid_vals = _raw_col("SAMPLE_ID")

    ucs_vals = _num_col("UCS_LAB")
    ym_vals = _num_col("YOUNG_MODULUS")
    nu_vals = _num_col("POISSON_RATIO")
    ti_vals = _num_col("TI_MPA")
    cd_coh_vals = _num_col("CD_COHESION")
    cd_fri_vals = _num_col("CD_FRICCION")
    shear_vals = _num_col("SHEAR_STRESS")
    tx_sig_vals = _num_col("TX_RESISTENCIA")
    tx_mi_vals = _num_col("TX_MI")
    tx_coh_vals = _num_col("TX_COHESION")
    tx_fri_vals = _num_col("TX_FRICCION")
    pf_vals = _num_col("PESO_UNITARIO")

    all_records = work.to_dict("records") if include_rows else None

    def _finite_at(arr, indices):
        if arr is None:
            return None
        for i in indices:
            v = arr[i]
            if v is not None:
                try:
                    fv = float(v)
                    if math.isfinite(fv):
                        return fv
                except Exception:
                    continue
        return None

    def _nonblank_at(arr, indices):
        if arr is None:
            return ""
        for i in indices:
            v = arr[i]
            if v is None or (isinstance(v, float) and math.isnan(v)):
                continue
            s = str(v).strip()
            if s and s.upper() not in ("NAN", "NONE", "NULL"):
                return s
        return ""

    grouped_items = []
    for (tc, akey), idxs in groups.items():
        if from_vals is not None and to_vals is not None:
            fv = [float(from_vals[i]) for i in idxs if from_vals[i] is not None and math.isfinite(float(from_vals[i]))]
            tv = [float(to_vals[i]) for i in idxs if to_vals[i] is not None and math.isfinite(float(to_vals[i]))]
            from_m = min(fv) if fv else (_finite_at(mid_vals, idxs) if mid_vals is not None else None)
            to_m = max(tv) if tv else from_m
        elif mid_vals is not None:
            from_m = _finite_at(mid_vals, idxs)
            to_m = from_m
        else:
            from_m, to_m = None, None

        if from_m is not None and to_m is not None and to_m < from_m:
            from_m, to_m = to_m, from_m
        mid_m = 0.5 * (from_m + to_m) if (from_m is not None and to_m is not None) else None

        l1 = _nonblank_at(l1_vals, idxs)
        l2 = _nonblank_at(l2_vals, idxs)
        l3 = _nonblank_at(l3_vals, idxs)

        sample_ids = []
        if sid_vals is not None:
            for i in idxs:
                v = sid_vals[i]
                if v is None or (isinstance(v, float) and math.isnan(v)):
                    continue
                s = str(v).strip()
                if s and s.upper() not in ("NAN", "NONE", "NULL") and s not in sample_ids:
                    sample_ids.append(s)

        n_stages = int(len(idxs))
        summary_metric = ""
        if tc == "UCS":
            ucs = _finite_at(ucs_vals, idxs)
            if ucs is not None:
                summary_metric = f"UCS {ucs:.1f} MPa"
        elif tc == "CE":
            ym = _finite_at(ym_vals, idxs)
            nu = _finite_at(nu_vals, idxs)
            parts = []
            if ym is not None:
                parts.append(f"E {ym:.1f} GPa")
            if nu is not None:
                parts.append(f"ν {nu:.2f}")
            summary_metric = " · ".join(parts)
        elif tc == "TI":
            ti = _finite_at(ti_vals, idxs)
            if ti is not None:
                summary_metric = f"σt {ti:.2f} MPa"
        elif tc == "CD":
            coh = _finite_at(cd_coh_vals, idxs)
            fri = _finite_at(cd_fri_vals, idxs)
            parts = []
            if coh is not None:
                parts.append(f"c {coh:.2f} MPa")
            if fri is not None:
                parts.append(f"φ {fri:.1f}°")
            if not parts and shear_vals is not None:
                tau_list = [float(shear_vals[i]) for i in idxs if shear_vals[i] is not None and math.isfinite(float(shear_vals[i]))]
                if tau_list:
                    parts.append(f"τmáx {max(tau_list):.2f} MPa")
            summary_metric = " · ".join(parts)
        elif tc == "TX":
            sig_ci = _finite_at(tx_sig_vals, idxs)
            mi = _finite_at(tx_mi_vals, idxs)
            coh = _finite_at(tx_coh_vals, idxs)
            fri = _finite_at(tx_fri_vals, idxs)
            parts = []
            if sig_ci is not None:
                parts.append(f"σci {sig_ci:.1f} MPa")
            if mi is not None:
                parts.append(f"mi {mi:.1f}")
            elif coh is not None and fri is not None:
                parts.append(f"c {coh:.1f} · φ {fri:.1f}°")
            summary_metric = " · ".join(parts)
        elif tc == "PF":
            pu = _finite_at(pf_vals, idxs)
            if pu is not None:
                summary_metric = f"γ {pu:.2f} g/cm³"

        grouped_items.append({
            "assay_key": str(akey),
            "test_code": str(tc),
            "sample_ids": sample_ids,
            "from_m": round(from_m, 2) if from_m is not None else None,
            "to_m": round(to_m, 2) if to_m is not None else None,
            "mid_m": round(mid_m, 2) if mid_m is not None else None,
            "l1": l1,
            "l2": l2,
            "l3": l3,
            "n_stages": n_stages,
            "summary_metric": summary_metric,
            "rows": [all_records[i] for i in idxs] if all_records is not None else [],
        })

    grouped_items.sort(key=lambda it: (it["from_m"] if it["from_m"] is not None else 9e9, it["test_code"], it["assay_key"]))
    return grouped_items


def parse_upload_contents(contents: str, filename: str) -> pd.DataFrame:
    """Decodifica el string base64 proveniente del dcc.Upload y normaliza códigos litológicos."""
    _, content_string = contents.split(",", 1)
    decoded = base64.b64decode(content_string)
    df = _read_tabular_bytes(decoded, filename)
    lito_cols = [c for c in df.columns if any(k in _norm_header(c) for k in ("LITO1", "LITO 1", "LITO2", "LITO 2", "LITO3", "LITO 3", "LITOLOGIA", "SIMPLE_LITH"))]
    if lito_cols:
        df = normalize_lithology_dataframe(df, columns=tuple(lito_cols))
    return df
