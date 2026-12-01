import io
import json
import os
import random
import zipfile
from typing import Any, Dict, List


def _make_vc(
    name: str,
    visual_type: str,
    x: float,
    y: float,
    width: float,
    height: float,
    z: int,
    title: str = "",
    show_title: bool = True,
    projections: Dict[str, Any] = None,
    proto_from: List[Dict[str, str]] = None,
    proto_select: List[Dict[str, Any]] = None,
    paragraphs: List[Dict[str, Any]] = None,
    background: str = "#FFFFFF",
) -> Dict[str, Any]:
    single_visual: Dict[str, Any] = {
        "visualType": visual_type,
        "projections": projections or {},
        "prototypeQuery": {
            "Version": 2,
            "From": proto_from or [],
            "Select": proto_select or [],
        },
        "vcObjects": {
            "title": [
                {
                    "properties": {
                        "show": {"expr": {"Literal": {"Value": "true" if show_title else "false"}}},
                        "text": {"expr": {"Literal": {"Value": f"'{title}'"}}},
                    }
                }
            ],
            "background": [
                {
                    "properties": {
                        "show": {"expr": {"Literal": {"Value": "true"}}},
                        "color": {"solid": {"color": {"expr": {"Literal": {"Value": f"'{background}'"}}}}},
                    }
                }
            ],
        },
    }
    if paragraphs:
        single_visual["objects"] = {"general": [{"properties": {"paragraphs": paragraphs}}]}

    config = {
        "name": name,
        "layouts": [
            {
                "id": 0,
                "position": {"x": x, "y": y, "z": z, "width": width, "height": height},
            }
        ],
        "singleVisual": single_visual,
    }
    return {
        "x": x,
        "y": y,
        "z": z,
        "width": width,
        "height": height,
        "config": json.dumps(config),
    }


def _col_sel(alias: str, col: str, qref: str, display: str = None) -> Dict[str, Any]:
    return {
        "Column": {"Expression": {"SourceRef": {"Source": alias}}, "Property": col},
        "Name": qref,
        "NativeReferenceName": display or col,
    }


def _agg_sel(alias: str, col: str, func: int, qref: str, display: str) -> Dict[str, Any]:
    return {
        "Aggregation": {
            "Expression": {"Column": {"Expression": {"SourceRef": {"Source": alias}}, "Property": col}},
            "Function": func,
        },
        "Name": qref,
        "NativeReferenceName": display,
    }


def _meas_sel(alias: str, meas: str, qref: str, display: str = None) -> Dict[str, Any]:
    return {
        "Measure": {"Expression": {"SourceRef": {"Source": alias}}, "Property": meas},
        "Name": qref,
        "NativeReferenceName": display or meas,
    }


def _generate_sample_dataset() -> Dict[str, Any]:
    rng = random.Random(42)

    productos = [
        {"ProductoID": "P01", "Producto": "PowerBook Pro 16", "Categoria": "Tecnología", "Subcategoria": "Laptops", "PrecioUnit": 1850, "CostoUnit": 1150},
        {"ProductoID": "P02", "Producto": "Monitor UltraWide 34", "Categoria": "Tecnología", "Subcategoria": "Monitores", "PrecioUnit": 680, "CostoUnit": 410},
        {"ProductoID": "P03", "Producto": "Auriculares Studio ANC", "Categoria": "Tecnología", "Subcategoria": "Audio", "PrecioUnit": 290, "CostoUnit": 140},
        {"ProductoID": "P04", "Producto": "Silla Ergonómica Aero", "Categoria": "Mobiliario", "Subcategoria": "Sillas", "PrecioUnit": 520, "CostoUnit": 290},
        {"ProductoID": "P05", "Producto": "Escritorio Elevable Pro", "Categoria": "Mobiliario", "Subcategoria": "Escritorios", "PrecioUnit": 790, "CostoUnit": 460},
        {"ProductoID": "P06", "Producto": "Lámpara LED Arquitecto", "Categoria": "Mobiliario", "Subcategoria": "Iluminación", "PrecioUnit": 120, "CostoUnit": 55},
        {"ProductoID": "P07", "Producto": "Suite Analytics Cloud", "Categoria": "Software", "Subcategoria": "BI & Datos", "PrecioUnit": 950, "CostoUnit": 180},
        {"ProductoID": "P08", "Producto": "Licencia Seguridad ZeroTrust", "Categoria": "Software", "Subcategoria": "Ciberseguridad", "PrecioUnit": 620, "CostoUnit": 120},
        {"ProductoID": "P09", "Producto": "Kit Conferencia 4K", "Categoria": "Accesorios", "Subcategoria": "Video", "PrecioUnit": 340, "CostoUnit": 195},
        {"ProductoID": "P10", "Producto": "Dock Thunderbolt 4", "Categoria": "Accesorios", "Subcategoria": "Conectividad", "PrecioUnit": 230, "CostoUnit": 115},
    ]

    regiones = [
        ("LATAM", "Colombia"),
        ("LATAM", "México"),
        ("LATAM", "Chile"),
        ("Norteamérica", "Estados Unidos"),
        ("Norteamérica", "Canadá"),
        ("Europa", "España"),
        ("Europa", "Alemania"),
    ]
    canales = ["Directo", "Partners", "E-Commerce", "Enterprise"]
    meses = [
        ("2025-01", "2025", "Q1"),
        ("2025-02", "2025", "Q1"),
        ("2025-03", "2025", "Q1"),
        ("2025-04", "2025", "Q2"),
        ("2025-05", "2025", "Q2"),
        ("2025-06", "2025", "Q2"),
        ("2025-07", "2025", "Q3"),
        ("2025-08", "2025", "Q3"),
        ("2025-09", "2025", "Q3"),
        ("2025-10", "2025", "Q4"),
        ("2025-11", "2025", "Q4"),
        ("2025-12", "2025", "Q4"),
        ("2026-01", "2026", "Q1"),
        ("2026-02", "2026", "Q1"),
        ("2026-03", "2026", "Q1"),
        ("2026-04", "2026", "Q2"),
        ("2026-05", "2026", "Q2"),
        ("2026-06", "2026", "Q2"),
    ]

    ventas = []
    vid = 1001
    for mes, anio, trim in meses:
        season_boost = 1.25 if mes.endswith(("11", "12")) else (1.12 if anio == "2026" else 1.0)
        for _ in range(16):
            prod = rng.choice(productos)
            region, pais = rng.choice(regiones)
            canal = rng.choice(canales)
            unidades = max(1, int(rng.randint(2, 18) * season_boost))
            desc = rng.choice([0.0, 0.0, 0.05, 0.1])
            ingresos = round(unidades * prod["PrecioUnit"] * (1 - desc), 2)
            costo = round(unidades * prod["CostoUnit"], 2)
            utilidad = round(ingresos - costo, 2)
            ventas.append(
                {
                    "VentaID": vid,
                    "Mes": mes,
                    "Año": anio,
                    "Trimestre": f"{anio}-{trim}",
                    "Region": region,
                    "Pais": pais,
                    "Canal": canal,
                    "ProductoID": prod["ProductoID"],
                    "Unidades": unidades,
                    "Ingresos": ingresos,
                    "Costo": costo,
                    "Utilidad": utilidad,
                }
            )
            vid += 1

    return {
        "tables": {
            "Ventas": ventas,
            "Productos": productos,
        },
        "relationships": [
            {
                "FromTableName": "Ventas",
                "FromColumnName": "ProductoID",
                "ToTableName": "Productos",
                "ToColumnName": "ProductoID",
                "CrossFilteringBehavior": "Single",
                "IsActive": True,
            }
        ],
        "measures": [
            {
                "TableName": "Ventas",
                "Name": "Ventas Totales",
                "Expression": "SUM(Ventas[Ingresos])",
                "DisplayFolder": "KPIs",
            },
            {
                "TableName": "Ventas",
                "Name": "Utilidad Total",
                "Expression": "SUM(Ventas[Utilidad])",
                "DisplayFolder": "KPIs",
            },
            {
                "TableName": "Ventas",
                "Name": "Margen %",
                "Expression": "DIVIDE(SUM(Ventas[Utilidad]), SUM(Ventas[Ingresos])) * 100",
                "DisplayFolder": "KPIs",
            },
            {
                "TableName": "Ventas",
                "Name": "Ticket Promedio",
                "Expression": "AVERAGE(Ventas[Ingresos])",
                "DisplayFolder": "KPIs",
            },
        ],
        "powerQuery": [
            {
                "TableName": "Ventas",
                "Expression": 'let\n    Origen = Sql.Database("bi-prod.empresa.local", "VentasDW"),\n    dbo_Ventas = Origen{[Schema="dbo",Item="FactVentas"]}[Data],\n    TipoCambiado = Table.TransformColumnTypes(dbo_Ventas,{{"Ingresos", Currency.Type}, {"Unidades", Int64.Type}})\nin\n    TipoCambiado',
            },
            {
                "TableName": "Productos",
                "Expression": 'let\n    Origen = Sql.Database("bi-prod.empresa.local", "VentasDW"),\n    dbo_Productos = Origen{[Schema="dbo",Item="DimProductos"]}[Data]\nin\n    dbo_Productos',
            },
        ],
    }


def build_demo_pbix_bytes() -> bytes:
    """Create a realistic .pbix ZIP archive with Power BI Report/Layout + sample data."""
    page1_visuals = [
        _make_vc(
            name="header_p1",
            visual_type="textbox",
            x=20,
            y=16,
            width=760,
            height=58,
            z=1,
            show_title=False,
            background="#1E293B",
            paragraphs=[
                {
                    "horizontalTextAlignment": "left",
                    "textRuns": [
                        {
                            "value": "Dashboard Ejecutivo de Ventas Globales",
                            "textStyle": {"fontSize": "20px", "fontWeight": "bold", "color": "#FFFFFF"},
                        }
                    ],
                },
                {
                    "horizontalTextAlignment": "left",
                    "textRuns": [
                        {
                            "value": "Haz clic en los filtros o en cualquier barra para filtrar dinámicamente la página",
                            "textStyle": {"fontSize": "12px", "color": "#CBD5E1"},
                        }
                    ],
                },
            ],
        ),
        _make_vc(
            name="slicer_region",
            visual_type="slicer",
            x=796,
            y=16,
            width=225,
            height=58,
            z=2,
            title="Región",
            show_title=True,
            projections={"Values": [{"queryRef": "Ventas.Region"}]},
            proto_from=[{"Name": "v", "Entity": "Ventas"}],
            proto_select=[_col_sel("v", "Region", "Ventas.Region", "Región")],
        ),
        _make_vc(
            name="slicer_anio",
            visual_type="slicer",
            x=1035,
            y=16,
            width=225,
            height=58,
            z=3,
            title="Año",
            show_title=True,
            projections={"Values": [{"queryRef": "Ventas.Año"}]},
            proto_from=[{"Name": "v", "Entity": "Ventas"}],
            proto_select=[_col_sel("v", "Año", "Ventas.Año", "Año")],
        ),
        # 4 KPI Cards
        _make_vc(
            name="kpi_ventas",
            visual_type="card",
            x=20,
            y=90,
            width=295,
            height=115,
            z=4,
            show_title=False,
            projections={"Values": [{"queryRef": "Ventas.Ventas Totales"}]},
            proto_from=[{"Name": "v", "Entity": "Ventas"}],
            proto_select=[_meas_sel("v", "Ventas Totales", "Ventas.Ventas Totales", "Ventas Totales ($)")],
        ),
        _make_vc(
            name="kpi_utilidad",
            visual_type="card",
            x=335,
            y=90,
            width=295,
            height=115,
            z=5,
            show_title=False,
            projections={"Values": [{"queryRef": "Ventas.Utilidad Total"}]},
            proto_from=[{"Name": "v", "Entity": "Ventas"}],
            proto_select=[_meas_sel("v", "Utilidad Total", "Ventas.Utilidad Total", "Utilidad Total ($)")],
        ),
        _make_vc(
            name="kpi_margen",
            visual_type="card",
            x=650,
            y=90,
            width=295,
            height=115,
            z=6,
            show_title=False,
            projections={"Values": [{"queryRef": "Ventas.Margen %"}]},
            proto_from=[{"Name": "v", "Entity": "Ventas"}],
            proto_select=[_meas_sel("v", "Margen %", "Ventas.Margen %", "Margen (%)")],
        ),
        _make_vc(
            name="kpi_unidades",
            visual_type="card",
            x=965,
            y=90,
            width=295,
            height=115,
            z=7,
            show_title=False,
            projections={"Values": [{"queryRef": "Sum(Ventas.Unidades)"}]},
            proto_from=[{"Name": "v", "Entity": "Ventas"}],
            proto_select=[_agg_sel("v", "Unidades", 0, "Sum(Ventas.Unidades)", "Unidades Vendidas")],
        ),
        # Main Line/Area Chart: Evolución Mensual
        _make_vc(
            name="chart_mensual",
            visual_type="areaChart",
            x=20,
            y=222,
            width=790,
            height=245,
            z=8,
            title="Evolución Mensual de Ingresos y Utilidad",
            projections={
                "Category": [{"queryRef": "Ventas.Mes"}],
                "Y": [{"queryRef": "Sum(Ventas.Ingresos)"}, {"queryRef": "Sum(Ventas.Utilidad)"}],
            },
            proto_from=[{"Name": "v", "Entity": "Ventas"}],
            proto_select=[
                _col_sel("v", "Mes", "Ventas.Mes", "Mes"),
                _agg_sel("v", "Ingresos", 0, "Sum(Ventas.Ingresos)", "Ingresos"),
                _agg_sel("v", "Utilidad", 0, "Sum(Ventas.Utilidad)", "Utilidad"),
            ],
        ),
        # Donut Chart: Ventas por Canal
        _make_vc(
            name="chart_canal",
            visual_type="donutChart",
            x=826,
            y=222,
            width=434,
            height=245,
            z=9,
            title="Participación por Canal de Venta",
            projections={
                "Category": [{"queryRef": "Ventas.Canal"}],
                "Y": [{"queryRef": "Sum(Ventas.Ingresos)"}],
            },
            proto_from=[{"Name": "v", "Entity": "Ventas"}],
            proto_select=[
                _col_sel("v", "Canal", "Ventas.Canal", "Canal"),
                _agg_sel("v", "Ingresos", 0, "Sum(Ventas.Ingresos)", "Ingresos"),
            ],
        ),
        # Bar Chart: Ventas por Categoría
        _make_vc(
            name="chart_categoria",
            visual_type="clusteredBarChart",
            x=20,
            y=482,
            width=610,
            height=222,
            z=10,
            title="Ingresos por Categoría de Producto",
            projections={
                "Category": [{"queryRef": "Productos.Categoria"}],
                "Y": [{"queryRef": "Sum(Ventas.Ingresos)"}],
            },
            proto_from=[
                {"Name": "p", "Entity": "Productos"},
                {"Name": "v", "Entity": "Ventas"},
            ],
            proto_select=[
                _col_sel("p", "Categoria", "Productos.Categoria", "Categoría"),
                _agg_sel("v", "Ingresos", 0, "Sum(Ventas.Ingresos)", "Ingresos"),
            ],
        ),
        # Column Chart: Ventas por País
        _make_vc(
            name="chart_pais",
            visual_type="clusteredColumnChart",
            x=646,
            y=482,
            width=614,
            height=222,
            z=11,
            title="Ingresos por País",
            projections={
                "Category": [{"queryRef": "Ventas.Pais"}],
                "Y": [{"queryRef": "Sum(Ventas.Ingresos)"}],
            },
            proto_from=[{"Name": "v", "Entity": "Ventas"}],
            proto_select=[
                _col_sel("v", "Pais", "Ventas.Pais", "País"),
                _agg_sel("v", "Ingresos", 0, "Sum(Ventas.Ingresos)", "Ingresos"),
            ],
        ),
    ]

    page2_visuals = [
        _make_vc(
            name="header_p2",
            visual_type="textbox",
            x=20,
            y=16,
            width=760,
            height=58,
            z=1,
            show_title=False,
            background="#0F172A",
            paragraphs=[
                {
                    "horizontalTextAlignment": "left",
                    "textRuns": [
                        {
                            "value": "Análisis de Catálogo y Rentabilidad por Producto",
                            "textStyle": {"fontSize": "20px", "fontWeight": "bold", "color": "#FFFFFF"},
                        }
                    ],
                },
                {
                    "horizontalTextAlignment": "left",
                    "textRuns": [
                        {
                            "value": "Desglose por categoría, canal y desempeño individual de SKU",
                            "textStyle": {"fontSize": "12px", "color": "#94A3B8"},
                        }
                    ],
                },
            ],
        ),
        _make_vc(
            name="slicer_cat_p2",
            visual_type="slicer",
            x=796,
            y=16,
            width=225,
            height=58,
            z=2,
            title="Categoría",
            projections={"Values": [{"queryRef": "Productos.Categoria"}]},
            proto_from=[{"Name": "p", "Entity": "Productos"}],
            proto_select=[_col_sel("p", "Categoria", "Productos.Categoria", "Categoría")],
        ),
        _make_vc(
            name="slicer_canal_p2",
            visual_type="slicer",
            x=1035,
            y=16,
            width=225,
            height=58,
            z=3,
            title="Canal",
            projections={"Values": [{"queryRef": "Ventas.Canal"}]},
            proto_from=[{"Name": "v", "Entity": "Ventas"}],
            proto_select=[_col_sel("v", "Canal", "Ventas.Canal", "Canal")],
        ),
        _make_vc(
            name="chart_trim_region",
            visual_type="stackedColumnChart",
            x=20,
            y=90,
            width=610,
            height=290,
            z=4,
            title="Ingresos por Trimestre y Región",
            projections={
                "Category": [{"queryRef": "Ventas.Trimestre"}],
                "Series": [{"queryRef": "Ventas.Region"}],
                "Y": [{"queryRef": "Sum(Ventas.Ingresos)"}],
            },
            proto_from=[{"Name": "v", "Entity": "Ventas"}],
            proto_select=[
                _col_sel("v", "Trimestre", "Ventas.Trimestre", "Trimestre"),
                _col_sel("v", "Region", "Ventas.Region", "Región"),
                _agg_sel("v", "Ingresos", 0, "Sum(Ventas.Ingresos)", "Ingresos"),
            ],
        ),
        _make_vc(
            name="chart_subcat",
            visual_type="clusteredBarChart",
            x=646,
            y=90,
            width=614,
            height=290,
            z=5,
            title="Utilidad por Subcategoría",
            projections={
                "Category": [{"queryRef": "Productos.Subcategoria"}],
                "Y": [{"queryRef": "Sum(Ventas.Utilidad)"}],
            },
            proto_from=[
                {"Name": "p", "Entity": "Productos"},
                {"Name": "v", "Entity": "Ventas"},
            ],
            proto_select=[
                _col_sel("p", "Subcategoria", "Productos.Subcategoria", "Subcategoría"),
                _agg_sel("v", "Utilidad", 0, "Sum(Ventas.Utilidad)", "Utilidad"),
            ],
        ),
        _make_vc(
            name="table_productos",
            visual_type="tableEx",
            x=20,
            y=396,
            width=1240,
            height=308,
            z=6,
            title="Ranking Detallado de Productos",
            projections={
                "Values": [
                    {"queryRef": "Productos.Producto"},
                    {"queryRef": "Productos.Categoria"},
                    {"queryRef": "Sum(Ventas.Unidades)"},
                    {"queryRef": "Sum(Ventas.Ingresos)"},
                    {"queryRef": "Sum(Ventas.Utilidad)"},
                ]
            },
            proto_from=[
                {"Name": "p", "Entity": "Productos"},
                {"Name": "v", "Entity": "Ventas"},
            ],
            proto_select=[
                _col_sel("p", "Producto", "Productos.Producto", "Producto"),
                _col_sel("p", "Categoria", "Productos.Categoria", "Categoría"),
                _agg_sel("v", "Unidades", 0, "Sum(Ventas.Unidades)", "Unidades"),
                _agg_sel("v", "Ingresos", 0, "Sum(Ventas.Ingresos)", "Ingresos ($)"),
                _agg_sel("v", "Utilidad", 0, "Sum(Ventas.Utilidad)", "Utilidad ($)"),
            ],
        ),
    ]

    layout = {
        "id": 0,
        "sections": [
            {
                "id": 0,
                "name": "ReportSectionResumen",
                "displayName": "Resumen Ejecutivo",
                "ordinal": 0,
                "width": 1280,
                "height": 720,
                "config": json.dumps(
                    {
                        "objects": {
                            "background": [
                                {"properties": {"color": {"solid": {"color": {"expr": {"Literal": {"Value": "'#F1F5F9'"}}}}}}}
                            ]
                        }
                    }
                ),
                "visualContainers": page1_visuals,
            },
            {
                "id": 1,
                "name": "ReportSectionProductos",
                "displayName": "Productos y Rentabilidad",
                "ordinal": 1,
                "width": 1280,
                "height": 720,
                "config": json.dumps(
                    {
                        "objects": {
                            "background": [
                                {"properties": {"color": {"solid": {"color": {"expr": {"Literal": {"Value": "'#F1F5F9'"}}}}}}}
                            ]
                        }
                    }
                ),
                "visualContainers": page2_visuals,
            },
        ],
    }

    theme = {
        "name": "Executive Modern",
        "dataColors": [
            "#2563EB",
            "#10B981",
            "#F59E0B",
            "#8B5CF6",
            "#EC4899",
            "#06B6D4",
            "#EF4444",
            "#6366F1",
        ],
        "background": "#FFFFFF",
        "foreground": "#0F172A",
        "tableAccent": "#2563EB",
    }

    sample_data = _generate_sample_dataset()

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("Version", "1.28".encode("utf-16-le"))
        zf.writestr("Report/Layout", json.dumps(layout).encode("utf-16-le"))
        zf.writestr(
            "Report/StaticResources/SharedResources/BaseThemes/ExecutiveModern.json",
            json.dumps(theme).encode("utf-8"),
        )
        zf.writestr("SampleData.json", json.dumps(sample_data).encode("utf-8"))

    return buf.getvalue()


def ensure_sample_file(workspace_root: str) -> str:
    samples_dir = os.path.join(workspace_root, "samples")
    os.makedirs(samples_dir, exist_ok=True)
    out_path = os.path.join(samples_dir, "Ventas_Globales_Demo.pbix")
    if not os.path.exists(out_path):
        with open(out_path, "wb") as f:
            f.write(build_demo_pbix_bytes())
    return out_path
