import io
import os
import uuid
from typing import Any, Dict, List, Optional

import pandas as pd
from fastapi import FastAPI, File, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from demo_pbix import build_demo_pbix_bytes, ensure_sample_file
from pbix_parser import _df_to_records_safe, parse_pbix_bytes
from query_engine import _apply_filters, query_page
from tabular_parser import parse_tabular_bytes

app = FastAPI(title="PBIX Viewer API", version="1.0.0")

allowed_origins_raw = os.getenv("ALLOWED_ORIGINS", "*").strip()
allowed_origins = (
    ["*"]
    if allowed_origins_raw == "*"
    else [o.strip() for o in allowed_origins_raw.split(",") if o.strip()]
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

# In-memory store of parsed reports: report_id -> parsed dict (including _tables DataFrames)
REPORTS_STORE: Dict[str, Dict[str, Any]] = {}

WORKSPACE_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))


class FilterItem(BaseModel):
    table: str
    column: str
    values: List[str]
    sourceVisualId: Optional[str] = None


class PageQueryRequest(BaseModel):
    pageId: str
    filters: List[FilterItem] = []
    visualsOverride: Optional[List[Dict[str, Any]]] = None


def _public_report_payload(report_id: str, parsed: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "reportId": report_id,
        "filename": parsed["filename"],
        "theme": parsed["theme"],
        "images": parsed["images"],
        "pages": parsed["pages"],
        "reportFilters": parsed["reportFilters"],
        "model": parsed["model"],
    }


@app.get("/api/health")
def health() -> Dict[str, str]:
    return {"status": "ok"}


SUPPORTED_EXTENSIONS = (".pbix", ".xlsx", ".xlsm", ".xls", ".csv")


@app.post("/api/upload")
async def upload_report_file(file: UploadFile = File(...)) -> Dict[str, Any]:
    if not file.filename or not file.filename.lower().endswith(SUPPORTED_EXTENSIONS):
        raise HTTPException(
            status_code=400,
            detail="Formato no soportado. Sube un archivo .pbix, .xlsx, .xls o .csv",
        )

    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="El archivo está vacío")

    try:
        if file.filename.lower().endswith(".pbix"):
            parsed = parse_pbix_bytes(raw_bytes, file.filename)
        else:
            parsed = parse_tabular_bytes(raw_bytes, file.filename)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Error al procesar el archivo: {exc}") from exc

    report_id = uuid.uuid4().hex[:12]
    # Keep at most 10 reports in memory
    if len(REPORTS_STORE) >= 10:
        oldest_key = next(iter(REPORTS_STORE))
        REPORTS_STORE.pop(oldest_key, None)
    REPORTS_STORE[report_id] = parsed
    return _public_report_payload(report_id, parsed)


@app.post("/api/demo")
def load_demo_report() -> Dict[str, Any]:
    ensure_sample_file(WORKSPACE_ROOT)
    raw_bytes = build_demo_pbix_bytes()
    parsed = parse_pbix_bytes(raw_bytes, "Ventas_Globales_Demo.pbix")
    report_id = "demo-" + uuid.uuid4().hex[:8]
    REPORTS_STORE[report_id] = parsed
    return _public_report_payload(report_id, parsed)


@app.post("/api/reports/{report_id}/query")
def query_report_page(report_id: str, req: PageQueryRequest) -> Dict[str, Any]:
    parsed = REPORTS_STORE.get(report_id)
    if not parsed:
        raise HTTPException(status_code=404, detail="Reporte no encontrado o sesión expirada")

    if req.visualsOverride is not None:
        page = {"id": req.pageId, "visuals": req.visualsOverride}
    else:
        page = next((p for p in parsed["pages"] if p["id"] == req.pageId), None)
        if not page:
            raise HTTPException(status_code=404, detail="Página no encontrada")

    filters_dicts = [f.model_dump() for f in req.filters]
    visuals_data = query_page(
        page=page,
        all_tables=parsed.get("_tables", {}),
        relationships=parsed["model"].get("relationships", []),
        measures=parsed["model"].get("measures", []),
        filters=filters_dicts,
    )
    return {"pageId": req.pageId, "visuals": visuals_data}


class ExportRequest(BaseModel):
    filters: List[FilterItem] = []
    table: Optional[str] = None


@app.post("/api/reports/{report_id}/export")
def export_filtered_data(
    report_id: str,
    req: ExportRequest,
    format: str = Query("xlsx", pattern="^(xlsx|csv)$"),
) -> StreamingResponse:
    parsed = REPORTS_STORE.get(report_id)
    if not parsed:
        raise HTTPException(status_code=404, detail="Reporte no encontrado o sesión expirada")

    all_tables = parsed.get("_tables", {})
    if not all_tables:
        raise HTTPException(status_code=400, detail="Este reporte no contiene tablas exportables")

    filters_dicts = [f.model_dump() for f in req.filters]
    filtered = _apply_filters(
        tables=all_tables,
        relationships=parsed["model"].get("relationships", []),
        filters=filters_dicts,
    )

    base_name = os.path.splitext(parsed["filename"])[0]
    safe_base = "".join(c if c.isalnum() or c in ("-", "_", " ") else "_" for c in base_name).strip() or "datos"

    if format == "csv":
        tname = req.table if req.table and req.table in filtered else next(iter(filtered.keys()))
        df = filtered[tname]
        csv_bytes = df.to_csv(index=False).encode("utf-8-sig")
        return StreamingResponse(
            io.BytesIO(csv_bytes),
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="{safe_base}_filtrado.csv"'},
        )

    # Excel (.xlsx) with one sheet per table (or selected table)
    buf = io.BytesIO()
    with pd.ExcelWriter(buf, engine="openpyxl") as writer:
        target_tables = (
            {req.table: filtered[req.table]}
            if req.table and req.table in filtered
            else filtered
        )
        for tname, df in target_tables.items():
            sheet_name = str(tname)[:31] or "Datos"
            df.to_excel(writer, sheet_name=sheet_name, index=False)
    buf.seek(0)
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{safe_base}_filtrado.xlsx"'},
    )


@app.get("/api/reports/{report_id}/tables/{table_name}")
def get_table_preview(report_id: str, table_name: str, limit: int = 200) -> Dict[str, Any]:
    parsed = REPORTS_STORE.get(report_id)
    if not parsed:
        raise HTTPException(status_code=404, detail="Reporte no encontrado")
    tables = parsed.get("_tables", {})
    df = tables.get(table_name)
    if df is None:
        raise HTTPException(status_code=404, detail=f"Tabla '{table_name}' no encontrada")

    safe_limit = max(1, min(limit, 1000))
    return {
        "table": table_name,
        "totalRows": int(len(df)),
        "columns": [str(c) for c in df.columns],
        "rows": _df_to_records_safe(df.head(safe_limit)),
    }
