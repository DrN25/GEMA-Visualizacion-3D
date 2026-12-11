import os
import sys
import time
from pathlib import Path
import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.main import app  # noqa: E402

client = TestClient(app)


def test_health():
    r = client.get("/api/health")
    assert r.status_code == 200
    data = r.json()
    assert data["status"] == "ok"
    assert set(data["projects"]) == {"Ferrobamba", "Chalcobamba", "Charcas"}


def test_bootstrap_excel_all_projects():
    for proj in ("Ferrobamba", "Chalcobamba", "Charcas"):
        r = client.get(f"/api/projects/{proj}/bootstrap?source=excel", headers={"X-Session-Id": "test-excel"})
        assert r.status_code == 200
        payload = r.json()
        assert payload["project"] == proj
        assert payload["source_mode"] == "excel"
        assert "Todos" not in payload["valid_projects"]
        assert len(payload["tables_summary"]["rows"]) == 5


def test_bootstrap_and_scene_sql_ferrobamba():
    t0 = time.perf_counter()
    r = client.get("/api/projects/Ferrobamba/bootstrap?source=sql", headers={"X-Session-Id": "test-sql-1"})
    assert r.status_code == 200
    boot = r.json()
    assert boot["project"] == "Ferrobamba"
    assert len(boot["available_holes"]) >= 10
    default_hole = boot["default_hole"]

    r_scene = client.get(
        f"/api/projects/Ferrobamba/scene-3d?source=sql&selected_hole={default_hole}",
        headers={"X-Session-Id": "test-sql-1"},
    )
    assert r_scene.status_code == 200
    scene = r_scene.json()
    assert len(scene["holes"]) == len(boot["available_holes"])
    assert len(scene["tubes"]) > 0
    assert len(scene["rings"]) > 0

    # Cache hit latency check
    t1 = time.perf_counter()
    r_scene2 = client.get(
        f"/api/projects/Ferrobamba/scene-3d?source=sql&selected_hole={default_hole}",
        headers={"X-Session-Id": "test-sql-1"},
    )
    dt = time.perf_counter() - t1
    assert r_scene2.status_code == 200
    assert dt < 0.25, f"Cache hit demasiado lento: {dt:.3f}s (total cold {t1 - t0:.2f}s)"


def test_chalcobamba_cd_detail_and_structures():
    r = client.get("/api/projects/Chalcobamba/holes/CHGT25-002?source=sql", headers={"X-Session-Id": "test-cd"})
    assert r.status_code == 200
    detail = r.json()
    assert detail["hole_id"] == "CHGT25-002"
    cd_items = [a for a in detail["logical_assays"] if a["test_code"] == "CD"]
    assert len(cd_items) >= 1
    assert any(a["assay_key"] == "CHGT25-002-CD-M01" for a in cd_items)

    r_st = client.get(
        "/api/projects/Chalcobamba/holes/CHGT25-002/structures?source=sql",
        headers={"X-Session-Id": "test-cd"},
    )
    assert r_st.status_code == 200
    structs = r_st.json()["structures"]
    assert isinstance(structs, list)
    assert len(structs) > 0
    assert any(s.get("alpha") is not None for s in structs)


def test_multiuser_session_isolation():
    sid_a = "user-session-A"
    sid_b = "user-session-B"

    # Session A limpia todo en modo Excel
    r_clear = client.post(
        "/api/session/action",
        json={"action": "clear-all", "project": "Ferrobamba", "source": "excel"},
        headers={"X-Session-Id": sid_a},
    )
    assert r_clear.status_code == 200
    boot_a = r_clear.json()["bootstrap"]
    assert len(boot_a["available_holes"]) == 0
    assert boot_a["tables_summary"]["total_records"] == 0

    # Session B no debe verse afectada
    r_b = client.get("/api/projects/Ferrobamba/bootstrap?source=excel", headers={"X-Session-Id": sid_b})
    assert r_b.status_code == 200
    boot_b = r_b.json()
    assert len(boot_b["available_holes"]) > 50
    assert boot_b["tables_summary"]["total_records"] > 100

    # Restaurar sesion A
    r_rest = client.post(
        "/api/session/action",
        json={"action": "restore-defaults", "project": "Ferrobamba", "source": "excel"},
        headers={"X-Session-Id": sid_a},
    )
    assert r_rest.status_code == 200
    assert len(r_rest.json()["bootstrap"]["available_holes"]) > 50


def test_topography_xyz_upload_session():
    sid = "user-topo-test"
    xyz_content = b"X Y Z\n792000 8442000 4100\n792100 8442000 4120\n792000 8442100 4135\n792100 8442100 4110\n"
    r = client.post(
        "/api/upload/topography",
        files={"file": ("topo_test.xyz", xyz_content, "text/plain")},
        data={"project": "Ferrobamba", "source": "excel"},
        headers={"X-Session-Id": sid},
    )
    assert r.status_code == 200
    body = r.json()
    assert "Topografía 3D" in body["feedback"]["message"]
    topo_row = next(row for row in body["bootstrap"]["tables_summary"]["rows"] if row["key"] == "topografia")
    assert topo_row["rows_count"] == 4


def test_topography_dxf_and_gtopo_gz_upload_session():
    import gzip
    import json
    import struct
    import numpy as np

    dxf_content = (
        b"0\nSECTION\n2\nENTITIES\n"
        b"0\n3DFACE\n8\nTOPO_MINA\n"
        b"10\n792000.0\n20\n8442000.0\n30\n4100.0\n"
        b"11\n792100.0\n21\n8442000.0\n31\n4120.0\n"
        b"12\n792000.0\n22\n8442100.0\n32\n4135.0\n"
        b"0\nENDSEC\n0\nEOF\n"
    )
    r_dxf = client.post(
        "/api/upload/topography",
        files={"file": ("mina.dxf", dxf_content, "application/octet-stream")},
        data={"project": "Ferrobamba", "source": "excel"},
        headers={"X-Session-Id": "user-topo-dxf"},
    )
    assert r_dxf.status_code == 200
    body_dxf = r_dxf.json()
    assert "mina.dxf" in body_dxf["feedback"]["message"]
    topo_row_dxf = next(row for row in body_dxf["bootstrap"]["tables_summary"]["rows"] if row["key"] == "topografia")
    assert topo_row_dxf["rows_count"] == 3

    meta = json.dumps({
        "filename": "mina_compacta.dxf",
        "layers": ["TOPO_MINA"],
        "entity_counts": {"3DFACE": 1},
        "source_points_count": 3,
    }).encode("utf-8")
    coords = np.array([792000.0, 792100.0, 792000.0, 8442000.0, 8442000.0, 8442100.0, 4100.0, 4120.0, 4135.0], dtype="<f8").tobytes()
    raw_gtopo = b"GTOPO1\n" + struct.pack("<I", len(meta)) + meta + coords
    gz_gtopo = gzip.compress(raw_gtopo)

    r_gz = client.post(
        "/api/upload/topography",
        files={"file": ("mina_compacta.dxf.gtopo.gz", gz_gtopo, "application/gzip")},
        data={"project": "Ferrobamba", "source": "excel"},
        headers={"X-Session-Id": "user-topo-gtopo"},
    )
    assert r_gz.status_code == 200
    body_gz = r_gz.json()
    assert "mina_compacta.dxf" in body_gz["feedback"]["message"]
    topo_row_gz = next(row for row in body_gz["bootstrap"]["tables_summary"]["rows"] if row["key"] == "topografia")
    assert topo_row_gz["filename"] == "mina_compacta.dxf"
    assert topo_row_gz["rows_count"] == 3
