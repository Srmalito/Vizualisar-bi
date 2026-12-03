import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  Treemap,
  XAxis,
  YAxis,
} from 'recharts';
import { ChevronDown, Filter, Layers, X } from 'lucide-react';
import type { ActiveFilter, DataLabelMode, ReportTheme, VisualConfig, VisualDataResult } from '../types';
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

const RADIAN = Math.PI / 180;

function formatDataLabel(
  val: number,
  total: number,
  mode: DataLabelMode,
  seriesLabel = ''
): string {
  if (mode === 'none') return '';
  const pct = total > 0 ? (val / total) * 100 : 0;
  const valStr = formatMetricValue(val, seriesLabel);
  if (mode === 'value') return valStr;
  if (mode === 'percent') return `${pct.toFixed(pct >= 10 ? 0 : 1)}%`;
  return `${valStr} (${pct.toFixed(0)}%)`;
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
  const primarySeriesKey = series[0] || 'value';
  const primaryTotal = chartData.reduce((acc, row) => acc + (Number(row[primarySeriesKey]) || 0), 0);

  const handleCategoryClick = (entryName: string) => {
    if (catTable && catCol && entryName) {
      onToggleFilter(catTable, catCol, entryName, visual.id, false);
    }
  };

  // Smart default data label mode per chart type
  const effectiveLabelMode: DataLabelMode =
    visual.dataLabelMode ||
    (['pieChart', 'donutChart'].includes(visual.visualType)
      ? 'percent'
      : ['funnel', 'treemap'].includes(visual.visualType)
        ? 'both'
        : series.length === 1 && !['lineChart', 'areaChart', 'radarChart'].includes(visual.visualType)
          ? 'value'
          : 'none');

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

    // PIE / DONUT with inside labels (number / % / both)
    if (vt === 'pieChart' || vt === 'donutChart') {
      const valKey = primarySeriesKey;
      const isDonut = vt === 'donutChart';

      const renderPieLabel = (props: {
        cx?: number;
        cy?: number;
        midAngle?: number;
        innerRadius?: number;
        outerRadius?: number;
        percent?: number;
        value?: number;
      }) => {
        if (effectiveLabelMode === 'none') return null;
        const { cx = 0, cy = 0, midAngle = 0, innerRadius = 0, outerRadius = 0, percent = 0, value = 0 } = props;
        if (percent < 0.05) return null; // avoid overlapping tiny slices
        const radius = isDonut
          ? innerRadius + (outerRadius - innerRadius) * 0.52
          : outerRadius * 0.62;
        const x = cx + radius * Math.cos(-midAngle * RADIAN);
        const y = cy + radius * Math.sin(-midAngle * RADIAN);
        const label = formatDataLabel(value, primaryTotal, effectiveLabelMode, valKey);
        return (
          <text
            x={x}
            y={y}
            fill="#FFFFFF"
            textAnchor="middle"
            dominantBaseline="central"
            fontSize={effectiveLabelMode === 'both' ? 10 : 11}
            fontWeight={700}
            style={{ pointerEvents: 'none', textShadow: '0 1px 2px rgba(0,0,0,0.45)' }}
          >
            {label}
          </text>
        );
      };

      return (
        <div className="w-full h-full relative">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={chartData}
                dataKey={valKey}
                nameKey="name"
                cx="50%"
                cy="48%"
                innerRadius={isDonut ? '46%' : 0}
                outerRadius="80%"
                paddingAngle={2}
                label={effectiveLabelMode !== 'none' ? renderPieLabel : false}
                labelLine={false}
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
                formatter={(value: unknown, name: unknown) => {
                  const num = Number(value) || 0;
                  const pct = primaryTotal > 0 ? ((num / primaryTotal) * 100).toFixed(1) : '0.0';
                  return [`${formatMetricValue(num, String(valKey))} (${pct}%)`, String(name)];
                }}
                contentStyle={{ fontSize: '12px', borderRadius: '8px', border: '1px solid #E2E8F0' }}
              />
              <Legend wrapperStyle={{ fontSize: '11px' }} />
            </PieChart>
          </ResponsiveContainer>
          {isDonut && effectiveLabelMode !== 'none' && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-6">
              <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Total</span>
              <span className="text-sm font-bold text-slate-800">
                {formatMetricValue(primaryTotal, valKey)}
              </span>
            </div>
          )}
        </div>
      );
    }

    // FUNNEL (Embudo)
    if (vt === 'funnel') {
      const valKey = primarySeriesKey;
      const maxVal = Math.max(...chartData.map((d) => Number(d[valKey]) || 0), 1);
      return (
        <div className="w-full h-full flex flex-col justify-center gap-1.5 px-3 py-1 overflow-y-auto">
          {chartData.slice(0, 8).map((entry, idx) => {
            const name = String(entry.name);
            const val = Number(entry[valKey]) || 0;
            const widthPct = Math.max(18, (val / maxVal) * 100);
            const dimmed = selectedValues.size > 0 && !selectedValues.has(name);
            const lbl = formatDataLabel(val, primaryTotal, effectiveLabelMode === 'none' ? 'both' : effectiveLabelMode, valKey);
            return (
              <div
                key={name}
                onClick={() => handleCategoryClick(name)}
                className="flex items-center gap-2 cursor-pointer group"
                style={{ opacity: dimmed ? 0.35 : 1 }}
              >
                <span className="w-24 text-[11px] font-medium text-slate-600 truncate text-right shrink-0" title={name}>
                  {name}
                </span>
                <div className="flex-1 flex justify-center">
                  <div
                    style={{
                      width: `${widthPct}%`,
                      backgroundColor: colors[idx % colors.length],
                    }}
                    className="h-6 rounded-md flex items-center justify-center px-2 text-[11px] font-bold text-white shadow-2xs transition-all group-hover:brightness-110 truncate"
                  >
                    {lbl}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      );
    }

    // TREEMAP (Mapa de árbol)
    if (vt === 'treemap') {
      const valKey = primarySeriesKey;
      const treeData = chartData.map((d, idx) => ({
        name: String(d.name),
        size: Math.max(0.01, Number(d[valKey]) || 0),
        fill: colors[idx % colors.length],
      }));

      const CustomTreeTile = (props: {
        x?: number;
        y?: number;
        width?: number;
        height?: number;
        name?: string;
        size?: number;
        index?: number;
      }) => {
        const { x = 0, y = 0, width = 0, height = 0, name = '', size = 0, index = 0 } = props;
        const fill = colors[index % colors.length];
        const dimmed = selectedValues.size > 0 && !selectedValues.has(name);
        const lbl = formatDataLabel(size, primaryTotal, effectiveLabelMode === 'none' ? 'percent' : effectiveLabelMode, valKey);
        return (
          <g onClick={() => handleCategoryClick(name)} style={{ cursor: 'pointer' }}>
            <rect
              x={x}
              y={y}
              width={width}
              height={height}
              rx={4}
              fill={fill}
              fillOpacity={dimmed ? 0.3 : 0.92}
              stroke="#FFFFFF"
              strokeWidth={2}
            />
            {width > 54 && height > 30 && (
              <text
                x={x + width / 2}
                y={y + height / 2 - (height > 44 ? 6 : 0)}
                textAnchor="middle"
                fill="#FFFFFF"
                fontSize={11}
                fontWeight={600}
              >
                {name.length > Math.floor(width / 7) ? `${name.slice(0, Math.floor(width / 7) - 1)}…` : name}
              </text>
            )}
            {width > 54 && height > 44 && lbl && (
              <text
                x={x + width / 2}
                y={y + height / 2 + 10}
                textAnchor="middle"
                fill="rgba(255,255,255,0.92)"
                fontSize={10}
                fontWeight={700}
              >
                {lbl}
              </text>
            )}
          </g>
        );
      };

      return (
        <ResponsiveContainer width="100%" height="100%">
          <Treemap
            data={treeData}
            dataKey="size"
            stroke="#FFFFFF"
            content={<CustomTreeTile />}
          >
            <Tooltip
              formatter={(value: unknown) => [formatMetricValue(Number(value), valKey), valKey]}
              contentStyle={{ fontSize: '12px', borderRadius: '8px', border: '1px solid #E2E8F0' }}
            />
          </Treemap>
        </ResponsiveContainer>
      );
    }

    // RADAR CHART
    if (vt === 'radarChart') {
      return (
        <ResponsiveContainer width="100%" height="100%">
          <RadarChart data={chartData.slice(0, 10)} cx="50%" cy="50%" outerRadius="72%">
            <PolarGrid stroke="#E2E8F0" />
            <PolarAngleAxis dataKey="name" tick={{ fontSize: 10, fill: '#475569' }} />
            <PolarRadiusAxis tick={{ fontSize: 9, fill: '#94A3B8' }} tickFormatter={formatAxisTick} />
            <Tooltip
              formatter={(value: unknown, name: unknown) => [
                formatMetricValue(Number(value), String(name)),
                String(name),
              ]}
              contentStyle={{ fontSize: '12px', borderRadius: '8px', border: '1px solid #E2E8F0' }}
            />
            {series.length > 1 && <Legend wrapperStyle={{ fontSize: '11px' }} />}
            {series.map((s, idx) => (
              <Radar
                key={s}
                name={s}
                dataKey={s}
                stroke={colors[idx % colors.length]}
                fill={colors[idx % colors.length]}
                fillOpacity={0.28}
                strokeWidth={2}
              />
            ))}
          </RadarChart>
        </ResponsiveContainer>
      );
    }

    // LINE / AREA
    if (vt === 'lineChart' || vt === 'areaChart') {
      const ChartComp = vt === 'areaChart' ? AreaChart : LineChart;
      return (
        <ResponsiveContainer width="100%" height="100%">
          <ChartComp data={chartData} margin={{ top: 14, right: 16, left: 0, bottom: 4 }}>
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
            margin={{ top: 6, right: effectiveLabelMode !== 'none' ? 52 : 18, left: 8, bottom: 4 }}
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
              formatter={(value: unknown, name: unknown) => {
                const num = Number(value) || 0;
                const pct = primaryTotal > 0 ? ((num / primaryTotal) * 100).toFixed(1) : '0.0';
                return [`${formatMetricValue(num, String(name))} (${pct}%)`, String(name)];
              }}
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
                {series.length === 1 && effectiveLabelMode !== 'none' && (
                  <LabelList
                    dataKey={s}
                    position="right"
                    formatter={(v: unknown) => formatDataLabel(Number(v) || 0, primaryTotal, effectiveLabelMode, s)}
                    style={{ fontSize: '10px', fontWeight: 600, fill: '#334155' }}
                  />
                )}
              </Bar>
            ))}
          </BarChart>
        </ResponsiveContainer>
      );
    }

    // DEFAULT: COLUMN CHART
    return (
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={chartData}
          margin={{ top: effectiveLabelMode !== 'none' ? 18 : 8, right: 14, left: 0, bottom: 4 }}
        >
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
            formatter={(value: unknown, name: unknown) => {
              const num = Number(value) || 0;
              const pct = primaryTotal > 0 ? ((num / primaryTotal) * 100).toFixed(1) : '0.0';
              return [`${formatMetricValue(num, String(name))} (${pct}%)`, String(name)];
            }}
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
              {series.length === 1 && effectiveLabelMode !== 'none' && (
                <LabelList
                  dataKey={s}
                  position="top"
                  formatter={(v: unknown) => formatDataLabel(Number(v) || 0, primaryTotal, effectiveLabelMode, s)}
                  style={{ fontSize: '10px', fontWeight: 600, fill: '#334155' }}
                />
              )}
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
