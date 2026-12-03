import io
import os
import re
from typing import Any, Dict, List, Optional, Tuple

import pandas as pd

DEFAULT_AUTO_THEME = {
    "name": "Power BI Auto-Analytics",
    "dataColors": [
        "#2563EB",
        "#10B981",
        "#F59E0B",
        "#8B5CF6",
        "#EC4899",
        "#06B6D4",
        "#EF4444",
        "#6366F1",
        "#14B8A6",
        "#F97316",
    ],
    "background": "#FFFFFF",
    "foreground": "#0F172A",
    "tableAccent": "#2563EB",
}

ID_NAME_HINTS = (
    "id",
    "dni",
    "ruc",
    "codigo",
    "código",
    "cod_",
    "cliente",
    "titulo",
    "título",
    "ticket",
    "orden",
    "folio",
    "telefono",
    "teléfono",
    "celular",
    "correo",
    "email",
)

DATE_NAME_HINTS = ("fecha", "date", "dia", "día", "mes", "month", "periodo", "tiempo")


def _clean_dataframe(df: pd.DataFrame) -> pd.DataFrame:
    if df is None or df.empty:
        return pd.DataFrame()

    # Drop completely empty rows & columns
    df = df.dropna(how="all").dropna(axis=1, how="all").copy()
    if df.empty:
        return df

    # If most column names are "Unnamed:", search first 8 rows for a real header row
    unnamed_ratio = sum(1 for c in df.columns if str(c).startswith("Unnamed:")) / max(1, len(df.columns))
    if unnamed_ratio > 0.5 and len(df) > 2:
        best_idx = None
        best_non_null = 0
        for idx in range(min(8, len(df))):
            row_vals = df.iloc[idx]
            non_null = int(row_vals.notna().sum())
            str_like = sum(1 for v in row_vals.dropna() if isinstance(v, str) and len(v.strip()) > 0)
            if non_null >= best_non_null and str_like >= max(2, non_null // 2):
                best_non_null = non_null
                best_idx = idx
        if best_idx is not None and best_non_null >= 2:
            new_headers = [
                str(v).strip() if pd.notna(v) and str(v).strip() else f"Columna_{i + 1}"
                for i, v in enumerate(df.iloc[best_idx].tolist())
            ]
            df = df.iloc[best_idx + 1 :].copy()
            df.columns = new_headers
            df = df.dropna(how="all").dropna(axis=1, how="all")

    # Clean column names & deduplicate
    seen: Dict[str, int] = {}
    clean_cols: List[str] = []
    for i, c in enumerate(df.columns):
        name = re.sub(r"\s+", " ", str(c).strip())
        if not name or name.lower().startswith("unnamed:"):
            name = f"Columna_{i + 1}"
        if name in seen:
            seen[name] += 1
            name = f"{name}_{seen[name]}"
        else:
            seen[name] = 1
        clean_cols.append(name)
    df.columns = clean_cols

    # Drop columns that are >98% null and named Columna_*
    keep_cols = []
    for c in df.columns:
        if c.startswith("Columna_") and df[c].isna().mean() > 0.95:
            continue
        keep_cols.append(c)
    df = df[keep_cols].copy()

    # Trim whitespace on string/object columns
    for c in df.columns:
        if pd.api.types.is_string_dtype(df[c]) or df[c].dtype == object:
            # Avoid converting datetime objects stored in object dtype
            sample_non_null = df[c].dropna().head(20)
            if len(sample_non_null) > 0 and all(isinstance(v, str) for v in sample_non_null):
                df[c] = df[c].map(lambda x: x.strip() if isinstance(x, str) else x)
                df[c] = df[c].replace({"": None})

    return df.reset_index(drop=True)


def _profile_table(df: pd.DataFrame) -> Dict[str, Any]:
    """Detect date, numeric measure, ID, and categorical dimension columns."""
    n_rows = max(1, len(df))
    date_cols: List[str] = []
    numeric_cols: List[str] = []
    id_cols: List[str] = []
    cat_cols: List[Tuple[str, int, float]] = []  # (col, nunique, non_null_ratio)

    for col in df.columns:
        series = df[col]
        non_null = series.dropna()
        non_null_ratio = len(non_null) / n_rows
        if non_null_ratio < 0.05:
            continue

        low_name = col.lower()
        nunique = int(non_null.nunique())

        # 1. Check Date column
        if pd.api.types.is_datetime64_any_dtype(series):
            date_cols.append(col)
            continue
        if any(h in low_name for h in DATE_NAME_HINTS) and series.dtype == object:
            parsed = pd.to_datetime(non_null.head(50), errors="coerce")
            if parsed.notna().mean() > 0.8:
                df[col] = pd.to_datetime(series, errors="coerce")
                date_cols.append(col)
                continue

        # 2. Check ID-like column
        is_id_name = any(h in low_name for h in ID_NAME_HINTS)
        if is_id_name or (nunique > 0.75 * len(non_null) and len(non_null) > 25 and not pd.api.types.is_float_dtype(series)):
            id_cols.append(col)
            continue

        # 3. Check true Numeric Measure
        if pd.api.types.is_numeric_dtype(series) and not pd.api.types.is_bool_dtype(series):
            # Skip year-like integer columns (e.g., 2024, 2025, 2026)
            if nunique <= 10 and non_null.min() >= 1990 and non_null.max() <= 2100:
                cat_cols.append((col, nunique, non_null_ratio))
            else:
                numeric_cols.append(col)
            continue

        # 4. Categorical Dimension
        if 2 <= nunique <= 120:
            cat_cols.append((col, nunique, non_null_ratio))

    # Derive clean date string column for charting if date_cols exist
    time_chart_col: Optional[str] = None
    if date_cols:
        dcol = date_cols[0]
        dt_series = pd.to_datetime(df[dcol], errors="coerce")
        months_count = int(dt_series.dt.to_period("M").nunique())
        if months_count > 2:
            derived = "Mes"
            if derived in df.columns:
                derived = f"Mes ({dcol})"
            df[derived] = dt_series.dt.strftime("%Y-%m")
            time_chart_col = derived
        else:
            derived = "Fecha"
            if derived in df.columns:
                derived = f"Día ({dcol})"
            df[derived] = dt_series.dt.strftime("%Y-%m-%d")
            time_chart_col = derived
        # Format original datetime column nicely as YYYY-MM-DD for table preview
        df[dcol] = dt_series.dt.strftime("%Y-%m-%d")

    # Sort categorical dimensions: prefer high fill rate and sweet-spot cardinality (2..20)
    def _dim_score(item: Tuple[str, int, float]) -> Tuple[int, float, int]:
        _, uniq, fill = item
        in_sweet = 0 if 2 <= uniq <= 18 else 1
        return (in_sweet, -fill, uniq)

    cat_cols_sorted = sorted(cat_cols, key=_dim_score)
    low_card_dims = [c for c, u, f in cat_cols_sorted if 2 <= u <= 10 and f >= 0.5]
    med_card_dims = [c for c, u, f in cat_cols_sorted if 3 <= u <= 40 and f >= 0.5]
    all_dims = [c for c, _, _ in cat_cols_sorted]

    return {
        "dateCols": date_cols,
        "timeChartCol": time_chart_col,
        "numericCols": numeric_cols,
        "idCols": id_cols,
        "lowCardDims": low_card_dims,
        "medCardDims": med_card_dims,
        "allDims": all_dims,
    }


def _make_visual(
    vid: str,
    visual_type: str,
    x: float,
    y: float,
    width: float,
    height: float,
    z: int,
    title: Optional[str],
    show_title: bool,
    bindings: Dict[str, List[Dict[str, Any]]],
    background: str = "#FFFFFF",
    paragraphs: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    return {
        "id": vid,
        "visualType": visual_type,
        "x": x,
        "y": y,
        "z": z,
        "width": width,
        "height": height,
        "title": title,
        "showTitle": show_title,
        "subtitle": None,
        "background": background,
        "showBackground": True,
        "showBorder": False,
        "borderColor": None,
        "bindings": bindings,
        "paragraphs": paragraphs or [],
        "imageName": None,
        "filters": [],
    }


def _col_bind(table: str, col: str, display: Optional[str] = None, agg: Optional[str] = None) -> Dict[str, Any]:
    qref = f"{agg}({table}.{col})" if agg else f"{table}.{col}"
    return {
        "queryRef": qref,
        "table": table,
        "column": col,
        "measure": None,
        "aggregation": agg,
        "displayName": display or col,
    }


def _meas_bind(table: str, measure: str, display: Optional[str] = None) -> Dict[str, Any]:
    return {
        "queryRef": f"{table}.{measure}",
        "table": table,
        "column": None,
        "measure": measure,
        "aggregation": None,
        "displayName": display or measure,
    }


def _build_auto_pages_for_table(
    table_name: str,
    df: pd.DataFrame,
    profile: Dict[str, Any],
    filename: str,
    page_offset: int,
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    """Generate 2 interactive Power BI-style pages + auto DAX measures for a table."""
    measures: List[Dict[str, Any]] = [
        {
            "TableName": table_name,
            "Name": "Total Registros",
            "Expression": f"COUNTROWS('{table_name}')",
            "DisplayFolder": "Auto-KPIs",
        }
    ]

    numeric_cols: List[str] = profile["numericCols"]
    id_cols: List[str] = profile["idCols"]
    low_dims: List[str] = profile["lowCardDims"]
    med_dims: List[str] = profile["medCardDims"]
    all_dims: List[str] = profile["allDims"]
    time_col: Optional[str] = profile["timeChartCol"]

    # Primary metric binding for charts
    if numeric_cols:
        primary_num = numeric_cols[0]
        primary_metric_bind = _col_bind(table_name, primary_num, primary_num, agg="sum")
        metric_label = primary_num
    else:
        primary_metric_bind = _meas_bind(table_name, "Total Registros", "Registros")
        metric_label = "Registros"

    # Pick 4 KPI cards
    kpi_specs: List[Tuple[str, Dict[str, Any]]] = [
        ("Total Registros", _meas_bind(table_name, "Total Registros", "Total Registros")),
    ]
    for nc in numeric_cols[:3]:
        m_name = f"Total {nc}"
        measures.append(
            {
                "TableName": table_name,
                "Name": m_name,
                "Expression": f"SUM('{table_name}'[{nc}])",
                "DisplayFolder": "Auto-KPIs",
            }
        )
        kpi_specs.append((nc, _meas_bind(table_name, m_name, nc)))

    # Fill remaining KPI slots with distinct counts (skip ~100%-unique row-ID columns when better options exist)
    n_rows = max(1, len(df))
    priority_ids = [
        c
        for c in id_cols
        if (df[c].nunique(dropna=True) / n_rows) < 0.99
        or any(k in c.lower() for k in ("cliente", "dni", "ruc", "vendedor"))
    ]
    fallback_ids = [c for c in id_cols if c not in priority_ids]
    distinct_candidates = priority_ids + [d for d in all_dims if d not in id_cols] + fallback_ids
    for dc in distinct_candidates:
        if len(kpi_specs) >= 4:
            break
        # Avoid showing a distinct count identical to Total Registros unless no other choice
        uniq_cnt = int(df[dc].nunique(dropna=True))
        if uniq_cnt >= int(n_rows * 0.995) and len(distinct_candidates) > 4:
            continue
        m_name = f"Únicos {dc}"
        measures.append(
            {
                "TableName": table_name,
                "Name": m_name,
                "Expression": f"DISTINCTCOUNT('{table_name}'[{dc}])",
                "DisplayFolder": "Auto-KPIs",
            }
        )
        kpi_specs.append((f"{dc} (Únicos)", _meas_bind(table_name, m_name, f"{dc} (Únicos)")))

    # Pick distinct dimensions for slicers & charts (never repeat a dimension on the same page)
    slicer_dims = (low_dims + [d for d in all_dims if d not in low_dims])[:4]
    donut_dim = low_dims[0] if low_dims else (all_dims[0] if all_dims else None)

    chart_dims = [d for d in med_dims if d != donut_dim] + [
        d for d in all_dims if d != donut_dim and d not in med_dims
    ]
    dim_queue = list(chart_dims)

    def _pop_dim() -> Optional[str]:
        return dim_queue.pop(0) if dim_queue else None

    main_col_dim = None if time_col else _pop_dim()
    bar_dim_1 = _pop_dim()
    col_dim_2 = _pop_dim()
    bar_dim_3 = _pop_dim() or col_dim_2 or main_col_dim

    # ================= PAGE 1: RESUMEN EJECUTIVO =================
    p1_visuals: List[Dict[str, Any]] = [
        _make_visual(
            vid=f"{table_name}_header_1",
            visual_type="textbox",
            x=20,
            y=16,
            width=760,
            height=58,
            z=1,
            title=None,
            show_title=False,
            bindings={},
            background="#1E293B",
            paragraphs=[
                {
                    "horizontalTextAlignment": "left",
                    "runs": [
                        {
                            "text": f"Resumen Ejecutivo — {table_name}",
                            "fontSize": "20px",
                            "fontWeight": "bold",
                            "color": "#FFFFFF",
                        }
                    ],
                },
                {
                    "horizontalTextAlignment": "left",
                    "runs": [
                        {
                            "text": f"Fuente: {filename}  •  {len(df):,} registros  •  Haz clic en cualquier gráfico o filtro para cruzar los datos",
                            "fontSize": "12px",
                            "color": "#CBD5E1",
                        }
                    ],
                },
            ],
        )
    ]

    # Top 2 Slicers
    for si, sdim in enumerate(slicer_dims[:2]):
        p1_visuals.append(
            _make_visual(
                vid=f"{table_name}_slicer_p1_{si}",
                visual_type="slicer",
                x=796 + si * 239,
                y=16,
                width=225,
                height=58,
                z=2 + si,
                title=sdim,
                show_title=True,
                bindings={"Values": [_col_bind(table_name, sdim)]},
            )
        )

    # 4 KPI Cards
    kpi_w = 295
    for ki, (klabel, kbind) in enumerate(kpi_specs[:4]):
        p1_visuals.append(
            _make_visual(
                vid=f"{table_name}_kpi_{ki}",
                visual_type="card",
                x=20 + ki * 315,
                y=90,
                width=kpi_w,
                height=110,
                z=4 + ki,
                title=klabel,
                show_title=False,
                bindings={"Values": [kbind]},
            )
        )

    # Main Chart (top-left): Time Series Area Chart if date exists, else Column Chart
    if time_col:
        p1_visuals.append(
            _make_visual(
                vid=f"{table_name}_trend",
                visual_type="areaChart",
                x=20,
                y=216,
                width=790,
                height=245,
                z=8,
                title=f"Evolución de {metric_label} por {time_col}",
                show_title=True,
                bindings={
                    "Category": [_col_bind(table_name, time_col)],
                    "Y": [primary_metric_bind],
                },
            )
        )
    elif main_col_dim:
        p1_visuals.append(
            _make_visual(
                vid=f"{table_name}_main_col",
                visual_type="clusteredColumnChart",
                x=20,
                y=216,
                width=790,
                height=245,
                z=8,
                title=f"{metric_label} por {main_col_dim}",
                show_title=True,
                bindings={
                    "Category": [_col_bind(table_name, main_col_dim)],
                    "Y": [primary_metric_bind],
                },
            )
        )

    # Top-right: Donut Chart
    if donut_dim:
        p1_visuals.append(
            _make_visual(
                vid=f"{table_name}_donut",
                visual_type="donutChart",
                x=826,
                y=216,
                width=434,
                height=245,
                z=9,
                title=f"Participación por {donut_dim}",
                show_title=True,
                bindings={
                    "Category": [_col_bind(table_name, donut_dim)],
                    "Y": [primary_metric_bind],
                },
            )
        )

    # Bottom-left: Horizontal Bar Chart
    if bar_dim_1:
        p1_visuals.append(
            _make_visual(
                vid=f"{table_name}_bar_1",
                visual_type="clusteredBarChart",
                x=20,
                y=476,
                width=610,
                height=228,
                z=10,
                title=f"Top {bar_dim_1} ({metric_label})",
                show_title=True,
                bindings={
                    "Category": [_col_bind(table_name, bar_dim_1)],
                    "Y": [primary_metric_bind],
                },
            )
        )

    # Bottom-right: Clustered Column Chart
    if col_dim_2:
        p1_visuals.append(
            _make_visual(
                vid=f"{table_name}_col_2",
                visual_type="clusteredColumnChart",
                x=646,
                y=476,
                width=614,
                height=228,
                z=11,
                title=f"{metric_label} por {col_dim_2}",
                show_title=True,
                bindings={
                    "Category": [_col_bind(table_name, col_dim_2)],
                    "Y": [primary_metric_bind],
                },
            )
        )

    page1 = {
        "id": f"auto_{table_name}_p1",
        "displayName": f"Resumen ({table_name})" if page_offset > 0 else "Resumen Ejecutivo",
        "ordinal": page_offset * 2,
        "width": 1280,
        "height": 720,
        "background": "#F1F5F9",
        "filters": [],
        "visuals": p1_visuals,
    }

    # ================= PAGE 2: DETALLE Y RANKING =================
    p2_visuals: List[Dict[str, Any]] = [
        _make_visual(
            vid=f"{table_name}_header_2",
            visual_type="textbox",
            x=20,
            y=16,
            width=760,
            height=58,
            z=1,
            title=None,
            show_title=False,
            bindings={},
            background="#0F172A",
            paragraphs=[
                {
                    "horizontalTextAlignment": "left",
                    "runs": [
                        {
                            "text": f"Análisis Detallado y Tabla — {table_name}",
                            "fontSize": "20px",
                            "fontWeight": "bold",
                            "color": "#FFFFFF",
                        }
                    ],
                },
                {
                    "horizontalTextAlignment": "left",
                    "runs": [
                        {
                            "text": "Cruce multidimensional, ranking y tabla interactiva de registros",
                            "fontSize": "12px",
                            "color": "#94A3B8",
                        }
                    ],
                },
            ],
        )
    ]

    p2_slicers = slicer_dims[2:4] if len(slicer_dims) >= 4 else slicer_dims[:2]
    for si, sdim in enumerate(p2_slicers):
        p2_visuals.append(
            _make_visual(
                vid=f"{table_name}_slicer_p2_{si}",
                visual_type="slicer",
                x=796 + si * 239,
                y=16,
                width=225,
                height=58,
                z=2 + si,
                title=sdim,
                show_title=True,
                bindings={"Values": [_col_bind(table_name, sdim)]},
            )
        )

    # Stacked cross-tab chart
    if bar_dim_1 and donut_dim and bar_dim_1 != donut_dim:
        p2_visuals.append(
            _make_visual(
                vid=f"{table_name}_stacked",
                visual_type="stackedColumnChart",
                x=20,
                y=90,
                width=610,
                height=280,
                z=4,
                title=f"{bar_dim_1} por {donut_dim}",
                show_title=True,
                bindings={
                    "Category": [_col_bind(table_name, bar_dim_1)],
                    "Series": [_col_bind(table_name, donut_dim)],
                    "Y": [primary_metric_bind],
                },
            )
        )

    if bar_dim_3:
        p2_visuals.append(
            _make_visual(
                vid=f"{table_name}_bar_3",
                visual_type="clusteredBarChart",
                x=646,
                y=90,
                width=614,
                height=280,
                z=5,
                title=f"Ranking por {bar_dim_3}",
                show_title=True,
                bindings={
                    "Category": [_col_bind(table_name, bar_dim_3)],
                    "Y": [primary_metric_bind],
                },
            )
        )

    # Detail Table (top 8 meaningful columns)
    preferred_table_cols = (
        profile["dateCols"][:1]
        + all_dims[:5]
        + numeric_cols[:3]
        + id_cols[:1]
    )
    # Deduplicate preserving order
    seen_tc = set()
    table_cols = []
    for c in preferred_table_cols:
        if c in df.columns and c not in seen_tc:
            seen_tc.add(c)
            table_cols.append(c)
    if not table_cols:
        table_cols = list(df.columns[:8])

    p2_visuals.append(
        _make_visual(
            vid=f"{table_name}_table",
            visual_type="tableEx",
            x=20,
            y=386,
            width=1240,
            height=318,
            z=6,
            title=f"Detalle de Registros ({table_name})",
            show_title=True,
            bindings={"Values": [_col_bind(table_name, c) for c in table_cols[:9]]},
        )
    )

    page2 = {
        "id": f"auto_{table_name}_p2",
        "displayName": f"Detalle ({table_name})" if page_offset > 0 else "Detalle y Ranking",
        "ordinal": page_offset * 2 + 1,
        "width": 1280,
        "height": 720,
        "background": "#F1F5F9",
        "filters": [],
        "visuals": p2_visuals,
    }

    return [page1, page2], measures


def parse_tabular_bytes(file_bytes: bytes, filename: str) -> Dict[str, Any]:
    """Parse an Excel (.xlsx/.xls) or CSV file and auto-build an interactive Power BI-style report."""
    ext = os.path.splitext(filename)[1].lower()
    tables: Dict[str, pd.DataFrame] = {}

    if ext == ".csv":
        # Try UTF-8 then Latin-1, auto-detect separator
        df = None
        for enc in ("utf-8-sig", "utf-8", "latin-1"):
            try:
                df = pd.read_csv(io.BytesIO(file_bytes), encoding=enc, sep=None, engine="python")
                break
            except Exception:
                continue
        if df is None:
            raise ValueError("No se pudo leer el archivo CSV.")
        clean = _clean_dataframe(df)
        if not clean.empty:
            base_name = os.path.splitext(os.path.basename(filename))[0][:30] or "Datos"
            tables[base_name] = clean
    elif ext in (".xlsx", ".xlsm", ".xls"):
        try:
            xls = pd.ExcelFile(io.BytesIO(file_bytes))
        except Exception as exc:
            raise ValueError(f"No se pudo abrir el archivo Excel: {exc}") from exc

        for sheet in xls.sheet_names:
            try:
                raw_df = xls.parse(sheet)
                clean = _clean_dataframe(raw_df)
                if not clean.empty and len(clean.columns) >= 2:
                    tables[str(sheet).strip() or "Hoja"] = clean
            except Exception:
                continue
    else:
        raise ValueError(f"Formato no soportado: {ext}")

    if not tables:
        raise ValueError("No se encontraron tablas con datos válidos en el archivo.")

    pages: List[Dict[str, Any]] = []
    all_measures: List[Dict[str, Any]] = []

    for idx, (tname, df) in enumerate(list(tables.items())[:4]):
        profile = _profile_table(df)
        t_pages, t_measures = _build_auto_pages_for_table(tname, df, profile, filename, idx)
        pages.extend(t_pages)
        all_measures.extend(t_measures)

    table_summaries = [
        {
            "name": tname,
            "rowCount": int(len(df)),
            "columns": [{"name": str(c), "dtype": str(df[c].dtype)} for c in df.columns],
        }
        for tname, df in tables.items()
    ]

    return {
        "filename": filename,
        "theme": DEFAULT_AUTO_THEME,
        "images": {},
        "pages": pages,
        "reportFilters": [],
        "model": {
            "hasDataModel": True,
            "engine": f"auto-bi ({ext.lstrip('.')})",
            "error": None,
            "tableSummaries": table_summaries,
            "relationships": [],
            "measures": all_measures,
            "powerQuery": [],
        },
        "_tables": tables,
    }
