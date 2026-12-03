import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Check,
  Database,
  FileUp,
  Maximize2,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { loadDemoPbix, queryReportPage, uploadPbixFile } from './api';
import { BuilderPane, type DraggableField } from './components/BuilderPane';
import { FiltersPane } from './components/FiltersPane';
import { ModelDrawer } from './components/ModelDrawer';
import { ReportCanvas } from './components/ReportCanvas';
import { UploadLanding } from './components/UploadLanding';
import type { ActiveFilter, PbixReport, VisualConfig, VisualDataResult } from './types';

export function App() {
  const [report, setReport] = useState<PbixReport | null>(null);
  const [activePageId, setActivePageId] = useState<string>('');
  const [visualsData, setVisualsData] = useState<Record<string, VisualDataResult>>({});
  const [activeFilters, setActiveFilters] = useState<ActiveFilter[]>([]);
  const [loadingReport, setLoadingReport] = useState(false);
  const [loadingPage, setLoadingPage] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [zoomMode, setZoomMode] = useState<'fit' | number>('fit');
  const [filtersOpen, setFiltersOpen] = useState(true);
  const [modelOpen, setModelOpen] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [selectedVisualId, setSelectedVisualId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const openReport = (rep: PbixReport) => {
    setReport(rep);
    setActiveFilters([]);
    setVisualsData({});
    setActivePageId(rep.pages[0]?.id || '');
    setZoomMode('fit');
    setEditMode(false);
    setSelectedVisualId(null);
    setError(null);
  };

  const handleUpload = async (file: File) => {
    setLoadingReport(true);
    setError(null);
    try {
      const rep = await uploadPbixFile(file);
      openReport(rep);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al abrir el archivo');
    } finally {
      setLoadingReport(false);
    }
  };

  const handleLoadDemo = async () => {
    setLoadingReport(true);
    setError(null);
    try {
      const rep = await loadDemoPbix();
      openReport(rep);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cargar reporte demo');
    } finally {
      setLoadingReport(false);
    }
  };

  const activePage = report?.pages.find((p) => p.id === activePageId) || report?.pages[0];

  // Signature of visual data-definitions (ignores x/y/width/height so move/resize doesn't re-query backend!)
  const pageDataSignature = useMemo(() => {
    if (!activePage) return '';
    return JSON.stringify(
      activePage.visuals.map((v) => ({
        id: v.id,
        t: v.visualType,
        b: v.bindings,
      }))
    );
  }, [activePage]);

  const activeVisualsRef = useRef<VisualConfig[]>([]);
  activeVisualsRef.current = activePage?.visuals || [];

  // Query active page whenever report, page, filters, or visual bindings/types change
  useEffect(() => {
    if (!report || !activePageId) return;
    let cancelled = false;
    setLoadingPage(true);
    queryReportPage(report.reportId, activePageId, activeFilters, activeVisualsRef.current)
      .then((res) => {
        if (!cancelled) setVisualsData(res.visuals);
      })
      .catch((err) => {
        console.error(err);
      })
      .finally(() => {
        if (!cancelled) setLoadingPage(false);
      });
    return () => {
      cancelled = true;
    };
  }, [report?.reportId, activePageId, activeFilters, pageDataSignature]);

  const handleToggleFilter = useCallback(
    (table: string, column: string, value: string, sourceVisualId: string, multi = false) => {
      if (!table || !column) return;
      setActiveFilters((prev) => {
        const existingIdx = prev.findIndex((f) => f.sourceVisualId === sourceVisualId);
        if (existingIdx === -1) {
          return [
            ...prev,
            {
              id: `${sourceVisualId}:${table}.${column}`,
              table,
              column,
              values: [value],
              sourceVisualId,
            },
          ];
        }
        const existing = prev[existingIdx];
        let nextValues: string[];
        if (multi) {
          nextValues = existing.values.includes(value)
            ? existing.values.filter((v) => v !== value)
            : [...existing.values, value];
        } else {
          nextValues = existing.values.length === 1 && existing.values[0] === value ? [] : [value];
        }

        if (nextValues.length === 0) {
          return prev.filter((_, i) => i !== existingIdx);
        }
        const copy = [...prev];
        copy[existingIdx] = { ...existing, values: nextValues };
        return copy;
      });
    },
    []
  );

  const handleClearVisualFilter = useCallback((sourceVisualId: string) => {
    setActiveFilters((prev) => prev.filter((f) => f.sourceVisualId !== sourceVisualId));
  }, []);

  const handleRemoveFilter = useCallback((filterId: string) => {
    setActiveFilters((prev) => prev.filter((f) => f.id !== filterId));
  }, []);

  // Edit mode mutations
  const handleUpdateVisual = useCallback(
    (visualId: string, updater: (v: VisualConfig) => VisualConfig) => {
      setReport((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          pages: prev.pages.map((p) =>
            p.id !== activePageId
              ? p
              : {
                  ...p,
                  visuals: p.visuals.map((v) => (v.id === visualId ? updater(v) : v)),
                }
          ),
        };
      });
    },
    [activePageId]
  );

  const handleMoveResizeVisual = useCallback(
    (visualId: string, rect: { x: number; y: number; width: number; height: number }) => {
      handleUpdateVisual(visualId, (v) => ({ ...v, ...rect }));
    },
    [handleUpdateVisual]
  );

  const handleAddVisual = useCallback(
    (visualType: string) => {
      if (!activePage) return;
      const newId = `custom_${Date.now().toString(36)}`;
      const isCard = visualType === 'card';
      const isSlicer = visualType === 'slicer';
      const offset = (activePage.visuals.length % 5) * 24;
      const newVisual: VisualConfig = {
        id: newId,
        visualType,
        x: Math.min(720, 40 + offset),
        y: Math.min(420, 40 + offset),
        z: activePage.visuals.length + 10,
        width: isCard ? 280 : isSlicer ? 240 : 520,
        height: isCard ? 112 : isSlicer ? 64 : 280,
        title: isCard ? 'Nuevo KPI' : isSlicer ? 'Nuevo Filtro' : 'Nuevo visual',
        showTitle: !isCard,
        subtitle: null,
        background: '#FFFFFF',
        showBackground: true,
        showBorder: false,
        borderColor: null,
        bindings: {},
        paragraphs: [],
        imageName: null,
        filters: [],
      };

      setReport((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          pages: prev.pages.map((p) =>
            p.id !== activePage.id ? p : { ...p, visuals: [...p.visuals, newVisual] }
          ),
        };
      });
      setSelectedVisualId(newId);
    },
    [activePage]
  );

  const handleDeleteVisual = useCallback(
    (visualId: string) => {
      setReport((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          pages: prev.pages.map((p) =>
            p.id !== activePageId
              ? p
              : { ...p, visuals: p.visuals.filter((v) => v.id !== visualId) }
          ),
        };
      });
      setSelectedVisualId((cur) => (cur === visualId ? null : cur));
      setActiveFilters((prev) => prev.filter((f) => f.sourceVisualId !== visualId));
    },
    [activePageId]
  );

  const handleDropFieldOnVisual = useCallback(
    (visualId: string, field: DraggableField) => {
      setSelectedVisualId(visualId);
      handleUpdateVisual(visualId, (v) => {
        const isNum = field.dtype
          ? /int|float|double|decimal/i.test(field.dtype)
          : false;
        const vt = v.visualType;
        const role =
          vt === 'slicer' || vt === 'card' || vt === 'tableEx'
            ? 'Values'
            : field.measure || (isNum && (v.bindings.Category?.length || 0) > 0)
              ? 'Y'
              : 'Category';

        const isValRole = role === 'Y' || (role === 'Values' && vt === 'card');
        const agg = field.measure ? null : isValRole ? (isNum ? 'sum' : 'count') : null;
        const binding = {
          queryRef: field.measure
            ? `${field.table}.${field.measure}`
            : agg
              ? `${agg}(${field.table}.${field.column})`
              : `${field.table}.${field.column}`,
          table: field.table,
          column: field.column,
          measure: field.measure,
          aggregation: agg,
          displayName: field.displayName,
        };

        const nextBindings = { ...v.bindings };
        if (vt === 'tableEx') {
          const cur = nextBindings.Values || [];
          nextBindings.Values = cur.some((b) => b.queryRef === binding.queryRef)
            ? cur
            : [...cur, binding];
        } else {
          nextBindings[role] = [binding];
        }

        const cat = nextBindings.Category?.[0]?.displayName;
        const val = nextBindings.Y?.[0]?.displayName || nextBindings.Values?.[0]?.displayName;
        const nextTitle =
          vt === 'tableEx'
            ? v.title || 'Tabla personalizada'
            : cat && val
              ? `${val} por ${cat}`
              : cat || val || v.title;

        return { ...v, bindings: nextBindings, title: nextTitle };
      });
    },
    [handleUpdateVisual]
  );

  const handleAddBlankPage = () => {
    if (!report) return;
    const pageNum = report.pages.length + 1;
    const newPageId = `custom_page_${Date.now().toString(36)}`;
    setReport((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        pages: [
          ...prev.pages,
          {
            id: newPageId,
            displayName: `Mi Tablero ${pageNum}`,
            ordinal: prev.pages.length,
            width: 1280,
            height: 720,
            background: '#F1F5F9',
            filters: [],
            visuals: [],
          },
        ],
      };
    });
    setActivePageId(newPageId);
    setEditMode(true);
    setSelectedVisualId(null);
  };

  const selectedVisual =
    activePage?.visuals.find((v) => v.id === selectedVisualId) || null;

  const adjustZoom = (delta: number) => {
    setZoomMode((cur) => {
      const base = cur === 'fit' ? 1 : cur;
      return Math.min(1.5, Math.max(0.5, Number((base + delta).toFixed(2))));
    });
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-slate-100 overflow-hidden select-none">
      {/* Top Toolbar */}
      <header className="h-12 bg-slate-900 text-white px-4 flex items-center justify-between gap-3 shrink-0 shadow-sm z-30">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2 font-bold text-sm tracking-tight shrink-0">
            <span className="w-7 h-7 rounded-lg bg-amber-500 text-slate-950 flex items-center justify-center">
              <BarChart3 className="w-4 h-4" />
            </span>
            <span>Visor BI</span>
          </div>

          {report && (
            <>
              <span className="text-slate-600">/</span>
              <span className="text-xs font-medium text-slate-200 truncate max-w-[220px]" title={report.filename}>
                {report.filename}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          {report && (
            <>
              {/* Edit Mode Toggle */}
              <button
                onClick={() => {
                  setEditMode((m) => {
                    if (m) setSelectedVisualId(null);
                    return !m;
                  });
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  editMode
                    ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                    : 'bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300'
                }`}
              >
                {editMode ? <Check className="w-3.5 h-3.5" /> : <Pencil className="w-3.5 h-3.5" />}
                <span>{editMode ? 'Listo (Ver)' : 'Editar gráficos'}</span>
              </button>

              {/* Zoom controls */}
              <div className="hidden sm:flex items-center bg-slate-800 rounded-lg p-0.5 border border-slate-700">
                <button
                  onClick={() => adjustZoom(-0.1)}
                  className="p-1.5 rounded hover:bg-slate-700 text-slate-300"
                  title="Alejar"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setZoomMode('fit')}
                  className={`px-2 py-1 text-[11px] font-medium rounded transition-colors ${
                    zoomMode === 'fit' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:bg-slate-700'
                  }`}
                  title="Ajustar a pantalla"
                >
                  {zoomMode === 'fit' ? 'Ajustar' : `${Math.round(zoomMode * 100)}%`}
                </button>
                <button
                  onClick={() => adjustZoom(0.1)}
                  className="p-1.5 rounded hover:bg-slate-700 text-slate-300"
                  title="Acercar"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>

              {activeFilters.length > 0 && (
                <button
                  onClick={() => setActiveFilters([])}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Limpiar ({activeFilters.length})</span>
                </button>
              )}

              <button
                onClick={() => setModelOpen(true)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 transition-colors"
              >
                <Database className="w-3.5 h-3.5 text-amber-400" />
                <span className="hidden md:inline">Modelo y Datos</span>
              </button>
            </>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept=".pbix,.xlsx,.xlsm,.xls,.csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleUpload(f);
              e.target.value = '';
            }}
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold transition-colors cursor-pointer"
          >
            <FileUp className="w-3.5 h-3.5" />
            <span>Abrir archivo</span>
          </button>

          {!report && (
            <button
              onClick={handleLoadDemo}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              <span>Demo</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Content */}
      {!report || !activePage ? (
        <UploadLanding
          onFileSelected={handleUpload}
          onLoadDemo={handleLoadDemo}
          loading={loadingReport}
          error={error}
        />
      ) : (
        <>
          <div className="flex-1 flex min-h-0 overflow-hidden">
            <ReportCanvas
              page={activePage}
              visualsData={visualsData}
              theme={report.theme}
              images={report.images}
              zoomMode={zoomMode}
              loading={loadingPage}
              activeFilters={activeFilters}
              onToggleFilter={handleToggleFilter}
              onClearVisualFilter={handleClearVisualFilter}
              editMode={editMode}
              selectedVisualId={selectedVisualId}
              onSelectVisual={setSelectedVisualId}
              onMoveResizeVisual={handleMoveResizeVisual}
              onDropFieldOnVisual={handleDropFieldOnVisual}
            />

            {editMode ? (
              <BuilderPane
                report={report}
                selectedVisual={selectedVisual}
                onUpdateVisual={handleUpdateVisual}
                onAddVisual={handleAddVisual}
                onDeleteVisual={handleDeleteVisual}
              />
            ) : (
              <FiltersPane
                report={report}
                page={activePage}
                activeFilters={activeFilters}
                onRemoveFilter={handleRemoveFilter}
                onClearAll={() => setActiveFilters([])}
                open={filtersOpen}
                onToggleOpen={() => setFiltersOpen((o) => !o)}
              />
            )}
          </div>

          {/* Bottom Power BI Page Tabs */}
          <footer className="h-10 bg-white border-t border-slate-200 px-3 flex items-center justify-between shrink-0 z-20">
            <div className="flex items-center gap-1 overflow-x-auto h-full">
              {report.pages.map((p) => {
                const isActive = p.id === activePage.id;
                return (
                  <button
                    key={p.id}
                    onClick={() => {
                      setActivePageId(p.id);
                      setSelectedVisualId(null);
                    }}
                    className={`h-full px-4 text-xs font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                      isActive
                        ? 'border-amber-500 text-slate-900 bg-amber-50/40 font-semibold'
                        : 'border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    {p.displayName}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={handleAddBlankPage}
                className="ml-1 px-2.5 py-1 rounded-md text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 flex items-center gap-1 transition-colors cursor-pointer"
                title="Crear una página en blanco para armar tu propio tablero"
              >
                <Plus className="w-3.5 h-3.5 text-amber-500" />
                <span>Nueva página</span>
              </button>
            </div>

            <div className="hidden sm:flex items-center gap-2 text-[11px] text-slate-400">
              <Maximize2 className="w-3 h-3" />
              <span>
                Página {report.pages.findIndex((p) => p.id === activePage.id) + 1} de {report.pages.length}
              </span>
            </div>
          </footer>

          <ModelDrawer report={report} open={modelOpen} onClose={() => setModelOpen(false)} />
        </>
      )}
    </div>
  );
}

export default App;
