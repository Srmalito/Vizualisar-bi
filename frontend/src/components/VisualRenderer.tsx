import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChevronDown, Filter, Layers, X } from 'lucide-react';
import type { ActiveFilter, ReportTheme, VisualConfig, VisualDataResult } from '../types';
import { formatAxisTick, formatMetricValue } from '../utils/format';

interface VisualRendererProps {
  visual: VisualConfig;
  data: VisualDataResult | undefined;
  theme: ReportTheme;
  images: Record<string, string>;
  activeFilters: ActiveFilter[];
  onToggleFilter: (table: string, column: string, value: string, sourceVisualId: string, multi?: boolean) => void;
  onClearVisualFilter: (sourceVisualId: string) => void;
}

export const VisualRenderer: React.FC<VisualRendererProps> = ({
  visual,
  data,
  theme,
  images,
  activeFilters,
  onToggleFilter,
  onClearVisualFilter,
}) => {
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const colors = theme.dataColors?.length
    ? theme.dataColors
    : ['#2563EB', '#10B981', '#F59E0B', '#8B5CF6', '#EC4899', '#06B6D4'];

  const visualFilter = useMemo(
    () => activeFilters.find((f) => f.sourceVisualId === visual.id),
    [activeFilters, visual.id]
  );

  const selectedValues = useMemo(() => new Set(visualFilter?.values || []), [visualFilter]);

  const containerStyle: React.CSSProperties = {
    position: 'absolute',
    left: `${visual.x}px`,
    top: `${visual.y}px`,
    width: `${visual.width}px`,
    height: `${visual.height}px`,
    zIndex: visual.z + (dropdownOpen ? 1000 : 0),
    backgroundColor: visual.showBackground ? visual.background || '#FFFFFF' : 'transparent',
    borderColor: visual.showBorder ? visual.borderColor || '#CBD5E1' : '#E2E8F0',
  };

  // TEXTBOX
  if (visual.visualType === 'textbox') {
    return (
      <div
        style={containerStyle}
        className="rounded-lg px-4 py-2 flex flex-col justify-center overflow-hidden shadow-xs"
      >
        {visual.paragraphs.length > 0 ? (
          visual.paragraphs.map((p, pi) => (
            <p
              key={pi}
              style={{
                textAlign: (p.horizontalTextAlignment as React.CSSProperties['textAlign']) || 'left',
              }}
              className="leading-snug m-0"
            >
              {p.runs.map((r, ri) => (
                <span
                  key={ri}
                  style={{
                    fontSize: r.fontSize || '14px',
                    fontWeight: r.fontWeight || 'normal',
                    fontStyle: r.fontStyle || 'normal',
                    color: r.color || '#0F172A',
                    fontFamily: r.fontFamily,
                  }}
                >
                  {r.text}
                </span>
              ))}
            </p>
          ))
        ) : (
          <span className="text-sm text-slate-500">{visual.title || 'Cuadro de texto'}</span>
        )}
      </div>
    );
  }

  // IMAGE
  if (visual.visualType === 'image') {
    const src = visual.imageName ? images[visual.imageName] : undefined;
    return (
      <div style={containerStyle} className="rounded-lg overflow-hidden flex items-center justify-center">
        {src ? (
          <img src={src} alt={visual.imageName || 'Imagen'} className="w-full h-full object-contain" />
        ) : (
          <div className="text-xs text-slate-400">Imagen ({visual.imageName || 'sin recurso'})</div>
        )}
      </div>
    );
  }

  // SHAPE / BUTTON
  if (['shape', 'basicShape', 'actionButton'].includes(visual.visualType)) {
    return (
      <div
        style={containerStyle}
        className="rounded-lg border border-slate-200/70 flex items-center justify-center px-3 text-xs font-medium text-slate-600"
      >
        {visual.title || ''}
      </div>
    );
  }

  // SLICER
  if (visual.visualType === 'slicer') {
    const isCompact = visual.height < 95;
    const options = data?.options || [];
    const table = data?.table || '';
    const column = data?.column || '';
    const displayLabel = visual.title || data?.displayName || 'Filtro';

    if (isCompact) {
      return (
        <div
          style={containerStyle}
          className="rounded-lg border border-slate-200 shadow-xs px-3 py-1.5 flex flex-col justify-center bg-white relative"
        >
          <div className="flex items-center justify-between gap-1 mb-0.5">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 truncate">
              {displayLabel}
            </span>
            {selectedValues.size > 0 && (
              <button
                onClick={() => onClearVisualFilter(visual.id)}
                className="text-slate-400 hover:text-rose-500 transition-colors"
                title="Limpiar filtro"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setDropdownOpen((o) => !o)}
            className="w-full flex items-center justify-between text-xs font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded px-2 py-1 transition-colors"
          >
            <span className="truncate">
              {selectedValues.size === 0
                ? 'Todos'
                : selectedValues.size === 1
                  ? Array.from(selectedValues)[0]
                  : `${selectedValues.size} seleccionados`}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0 ml-1" />
          </button>

          {dropdownOpen && (
            <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-lg shadow-xl max-h-56 overflow-y-auto z-50 p-1.5">
              {options.length === 0 ? (
                <div className="text-xs text-slate-400 px-2 py-1.5">Sin valores</div>
              ) : (
                options.map((opt) => {
                  const checked = selectedValues.has(opt);
                  return (
                    <label
                      key={opt}
                      className={`flex items-center gap-2 px-2 py-1.5 rounded text-xs cursor-pointer transition-colors ${
                        checked ? 'bg-blue-50 text-blue-700 font-medium' : 'hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => onToggleFilter(table, column, opt, visual.id, true)}
                        className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                      <span className="truncate">{opt}</span>
                    </label>
                  );
                })
              )}
            </div>
          )}
        </div>
      );
    }

    return (
      <div
        style={containerStyle}
        className="rounded-lg border border-slate-200 shadow-xs p-3 flex flex-col bg-white overflow-hidden"
      >
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-semibold text-slate-700 truncate">{displayLabel}</span>
          {selectedValues.size > 0 && (
            <button
              onClick={() => onClearVisualFilter(visual.id)}
              className="text-[11px] text-blue-600 hover:underline flex items-center gap-0.5"
            >
              <X className="w-3 h-3" /> Limpiar
            </button>
          )}
        </div>
        <div className="flex-1 overflow-y-auto space-y-1 pr-1">
          {options.map((opt) => {
            const checked = selectedValues.has(opt);
            return (
              <label
                key={opt}
                className={`flex items-center gap-2 px-2 py-1 rounded text-xs cursor-pointer transition-colors ${
                  checked ? 'bg-blue-50 text-blue-700 font-medium' : 'hover:bg-slate-50 text-slate-700'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => onToggleFilter(table, column, opt, visual.id, true)}
                  className="rounded border-slate-300 text-blue-600"
                />
                <span className="truncate">{opt}</span>
              </label>
            );
          })}
        </div>
      </div>
    );
  }

  // KPI / CARD / MULTI-ROW CARD / GAUGE
  if (['card', 'kpi', 'multiRowCard', 'gauge'].includes(visual.visualType)) {
    const items = data?.items || [];
    const primary = items[0];
    return (
      <div
        style={containerStyle}
        className="rounded-xl border border-slate-200/90 shadow-xs px-4 py-3 flex flex-col justify-center bg-white relative overflow-hidden"
      >
        <div
          className="absolute left-0 top-0 bottom-0 w-1"
          style={{ backgroundColor: colors[visual.z % colors.length] }}
        />
        {items.length <= 1 ? (
          <div className="pl-2">
            <div className="text-xs font-medium text-slate-500 uppercase tracking-wide truncate">
              {visual.title || primary?.label || 'Indicador'}
            </div>
            <div className="text-3xl font-bold text-slate-900 mt-1 tracking-tight truncate">
              {formatMetricValue(primary?.value, primary?.label || visual.title || '')}
            </div>
          </div>
        ) : (
          <div className="pl-2 grid grid-cols-2 gap-2 overflow-y-auto">
            {items.map((it, i) => (
              <div key={i}>
                <div className="text-[11px] text-slate-500 truncate">{it.label}</div>
                <div className="text-lg font-bold text-slate-900 truncate">
                  {formatMetricValue(it.value, it.label)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // TABLE / MATRIX
  if (['tableEx', 'pivotTable', 'table'].includes(visual.visualType)) {
    const cols = data?.columns || [];
    const rows = data?.rows || [];
    return (
      <div
        style={containerStyle}
        className="rounded-xl border border-slate-200/90 shadow-xs bg-white flex flex-col overflow-hidden"
      >
        {visual.showTitle && (
          <div className="px-3.5 pt-2.5 pb-1.5 flex items-center justify-between border-b border-slate-100">
            <span className="text-xs font-semibold text-slate-800 truncate">{visual.title || 'Tabla'}</span>
            {typeof data?.totalRows === 'number' && (
              <span className="text-[11px] text-slate-400">{data.totalRows} filas</span>
            )}
          </div>
        )}
        <div className="flex-1 overflow-auto">
          {cols.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-slate-400">
              Sin columnas disponibles
            </div>
          ) : (
            <table className="w-full text-xs border-collapse">
              <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 z-10">
                <tr>
                  {cols.map((c) => (
                    <th
                      key={c.key}
                      className={`px-3 py-2 font-semibold text-slate-600 whitespace-nowrap ${
                        c.isNumeric ? 'text-right' : 'text-left'
                      }`}
                    >
                      {c.key}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row, ri) => (
                  <tr
                    key={ri}
                    className="hover:bg-blue-50/50 transition-colors cursor-pointer"
                    onClick={() => {
                      const firstDim = cols.find((c) => !c.isNumeric && c.table && c.column);
                      if (firstDim && firstDim.table && firstDim.column) {
                        const val = row[firstDim.key];
                        if (val !== null && val !== undefined) {
                          onToggleFilter(firstDim.table, firstDim.column, String(val), visual.id, false);
                        }
                      }
                    }}
                  >
                    {cols.map((c) => (
                      <td
                        key={c.key}
                        className={`px-3 py-1.5 whitespace-nowrap ${
                          c.isNumeric ? 'text-right font-mono text-slate-800' : 'text-left text-slate-700'
                        }`}
                      >
                        {c.isNumeric
                          ? formatMetricValue(row[c.key] as number, c.key)
                          : String(row[c.key] ?? '—')}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    );
  }

  // CHARTS
  const chartData = (data?.data || []) as Record<string, unknown>[];
  const series = data?.series || [];
  const catTable = data?.categoryTable;
  const catCol = data?.categoryColumn;

  const handleCategoryClick = (entryName: string) => {
    if (catTable && catCol && entryName) {
      onToggleFilter(catTable, catCol, entryName, visual.id, false);
    }
  };

  const renderChartBody = () => {
    if (!data || data.kind === 'no_data' || data.kind === 'empty' || chartData.length === 0) {
      const boundNames = Object.values(visual.bindings || {})
        .flat()
        .map((b) => b.displayName);
      return (
        <div className="h-full flex flex-col items-center justify-center text-center px-4 text-slate-400">
          <Layers className="w-6 h-6 mb-1.5 opacity-60" />
          <span className="text-xs font-medium text-slate-500">{visual.visualType}</span>
          {boundNames.length > 0 && (
            <span className="text-[11px] text-slate-400 mt-1 line-clamp-2">
              Campos: {boundNames.join(', ')}
            </span>
          )}
        </div>
      );
    }

    const vt = visual.visualType;
    const isHorizontalBar =
      vt === 'clusteredBarChart' ||
      vt === 'barChart' ||
      vt === 'stackedBarChart' ||
      vt === 'hundredPercentStackedBarChart';
    const isStacked = vt.toLowerCase().includes('stacked');

    // PIE / DONUT
    if (vt === 'pieChart' || vt === 'donutChart') {
      const valKey = series[0] || 'value';
      return (
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={chartData}
              dataKey={valKey}
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius={vt === 'donutChart' ? '48%' : 0}
              outerRadius="78%"
              paddingAngle={2}
              onClick={(entry) => handleCategoryClick(String(entry.name))}
              className="cursor-pointer outline-none"
            >
              {chartData.map((entry, idx) => {
                const name = String(entry.name);
                const dimmed = selectedValues.size > 0 && !selectedValues.has(name);
                return (
                  <Cell
                    key={`cell-${idx}`}
                    fill={colors[idx % colors.length]}
                    fillOpacity={dimmed ? 0.3 : 1}
                    stroke="#FFFFFF"
                    strokeWidth={1.5}
                  />
                );
              })}
            </Pie>
            <Tooltip
              formatter={(value: unknown, name: unknown) => [
                formatMetricValue(Number(value), String(valKey)),
                String(name),
              ]}
              contentStyle={{ fontSize: '12px', borderRadius: '8px', border: '1px solid #E2E8F0' }}
            />
            <Legend wrapperStyle={{ fontSize: '11px' }} />
          </PieChart>
        </ResponsiveContainer>
      );
    }

    // LINE / AREA
    if (vt === 'lineChart' || vt === 'areaChart') {
      const ChartComp = vt === 'areaChart' ? AreaChart : LineChart;
      return (
        <ResponsiveContainer width="100%" height="100%">
          <ChartComp data={chartData} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
            <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#64748B' }} tickLine={false} axisLine={{ stroke: '#E2E8F0' }} />
            <YAxis tickFormatter={formatAxisTick} tick={{ fontSize: 10, fill: '#64748B' }} tickLine={false} axisLine={false} width={48} />
            <Tooltip
              formatter={(value: unknown, name: unknown) => [
                formatMetricValue(Number(value), String(name)),
                String(name),
              ]}
              contentStyle={{ fontSize: '12px', borderRadius: '8px', border: '1px solid #E2E8F0' }}
            />
            {series.length > 1 && <Legend wrapperStyle={{ fontSize: '11px' }} />}
            {series.map((s, idx) =>
              vt === 'areaChart' ? (
                <Area
                  key={s}
                  type="monotone"
                  dataKey={s}
                  stroke={colors[idx % colors.length]}
                  fill={colors[idx % colors.length]}
                  fillOpacity={0.18}
                  strokeWidth={2}
                />
              ) : (
                <Line
                  key={s}
                  type="monotone"
                  dataKey={s}
                  stroke={colors[idx % colors.length]}
                  strokeWidth={2.2}
                  dot={{ r: 3 }}
                  activeDot={{ r: 5 }}
                />
              )
            )}
          </ChartComp>
        </ResponsiveContainer>
      );
    }

    // HORIZONTAL BAR CHART
    if (isHorizontalBar) {
      return (
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={chartData}
            layout="vertical"
            margin={{ top: 6, right: 18, left: 8, bottom: 4 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
            <XAxis type="number" tickFormatter={formatAxisTick} tick={{ fontSize: 10, fill: '#64748B' }} axisLine={false} tickLine={false} />
            <YAxis
              type="category"
              dataKey="name"
              width={92}
              tick={{ fontSize: 11, fill: '#334155' }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              formatter={(value: unknown, name: unknown) => [
                formatMetricValue(Number(value), String(name)),
                String(name),
              ]}
              contentStyle={{ fontSize: '12px', borderRadius: '8px', border: '1px solid #E2E8F0' }}
            />
            {series.length > 1 && <Legend wrapperStyle={{ fontSize: '11px' }} />}
            {series.map((s, idx) => (
              <Bar
                key={s}
                dataKey={s}
                stackId={isStacked ? 'stack' : undefined}
                fill={colors[idx % colors.length]}
                radius={isStacked ? [0, 0, 0, 0] : [0, 4, 4, 0]}
                className="cursor-pointer"
                onClick={(entry) => handleCategoryClick(String(entry.name))}
              >
                {series.length === 1 &&
                  chartData.map((entry, ci) => {
                    const name = String(entry.name);
                    const dimmed = selectedValues.size > 0 && !selectedValues.has(name);
                    return (
                      <Cell
                        key={`c-${ci}`}
                        fill={colors[idx % colors.length]}
                        fillOpacity={dimmed ? 0.3 : 1}
                      />
                    );
                  })}
              </Bar>
            ))}
          </BarChart>
        </ResponsiveContainer>
      );
    }

    // DEFAULT: COLUMN CHART (also handles stackedColumnChart, combo, funnel, treemap fallback)
    return (
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={chartData} margin={{ top: 8, right: 14, left: 0, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
          <XAxis
            dataKey="name"
            tick={{ fontSize: 10, fill: '#475569' }}
            axisLine={{ stroke: '#E2E8F0' }}
            tickLine={false}
          />
          <YAxis
            tickFormatter={formatAxisTick}
            tick={{ fontSize: 10, fill: '#64748B' }}
            axisLine={false}
            tickLine={false}
            width={48}
          />
          <Tooltip
            formatter={(value: unknown, name: unknown) => [
              formatMetricValue(Number(value), String(name)),
              String(name),
            ]}
            contentStyle={{ fontSize: '12px', borderRadius: '8px', border: '1px solid #E2E8F0' }}
          />
          {series.length > 1 && <Legend wrapperStyle={{ fontSize: '11px' }} />}
          {series.map((s, idx) => (
            <Bar
              key={s}
              dataKey={s}
              stackId={isStacked ? 'stack' : undefined}
              fill={colors[idx % colors.length]}
              radius={isStacked ? [0, 0, 0, 0] : [4, 4, 0, 0]}
              className="cursor-pointer"
              onClick={(entry) => handleCategoryClick(String(entry.name))}
            >
              {series.length === 1 &&
                chartData.map((entry, ci) => {
                  const name = String(entry.name);
                  const dimmed = selectedValues.size > 0 && !selectedValues.has(name);
                  return (
                    <Cell
                      key={`c-${ci}`}
                      fill={colors[idx % colors.length]}
                      fillOpacity={dimmed ? 0.3 : 1}
                    />
                  );
                })}
            </Bar>
          ))}
        </BarChart>
      </ResponsiveContainer>
    );
  };

  return (
    <div
      style={containerStyle}
      className={`rounded-xl border shadow-xs bg-white flex flex-col overflow-hidden transition-shadow ${
        selectedValues.size > 0 ? 'ring-2 ring-blue-500/70' : 'hover:shadow-md'
      }`}
    >
      {visual.showTitle && (
        <div className="px-3.5 pt-2.5 pb-1 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h3 className="text-xs font-semibold text-slate-800 truncate m-0">
              {visual.title || visual.visualType}
            </h3>
            {visual.subtitle && (
              <p className="text-[11px] text-slate-400 truncate m-0">{visual.subtitle}</p>
            )}
          </div>
          {selectedValues.size > 0 && (
            <button
              onClick={() => onClearVisualFilter(visual.id)}
              className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-medium hover:bg-blue-100 shrink-0"
              title="Quitar filtro cruzado"
            >
              <Filter className="w-2.5 h-2.5" />
              <X className="w-2.5 h-2.5" />
            </button>
          )}
        </div>
      )}
      <div className="flex-1 min-h-0 px-1.5 pb-2">{renderChartBody()}</div>
    </div>
  );
};
