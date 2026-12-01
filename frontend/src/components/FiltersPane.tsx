import React from 'react';
import { Filter, Palette, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import type { ActiveFilter, PbixReport, ReportPage } from '../types';

interface FiltersPaneProps {
  report: PbixReport;
  page: ReportPage;
  activeFilters: ActiveFilter[];
  onRemoveFilter: (filterId: string) => void;
  onClearAll: () => void;
  open: boolean;
  onToggleOpen: () => void;
}

export const FiltersPane: React.FC<FiltersPaneProps> = ({
  report,
  page,
  activeFilters,
  onRemoveFilter,
  onClearAll,
  open,
  onToggleOpen,
}) => {
  if (!open) {
    return (
      <div className="w-10 bg-white border-l border-slate-200 flex flex-col items-center py-3 shrink-0">
        <button
          onClick={onToggleOpen}
          className="p-2 rounded-lg hover:bg-slate-100 text-slate-600 relative"
          title="Abrir panel de filtros"
        >
          <Filter className="w-4 h-4" />
          {activeFilters.length > 0 && (
            <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center">
              {activeFilters.length}
            </span>
          )}
        </button>
      </div>
    );
  }

  return (
    <aside className="w-64 bg-white border-l border-slate-200 flex flex-col shrink-0 overflow-hidden">
      <div className="px-3.5 py-2.5 border-b border-slate-200 flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
          <SlidersHorizontal className="w-3.5 h-3.5 text-amber-500" />
          <span>Filtros</span>
          {activeFilters.length > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-700 text-[10px] font-bold">
              {activeFilters.length}
            </span>
          )}
        </div>
        <button
          onClick={onToggleOpen}
          className="p-1 rounded hover:bg-slate-100 text-slate-400 hover:text-slate-600"
          title="Ocultar panel"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {/* Active Filters */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Filtros activos
            </span>
            {activeFilters.length > 0 && (
              <button
                onClick={onClearAll}
                className="text-[11px] text-blue-600 hover:text-blue-800 font-medium flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" /> Limpiar
              </button>
            )}
          </div>

          {activeFilters.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/70 p-3 text-xs text-slate-500 leading-relaxed">
              No hay filtros activos. Usa los segmentadores de la página o haz clic en cualquier barra o porción de un gráfico para filtrar.
            </div>
          ) : (
            <div className="space-y-2">
              {activeFilters.map((f) => (
                <div
                  key={f.id}
                  className="rounded-lg border border-blue-200 bg-blue-50/60 p-2.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <span className="font-semibold text-slate-800 truncate">
                      {f.table}.{f.column}
                    </span>
                    <button
                      onClick={() => onRemoveFilter(f.id)}
                      className="text-slate-400 hover:text-rose-600 shrink-0"
                      title="Quitar filtro"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {f.values.map((v) => (
                      <span
                        key={v}
                        className="inline-block px-1.5 py-0.5 rounded bg-white border border-blue-200 text-[11px] text-blue-800 font-medium"
                      >
                        {v}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Page Info */}
        <div className="pt-3 border-t border-slate-100">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block mb-2">
            Resumen de página
          </span>
          <div className="space-y-1.5 text-xs text-slate-600">
            <div className="flex justify-between">
              <span className="text-slate-400">Resolución</span>
              <span className="font-mono text-slate-700">
                {page.width} × {page.height}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Visuales</span>
              <span className="font-medium text-slate-700">{page.visuals.length}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Motor de datos</span>
              <span className="font-medium text-slate-700">
                {report.model.engine || 'Solo diseño'}
              </span>
            </div>
          </div>
        </div>

        {/* Theme Colors */}
        <div className="pt-3 border-t border-slate-100">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
            <Palette className="w-3 h-3" />
            <span>Tema: {report.theme.name}</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {report.theme.dataColors.slice(0, 10).map((c, idx) => (
              <span
                key={idx}
                className="w-5 h-5 rounded-md border border-slate-200 shadow-2xs"
                style={{ backgroundColor: c }}
                title={c}
              />
            ))}
          </div>
        </div>
      </div>
    </aside>
  );
};
