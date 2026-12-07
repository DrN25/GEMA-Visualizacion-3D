import io
import math
import numpy as np
import pandas as pd
from scipy.spatial import cKDTree


def parse_dxf_stream(text_stream, filename: str = "topografia.dxf") -> dict:
    """
    Parser DXF en streaming puro Python (bajo consumo de RAM).
    Lee solo la sección ENTITIES extrayendo coordenadas 3D de POINT, VERTEX, 3DFACE, LINE y LWPOLYLINE.
    """
    xs, ys, zs = [], [], []
    layers = set()
    entity_counts = {}

    in_entities = False
    cur_type = None
    ent_data = {}

    def _flush_entity(etype: str, data: dict):
        if not etype:
            return
        lay = data.get("8")
        if lay:
            layers.add(lay)

        if etype in ("POINT", "VERTEX"):
            x, y, z = data.get("10"), data.get("20"), data.get("30", 0.0)
            if x is not None and y is not None and z is not None:
                xs.append(x)
                ys.append(y)
                zs.append(z)
                entity_counts[etype] = entity_counts.get(etype, 0) + 1
        elif etype in ("LINE", "3DFACE"):
            pts_added = 0
            pairs = [("10", "20", "30"), ("11", "21", "31")]
            if etype == "3DFACE":
                pairs.extend([("12", "22", "32"), ("13", "23", "33")])
            for cx, cy, cz in pairs:
                x, y, z = data.get(cx), data.get(cy), data.get(cz)
                if x is not None and y is not None and z is not None:
                    xs.append(x)
                    ys.append(y)
                    zs.append(z)
                    pts_added += 1
            if pts_added:
                entity_counts[etype] = entity_counts.get(etype, 0) + 1
        elif etype == "LWPOLYLINE":
            lwx = data.get("_lwx", [])
            lwy = data.get("_lwy", [])
            elev = data.get("38", 0.0)
            n = min(len(lwx), len(lwy))
            if n > 0:
                xs.extend(lwx[:n])
                ys.extend(lwy[:n])
                zs.extend([elev] * n)
                entity_counts[etype] = entity_counts.get(etype, 0) + 1

    coord_codes = {"10", "20", "30", "11", "21", "31", "12", "22", "32", "13", "23", "33", "38"}

    while True:
        code_line = text_stream.readline()
        if not code_line:
            break
        val_line = text_stream.readline()
        if not val_line:
            break

        code = code_line.strip()
        val = val_line.strip()

        if not in_entities:
            if code == "2" and val.upper() == "ENTITIES":
                in_entities = True
            continue

        if code == "0":
            _flush_entity(cur_type, ent_data)
            if val.upper() == "ENDSEC":
                break
            cur_type = val.upper()
            ent_data = {"_lwx": [], "_lwy": []} if cur_type == "LWPOLYLINE" else {}
            continue

        if not cur_type:
            continue

        if code == "8":
            ent_data["8"] = val
        elif code in coord_codes:
            try:
                num = float(val)
                if math.isfinite(num):
                    if cur_type == "LWPOLYLINE" and code == "10":
                        ent_data["_lwx"].append(num)
                    elif cur_type == "LWPOLYLINE" and code == "20":
                        ent_data["_lwy"].append(num)
                    else:
                        ent_data[code] = num
            except ValueError:
                pass

    if not xs:
        raise ValueError(f"No se encontraron puntos/entidades 3D válidas en '{filename}'.")

    arr_x = np.asarray(xs, dtype=np.float64)
    arr_y = np.asarray(ys, dtype=np.float64)
    arr_z = np.asarray(zs, dtype=np.float64)

    mask = np.isfinite(arr_x) & np.isfinite(arr_y) & np.isfinite(arr_z)
    arr_x, arr_y, arr_z = arr_x[mask], arr_y[mask], arr_z[mask]

    return build_topography_dataset(
        arr_x, arr_y, arr_z,
        filename=filename,
        layers=sorted(layers),
        entity_counts=entity_counts,
    )


def parse_xyz_bytes(decoded: bytes, filename: str) -> dict:
    """Lee topografía tabular (.csv, .xyz, .txt) con columnas X/East, Y/North, Z/Elev."""
    text = decoded.decode("utf-8-sig", errors="replace")
    try:
        df = pd.read_csv(io.StringIO(text), sep=None, engine="python")
    except Exception:
        df = pd.read_csv(io.StringIO(text), delim_whitespace=True, header=None)

    col_map = {}
    for c in df.columns:
        cs = str(c).strip().upper()
        if cs in ("X", "EAST", "ESTE", "EASTING", "UTM_E") or c == 0:
            col_map.setdefault("X", c)
        elif cs in ("Y", "NORTH", "NORTE", "NORTHING", "UTM_N") or c == 1:
            col_map.setdefault("Y", c)
        elif cs in ("Z", "ELEV", "ELEVACION", "RL", "COTA") or c == 2:
            col_map.setdefault("Z", c)

    if not {"X", "Y", "Z"}.issubset(col_map.keys()):
        if len(df.columns) >= 3:
            col_map = {"X": df.columns[0], "Y": df.columns[1], "Z": df.columns[2]}
        else:
            raise ValueError(f"El archivo '{filename}' requiere al menos 3 columnas numéricas (X, Y, Z).")

    x = pd.to_numeric(df[col_map["X"]], errors="coerce").to_numpy(dtype=np.float64)
    y = pd.to_numeric(df[col_map["Y"]], errors="coerce").to_numpy(dtype=np.float64)
    z = pd.to_numeric(df[col_map["Z"]], errors="coerce").to_numpy(dtype=np.float64)
    mask = np.isfinite(x) & np.isfinite(y) & np.isfinite(z)
    if not np.any(mask):
        raise ValueError(f"No hay coordenadas numéricas válidas en '{filename}'.")

    return build_topography_dataset(x[mask], y[mask], z[mask], filename=filename, layers=["XYZ"], entity_counts={"POINT": int(np.sum(mask))})


def build_topography_dataset(x: np.ndarray, y: np.ndarray, z: np.ndarray, filename: str, layers=None, entity_counts=None) -> dict:
    """Empaqueta arreglos XYZ y construye índice espacial cKDTree para interpolación instantánea."""
    tree = cKDTree(np.column_stack([x, y]))
    return {
        "filename": filename,
        "x": x,
        "y": y,
        "z": z,
        "points_count": int(len(x)),
        "layers": layers or [],
        "entity_counts": entity_counts or {},
        "bounds": {
            "xmin": float(np.min(x)),
            "xmax": float(np.max(x)),
            "ymin": float(np.min(y)),
            "ymax": float(np.max(y)),
            "zmin": float(np.min(z)),
            "zmax": float(np.max(z)),
        },
        "kdtree": tree,
        "grid_cache": {},
    }


def interpolate_topography_z(topo: dict, x_vals, y_vals, k: int = 4) -> np.ndarray:
    """Interpolación IDW rápida sobre el índice espacial cKDTree de la topografía."""
    xq = np.asarray(x_vals, dtype=np.float64).ravel()
    yq = np.asarray(y_vals, dtype=np.float64).ravel()
    tree = topo["kdtree"]
    z_pts = topo["z"]
    k_eff = min(k, len(z_pts))

    dists, idxs = tree.query(np.column_stack([xq, yq]), k=k_eff)
    if k_eff == 1:
        return z_pts[idxs]

    weights = 1.0 / (np.maximum(dists, 1e-6) ** 2)
    z_out = np.sum(weights * z_pts[idxs], axis=1) / np.sum(weights, axis=1)
    return z_out


def build_topography_grid(topo: dict, x_bounds=None, y_bounds=None, nx: int = 85, ny: int = 85) -> tuple:
    """Genera una grilla regular (X, Y, Z) para go.Surface recortada a la zona de interés."""
    b = topo["bounds"]
    xmin, xmax = x_bounds if x_bounds else (b["xmin"], b["xmax"])
    ymin, ymax = y_bounds if y_bounds else (b["ymin"], b["ymax"])

    # Limitar extensión al rango real disponible en el DXF
    xmin = max(xmin, b["xmin"])
    xmax = min(xmax, b["xmax"])
    ymin = max(ymin, b["ymin"])
    ymax = min(ymax, b["ymax"])
    if xmax <= xmin or ymax <= ymin:
        xmin, xmax = b["xmin"], b["xmax"]
        ymin, ymax = b["ymin"], b["ymax"]

    cache_key = (round(xmin, 1), round(xmax, 1), round(ymin, 1), round(ymax, 1), nx, ny)
    if cache_key in topo.get("grid_cache", {}):
        return topo["grid_cache"][cache_key]

    gx = np.linspace(xmin, xmax, nx)
    gy = np.linspace(ymin, ymax, ny)
    GX, GY = np.meshgrid(gx, gy)
    GZ = interpolate_topography_z(topo, GX, GY, k=4).reshape(GX.shape)
    topo.setdefault("grid_cache", {})[cache_key] = (GX, GY, GZ)
    return GX, GY, GZ
