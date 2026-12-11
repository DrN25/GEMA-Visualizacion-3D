import gzip
import io
import json
import math
import struct
import numpy as np
import pandas as pd
from scipy.spatial import cKDTree

GTOPO_MAGIC = b"GTOPO1\n"


def _maybe_gunzip(raw_bytes: bytes) -> bytes:
    if len(raw_bytes) >= 2 and raw_bytes[:2] == b"\x1f\x8b":
        return gzip.decompress(raw_bytes)
    return raw_bytes


def parse_gtopo_bytes(raw_bytes: bytes, fallback_filename: str = "topografia.dxf") -> dict:
    """Decodifica payload binario compacto GTOPO1 (opcionalmente gzip) en milisegundos."""
    data = _maybe_gunzip(raw_bytes)
    if not data.startswith(GTOPO_MAGIC):
        raise ValueError("Formato binario GTOPO inválido.")

    offset = len(GTOPO_MAGIC)
    if len(data) < offset + 4:
        raise ValueError("Cabecera GTOPO incompleta.")
    meta_len = struct.unpack_from("<I", data, offset)[0]
    offset += 4
    if len(data) < offset + meta_len:
        raise ValueError("Metadatos GTOPO incompletos.")

    meta = json.loads(data[offset:offset + meta_len].decode("utf-8"))
    offset += meta_len

    # Alinear a 8 bytes si hay padding, o leer directo desde buffer
    coords = np.frombuffer(data, dtype="<f8", offset=offset)
    if coords.size == 0 or coords.size % 3 != 0:
        raise ValueError("Datos de coordenadas GTOPO inválidos.")

    n = coords.size // 3
    arr_x = np.array(coords[:n], dtype=np.float64, copy=True)
    arr_y = np.array(coords[n:2 * n], dtype=np.float64, copy=True)
    arr_z = np.array(coords[2 * n:], dtype=np.float64, copy=True)

    mask = np.isfinite(arr_x) & np.isfinite(arr_y) & np.isfinite(arr_z)
    arr_x, arr_y, arr_z = arr_x[mask], arr_y[mask], arr_z[mask]
    if arr_x.size == 0:
        raise ValueError("No hay coordenadas válidas en topografía.")

    return build_topography_dataset(
        arr_x,
        arr_y,
        arr_z,
        filename=str(meta.get("filename") or fallback_filename),
        layers=list(meta.get("layers") or []),
        entity_counts=dict(meta.get("entity_counts") or {}),
        source_points_count=int(meta.get("source_points_count") or arr_x.size),
    )


def parse_dxf_stream(text_stream, filename: str = "topografia.dxf") -> dict:
    """
    Parser DXF en streaming puro Python (bajo consumo de RAM y bucle optimizado).
    Lee solo la sección ENTITIES extrayendo coordenadas 3D de POINT, VERTEX, 3DFACE, LINE y LWPOLYLINE.
    """
    xs, ys, zs = [], [], []
    xs_append, ys_append, zs_append = xs.append, ys.append, zs.append
    xs_extend, ys_extend, zs_extend = xs.extend, ys.extend, zs.extend
    layers = set()
    entity_counts = {}

    in_entities = False
    cur_type = ""
    layer = ""
    x10 = y10 = z10 = None
    x11 = y11 = z11 = None
    x12 = y12 = z12 = None
    x13 = y13 = z13 = None
    elev38 = 0.0
    lwx, lwy = [], []

    def _flush_entity():
        if not cur_type:
            return
        if layer:
            layers.add(layer)

        if cur_type == "POINT" or cur_type == "VERTEX":
            if x10 is not None and y10 is not None:
                xs_append(x10)
                ys_append(y10)
                zs_append(0.0 if z10 is None else z10)
                entity_counts[cur_type] = entity_counts.get(cur_type, 0) + 1
        elif cur_type == "LINE":
            pts_added = 0
            if x10 is not None and y10 is not None and z10 is not None:
                xs_append(x10); ys_append(y10); zs_append(z10)
                pts_added += 1
            if x11 is not None and y11 is not None and z11 is not None:
                xs_append(x11); ys_append(y11); zs_append(z11)
                pts_added += 1
            if pts_added:
                entity_counts["LINE"] = entity_counts.get("LINE", 0) + 1
        elif cur_type == "3DFACE":
            pts_added = 0
            if x10 is not None and y10 is not None and z10 is not None:
                xs_append(x10); ys_append(y10); zs_append(z10)
                pts_added += 1
            if x11 is not None and y11 is not None and z11 is not None:
                xs_append(x11); ys_append(y11); zs_append(z11)
                pts_added += 1
            if x12 is not None and y12 is not None and z12 is not None:
                xs_append(x12); ys_append(y12); zs_append(z12)
                pts_added += 1
            if x13 is not None and y13 is not None and z13 is not None:
                xs_append(x13); ys_append(y13); zs_append(z13)
                pts_added += 1
            if pts_added:
                entity_counts["3DFACE"] = entity_counts.get("3DFACE", 0) + 1
        elif cur_type == "LWPOLYLINE":
            n = min(len(lwx), len(lwy))
            if n > 0:
                xs_extend(lwx[:n])
                ys_extend(lwy[:n])
                zs_extend([elev38] * n)
                entity_counts["LWPOLYLINE"] = entity_counts.get("LWPOLYLINE", 0) + 1

    it = iter(text_stream)
    for code_line in it:
        val_line = next(it, None)
        if val_line is None:
            break

        if not in_entities:
            if ("ENTITIES" in val_line or "entities" in val_line) and code_line.strip() == "2" and val_line.strip().upper() == "ENTITIES":
                in_entities = True
            continue

        code = code_line.strip()
        if code == "0":
            val = val_line.strip().upper()
            _flush_entity()
            if val == "ENDSEC":
                break
            cur_type = val
            layer = ""
            x10 = y10 = z10 = None
            x11 = y11 = z11 = None
            x12 = y12 = z12 = None
            x13 = y13 = z13 = None
            elev38 = 0.0
            if lwx:
                lwx = []
            if lwy:
                lwy = []
            continue

        if not cur_type:
            continue

        if code == "8":
            layer = val_line.strip()
        elif code in ("10", "20", "30", "11", "21", "31", "12", "22", "32", "13", "23", "33", "38"):
            try:
                num = float(val_line)
                if not math.isfinite(num):
                    continue
            except ValueError:
                continue

            if cur_type == "LWPOLYLINE":
                if code == "10":
                    lwx.append(num)
                elif code == "20":
                    lwy.append(num)
                elif code == "38":
                    elev38 = num
            else:
                if code == "10":
                    x10 = num
                elif code == "20":
                    y10 = num
                elif code == "30":
                    z10 = num
                elif code == "11":
                    x11 = num
                elif code == "21":
                    y11 = num
                elif code == "31":
                    z11 = num
                elif code == "12":
                    x12 = num
                elif code == "22":
                    y12 = num
                elif code == "32":
                    z12 = num
                elif code == "13":
                    x13 = num
                elif code == "23":
                    y13 = num
                elif code == "33":
                    z13 = num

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
    """Lee topografía tabular (.csv, .xyz, .txt, opcionalmente gzip) con columnas X/East, Y/North, Z/Elev."""
    decoded = _maybe_gunzip(decoded)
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


def parse_dxf_bytes(raw_bytes: bytes, filename: str = "topografia.dxf") -> dict:
    """Decodifica DXF crudo o comprimido con gzip y delega a parse_dxf_stream."""
    decoded = _maybe_gunzip(raw_bytes)
    text_stream = io.TextIOWrapper(io.BytesIO(decoded), encoding="utf-8", errors="replace", newline=None)
    return parse_dxf_stream(text_stream, filename=filename)


def build_topography_dataset(
    x: np.ndarray,
    y: np.ndarray,
    z: np.ndarray,
    filename: str,
    layers=None,
    entity_counts=None,
    source_points_count: int | None = None,
) -> dict:
    """Empaqueta arreglos XYZ y construye índice espacial cKDTree para interpolación instantánea."""
    bounds = {
        "xmin": float(np.min(x)),
        "xmax": float(np.max(x)),
        "ymin": float(np.min(y)),
        "ymax": float(np.max(y)),
        "zmin": float(np.min(z)),
        "zmax": float(np.max(z)),
    }
    total_pts = int(source_points_count) if source_points_count is not None else int(len(x))
    max_tree_pts = 250_000
    if len(x) > max_tree_pts:
        idx = np.linspace(0, len(x) - 1, max_tree_pts, dtype=np.int64)
        x_tree, y_tree, z_tree = x[idx], y[idx], z[idx]
    else:
        x_tree, y_tree, z_tree = x, y, z

    tree = cKDTree(np.column_stack([x_tree, y_tree]))
    return {
        "filename": filename,
        "x": x_tree,
        "y": y_tree,
        "z": z_tree,
        "points_count": total_pts,
        "layers": layers or [],
        "entity_counts": entity_counts or {},
        "bounds": bounds,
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
