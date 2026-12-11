"""FastAPI backend para GEMA SIGEG 2.0 - Visualización 3D."""

from contextlib import asynccontextmanager
from collections import OrderedDict
import gzip
import io
import json
import os
import threading
import pandas as pd
from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, Header, Request, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from pydantic import BaseModel

from app.services import (
    build_bootstrap_payload,
    build_hole_detail_payload,
    build_hole_structures_payload,
    pick_default_hole,
    sanitize_json,
)
from app.state import (
    apply_session_action,
    apply_tabular_upload_to_session,
    apply_topography_upload_to_session,
    get_session_rev,
    normalize_project,
    normalize_source_mode,
    reload_sql_project,
    resolve_datasets,
)
from core.data_loader import import_dataset_from_bytes
from core.dxf_loader import parse_dxf_bytes, parse_dxf_stream, parse_gtopo_bytes, parse_xyz_bytes
from core.scene_builder import build_3d_scene_payload
from core.sql_loader import VALID_PROJECTS

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
load_dotenv(os.path.join(BASE_DIR, ".env"))

_SCENE_HTTP_LOCK = threading.RLock()
_SCENE_HTTP_CACHE: OrderedDict[tuple, tuple[bytes, bytes | None]] = OrderedDict()


def _warmup_initial_project():
    try:
        ds = resolve_datasets("Ferrobamba", source_mode="sql")
        default_hole = pick_default_hole(ds)
        build_3d_scene_payload(ds, selected_hole=default_hole)
    except Exception as exc:
        print(f"[Warmup 3D] Advertencia: {exc}")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    t = threading.Thread(target=_warmup_initial_project, daemon=True)
    t.start()
    yield


app = FastAPI(
    title="GEMA SIGEG 2.0 - Visualización 3D API",
    version="2.0.0",
    lifespan=lifespan,
)

raw_cors = os.getenv(
    "CORS_ORIGINS",
    "http://127.0.0.1:5176,http://localhost:5176,http://127.0.0.1:5175,http://localhost:5175",
)
allow_origins = [o.strip() for o in raw_cors.split(",") if o.strip()]
cors_origin_regex = os.getenv("CORS_ORIGIN_REGEX", r"^https://.*\.netlify\.app$").strip() or None

app.add_middleware(
    CORSMiddleware,
    allow_origins=allow_origins,
    allow_origin_regex=cors_origin_regex,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(GZipMiddleware, minimum_size=1024)


class SessionActionRequest(BaseModel):
    action: str
    project: str = "Ferrobamba"
    source: str = "sql"


@app.get("/api/health")
def health_check():
    return {"status": "ok", "service": "gema-visualizacion-3d", "projects": list(VALID_PROJECTS)}


@app.get("/api/projects/{project}/bootstrap")
def get_project_bootstrap(
    project: str,
    source: str = "sql",
    x_session_id: str | None = Header(default=None),
):
    proj = normalize_project(project)
    mode = normalize_source_mode(source)
    datasets = resolve_datasets(proj, source_mode=mode, session_id=x_session_id)
    rev = get_session_rev(x_session_id)
    return build_bootstrap_payload(datasets, data_rev=rev)


@app.get("/api/projects/{project}/scene-3d")
def get_project_scene_3d(
    project: str,
    request: Request,
    source: str = "sql",
    selected_hole: str | None = None,
    x_session_id: str | None = Header(default=None),
):
    proj = normalize_project(project)
    mode = normalize_source_mode(source)
    datasets = resolve_datasets(proj, source_mode=mode, session_id=x_session_id)
    sel = selected_hole or pick_default_hole(datasets)
    topo = datasets.get("topografia")
    topo_sig = (topo.get("filename", ""), int(topo.get("points_count", 0))) if isinstance(topo, dict) else ("", 0)
    http_key = (
        datasets.get("source_mode", "excel"),
        datasets.get("project", proj),
        len(datasets.get("collar", pd.DataFrame())),
        len(datasets.get("survey", pd.DataFrame())),
        len(datasets.get("litologia", pd.DataFrame())),
        len(datasets.get("ensayos", pd.DataFrame())),
        topo_sig,
        sel,
    )

    with _SCENE_HTTP_LOCK:
        cached = _SCENE_HTTP_CACHE.get(http_key)
        if cached is not None:
            _SCENE_HTTP_CACHE.move_to_end(http_key)
            raw_json, gz_bytes = cached
        else:
            payload = sanitize_json(build_3d_scene_payload(datasets, selected_hole=sel))
            raw_json = json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
            gz_bytes = gzip.compress(raw_json, compresslevel=5) if len(raw_json) > 1024 else None
            if len(_SCENE_HTTP_CACHE) >= 10:
                _SCENE_HTTP_CACHE.popitem(last=False)
            _SCENE_HTTP_CACHE[http_key] = (raw_json, gz_bytes)

    ae = request.headers.get("accept-encoding", "").lower()
    if "gzip" in ae and gz_bytes is not None:
        return Response(
            content=gz_bytes,
            status_code=200,
            media_type="application/json",
            headers={
                "Content-Encoding": "gzip",
                "Vary": "Accept-Encoding",
                "Content-Length": str(len(gz_bytes)),
            },
        )
    return Response(content=raw_json, status_code=200, media_type="application/json")


@app.get("/api/projects/{project}/holes/{hole_id}")
def get_hole_detail(
    project: str,
    hole_id: str,
    source: str = "sql",
    x_session_id: str | None = Header(default=None),
):
    proj = normalize_project(project)
    mode = normalize_source_mode(source)
    datasets = resolve_datasets(proj, source_mode=mode, session_id=x_session_id)
    return build_hole_detail_payload(datasets, hole_id)


@app.get("/api/projects/{project}/holes/{hole_id}/structures")
def get_hole_structures(
    project: str,
    hole_id: str,
    source: str = "sql",
    x_session_id: str | None = Header(default=None),
):
    proj = normalize_project(project)
    mode = normalize_source_mode(source)
    datasets = resolve_datasets(proj, source_mode=mode, session_id=x_session_id)
    eff_mode = datasets.get("source_mode", mode)
    return {"hole_id": hole_id, "structures": build_hole_structures_payload(datasets, hole_id, source_mode=eff_mode)}


@app.post("/api/projects/{project}/reload")
def reload_project(
    project: str,
    x_session_id: str | None = Header(default=None),
):
    proj = normalize_project(project)
    reload_sql_project(proj)
    with _SCENE_HTTP_LOCK:
        _SCENE_HTTP_CACHE.clear()
    datasets = resolve_datasets(proj, source_mode="sql", session_id=x_session_id)
    rev = get_session_rev(x_session_id)
    return build_bootstrap_payload(datasets, data_rev=rev)


@app.post("/api/upload/tabular")
def upload_tabular_files(
    files: list[UploadFile] = File(...),
    target_key: str = Form(default=""),
    project: str = Form(default="Ferrobamba"),
    x_session_id: str | None = Header(default=None),
):
    sid = (x_session_id or "default").strip() or "default"
    proj = normalize_project(project)
    target = target_key.strip() if target_key and target_key.strip() != "auto" else None

    ok_msgs, err_msgs = [], []
    any_tabular = False
    for up in files:
        raw_bytes = up.file.read()
        fname = up.filename or "archivo"
        detected_key, data_obj, msg, is_ok = import_dataset_from_bytes(raw_bytes, fname, target_key=target)
        if is_ok and detected_key == "topografia" and isinstance(data_obj, dict):
            eff_name = data_obj.get("filename") or fname
            apply_topography_upload_to_session(sid, data_obj, eff_name)
            ok_msgs.append(msg)
        elif is_ok and detected_key:
            apply_tabular_upload_to_session(sid, detected_key, data_obj, fname)
            any_tabular = True
            ok_msgs.append(msg)
        else:
            err_msgs.append(msg)

    if ok_msgs and not err_msgs:
        feedback = {"level": "success", "message": " | ".join(ok_msgs)}
    elif ok_msgs and err_msgs:
        feedback = {"level": "warning", "message": "Cargados: " + " ; ".join(ok_msgs) + " | Error: " + " ; ".join(err_msgs)}
    else:
        feedback = {"level": "danger", "message": " | ".join(err_msgs) or "No se pudo importar ningún archivo."}

    with _SCENE_HTTP_LOCK:
        _SCENE_HTTP_CACHE.clear()

    mode = "excel" if any_tabular else "sql"
    datasets = resolve_datasets(proj, source_mode=mode, session_id=sid)
    rev = get_session_rev(sid)
    return {"feedback": feedback, "bootstrap": build_bootstrap_payload(datasets, data_rev=rev)}


@app.post("/api/upload/topography")
def upload_topography_file(
    file: UploadFile = File(...),
    project: str = Form(default="Ferrobamba"),
    source: str = Form(default="sql"),
    x_session_id: str | None = Header(default=None),
):
    sid = (x_session_id or "default").strip() or "default"
    proj = normalize_project(project)
    mode = normalize_source_mode(source)
    fname = file.filename or "topografia.dxf"
    low = fname.lower()

    try:
        if low.endswith((".gtopo", ".gtopo.gz")):
            topo_data = parse_gtopo_bytes(file.file.read(), fallback_filename=fname)
        elif low.endswith(".dxf.gz"):
            topo_data = parse_dxf_bytes(file.file.read(), filename=fname[:-3])
        elif low.endswith(".dxf"):
            text_stream = io.TextIOWrapper(file.file, encoding="utf-8", errors="replace", newline=None)
            topo_data = parse_dxf_stream(text_stream, filename=fname)
        else:
            raw_bytes = file.file.read()
            topo_data = parse_xyz_bytes(raw_bytes, filename=fname)

        eff_name = topo_data.get("filename") or fname
        apply_topography_upload_to_session(sid, topo_data, eff_name)
        with _SCENE_HTTP_LOCK:
            _SCENE_HTTP_CACHE.clear()

        b = topo_data["bounds"]
        feedback = {
            "level": "success",
            "message": f"Cargado '{eff_name}' como Topografía 3D ({topo_data['points_count']:,} puntos · Z: {b['zmin']:.1f}–{b['zmax']:.1f} m).",
        }
    except Exception as exc:
        feedback = {"level": "danger", "message": f"Error procesando topografía '{fname}': {exc}"}

    datasets = resolve_datasets(proj, source_mode=mode, session_id=sid)
    rev = get_session_rev(sid)
    return {"feedback": feedback, "bootstrap": build_bootstrap_payload(datasets, data_rev=rev)}


@app.post("/api/session/action")
def run_session_action(
    body: SessionActionRequest,
    x_session_id: str | None = Header(default=None),
):
    sid = (x_session_id or "default").strip() or "default"
    proj = normalize_project(body.project)
    feedback, next_mode = apply_session_action(sid, body.action)
    with _SCENE_HTTP_LOCK:
        _SCENE_HTTP_CACHE.clear()
    eff_mode = normalize_source_mode(body.source) if body.action == "clear-topografia" and next_mode == "sql" else next_mode
    datasets = resolve_datasets(proj, source_mode=eff_mode, session_id=sid)
    rev = get_session_rev(sid)
    return {"feedback": feedback, "bootstrap": build_bootstrap_payload(datasets, data_rev=rev)}
