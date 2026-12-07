"""Cargador directo a SQL Server (db_ad0a4f_gema) con caché por proyecto y lectura estructural bajo demanda."""

import os
import re
import threading
import time
import numpy as np
import pandas as pd
import pyodbc
from dotenv import load_dotenv

from core.lithology_catalog import resolve_litho_combo

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
load_dotenv(os.path.join(BASE_DIR, ".env"))

VALID_PROJECTS = ("Ferrobamba", "Chalcobamba", "Charcas")

_SQL_LOCK = threading.RLock()
_SQL_PROJECT_CACHE = {}
_SQL_STRUCT_CACHE = {}

_TX_STAGE_RE = re.compile(r"-(?:TX|TRX)-M\d+[A-Za-z]$", re.IGNORECASE)


def compute_assay_key(sample_id, test_code: str = "", fallback_id=None) -> str:
    """
    Normaliza el identificador lógico de ensayo (alineado con GEMA-Ensayos_Especiales):
    - En TX con sufijo de etapa (ej. CHGT25-002-TX-M04A/B/C), agrupa quitando la letra final.
    - En CD y demás ensayos conserva el código de muestra unificado.
    """
    s = "" if sample_id is None or (isinstance(sample_id, float) and pd.isna(sample_id)) else str(sample_id).strip().upper()
    if not s or s in ("NAN", "NONE", "NULL"):
        return f"ID-{fallback_id}" if fallback_id is not None else ""
    tc = str(test_code or "").strip().upper()
    if tc == "TX" and _TX_STAGE_RE.search(s):
        return s[:-1]
    return s


def map_test_code_sql(test_str: str) -> str:
    if not test_str or pd.isna(test_str):
        return "OTRO"
    s = str(test_str).strip().upper()
    if "ELAST" in s or "ELÁST" in s or "CONSTANTES" in s or s == "CE":
        return "CE"
    if "TRACC" in s or "BRASIL" in s or s in ("TI", "TR"):
        return "TI"
    if "TRIAXIAL" in s or s == "TX":
        return "TX"
    if "CORTE" in s or s == "CD":
        return "CD"
    if "UCS" in s or "UNIAXIAL" in s:
        return "UCS"
    if "FISIC" in s or "FÍSIC" in s or "PROPIEDAD" in s or s == "PF":
        return "PF"
    return "OTRO"


def get_sql_server_label() -> str:
    server = os.getenv("DB_SERVER", "").strip()
    database = os.getenv("DB_NAME", "").strip()
    if server and database:
        return f"{server} / {database}"
    return server or database or ""


def get_sql_connection(timeout: int = 25):
    server = os.getenv("DB_SERVER", "").strip()
    database = os.getenv("DB_NAME", "").strip()
    user = os.getenv("DB_USER", "").strip()
    password = os.getenv("DB_PASSWORD", "").strip()
    driver = os.getenv("DB_DRIVER", "ODBC Driver 17 for SQL Server").strip() or "ODBC Driver 17 for SQL Server"
    if os.name != "nt" and driver.lower() == "sql server":
        driver = "ODBC Driver 17 for SQL Server"
    if not (server and database and user and password):
        raise RuntimeError("Faltan variables DB_SERVER / DB_NAME / DB_USER / DB_PASSWORD en .env")
    conn_str = (
        f"DRIVER={{{driver}}};SERVER={server};DATABASE={database};"
        f"UID={user};PWD={password};TrustServerCertificate=yes;"
    )
    return pyodbc.connect(conn_str, timeout=timeout)


def _fetch_df(cur, sql: str, params: tuple = ()) -> pd.DataFrame:
    cur.execute(sql, params)
    cols = [d[0] for d in cur.description]
    rows = cur.fetchall()
    if not rows:
        return pd.DataFrame(columns=cols)
    return pd.DataFrame.from_records(rows, columns=cols)


def clear_sql_cache(project: str = None):
    with _SQL_LOCK:
        if project:
            _SQL_PROJECT_CACHE.pop(project, None)
        else:
            _SQL_PROJECT_CACHE.clear()
            _SQL_STRUCT_CACHE.clear()


def load_project_datasets_from_sql(project: str = "Ferrobamba", force_refresh: bool = False) -> dict:
    """
    Carga Collar, Survey, Logueo LGG y Registro Maestro desde SQL Server para un único proyecto.
    Devuelve el diccionario estándar DATASETS listo para FastAPI y Three.js.
    """
    from core.data_loader import DATASET_CONFIGS, recompute_datasets_state

    proj = project if project in VALID_PROJECTS else "Ferrobamba"
    with _SQL_LOCK:
        if not force_refresh and proj in _SQL_PROJECT_CACHE:
            return _SQL_PROJECT_CACHE[proj]

    t0 = time.time()
    conn = get_sql_connection()
    try:
        cur = conn.cursor()

        df_collar = _fetch_df(
            cur,
            """
            SELECT
                s.SondajeID,
                s.CodigoSondaje AS HOLEID,
                s.Proyecto AS PROYECTO,
                ISNULL(c.NombreCampaña, '') AS CAMPANIA,
                CAST(co.CoordenadaEste AS FLOAT) AS EAST,
                CAST(co.CoordenadaNorte AS FLOAT) AS NORTH,
                CAST(co.Elevacion AS FLOAT) AS RL,
                CAST(co.ProfundidadTotal AS FLOAT) AS EOH
            FROM dbo.Sondajes s
            INNER JOIN dbo.Collar co ON s.SondajeID = co.SondajeID
            LEFT JOIN dbo.Campañas c ON s.CampañaID = c.CampañaID
            WHERE s.Proyecto = ?
            ORDER BY s.CodigoSondaje
            """,
            (proj,),
        )

        df_survey = _fetch_df(
            cur,
            """
            SELECT
                s.CodigoSondaje AS HOLEID,
                CAST(sv.Profundidad AS FLOAT) AS DEPTH,
                CAST(sv.Inclinacion AS FLOAT) AS DIP,
                CAST(sv.Azimut AS FLOAT) AS AZIM_UTM
            FROM dbo.Survey sv
            INNER JOIN dbo.Sondajes s ON sv.SondajeID = s.SondajeID
            WHERE s.Proyecto = ?
            ORDER BY sv.SondajeID, sv.Profundidad
            """,
            (proj,),
        )

        df_lgg = _fetch_df(
            cur,
            """
            SELECT
                s.CodigoSondaje AS HOLEID,
                CAST(l.IntervaloDe AS FLOAT) AS [FROM],
                CAST(l.IntervaloA AS FLOAT) AS [TO],
                l1.CodigoLitologia AS LITO1,
                l2.CodigoLitologia AS LITO2,
                l3.CodigoLitologia AS LITO3,
                l.ResistenciaEstimada AS RESISTENCIA,
                l.NumFracturasNaturales AS FRAC_NAT,
                l.NumeroRegistro AS NUM_REGISTRO,
                l.Proyecto AS PROYECTO
            FROM dbo.LogueoGeotecnicoGeneral l
            INNER JOIN dbo.Sondajes s ON l.SondajeID = s.SondajeID
            LEFT JOIN dbo.Litologias l1 ON l.Litologia1ID = l1.LitologiaID
            LEFT JOIN dbo.Litologias l2 ON l.Litologia2ID = l2.LitologiaID
            LEFT JOIN dbo.Litologias l3 ON l.Litologia3ID = l3.LitologiaID
            WHERE s.Proyecto = ?
            ORDER BY l.SondajeID, l.IntervaloDe
            """,
            (proj,),
        )

        df_ensayos = _fetch_df(
            cur,
            """
            SELECT
                rm.idd AS IDD,
                s.CodigoSondaje AS HOLEID,
                s.Proyecto AS PROYECTO,
                rm.campana AS CAMPANIA,
                rm.sectores AS SECTOR,
                rm.laboratorio AS LABORATORIO,
                rm.codigo_muestra AS SAMPLE_ID,
                rm.tipo_ensayo AS TEST_TYPE,
                CAST(rm.desde AS FLOAT) AS [FROM],
                CAST(rm.hasta AS FLOAT) AS [TO],
                CAST(rm.longitud_muestra AS FLOAT) AS LONGITUD,
                rm.lito1 AS LITO1,
                rm.lito2 AS LITO2,
                rm.lito3 AS LITO3,
                CAST(COALESCE(rm.ucs_resistencia, rm.ucs_resistencia_calculada) AS FLOAT) AS UCS_LAB,
                CAST(rm.ucs_diametro AS FLOAT) AS UCS_DIAMETRO,
                CAST(rm.ucs_carga_rotura AS FLOAT) AS UCS_CARGA,
                rm.ucs_rotura AS UCS_ROTURA,
                CAST(rm.elasticas_modulo_young AS FLOAT) AS YOUNG_MODULUS,
                CAST(rm.elasticas_poisson AS FLOAT) AS POISSON_RATIO,
                CAST(rm.traccion_carga_promedio AS FLOAT) AS TI_CARGA,
                CAST(rm.traccion_resistencia_mpa AS FLOAT) AS TI_MPA,
                CAST(rm.traccion_resistencia_kgcm2 AS FLOAT) AS TI_KGCM2,
                rm.traccion_observaciones AS TI_OBS,
                rm.corte_tipo_fractura AS CD_FRACTURA,
                CAST(rm.corte_area AS FLOAT) AS CD_AREA,
                CAST(rm.corte_esf_normal_mpa AS FLOAT) AS NORMAL_STRESS,
                CAST(rm.corte_esf_corte_mpa AS FLOAT) AS SHEAR_STRESS,
                CAST(rm.corte_esf_normal_kpa AS FLOAT) AS NORMAL_KPA,
                CAST(rm.corte_esf_corte_kpa AS FLOAT) AS SHEAR_KPA,
                CAST(rm.corte_cohesion_mpa AS FLOAT) AS CD_COHESION,
                CAST(rm.corte_angulo_friccion AS FLOAT) AS CD_FRICCION,
                CAST(rm.triaxial_carga_confinamiento AS FLOAT) AS SIGMA_3,
                CAST(rm.triaxial_esfuerzo_maximo AS FLOAT) AS SIGMA_1,
                CAST(rm.triaxial_resistencia_mpa AS FLOAT) AS TX_RESISTENCIA,
                CAST(rm.triaxial_mi AS FLOAT) AS TX_MI,
                CAST(rm.triaxial_cohesion_mpa AS FLOAT) AS TX_COHESION,
                CAST(rm.triaxial_angulo_friccion AS FLOAT) AS TX_FRICCION,
                rm.triaxial_rotura AS TX_ROTURA,
                CAST(rm.prop_peso_unitario_geometrico AS FLOAT) AS PESO_UNITARIO,
                rm.observacion AS OBSERVACION
            FROM dbo.registro_maestro rm
            INNER JOIN dbo.Sondajes s ON UPPER(LTRIM(RTRIM(rm.sondaje))) = UPPER(LTRIM(RTRIM(s.CodigoSondaje)))
            WHERE s.Proyecto = ?
            ORDER BY s.CodigoSondaje, rm.desde, rm.idd
            """,
            (proj,),
        )
        cur.close()
    finally:
        conn.close()

    # Tipado y normalización consistente
    for col in ("EAST", "NORTH", "RL", "EOH"):
        if col in df_collar.columns:
            df_collar[col] = pd.to_numeric(df_collar[col], errors="coerce")

    for col in ("DEPTH", "DIP", "AZIM_UTM"):
        if col in df_survey.columns:
            df_survey[col] = pd.to_numeric(df_survey[col], errors="coerce")

    if not df_lgg.empty:
        df_lgg["FROM"] = pd.to_numeric(df_lgg["FROM"], errors="coerce")
        df_lgg["TO"] = pd.to_numeric(df_lgg["TO"], errors="coerce")
        df_lgg["COLOR"] = [
            resolve_litho_combo(l1, l2, l3)["bg"]
            for l1, l2, l3 in zip(df_lgg["LITO1"], df_lgg["LITO2"], df_lgg["LITO3"])
        ]
    else:
        df_lgg = pd.DataFrame(columns=DATASET_CONFIGS["litologia"]["default_cols"])

    if not df_ensayos.empty:
        for nc in (
            "FROM", "TO", "LONGITUD", "UCS_LAB", "UCS_DIAMETRO", "UCS_CARGA",
            "YOUNG_MODULUS", "POISSON_RATIO", "TI_CARGA", "TI_MPA", "TI_KGCM2",
            "CD_AREA", "NORMAL_STRESS", "SHEAR_STRESS", "NORMAL_KPA", "SHEAR_KPA",
            "CD_COHESION", "CD_FRICCION", "SIGMA_3", "SIGMA_1", "TX_RESISTENCIA",
            "TX_MI", "TX_COHESION", "TX_FRICCION", "PESO_UNITARIO",
        ):
            if nc in df_ensayos.columns:
                df_ensayos[nc] = pd.to_numeric(df_ensayos[nc], errors="coerce")
        df_ensayos["TEST_CODE"] = df_ensayos["TEST_TYPE"].apply(map_test_code_sql)
        df_ensayos["ASSAY_KEY"] = [
            compute_assay_key(sid, tc, idd)
            for sid, tc, idd in zip(df_ensayos["SAMPLE_ID"], df_ensayos["TEST_CODE"], df_ensayos["IDD"])
        ]
        df_ensayos["MID_DEPTH"] = (df_ensayos["FROM"] + df_ensayos["TO"]) / 2.0
        df_ensayos["COLOR"] = [
            resolve_litho_combo(l1, l2, l3)["bg"]
            for l1, l2, l3 in zip(df_ensayos["LITO1"], df_ensayos["LITO2"], df_ensayos["LITO3"])
        ]
    else:
        df_ensayos = pd.DataFrame(columns=DATASET_CONFIGS["ensayos"]["default_cols"])

    elapsed = round(time.time() - t0, 2)
    datasets = {
        "collar": df_collar,
        "survey": df_survey,
        "litologia": df_lgg,
        "ensayos": df_ensayos,
        "estructuras": pd.DataFrame(),
        "topografia": None,
        "source_mode": "sql",
        "project": proj,
        "sql_status": {
            "connected": True,
            "project": proj,
            "load_seconds": elapsed,
            "error": None,
        },
        "sources": {
            "collar": {"filename": f"SQL · dbo.Sondajes/Collar ({proj})", "origin": "BD SQL", "rows": len(df_collar)},
            "survey": {"filename": f"SQL · dbo.Survey ({proj})", "origin": "BD SQL", "rows": len(df_survey)},
            "ensayos": {"filename": f"SQL · dbo.registro_maestro ({proj})", "origin": "BD SQL", "rows": len(df_ensayos)},
            "litologia": {"filename": f"SQL · dbo.LogueoGeotecnicoGeneral ({proj})", "origin": "BD SQL", "rows": len(df_lgg)},
            "topografia": {"filename": "Sin archivo", "origin": "Sin archivo", "rows": 0},
        },
    }
    recompute_datasets_state(datasets)
    with _SQL_LOCK:
        _SQL_PROJECT_CACHE[proj] = datasets
    return datasets


def fetch_hole_structures_from_sql(hole_id: str, force_refresh: bool = False) -> pd.DataFrame:
    """Consulta bajo demanda las estructuras de dbo.LogueoEstructural para un sondaje específico."""
    hole_key = str(hole_id or "").strip().upper()
    if not hole_key:
        return pd.DataFrame()
    with _SQL_LOCK:
        if not force_refresh and hole_key in _SQL_STRUCT_CACHE:
            return _SQL_STRUCT_CACHE[hole_key]

    conn = get_sql_connection(timeout=20)
    try:
        cur = conn.cursor()
        df = _fetch_df(
            cur,
            """
            SELECT
                s.CodigoSondaje AS HOLEID,
                CAST(le.IntervaloDe AS FLOAT) AS [FROM],
                CAST(le.IntervaloA AS FLOAT) AS [TO],
                CAST(le.Profundidad AS FLOAT) AS DEPTH,
                ISNULL(te.CodigoEstructura, '-') AS TIPO_ESTRUCTURA,
                ISNULL(te.NombreEstructura, '') AS NOMBRE_ESTRUCTURA,
                CAST(le.Alpha AS FLOAT) AS ALPHA,
                CAST(le.Beta AS FLOAT) AS BETA,
                CAST(le.Dip AS FLOAT) AS DIP,
                CAST(le.Azimuth AS FLOAT) AS AZIMUTH,
                le.Forma AS FORMA,
                le.Rugosidad AS RUGOSIDAD,
                CAST(le.JRC10 AS FLOAT) AS JRC10,
                le.Abertura AS ABERTURA,
                le.TipoRelleno1 AS TIPO_RELLENO1,
                CAST(le.EspesorRelleno AS FLOAT) AS ESPESOR_RELLENO
            FROM dbo.LogueoEstructural le
            INNER JOIN dbo.Sondajes s ON le.SondajeID = s.SondajeID
            LEFT JOIN dbo.TiposEstructura te ON le.TipoEstructuraID = te.TipoEstructuraID
            WHERE UPPER(LTRIM(RTRIM(s.CodigoSondaje))) = ?
            ORDER BY le.IntervaloDe, le.Profundidad
            """,
            (hole_key,),
        )
        cur.close()
    finally:
        conn.close()

    for col in ("FROM", "TO", "DEPTH", "ALPHA", "BETA", "DIP", "AZIMUTH", "JRC10", "ESPESOR_RELLENO"):
        if col in df.columns:
            df[col] = pd.to_numeric(df[col], errors="coerce")

    with _SQL_LOCK:
        _SQL_STRUCT_CACHE[hole_key] = df
    return df
