import numpy as np
import pandas as pd

def desurvey_minimum_curvature(df_collar: pd.DataFrame, df_survey: pd.DataFrame) -> pd.DataFrame:
    """
    Calcula las coordenadas 3D (X, Y, Z) a lo largo de cada sondaje utilizando
    el algoritmo estándar de curvatura mínima (Minimum Curvature Method).
    """
    collar_cols = {c.upper().strip(): c for c in df_collar.columns}
    hole_col = collar_cols.get("HOLEID") or collar_cols.get("TALADRO") or collar_cols.get("SONDAJE")
    east_col = collar_cols.get("EAST") or collar_cols.get("ESTE")
    north_col = collar_cols.get("NORTH") or collar_cols.get("NORTE")
    rl_col = collar_cols.get("RL") or collar_cols.get("ELEV") or collar_cols.get("COTA")
    eoh_col = collar_cols.get("EOH") or collar_cols.get("PROF_TOTAL") or collar_cols.get("DEPTH")

    if df_collar is None or df_collar.empty or not all([hole_col, east_col, north_col, rl_col]):
        return pd.DataFrame(columns=["HOLEID", "Depth", "X", "Y", "Z", "DIP", "AZIM"])

    work_collar = df_collar.copy()
    work_collar["_HOLE_KEY"] = work_collar[hole_col].astype(str).str.strip()
    work_collar = work_collar[work_collar["_HOLE_KEY"].ne("") & work_collar["_HOLE_KEY"].ne("nan")]
    work_collar[east_col] = pd.to_numeric(work_collar[east_col], errors="coerce")
    work_collar[north_col] = pd.to_numeric(work_collar[north_col], errors="coerce")
    work_collar[rl_col] = pd.to_numeric(work_collar[rl_col], errors="coerce")
    work_collar = work_collar.dropna(subset=[east_col, north_col, rl_col])
    work_collar = work_collar.drop_duplicates(subset=["_HOLE_KEY"], keep="first")

    survey_groups = {}
    if df_survey is not None and not df_survey.empty:
        survey_cols = {c.upper().strip(): c for c in df_survey.columns}
        s_hole = survey_cols.get("HOLEID") or survey_cols.get("TALADRO") or survey_cols.get("SONDAJE")
        s_depth = survey_cols.get("DEPTH") or survey_cols.get("PROFUNDIDAD") or survey_cols.get("FROM")
        s_dip = survey_cols.get("DIP") or survey_cols.get("INCLINACION")
        s_azim = survey_cols.get("AZIM_UTM") or survey_cols.get("AZIMUTH") or survey_cols.get("AZIMUT")
        if all([s_hole, s_depth, s_dip, s_azim]):
            work_surv = df_survey[[s_hole, s_depth, s_dip, s_azim]].copy()
            work_surv["_HOLE_KEY"] = work_surv[s_hole].astype(str).str.strip()
            work_surv[s_depth] = pd.to_numeric(work_surv[s_depth], errors="coerce").fillna(0.0)
            work_surv[s_dip] = pd.to_numeric(work_surv[s_dip], errors="coerce").fillna(90.0)
            work_surv[s_azim] = pd.to_numeric(work_surv[s_azim], errors="coerce").fillna(0.0)
            for k, grp in work_surv.groupby("_HOLE_KEY", sort=False):
                survey_groups[k] = grp.sort_values(by=s_depth).reset_index(drop=True)
    else:
        s_hole = s_depth = s_dip = s_azim = None

    results = []

    for _, c_row in work_collar.iterrows():
        hole_id = c_row["_HOLE_KEY"]
        e0 = float(c_row[east_col])
        n0 = float(c_row[north_col])
        z0 = float(c_row[rl_col])
        eoh = float(c_row[eoh_col]) if eoh_col and pd.notna(c_row[eoh_col]) else None

        surv = survey_groups.get(hole_id)
        if surv is None or surv.empty:
            end_d = eoh if (eoh and eoh > 0) else 100.0
            results.append({"HOLEID": hole_id, "Depth": 0.0, "X": e0, "Y": n0, "Z": z0, "DIP": 90.0, "AZIM": 0.0})
            results.append({"HOLEID": hole_id, "Depth": end_d, "X": e0, "Y": n0, "Z": z0 - end_d, "DIP": 90.0, "AZIM": 0.0})
            continue

        surv = surv.copy()

        # Asegurar punto en Depth=0 y estación terminal si EOH es mayor
        md_arr = surv[s_depth].to_numpy(dtype=float)
        dip_arr = surv[s_dip].to_numpy(dtype=float)
        az_arr = surv[s_azim].to_numpy(dtype=float)

        if md_arr[0] > 0.0:
            md_arr = np.insert(md_arr, 0, 0.0)
            dip_arr = np.insert(dip_arr, 0, dip_arr[0])
            az_arr = np.insert(az_arr, 0, az_arr[0])

        if eoh and eoh > md_arr[-1]:
            md_arr = np.append(md_arr, float(eoh))
            dip_arr = np.append(dip_arr, dip_arr[-1])
            az_arr = np.append(az_arr, az_arr[-1])

        # Trajectoria vectorizada con Curvatura Mínima
        n_points = len(md_arr)
        x_coords = np.zeros(n_points)
        y_coords = np.zeros(n_points)
        z_coords = np.zeros(n_points)
        x_coords[0], y_coords[0], z_coords[0] = e0, n0, z0

        if n_points > 1:
            d_md = np.diff(md_arr)
            dip_rad = np.radians(np.abs(dip_arr))
            az_rad = np.radians(az_arr)
            dip1, dip2 = dip_rad[:-1], dip_rad[1:]
            az1, az2 = az_rad[:-1], az_rad[1:]

            cos_beta = np.clip(np.sin(dip1) * np.sin(dip2) + np.cos(dip1) * np.cos(dip2) * np.cos(az2 - az1), -1.0, 1.0)
            beta = np.arccos(cos_beta)
            rf = np.where(np.abs(beta) < 1e-6, 1.0, (2.0 / np.where(np.abs(beta) < 1e-6, 1.0, beta)) * np.tan(beta / 2.0))
            valid = d_md > 0.0
            scale = np.where(valid, 0.5 * d_md * rf, 0.0)

            dx = scale * (np.cos(dip1) * np.sin(az1) + np.cos(dip2) * np.sin(az2))
            dy = scale * (np.cos(dip1) * np.cos(az1) + np.cos(dip2) * np.cos(az2))
            dz = -scale * (np.sin(dip1) + np.sin(dip2))

            x_coords[1:] = e0 + np.cumsum(dx)
            y_coords[1:] = n0 + np.cumsum(dy)
            z_coords[1:] = z0 + np.cumsum(dz)

        for i in range(n_points):
            results.append({
                "HOLEID": hole_id,
                "Depth": float(md_arr[i]),
                "X": float(x_coords[i]),
                "Y": float(y_coords[i]),
                "Z": float(z_coords[i]),
                "DIP": float(dip_arr[i]),
                "AZIM": float(az_arr[i]),
            })

    return pd.DataFrame(results)

def interpolate_drillhole_point(df_desurvey: pd.DataFrame, hole_id: str, depth: float):
    """
    Interpola la posición tridimensional (X, Y, Z) para una profundidad dada a lo largo del sondaje.
    """
    sub = df_desurvey[df_desurvey["HOLEID"] == hole_id].sort_values("Depth")
    if sub.empty:
        return None
    if depth <= sub["Depth"].min():
        r = sub.iloc[0]
        return r["X"], r["Y"], r["Z"]
    if depth >= sub["Depth"].max():
        r = sub.iloc[-1]
        return r["X"], r["Y"], r["Z"]

    idx = np.searchsorted(sub["Depth"].values, depth)
    p1 = sub.iloc[idx - 1]
    p2 = sub.iloc[idx]
    f = (depth - p1["Depth"]) / (p2["Depth"] - p1["Depth"])
    x = p1["X"] + f * (p2["X"] - p1["X"])
    y = p1["Y"] + f * (p2["Y"] - p1["Y"])
    z = p1["Z"] + f * (p2["Z"] - p1["Z"])
    return x, y, z

