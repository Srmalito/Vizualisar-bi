import base64
import json
import mimetypes
import os
import re
import tempfile
import zipfile
from typing import Any, Dict, List, Optional, Tuple

import pandas as pd

DEFAULT_THEME_COLORS = [
    "#118DFF",
    "#12239E",
    "#E66C37",
    "#6B007B",
    "#E044A7",
    "#744EC2",
    "#D9B300",
    "#D64550",
    "#197278",
    "#1AAB40",
]

AGG_FUNC_MAP = {
    0: "sum",
    1: "avg",
    2: "distinct_count",
    3: "min",
    4: "max",
    5: "count",
    6: "median",
}


def _safe_json_loads(raw: Any, default: Any = None) -> Any:
    if raw is None:
        return default
    if isinstance(raw, (dict, list)):
        return raw
    if not isinstance(raw, str):
        return default
    try:
        return json.loads(raw)
    except Exception:
        return default


def _decode_pbix_text(raw_bytes: bytes) -> str:
    if not raw_bytes:
        return ""
    # Power BI Report/Layout is typically UTF-16LE without BOM
    if raw_bytes.startswith(b"\xff\xfe") or raw_bytes.startswith(b"\xfe\xff"):
        return raw_bytes.decode("utf-16", errors="replace")
    if b"\x00" in raw_bytes[:200]:
        try:
            return raw_bytes.decode("utf-16-le", errors="replace")
        except Exception:
            pass
    for enc in ("utf-8-sig", "utf-8", "latin-1"):
        try:
            return raw_bytes.decode(enc)
        except Exception:
            continue
    return raw_bytes.decode("utf-8", errors="replace")


def _strip_literal(val: Any) -> Optional[str]:
    if not isinstance(val, str):
        return None
    s = val.strip()
    if len(s) >= 2 and s[0] == "'" and s[-1] == "'":
        return s[1:-1].replace("''", "'")
    return s


def _extract_solid_color(prop_obj: Any) -> Optional[str]:
    if not isinstance(prop_obj, dict):
        return None
    color = prop_obj.get("solid", {}).get("color")
    if isinstance(color, dict):
        val = color.get("expr", {}).get("Literal", {}).get("Value")
        return _strip_literal(val)
    if isinstance(color, str):
        return color
    return None


def _extract_bool_prop(prop_obj: Any) -> Optional[bool]:
    if not isinstance(prop_obj, dict):
        return None
    val = prop_obj.get("expr", {}).get("Literal", {}).get("Value")
    if isinstance(val, str):
        low = val.strip().lower()
        if low == "true":
            return True
        if low == "false":
            return False
    return None


def _parse_prototype_query(proto: Dict[str, Any]) -> Dict[str, Dict[str, Any]]:
    """Map Select Name -> normalized field descriptor."""
    alias_to_entity: Dict[str, str] = {}
    for frm in proto.get("From", []) or []:
        alias = frm.get("Name")
        entity = frm.get("Entity")
        if alias and entity:
            alias_to_entity[alias] = entity

    select_map: Dict[str, Dict[str, Any]] = {}
    for sel in proto.get("Select", []) or []:
        qref = sel.get("Name")
        if not qref:
            continue
        desc: Dict[str, Any] = {
            "queryRef": qref,
            "table": None,
            "column": None,
            "measure": None,
            "aggregation": None,
            "displayName": sel.get("NativeReferenceName") or qref,
        }
        if "Column" in sel:
            col = sel["Column"]
            src = col.get("Expression", {}).get("SourceRef", {}).get("Source")
            desc["table"] = alias_to_entity.get(src, src)
            desc["column"] = col.get("Property")
            if desc["column"]:
                desc["displayName"] = sel.get("NativeReferenceName") or desc["column"]
        elif "Aggregation" in sel:
            agg = sel["Aggregation"]
            func_id = agg.get("Function", 0)
            desc["aggregation"] = AGG_FUNC_MAP.get(func_id, "sum")
            expr = agg.get("Expression", {})
            if "Column" in expr:
                col = expr["Column"]
                src = col.get("Expression", {}).get("SourceRef", {}).get("Source")
                desc["table"] = alias_to_entity.get(src, src)
                desc["column"] = col.get("Property")
                if desc["column"]:
                    desc["displayName"] = sel.get("NativeReferenceName") or desc["column"]
        elif "Measure" in sel:
            meas = sel["Measure"]
            src = meas.get("Expression", {}).get("SourceRef", {}).get("Source")
            desc["table"] = alias_to_entity.get(src, src)
            desc["measure"] = meas.get("Property")
            if desc["measure"]:
                desc["displayName"] = sel.get("NativeReferenceName") or desc["measure"]
        select_map[qref] = desc
    return select_map


def _parse_query_ref_fallback(qref: str) -> Dict[str, Any]:
    """Fallback parser for queryRef strings like 'Sum(Sales.Amount)' or 'Sales.Region'."""
    agg = None
    inner = qref
    m = re.match(r"^(Sum|Avg|Count|CountNonNull|Min|Max|DistinctCount)\((.+)\)$", qref, re.IGNORECASE)
    if m:
        fn = m.group(1).lower()
        agg_alias = {
            "sum": "sum",
            "avg": "avg",
            "count": "count",
            "countnonnull": "count",
            "min": "min",
            "max": "max",
            "distinctcount": "distinct_count",
        }
        agg = agg_alias.get(fn, "sum")
        inner = m.group(2)

    table = None
    col = inner
    if "." in inner:
        parts = inner.split(".", 1)
        table, col = parts[0], parts[1]

    return {
        "queryRef": qref,
        "table": table,
        "column": col,
        "measure": None,
        "aggregation": agg,
        "displayName": col,
    }


def _extract_textbox_paragraphs(single_visual: Dict[str, Any]) -> List[Dict[str, Any]]:
    paragraphs: List[Dict[str, Any]] = []
    general_list = single_visual.get("objects", {}).get("general", []) or []
    for gen in general_list:
        raw_paras = gen.get("properties", {}).get("paragraphs", []) or []
        for p in raw_paras:
            runs = []
            for r in p.get("textRuns", []) or []:
                style = r.get("textStyle", {}) or {}
                runs.append(
                    {
                        "text": r.get("value", ""),
                        "fontSize": style.get("fontSize"),
                        "fontWeight": style.get("fontWeight"),
                        "fontStyle": style.get("fontStyle"),
                        "color": style.get("color"),
                        "fontFamily": style.get("fontFamily"),
                    }
                )
            paragraphs.append(
                {
                    "horizontalTextAlignment": p.get("horizontalTextAlignment", "left"),
                    "runs": runs,
                }
            )
    return paragraphs


def _extract_visual_info(vc: Dict[str, Any], index: int) -> Optional[Dict[str, Any]]:
    cfg = _safe_json_loads(vc.get("config"), {}) or {}
    if "singleVisualGroup" in cfg and "singleVisual" not in cfg:
        return None

    single_visual = cfg.get("singleVisual", {}) or {}
    visual_type = single_visual.get("visualType", "unknown")

    # Position: prefer layout[0].position if present, fallback to top-level vc
    pos = {}
    layouts = cfg.get("layouts", []) or []
    if layouts and isinstance(layouts[0], dict):
        pos = layouts[0].get("position", {}) or {}

    x = float(pos.get("x", vc.get("x", 0)) or 0)
    y = float(pos.get("y", vc.get("y", 0)) or 0)
    z = int(pos.get("z", vc.get("z", index)) or index)
    width = float(pos.get("width", vc.get("width", 200)) or 200)
    height = float(pos.get("height", vc.get("height", 150)) or 150)

    vc_objects = single_visual.get("vcObjects", {}) or {}
    objects = single_visual.get("objects", {}) or {}

    # Title
    title_text = None
    title_show = None
    title_list = vc_objects.get("title", []) or []
    if title_list:
        t_props = title_list[0].get("properties", {}) or {}
        title_show = _extract_bool_prop(t_props.get("show"))
        raw_t = t_props.get("text", {}).get("expr", {}).get("Literal", {}).get("Value")
        title_text = _strip_literal(raw_t)

    # Subtitle
    subtitle_text = None
    sub_list = vc_objects.get("subTitle", []) or []
    if sub_list:
        s_props = sub_list[0].get("properties", {}) or {}
        if _extract_bool_prop(s_props.get("show")) is not False:
            raw_s = s_props.get("text", {}).get("expr", {}).get("Literal", {}).get("Value")
            subtitle_text = _strip_literal(raw_s)

    # Background & Border
    bg_color = None
    bg_show = True
    bg_list = vc_objects.get("background", []) or []
    if bg_list:
        b_props = bg_list[0].get("properties", {}) or {}
        bs = _extract_bool_prop(b_props.get("show"))
        if bs is not None:
            bg_show = bs
        bg_color = _extract_solid_color(b_props.get("color"))

    border_show = False
    border_color = None
    border_list = vc_objects.get("border", []) or []
    if border_list:
        br_props = border_list[0].get("properties", {}) or {}
        bs = _extract_bool_prop(br_props.get("show"))
        if bs is not None:
            border_show = bs
        border_color = _extract_solid_color(br_props.get("color"))

    # Bindings from prototypeQuery + projections
    proto = single_visual.get("prototypeQuery", {}) or {}
    select_map = _parse_prototype_query(proto)

    projections = single_visual.get("projections", {}) or {}
    bindings: Dict[str, List[Dict[str, Any]]] = {}
    for role, items in projections.items():
        role_fields = []
        for item in items or []:
            qref = item.get("queryRef")
            if not qref:
                continue
            field_info = select_map.get(qref) or _parse_query_ref_fallback(qref)
            role_fields.append(field_info)
        if role_fields:
            bindings[role] = role_fields

    # Default title if not explicitly hidden and not provided
    if title_show is None:
        title_show = visual_type not in (
            "textbox",
            "image",
            "shape",
            "basicShape",
            "actionButton",
            "card",
        )
    if not title_text and title_show and bindings:
        all_names = [f["displayName"] for role_list in bindings.values() for f in role_list]
        if all_names:
            title_text = " / ".join(dict.fromkeys(all_names[:2]))

    # Textbox / Image specifics
    paragraphs = _extract_textbox_paragraphs(single_visual) if visual_type == "textbox" else []
    image_name = None
    if visual_type == "image":
        img_list = objects.get("image", []) or []
        if img_list:
            img_props = img_list[0].get("properties", {}) or {}
            sf = img_props.get("sourceFile", {}).get("image", {})
            image_name = _strip_literal(sf.get("name", {}).get("expr", {}).get("Literal", {}).get("Value"))

    # Visual-level filters
    raw_filters = _safe_json_loads(vc.get("filters"), []) or []

    return {
        "id": cfg.get("name") or f"visual_{index}",
        "visualType": visual_type,
        "x": x,
        "y": y,
        "z": z,
        "width": width,
        "height": height,
        "title": title_text,
        "showTitle": bool(title_show),
        "subtitle": subtitle_text,
        "background": bg_color if bg_show else "transparent",
        "showBackground": bg_show,
        "showBorder": border_show,
        "borderColor": border_color,
        "bindings": bindings,
        "paragraphs": paragraphs,
        "imageName": image_name,
        "filters": raw_filters,
    }


def _extract_theme_and_resources(zf: zipfile.ZipFile) -> Tuple[Dict[str, Any], Dict[str, str]]:
    theme: Dict[str, Any] = {
        "name": "Default Power BI",
        "dataColors": list(DEFAULT_THEME_COLORS),
        "background": "#FFFFFF",
        "foreground": "#252423",
        "tableAccent": "#118DFF",
    }
    images: Dict[str, str] = {}

    for name in zf.namelist():
        low = name.lower()
        if "staticresources/" in low and low.endswith(".json"):
            try:
                data = json.loads(_decode_pbix_text(zf.read(name)))
                if isinstance(data, dict) and "dataColors" in data:
                    theme["name"] = data.get("name", theme["name"])
                    if isinstance(data["dataColors"], list) and data["dataColors"]:
                        theme["dataColors"] = data["dataColors"]
                    if data.get("background"):
                        theme["background"] = data["background"]
                    if data.get("foreground"):
                        theme["foreground"] = data["foreground"]
                    if data.get("tableAccent"):
                        theme["tableAccent"] = data["tableAccent"]
            except Exception:
                pass
        elif "staticresources/" in low and any(
            low.endswith(ext) for ext in (".png", ".jpg", ".jpeg", ".svg", ".gif", ".webp")
        ):
            try:
                raw = zf.read(name)
                mime, _ = mimetypes.guess_type(name)
                mime = mime or "image/png"
                b64 = base64.b64encode(raw).decode("ascii")
                basename = os.path.basename(name)
                images[basename] = f"data:{mime};base64,{b64}"
            except Exception:
                pass

    return theme, images


def _df_to_records_safe(df: pd.DataFrame) -> List[Dict[str, Any]]:
    if df is None or df.empty:
        return []
    out = df.copy()
    for col in out.columns:
        if pd.api.types.is_datetime64_any_dtype(out[col]):
            out[col] = out[col].dt.strftime("%Y-%m-%d").fillna("")
    return json.loads(out.to_json(orient="records", date_format="iso"))


def _extract_data_model_with_pbixray(pbix_path: str) -> Dict[str, Any]:
    """Use pbixray to extract tables, relationships, DAX measures, schema, and Power Query."""
    result: Dict[str, Any] = {
        "hasDataModel": False,
        "engine": None,
        "error": None,
        "tables": {},  # table_name -> pd.DataFrame
        "schema": [],
        "relationships": [],
        "measures": [],
        "powerQuery": [],
    }
    try:
        from pbixray import PBIXRay  # type: ignore
    except Exception as exc:
        result["error"] = f"pbixray not available: {exc}"
        return result

    try:
        model = PBIXRay(pbix_path)
        table_names = list(model.tables) if model.tables is not None else []
        for tname in table_names:
            try:
                df = model.get_table(tname)
                if isinstance(df, pd.DataFrame):
                    result["tables"][str(tname)] = df
            except Exception:
                continue

        if hasattr(model, "schema") and isinstance(model.schema, pd.DataFrame):
            result["schema"] = _df_to_records_safe(model.schema)
        if hasattr(model, "relationships") and isinstance(model.relationships, pd.DataFrame):
            result["relationships"] = _df_to_records_safe(model.relationships)
        if hasattr(model, "dax_measures") and isinstance(model.dax_measures, pd.DataFrame):
            result["measures"] = _df_to_records_safe(model.dax_measures)
        if hasattr(model, "power_query") and isinstance(model.power_query, pd.DataFrame):
            result["powerQuery"] = _df_to_records_safe(model.power_query)

        result["hasDataModel"] = len(result["tables"]) > 0
        result["engine"] = "pbixray"
    except Exception as exc:
        result["error"] = str(exc)

    return result


def parse_pbix_bytes(file_bytes: bytes, filename: str) -> Dict[str, Any]:
    """Parse a .pbix file bytes into report layout + in-memory data model."""
    tmp_fd, tmp_path = tempfile.mkstemp(suffix=".pbix")
    try:
        with os.fdopen(tmp_fd, "wb") as f:
            f.write(file_bytes)

        if not zipfile.is_zipfile(tmp_path):
            raise ValueError("El archivo no es un paquete .pbix válido (formato ZIP requerido).")

        pages: List[Dict[str, Any]] = []
        report_filters: List[Any] = []
        theme: Dict[str, Any] = {}
        images: Dict[str, str] = {}
        sample_data_payload: Optional[Dict[str, Any]] = None
        has_datamodel_entry = False

        with zipfile.ZipFile(tmp_path, "r") as zf:
            names = zf.namelist()
            has_datamodel_entry = any(n.lower() == "datamodel" for n in names)

            theme, images = _extract_theme_and_resources(zf)

            # Parse Report/Layout
            layout_entry = next((n for n in names if n.lower() == "report/layout"), None)
            if layout_entry:
                layout_json = _safe_json_loads(_decode_pbix_text(zf.read(layout_entry)), {}) or {}
                report_filters = _safe_json_loads(layout_json.get("filters"), []) or []
                sections = layout_json.get("sections", []) or []
                sections_sorted = sorted(sections, key=lambda s: s.get("ordinal", 0))

                for sec_idx, sec in enumerate(sections_sorted):
                    sec_cfg = _safe_json_loads(sec.get("config"), {}) or {}
                    sec_bg = None
                    bg_objs = sec_cfg.get("objects", {}).get("background", []) or []
                    if bg_objs:
                        sec_bg = _extract_solid_color(bg_objs[0].get("properties", {}).get("color"))

                    visuals: List[Dict[str, Any]] = []
                    for v_idx, vc in enumerate(sec.get("visualContainers", []) or []):
                        v_info = _extract_visual_info(vc, v_idx)
                        if v_info is not None:
                            visuals.append(v_info)
                    visuals.sort(key=lambda v: v["z"])

                    pages.append(
                        {
                            "id": sec.get("name") or f"page_{sec_idx}",
                            "displayName": sec.get("displayName") or f"Página {sec_idx + 1}",
                            "ordinal": sec.get("ordinal", sec_idx),
                            "width": float(sec.get("width", 1280) or 1280),
                            "height": float(sec.get("height", 720) or 720),
                            "background": sec_bg or "#F5F7FA",
                            "filters": _safe_json_loads(sec.get("filters"), []) or [],
                            "visuals": visuals,
                        }
                    )

            # Optional embedded SampleData.json (used by demo PBIX)
            sample_entry = next((n for n in names if n.lower() == "sampledata.json"), None)
            if sample_entry:
                sample_data_payload = _safe_json_loads(zf.read(sample_entry).decode("utf-8"), None)

        # Extract DataModel
        model_data: Dict[str, Any] = {
            "hasDataModel": False,
            "engine": None,
            "error": None,
            "tables": {},
            "schema": [],
            "relationships": [],
            "measures": [],
            "powerQuery": [],
        }

        if has_datamodel_entry:
            model_data = _extract_data_model_with_pbixray(tmp_path)

        if not model_data["hasDataModel"] and sample_data_payload:
            tables_dict: Dict[str, pd.DataFrame] = {}
            schema_list: List[Dict[str, Any]] = []
            for tname, rows in (sample_data_payload.get("tables") or {}).items():
                df = pd.DataFrame(rows)
                tables_dict[tname] = df
                for col in df.columns:
                    schema_list.append(
                        {
                            "TableName": tname,
                            "ColumnName": col,
                            "PandasDataType": str(df[col].dtype),
                        }
                    )
            model_data = {
                "hasDataModel": True,
                "engine": "embedded_sample",
                "error": None,
                "tables": tables_dict,
                "schema": schema_list,
                "relationships": sample_data_payload.get("relationships", []),
                "measures": sample_data_payload.get("measures", []),
                "powerQuery": sample_data_payload.get("powerQuery", []),
            }

        table_summaries = [
            {
                "name": tname,
                "rowCount": int(len(df)),
                "columns": [
                    {"name": str(c), "dtype": str(df[c].dtype)}
                    for c in df.columns
                ],
            }
            for tname, df in model_data["tables"].items()
        ]

        return {
            "filename": filename,
            "theme": theme,
            "images": images,
            "pages": pages,
            "reportFilters": report_filters,
            "model": {
                "hasDataModel": model_data["hasDataModel"],
                "engine": model_data["engine"],
                "error": model_data["error"],
                "tableSummaries": table_summaries,
                "relationships": model_data["relationships"],
                "measures": model_data["measures"],
                "powerQuery": model_data["powerQuery"],
            },
            "_tables": model_data["tables"],  # Kept in backend memory, not serialized directly
        }
    finally:
        try:
            os.remove(tmp_path)
        except OSError:
            pass
