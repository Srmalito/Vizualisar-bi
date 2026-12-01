import math
import re
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd


def _clean_scalar(val: Any) -> Any:
    if val is None:
        return None
    if isinstance(val, (np.integer,)):
        return int(val)
    if isinstance(val, (np.floating, float)):
        if math.isnan(val) or math.isinf(val):
            return None
        return round(float(val), 4)
    if isinstance(val, (np.bool_, bool)):
        return bool(val)
    if pd.isna(val):
        return None
    if hasattr(val, "isoformat"):
        return val.isoformat()
    return val


def _find_table(tables: Dict[str, pd.DataFrame], name: Optional[str]) -> Optional[str]:
    if not name:
        return None
    if name in tables:
        return name
    low = name.strip().strip("'").lower()
    for k in tables:
        if k.lower() == low:
            return k
    return None


def _find_column(df: pd.DataFrame, col_name: Optional[str]) -> Optional[str]:
    if df is None or not col_name:
        return None
    if col_name in df.columns:
        return col_name
    low = col_name.strip().lower()
    for c in df.columns:
        if str(c).lower() == low:
            return str(c)
    return None


def _apply_filters(
    tables: Dict[str, pd.DataFrame],
    relationships: List[Dict[str, Any]],
    filters: List[Dict[str, Any]],
    exclude_source_visual_id: Optional[str] = None,
) -> Dict[str, pd.DataFrame]:
    """Filter tables and propagate filters across active relationships."""
    filtered: Dict[str, pd.DataFrame] = {k: df for k, df in tables.items()}
    active_filters = [
        f
        for f in filters
        if f.get("values") and (not exclude_source_visual_id or f.get("sourceVisualId") != exclude_source_visual_id)
    ]
    if not active_filters:
        return filtered

    touched_tables = set()
    for flt in active_filters:
        tname = _find_table(filtered, flt.get("table"))
        if not tname:
            continue
        df = filtered[tname]
        cname = _find_column(df, flt.get("column"))
        if not cname:
            continue
        vals = {str(v) for v in flt.get("values", [])}
        mask = df[cname].astype(str).isin(vals)
        filtered[tname] = df[mask]
        touched_tables.add(tname)

    # Propagate filters along relationships (2 passes covers star & snowflake schemas)
    for _ in range(2):
        new_touched = set(touched_tables)
        for rel in relationships or []:
            if rel.get("IsActive") is False:
                continue
            from_t = _find_table(filtered, rel.get("FromTableName"))
            to_t = _find_table(filtered, rel.get("ToTableName"))
            if not from_t or not to_t:
                continue
            from_c = _find_column(filtered[from_t], rel.get("FromColumnName"))
            to_c = _find_column(filtered[to_t], rel.get("ToColumnName"))
            if not from_c or not to_c:
                continue

            # Standard Power BI: ToTable (1-side dimension) filters FromTable (*-side fact)
            if to_t in touched_tables and from_t not in touched_tables:
                allowed = set(filtered[to_t][to_c].dropna().astype(str).unique())
                df_from = filtered[from_t]
                filtered[from_t] = df_from[df_from[from_c].astype(str).isin(allowed)]
                new_touched.add(from_t)
            # Also support reverse propagation if bi-directional or fact cross-filtered
            elif from_t in touched_tables and to_t not in touched_tables:
                allowed = set(filtered[from_t][from_c].dropna().astype(str).unique())
                df_to = filtered[to_t]
                filtered[to_t] = df_to[df_to[to_c].astype(str).isin(allowed)]
                new_touched.add(to_t)
        touched_tables = new_touched

    return filtered


def _aggregate_series(series: pd.Series, agg: Optional[str]) -> Any:
    if series is None or len(series) == 0:
        return 0
    agg_low = (agg or "sum").lower()
    if agg_low == "count":
        return int(series.count())
    if agg_low == "distinct_count":
        return int(series.nunique(dropna=True))

    numeric = pd.to_numeric(series, errors="coerce").dropna()
    if len(numeric) == 0:
        if agg_low in ("min", "max"):
            non_null = series.dropna()
            if len(non_null) == 0:
                return None
            return _clean_scalar(non_null.min() if agg_low == "min" else non_null.max())
        return int(series.count())

    if agg_low == "sum":
        return _clean_scalar(numeric.sum())
    if agg_low == "avg":
        return _clean_scalar(numeric.mean())
    if agg_low == "min":
        return _clean_scalar(numeric.min())
    if agg_low == "max":
        return _clean_scalar(numeric.max())
    if agg_low == "median":
        return _clean_scalar(numeric.median())
    return _clean_scalar(numeric.sum())


def _eval_simple_dax(
    expr: str,
    tables: Dict[str, pd.DataFrame],
    measures_map: Dict[str, str],
    depth: int = 0,
) -> Optional[float]:
    """Lightweight evaluator for common DAX aggregation expressions."""
    if not expr or depth > 5:
        return None
    s = expr.strip()

    # Strip leading '=' if present
    if s.startswith("="):
        s = s[1:].strip()

    # DIVIDE(a, b) or DIVIDE(a, b, alt)
    div_m = re.match(r"^DIVIDE\s*\((.+)\)$", s, re.IGNORECASE | re.DOTALL)
    if div_m:
        parts = _split_top_level_args(div_m.group(1))
        if len(parts) >= 2:
            num = _eval_simple_dax(parts[0], tables, measures_map, depth + 1)
            den = _eval_simple_dax(parts[1], tables, measures_map, depth + 1)
            alt = float(parts[2]) if len(parts) >= 3 and _is_number(parts[2]) else 0.0
            if num is None or den is None or den == 0:
                return alt
            return num / den

    # Replace aggregation calls like SUM(Table[Col]), AVERAGE('Sales'[Price]), COUNTROWS(Table)
    def _replace_func(match: re.Match) -> str:
        fn = match.group(1).upper()
        arg = match.group(2).strip()
        if fn == "COUNTROWS":
            tname = _find_table(tables, arg.strip("'"))
            if tname:
                return str(len(tables[tname]))
            return "0"
        col_m = re.match(r"^'?([^'\[\]]+)'?\s*\[([^\]]+)\]$", arg)
        if not col_m:
            return "0"
        tname = _find_table(tables, col_m.group(1))
        if not tname:
            return "0"
        df = tables[tname]
        cname = _find_column(df, col_m.group(2))
        if not cname:
            return "0"
        fn_map = {
            "SUM": "sum",
            "AVERAGE": "avg",
            "AVG": "avg",
            "MIN": "min",
            "MAX": "max",
            "COUNT": "count",
            "COUNTA": "count",
            "DISTINCTCOUNT": "distinct_count",
        }
        val = _aggregate_series(df[cname], fn_map.get(fn, "sum"))
        return str(val if val is not None else 0)

    resolved = re.sub(
        r"\b(SUM|AVERAGE|AVG|MIN|MAX|COUNT|COUNTA|DISTINCTCOUNT|COUNTROWS)\s*\(([^()]+)\)",
        _replace_func,
        s,
        flags=re.IGNORECASE,
    )

    # Replace measure references like [Total Sales]
    def _replace_measure_ref(match: re.Match) -> str:
        mname = match.group(1).strip()
        mexpr = measures_map.get(mname.lower())
        if not mexpr:
            return "0"
        val = _eval_simple_dax(mexpr, tables, measures_map, depth + 1)
        return str(val if val is not None else 0)

    resolved = re.sub(r"\[([^\]]+)\]", _replace_measure_ref, resolved)

    # Safe arithmetic evaluation (only digits, whitespace, ., +, -, *, /, (, ))
    if re.match(r"^[\d\s\.\+\-\*\/\(\)eE]+$", resolved):
        try:
            res = eval(resolved, {"__builtins__": {}}, {})  # noqa: S307
            return _clean_scalar(float(res))
        except Exception:
            return None
    return None


def _is_number(s: str) -> bool:
    try:
        float(s.strip())
        return True
    except Exception:
        return False


def _split_top_level_args(s: str) -> List[str]:
    parts: List[str] = []
    buf: List[str] = []
    depth = 0
    for ch in s:
        if ch == "(":
            depth += 1
            buf.append(ch)
        elif ch == ")":
            depth -= 1
            buf.append(ch)
        elif ch == "," and depth == 0:
            parts.append("".join(buf).strip())
            buf = []
        else:
            buf.append(ch)
    if buf:
        parts.append("".join(buf).strip())
    return parts


def _get_measure_expression(measures: List[Dict[str, Any]]) -> Dict[str, str]:
    out: Dict[str, str] = {}
    for m in measures or []:
        name = m.get("Name")
        expr = m.get("Expression")
        if name and expr:
            out[str(name).lower()] = str(expr)
    return out


def _join_if_needed(
    tables: Dict[str, pd.DataFrame],
    relationships: List[Dict[str, Any]],
    base_table: str,
    target_table: str,
) -> Optional[pd.DataFrame]:
    """Return base_table joined with target_table if directly related."""
    if base_table == target_table:
        return tables[base_table]
    df_base = tables.get(base_table)
    df_target = tables.get(target_table)
    if df_base is None or df_target is None:
        return df_base

    for rel in relationships or []:
        if rel.get("IsActive") is False:
            continue
        ft = _find_table(tables, rel.get("FromTableName"))
        tt = _find_table(tables, rel.get("ToTableName"))
        fc = rel.get("FromColumnName")
        tc = rel.get("ToColumnName")
        if ft == base_table and tt == target_table:
            fc_real = _find_column(df_base, fc)
            tc_real = _find_column(df_target, tc)
            if fc_real and tc_real:
                return df_base.merge(
                    df_target.drop_duplicates(subset=[tc_real]),
                    left_on=fc_real,
                    right_on=tc_real,
                    how="left",
                    suffixes=("", f"_{target_table}"),
                )
        elif tt == base_table and ft == target_table:
            tc_real = _find_column(df_base, tc)
            fc_real = _find_column(df_target, fc)
            if tc_real and fc_real:
                return df_target.merge(
                    df_base.drop_duplicates(subset=[tc_real]),
                    left_on=fc_real,
                    right_on=tc_real,
                    how="left",
                    suffixes=("", f"_{base_table}"),
                )
    return df_base


def _pick_binding(bindings: Dict[str, List[Dict[str, Any]]], roles: List[str]) -> List[Dict[str, Any]]:
    for r in roles:
        if r in bindings and bindings[r]:
            return bindings[r]
    # Case-insensitive fallback
    lower_map = {k.lower(): v for k, v in bindings.items()}
    for r in roles:
        if r.lower() in lower_map and lower_map[r.lower()]:
            return lower_map[r.lower()]
    return []


def _evaluate_field_scalar(
    field: Dict[str, Any],
    tables: Dict[str, pd.DataFrame],
    measures_map: Dict[str, str],
) -> Any:
    if field.get("measure"):
        mexpr = measures_map.get(str(field["measure"]).lower())
        if mexpr:
            val = _eval_simple_dax(mexpr, tables, measures_map)
            if val is not None:
                return val
    tname = _find_table(tables, field.get("table"))
    if not tname:
        return None
    df = tables[tname]
    cname = _find_column(df, field.get("column") or field.get("measure"))
    if not cname:
        return None
    return _aggregate_series(df[cname], field.get("aggregation") or "sum")


def query_visual(
    visual: Dict[str, Any],
    all_tables: Dict[str, pd.DataFrame],
    relationships: List[Dict[str, Any]],
    measures: List[Dict[str, Any]],
    filters: List[Dict[str, Any]],
) -> Dict[str, Any]:
    vtype = visual.get("visualType", "unknown")
    bindings = visual.get("bindings", {}) or {}
    measures_map = _get_measure_expression(measures)

    # Static visuals don't need data queries
    if vtype in ("textbox", "image", "shape", "basicShape", "actionButton"):
        return {"kind": "static"}

    if not all_tables:
        return {"kind": "no_data", "message": "Sin modelo de datos cargado"}

    # SLICER: show distinct values (exclude this slicer's own filter so user can toggle options!)
    if vtype == "slicer":
        fields = _pick_binding(bindings, ["Values", "Category", "Field"]) or [
            f for lst in bindings.values() for f in lst
        ]
        if not fields:
            return {"kind": "empty"}
        f0 = fields[0]
        ftables = _apply_filters(all_tables, relationships, filters, exclude_source_visual_id=visual["id"])
        tname = _find_table(ftables, f0.get("table"))
        if not tname:
            return {"kind": "empty"}
        df = ftables[tname]
        cname = _find_column(df, f0.get("column"))
        if not cname:
            return {"kind": "empty"}
        uniques = sorted([str(x) for x in df[cname].dropna().unique().tolist()])
        return {
            "kind": "slicer",
            "table": tname,
            "column": cname,
            "displayName": f0.get("displayName") or cname,
            "options": uniques[:200],
        }

    # Apply all filters for non-slicer visuals (exclude self if this visual is cross-filtering)
    ftables = _apply_filters(all_tables, relationships, filters, exclude_source_visual_id=visual["id"])

    # CARD / KPI / GAUGE
    if vtype in ("card", "kpi", "gauge", "multiRowCard"):
        fields = _pick_binding(bindings, ["Values", "Indicator", "Y", "Value"]) or [
            f for lst in bindings.values() for f in lst
        ]
        items = []
        for fld in fields[:6]:
            val = _evaluate_field_scalar(fld, ftables, measures_map)
            items.append(
                {
                    "label": fld.get("displayName") or fld.get("measure") or fld.get("column") or "Valor",
                    "value": _clean_scalar(val),
                }
            )
        return {"kind": "kpi", "items": items}

    # TABLE / MATRIX
    if vtype in ("tableEx", "pivotTable", "table"):
        fields = _pick_binding(bindings, ["Values", "Rows", "Columns"])
        if not fields:
            fields = [f for lst in bindings.values() for f in lst]
        if not fields:
            return {"kind": "empty"}

        # Pick base table from first non-measure column or first field
        base_table = None
        for f in fields:
            t = _find_table(ftables, f.get("table"))
            if t:
                base_table = t
                break
        if not base_table:
            return {"kind": "empty"}

        work_df = ftables[base_table].copy()
        # Join other tables if needed
        for f in fields:
            t = _find_table(ftables, f.get("table"))
            if t and t != base_table:
                joined = _join_if_needed(ftables, relationships, base_table, t)
                if joined is not None:
                    work_df = joined

        group_cols = []
        value_fields = []
        for f in fields:
            if f.get("measure") or f.get("aggregation"):
                value_fields.append(f)
            else:
                cname = _find_column(work_df, f.get("column"))
                if cname:
                    group_cols.append((f, cname))

        columns_meta = []
        rows_out: List[Dict[str, Any]] = []

        if group_cols and value_fields:
            gnames = [c for _, c in group_cols]
            for f, c in group_cols:
                columns_meta.append({"key": f["displayName"], "isNumeric": False, "table": f.get("table"), "column": c})
            for vf in value_fields:
                columns_meta.append({"key": vf["displayName"], "isNumeric": True})

            grouped = work_df.groupby(gnames, dropna=False)
            for keys, grp in grouped:
                if not isinstance(keys, tuple):
                    keys = (keys,)
                row: Dict[str, Any] = {}
                for (f, _), kv in zip(group_cols, keys):
                    row[f["displayName"]] = _clean_scalar(kv)
                sub_tables = dict(ftables)
                sub_tables[base_table] = grp
                for vf in value_fields:
                    if vf.get("measure"):
                        row[vf["displayName"]] = _evaluate_field_scalar(vf, sub_tables, measures_map)
                    else:
                        vc = _find_column(grp, vf.get("column"))
                        row[vf["displayName"]] = _aggregate_series(grp[vc], vf.get("aggregation")) if vc else None
                rows_out.append(row)
            # Sort by first numeric column descending
            if value_fields:
                sort_key = value_fields[0]["displayName"]
                rows_out.sort(key=lambda r: (r.get(sort_key) is None, -(r.get(sort_key) or 0)))
        else:
            # Detail table
            selected_cols = []
            for f in fields:
                cname = _find_column(work_df, f.get("column"))
                if cname:
                    selected_cols.append((f["displayName"], cname))
                    columns_meta.append(
                        {
                            "key": f["displayName"],
                            "isNumeric": bool(pd.api.types.is_numeric_dtype(work_df[cname])),
                            "table": f.get("table"),
                            "column": cname,
                        }
                    )
            for _, r in work_df.head(150).iterrows():
                rows_out.append({disp: _clean_scalar(r[cname]) for disp, cname in selected_cols})

        return {
            "kind": "table",
            "columns": columns_meta,
            "rows": rows_out[:150],
            "totalRows": len(rows_out),
        }

    # CHARTS (Bar, Column, Line, Area, Pie, Donut, Funnel, Treemap, Combo, Scatter)
    cat_fields = _pick_binding(bindings, ["Category", "X", "Group", "Location", "Axis"])
    val_fields = _pick_binding(bindings, ["Y", "Values", "Y2", "ColumnValues", "LineValues", "Size"])
    series_fields = _pick_binding(bindings, ["Series", "Legend", "Details"])

    # Combine ColumnValues + LineValues for combo charts
    if "ColumnValues" in bindings or "LineValues" in bindings:
        val_fields = (bindings.get("ColumnValues") or []) + (bindings.get("LineValues") or [])

    if not cat_fields and not val_fields:
        return {"kind": "empty"}

    # Determine primary category & base table
    cat_f = cat_fields[0] if cat_fields else None
    val_f0 = val_fields[0] if val_fields else None

    cat_table = _find_table(ftables, cat_f.get("table")) if cat_f else None
    val_table = _find_table(ftables, val_f0.get("table")) if val_f0 else None
    base_table = val_table or cat_table
    if not base_table:
        # Try first available table
        base_table = next(iter(ftables.keys()), None)
    if not base_table:
        return {"kind": "empty"}

    work_df = ftables[base_table].copy()
    if cat_table and cat_table != base_table:
        joined = _join_if_needed(ftables, relationships, base_table, cat_table)
        if joined is not None:
            work_df = joined

    series_f = series_fields[0] if series_fields else None
    series_table = _find_table(ftables, series_f.get("table")) if series_f else None
    if series_table and series_table != base_table:
        joined = _join_if_needed(ftables, relationships, base_table, series_table)
        if joined is not None:
            work_df = joined

    cat_col = _find_column(work_df, cat_f.get("column")) if cat_f else None
    series_col = _find_column(work_df, series_f.get("column")) if series_f else None

    if not cat_col:
        # No category -> single bar per value field
        point: Dict[str, Any] = {"name": "Total"}
        series_keys = []
        for vf in val_fields:
            k = vf.get("displayName") or "Valor"
            series_keys.append(k)
            point[k] = _evaluate_field_scalar(vf, ftables, measures_map)
        return {
            "kind": "chart",
            "categoryTable": cat_table,
            "categoryColumn": cat_col,
            "series": series_keys,
            "data": [point],
        }

    # Grouped chart with Series/Legend pivot
    if series_col and val_fields:
        vf = val_fields[0]
        series_values = sorted([str(x) for x in work_df[series_col].dropna().unique().tolist()])[:10]
        data_points = []
        for cat_val, grp in work_df.groupby(cat_col, dropna=False):
            pt: Dict[str, Any] = {"name": str(_clean_scalar(cat_val) or "(En blanco)")}
            for sv in series_values:
                sgrp = grp[grp[series_col].astype(str) == sv]
                if vf.get("measure"):
                    sub_t = dict(ftables)
                    sub_t[base_table] = sgrp
                    pt[sv] = _evaluate_field_scalar(vf, sub_t, measures_map) or 0
                else:
                    vc = _find_column(sgrp, vf.get("column"))
                    pt[sv] = _aggregate_series(sgrp[vc], vf.get("aggregation")) if vc else 0
            data_points.append(pt)
        return {
            "kind": "chart",
            "categoryTable": cat_table or base_table,
            "categoryColumn": cat_col,
            "series": series_values,
            "data": data_points[:40],
        }

    # Standard Category + 1..N Value series
    series_keys = [vf.get("displayName") or f"Serie {i + 1}" for i, vf in enumerate(val_fields)]
    if not series_keys:
        series_keys = ["Conteo"]

    data_points = []
    for cat_val, grp in work_df.groupby(cat_col, dropna=False):
        pt = {"name": str(_clean_scalar(cat_val) or "(En blanco)")}
        if not val_fields:
            pt["Conteo"] = int(len(grp))
        else:
            sub_t = dict(ftables)
            sub_t[base_table] = grp
            for vf, sk in zip(val_fields, series_keys):
                if vf.get("measure"):
                    pt[sk] = _evaluate_field_scalar(vf, sub_t, measures_map) or 0
                else:
                    vc = _find_column(grp, vf.get("column"))
                    pt[sk] = _aggregate_series(grp[vc], vf.get("aggregation")) if vc else 0
        data_points.append(pt)

    # Keep chronological order for month/quarter/year/day-like labels, else sort by first series desc
    is_time_like = any(
        kw in str(cat_col).lower()
        for kw in ("mes", "month", "fecha", "date", "año", "year", "trimestre", "quarter", "día", "dia", "day")
    )
    if is_time_like:
        data_points.sort(key=lambda d: str(d.get("name", "")))
        max_points = 45
    else:
        if series_keys:
            sk0 = series_keys[0]
            data_points.sort(key=lambda d: -(d.get(sk0) or 0))
        max_points = 15

    return {
        "kind": "chart",
        "categoryTable": cat_table or base_table,
        "categoryColumn": cat_col,
        "series": series_keys,
        "data": data_points[:max_points],
    }


def query_page(
    page: Dict[str, Any],
    all_tables: Dict[str, pd.DataFrame],
    relationships: List[Dict[str, Any]],
    measures: List[Dict[str, Any]],
    filters: List[Dict[str, Any]],
) -> Dict[str, Any]:
    results: Dict[str, Any] = {}
    for visual in page.get("visuals", []):
        try:
            results[visual["id"]] = query_visual(
                visual=visual,
                all_tables=all_tables,
                relationships=relationships,
                measures=measures,
                filters=filters,
            )
        except Exception as exc:
            results[visual["id"]] = {"kind": "error", "message": str(exc)}
    return results
