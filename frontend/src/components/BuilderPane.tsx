import React, { useMemo, useState } from 'react';
import {
  AreaChart,
  BarChart2,
  BarChart3,
  Columns3,
  Compass,
  Filter,
  GripVertical,
  Hash,
  Layers,
  LayoutGrid,
  LineChart,
  PieChart,
  Plus,
  Search,
  Sigma,
  Table2,
  Trash2,
  Triangle,
  Type,
  X,
} from 'lucide-react';
import type { DataLabelMode, FieldBinding, PbixReport, VisualConfig } from '../types';

export interface DraggableField {
  table: string;
  column: string | null;
  measure: string | null;
  dtype?: string;
  displayName: string;
}

interface BuilderPaneProps {
  report: PbixReport;
  selectedVisual: VisualConfig | null;
  onUpdateVisual: (visualId: string, updater: (v: VisualConfig) => VisualConfig) => void;
  onAddVisual: (visualType: string) => void;
  onDeleteVisual: (visualId: string) => void;
}

const VISUAL_TYPES = [
  { id: 'clusteredColumnChart', label: 'Columnas', icon: BarChart3 },
  { id: 'clusteredBarChart', label: 'Barras', icon: BarChart2 },
  { id: 'stackedColumnChart', label: 'Apilado', icon: Columns3 },
  { id: 'areaChart', label: 'Área', icon: AreaChart },
  { id: 'lineChart', label: 'Línea', icon: LineChart },
  { id: 'donutChart', label: 'Dona', icon: PieChart },
  { id: 'pieChart', label: 'Torta', icon: PieChart },
  { id: 'funnel', label: 'Embudo', icon: Triangle },
  { id: 'treemap', label: 'Árbol', icon: LayoutGrid },
  { id: 'radarChart', label: 'Radar', icon: Compass },
  { id: 'card', label: 'KPI', icon: Hash },
  { id: 'slicer', label: 'Filtro', icon: Filter },
  { id: 'tableEx', label: 'Tabla', icon: Table2 },
];

const LABEL_MODES: { value: DataLabelMode; label: string }[] = [
  { value: 'none', label: 'No' },
  { value: 'value', label: 'Número' },
  { value: 'percent', label: '%' },
  { value: 'both', label: 'Ambos' },
];

const AGG_OPTIONS = [
  { value: 'count', label: 'Conteo' },
  { value: 'distinct_count', label: 'Conteo único' },
  { value: 'sum', label: 'Suma' },
  { value: 'avg', label: 'Promedio' },
  { value: 'max', label: 'Máximo' },
  { value: 'min', label: 'Mínimo' },
];

function isNumericDtype(dtype?: string): boolean {
  if (!dtype) return false;
  const low = dtype.toLowerCase();
  return low.includes('int') || low.includes('float') || low.includes('double') || low.includes('decimal');
}

function toBinding(field: DraggableField, forValueSlot: boolean): FieldBinding {
  if (field.measure) {
    return {
      queryRef: `${field.table}.${field.measure}`,
      table: field.table,
      column: null,
      measure: field.measure,
      aggregation: null,
      displayName: field.displayName,
    };
  }
  const agg = forValueSlot ? (isNumericDtype(field.dtype) ? 'sum' : 'count') : null;
  return {
    queryRef: agg ? `${agg}(${field.table}.${field.column})` : `${field.table}.${field.column}`,
    table: field.table,
    column: field.column,
    measure: null,
    aggregation: agg,
    displayName: field.displayName,
  };
}

export const BuilderPane: React.FC<BuilderPaneProps> = ({
  report,
  selectedVisual,
  onUpdateVisual,
  onAddVisual,
  onDeleteVisual,
}) => {
  const [search, setSearch] = useState('');
  const [dragOverZone, setDragOverZone] = useState<string | null>(null);

  const allFields = useMemo(() => {
    const groups: { table: string; columns: DraggableField[]; measures: DraggableField[] }[] = [];
    const q = search.trim().toLowerCase();

    for (const t of report.model.tableSummaries) {
      const cols: DraggableField[] = t.columns
        .filter((c) => !q || c.name.toLowerCase().includes(q) || t.name.toLowerCase().includes(q))
        .map((c) => ({
          table: t.name,
          column: c.name,
          measure: null,
          dtype: c.dtype,
          displayName: c.name,
        }));

      const meas: DraggableField[] = report.model.measures
        .filter((m) => String(m.TableName || '') === t.name)
        .filter((m) => !q || String(m.Name || '').toLowerCase().includes(q))
        .map((m) => ({
          table: t.name,
          column: null,
          measure: String(m.Name || ''),
          displayName: String(m.Name || ''),
        }));

      if (cols.length > 0 || meas.length > 0) {
        groups.push({ table: t.name, columns: cols, measures: meas });
      }
    }
    return groups;
  }, [report.model, search]);

  const assignFieldToRole = (role: string, field: DraggableField, multi = false) => {
    if (!selectedVisual) return;
    const isValRole = role === 'Y' || (role === 'Values' && selectedVisual.visualType === 'card');
    const binding = toBinding(field, isValRole);

    onUpdateVisual(selectedVisual.id, (v) => {
      const nextBindings = { ...v.bindings };
      if (multi) {
        const cur = nextBindings[role] || [];
        if (!cur.some((b) => b.queryRef === binding.queryRef)) {
          nextBindings[role] = [...cur, binding];
        }
      } else {
        nextBindings[role] = [binding];
      }

      // Auto-update title if generic
      let nextTitle = v.title;
      if (!nextTitle || nextTitle === 'Nuevo visual' || nextTitle.startsWith('Gráfico')) {
        const cat = nextBindings.Category?.[0]?.displayName;
        const val = nextBindings.Y?.[0]?.displayName || nextBindings.Values?.[0]?.displayName;
        if (cat && val) nextTitle = `${val} por ${cat}`;
        else if (cat || val) nextTitle = cat || val || nextTitle;
      }

      return { ...v, bindings: nextBindings, title: nextTitle };
    });
  };

  const removeFieldFromRole = (role: string, index: number) => {
    if (!selectedVisual) return;
    onUpdateVisual(selectedVisual.id, (v) => {
      const cur = v.bindings[role] || [];
      const next = cur.filter((_, i) => i !== index);
      const nextBindings = { ...v.bindings };
      if (next.length > 0) nextBindings[role] = next;
      else delete nextBindings[role];
      return { ...v, bindings: nextBindings };
    });
  };

  const updateAggregation = (role: string, index: number, agg: string) => {
    if (!selectedVisual) return;
    onUpdateVisual(selectedVisual.id, (v) => {
      const cur = [...(v.bindings[role] || [])];
      if (!cur[index]) return v;
      const item = cur[index];
      cur[index] = {
        ...item,
        aggregation: agg,
        queryRef: `${agg}(${item.table}.${item.column})`,
      };
      return { ...v, bindings: { ...v.bindings, [role]: cur } };
    });
  };

  const handleDropOnZone = (e: React.DragEvent, role: string, multi = false) => {
    e.preventDefault();
    setDragOverZone(null);
    const raw = e.dataTransfer.getData('application/x-bi-field');
    if (!raw) return;
    try {
      const field = JSON.parse(raw) as DraggableField;
      assignFieldToRole(role, field, multi);
    } catch {
      // ignore invalid drag data
    }
  };

  const handleQuickClickField = (field: DraggableField) => {
    if (!selectedVisual) return;
    const vt = selectedVisual.visualType;
    if (vt === 'slicer') {
      assignFieldToRole('Values', field, false);
    } else if (vt === 'card') {
      assignFieldToRole('Values', field, false);
    } else if (vt === 'tableEx') {
      assignFieldToRole('Values', field, true);
    } else {
      // Chart: if it's a measure or numeric and Category is already set, put in Y; else Category first
      const hasCat = (selectedVisual.bindings.Category?.length || 0) > 0;
      if (field.measure || (hasCat && isNumericDtype(field.dtype))) {
        assignFieldToRole('Y', field, false);
      } else if (!hasCat) {
        assignFieldToRole('Category', field, false);
      } else {
        assignFieldToRole('Y', field, false);
      }
    }
  };

  const renderDropZone = (
    zoneKey: string,
    label: string,
    role: string,
    opts?: { multi?: boolean; showAgg?: boolean; placeholder?: string }
  ) => {
    if (!selectedVisual) return null;
    const items = selectedVisual.bindings[role] || [];
    const isOver = dragOverZone === zoneKey;

    return (
      <div className="space-y-1">
        <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">{label}</span>
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOverZone(zoneKey);
          }}
          onDragLeave={() => setDragOverZone(null)}
          onDrop={(e) => handleDropOnZone(e, role, opts?.multi)}
          className={`min-h-[38px] rounded-lg border-2 border-dashed p-1.5 transition-colors ${
            isOver ? 'border-amber-500 bg-amber-50/70' : 'border-slate-200 bg-slate-50/70'
          }`}
        >
          {items.length === 0 ? (
            <div className="text-[11px] text-slate-400 px-1.5 py-1 text-center">
              {opts?.placeholder || 'Arrastra una columna aquí'}
            </div>
          ) : (
            <div className="space-y-1">
              {items.map((item, idx) => (
                <div
                  key={`${item.queryRef}-${idx}`}
                  className="bg-white border border-slate-200 rounded-md px-2 py-1 flex items-center justify-between gap-1 text-xs shadow-2xs"
                >
                  <span className="truncate font-medium text-slate-700" title={item.displayName}>
                    {item.displayName}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    {opts?.showAgg && !item.measure && (
                      <select
                        value={item.aggregation || 'count'}
                        onChange={(e) => updateAggregation(role, idx, e.target.value)}
                        className="text-[10px] bg-slate-100 border border-slate-200 rounded px-1 py-0.5 text-slate-700 outline-none"
                      >
                        {AGG_OPTIONS.map((a) => (
                          <option key={a.value} value={a.value}>
                            {a.label}
                          </option>
                        ))}
                      </select>
                    )}
                    <button
                      type="button"
                      onClick={() => removeFieldFromRole(role, idx)}
                      className="text-slate-400 hover:text-rose-500 p-0.5"
                      title="Quitar campo"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <aside className="w-80 bg-white border-l border-slate-200 flex flex-col shrink-0 overflow-hidden z-20">
      {/* Header + Quick Add Visual */}
      <div className="px-3.5 py-2.5 border-b border-slate-200 bg-slate-50">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-amber-500" />
            Constructor de Visuales
          </span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onAddVisual('clusteredColumnChart')}
            className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-medium transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-amber-400" />
            Nuevo gráfico
          </button>
          <button
            type="button"
            onClick={() => onAddVisual('card')}
            className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-medium transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-blue-600" />
            KPI / Filtro
          </button>
        </div>
      </div>

      {/* Selected Visual Configuration */}
      <div className="p-3 border-b border-slate-200 space-y-3 overflow-y-auto max-h-[52%]">
        {!selectedVisual ? (
          <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-3 text-xs text-slate-500 text-center leading-relaxed">
            Haz clic en cualquier visual del lienzo para editar sus columnas, cambiar el tipo de gráfico o moverlo.
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-600">
                Visual seleccionado
              </span>
              <button
                type="button"
                onClick={() => onDeleteVisual(selectedVisual.id)}
                className="flex items-center gap-1 text-[11px] text-rose-600 hover:text-rose-700 hover:bg-rose-50 px-1.5 py-0.5 rounded transition-colors cursor-pointer"
                title="Eliminar visual"
              >
                <Trash2 className="w-3 h-3" /> Eliminar
              </button>
            </div>

            {/* Visual Type Grid */}
            <div className="grid grid-cols-5 gap-1">
              {VISUAL_TYPES.map((vt) => {
                const Icon = vt.icon;
                const active = selectedVisual.visualType === vt.id;
                return (
                  <button
                    key={vt.id}
                    type="button"
                    onClick={() =>
                      onUpdateVisual(selectedVisual.id, (v) => ({
                        ...v,
                        visualType: vt.id,
                        showTitle: vt.id !== 'card',
                      }))
                    }
                    title={vt.label}
                    className={`flex flex-col items-center justify-center py-1.5 px-1 rounded-md border text-[9px] font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-amber-50 border-amber-500 text-amber-800'
                        : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-800'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 mb-0.5" />
                    <span className="truncate w-full text-center">{vt.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Editable Title */}
            <div>
              <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide block mb-1">
                Título
              </label>
              <input
                type="text"
                value={selectedVisual.title || ''}
                onChange={(e) =>
                  onUpdateVisual(selectedVisual.id, (v) => ({
                    ...v,
                    title: e.target.value,
                  }))
                }
                placeholder="Título del visual..."
                className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 focus:border-amber-500 focus:ring-1 focus:ring-amber-500 outline-none"
              />
            </div>

            {/* Drop Zones based on visual type */}
            {selectedVisual.visualType === 'slicer' &&
              renderDropZone('slicer-val', 'Campo del filtro', 'Values', {
                placeholder: 'Arrastra la columna a filtrar',
              })}

            {selectedVisual.visualType === 'card' &&
              renderDropZone('card-val', 'Métrica KPI', 'Values', {
                showAgg: true,
                placeholder: 'Arrastra columna o medida',
              })}

            {selectedVisual.visualType === 'tableEx' &&
              renderDropZone('table-cols', 'Columnas de la tabla', 'Values', {
                multi: true,
                placeholder: 'Arrastra varias columnas aquí',
              })}

            {!['slicer', 'card', 'tableEx', 'textbox', 'image', 'shape'].includes(
              selectedVisual.visualType
            ) && (
              <div className="space-y-2.5">
                {/* Data Labels Selector (None / Number / % / Both) */}
                <div>
                  <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide block mb-1">
                    Etiquetas de datos
                  </span>
                  <div className="grid grid-cols-4 gap-1 bg-slate-100 p-0.5 rounded-lg">
                    {LABEL_MODES.map((lm) => {
                      const current =
                        selectedVisual.dataLabelMode ||
                        (['pieChart', 'donutChart'].includes(selectedVisual.visualType)
                          ? 'percent'
                          : ['funnel', 'treemap'].includes(selectedVisual.visualType)
                            ? 'both'
                            : 'value');
                      const active = current === lm.value;
                      return (
                        <button
                          key={lm.value}
                          type="button"
                          onClick={() =>
                            onUpdateVisual(selectedVisual.id, (v) => ({
                              ...v,
                              dataLabelMode: lm.value,
                            }))
                          }
                          className={`py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                            active
                              ? 'bg-white text-slate-900 shadow-2xs font-semibold'
                              : 'text-slate-500 hover:text-slate-800'
                          }`}
                        >
                          {lm.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {renderDropZone('chart-cat', 'Eje / Categoría', 'Category', {
                  placeholder: 'Arrastra dimensión (ej. SEDE, PLANES)',
                })}
                {renderDropZone('chart-val', 'Valores / Métrica', 'Y', {
                  multi: true,
                  showAgg: true,
                  placeholder: 'Arrastra métrica o deja vacío para Conteo',
                })}
                {!['pieChart', 'donutChart', 'funnel', 'treemap'].includes(selectedVisual.visualType) &&
                  renderDropZone('chart-series', 'Leyenda / Serie (opcional)', 'Series', {
                    placeholder: 'Arrastra segunda dimensión (opcional)',
                  })}
              </div>
            )}
          </>
        )}
      </div>

      {/* Data Fields List (Draggable!) */}
      <div className="flex-1 flex flex-col min-h-0 bg-slate-50/40">
        <div className="px-3 pt-2.5 pb-2 border-b border-slate-100">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Datos (Arrastra o haz clic)
            </span>
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar columna..."
              className="w-full text-xs pl-8 pr-2.5 py-1.5 rounded-lg bg-white border border-slate-200 focus:border-amber-500 outline-none"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2.5 space-y-3">
          {allFields.length === 0 ? (
            <div className="text-xs text-slate-400 text-center py-6">Sin columnas disponibles</div>
          ) : (
            allFields.map((grp) => (
              <div key={grp.table} className="space-y-1">
                <div className="text-[11px] font-semibold text-slate-700 px-1 flex items-center gap-1">
                  <Table2 className="w-3 h-3 text-amber-500" />
                  <span className="truncate">{grp.table}</span>
                </div>

                {grp.measures.map((m) => (
                  <div
                    key={`m-${m.table}-${m.measure}`}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('application/x-bi-field', JSON.stringify(m));
                      e.dataTransfer.effectAllowed = 'copy';
                    }}
                    onClick={() => handleQuickClickField(m)}
                    className="flex items-center gap-1.5 px-2 py-1.5 rounded-md bg-amber-50/70 hover:bg-amber-100/80 border border-amber-200/80 text-xs text-slate-800 cursor-grab active:cursor-grabbing transition-colors"
                    title="Arrastra a una zona o haz clic para asignar"
                  >
                    <GripVertical className="w-3 h-3 text-amber-500 shrink-0" />
                    <Sigma className="w-3 h-3 text-amber-600 shrink-0" />
                    <span className="truncate font-medium">{m.displayName}</span>
                  </div>
                ))}

                {grp.columns.map((c) => {
                  const isNum = isNumericDtype(c.dtype);
                  return (
                    <div
                      key={`c-${c.table}-${c.column}`}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('application/x-bi-field', JSON.stringify(c));
                        e.dataTransfer.effectAllowed = 'copy';
                      }}
                      onClick={() => handleQuickClickField(c)}
                      className="flex items-center gap-1.5 px-2 py-1.5 rounded-md bg-white hover:bg-blue-50/70 border border-slate-200 hover:border-blue-300 text-xs text-slate-700 cursor-grab active:cursor-grabbing transition-colors"
                      title="Arrastra a una zona o haz clic para asignar"
                    >
                      <GripVertical className="w-3 h-3 text-slate-300 shrink-0" />
                      {isNum ? (
                        <Hash className="w-3 h-3 text-emerald-600 shrink-0" />
                      ) : (
                        <Type className="w-3 h-3 text-blue-500 shrink-0" />
                      )}
                      <span className="truncate">{c.displayName}</span>
                    </div>
                  );
                })}
              </div>
            ))
          )}
        </div>
      </div>
    </aside>
  );
};
