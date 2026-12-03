import React, { useEffect, useRef, useState } from 'react';
import { Move } from 'lucide-react';
import type { ActiveFilter, ReportPage, ReportTheme, VisualConfig, VisualDataResult } from '../types';
import type { DraggableField } from './BuilderPane';
import { VisualRenderer } from './VisualRenderer';

interface ReportCanvasProps {
  page: ReportPage;
  visualsData: Record<string, VisualDataResult>;
  theme: ReportTheme;
  images: Record<string, string>;
  zoomMode: 'fit' | number;
  loading: boolean;
  activeFilters: ActiveFilter[];
  onToggleFilter: (table: string, column: string, value: string, sourceVisualId: string, multi?: boolean) => void;
  onClearVisualFilter: (sourceVisualId: string) => void;
  editMode: boolean;
  selectedVisualId: string | null;
  onSelectVisual: (visualId: string | null) => void;
  onMoveResizeVisual: (visualId: string, rect: { x: number; y: number; width: number; height: number }) => void;
  onDropFieldOnVisual: (visualId: string, field: DraggableField) => void;
  canvasRef?: React.RefObject<HTMLDivElement | null>;
}

const snap = (val: number) => Math.round(val / 8) * 8;

export const ReportCanvas: React.FC<ReportCanvasProps> = ({
  page,
  visualsData,
  theme,
  images,
  zoomMode,
  loading,
  activeFilters,
  onToggleFilter,
  onClearVisualFilter,
  editMode,
  selectedVisualId,
  onSelectVisual,
  onMoveResizeVisual,
  onDropFieldOnVisual,
  canvasRef,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [fitScale, setFitScale] = useState(1);
  const [dragOverVisualId, setDragOverVisualId] = useState<string | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateScale = () => {
      const padding = 36;
      const availW = Math.max(200, el.clientWidth - padding);
      const availH = Math.max(200, el.clientHeight - padding);
      const scaleW = availW / page.width;
      const scaleH = availH / page.height;
      setFitScale(Math.min(scaleW, scaleH, 1.35));
    };

    updateScale();
    const ro = new ResizeObserver(updateScale);
    ro.observe(el);
    return () => ro.disconnect();
  }, [page.width, page.height]);

  const scale = zoomMode === 'fit' ? fitScale : zoomMode;

  const startPointerInteraction = (
    e: React.PointerEvent,
    visual: VisualConfig,
    mode: 'move' | 'resize'
  ) => {
    e.stopPropagation();
    e.preventDefault();
    onSelectVisual(visual.id);

    const startX = e.clientX;
    const startY = e.clientY;
    const orig = { x: visual.x, y: visual.y, width: visual.width, height: visual.height };

    const handleMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) / scale;
      const dy = (ev.clientY - startY) / scale;
      if (mode === 'move') {
        const nx = Math.max(0, Math.min(page.width - orig.width, snap(orig.x + dx)));
        const ny = Math.max(0, Math.min(page.height - orig.height, snap(orig.y + dy)));
        onMoveResizeVisual(visual.id, { ...orig, x: nx, y: ny });
      } else {
        const nw = Math.max(140, Math.min(page.width - orig.x, snap(orig.width + dx)));
        const nh = Math.max(54, Math.min(page.height - orig.y, snap(orig.height + dy)));
        onMoveResizeVisual(visual.id, { ...orig, width: nw, height: nh });
      }
    };

    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  return (
    <div
      ref={containerRef}
      onClick={() => editMode && onSelectVisual(null)}
      className="flex-1 overflow-auto bg-slate-200/80 flex items-center justify-center p-4 relative"
    >
      <div
        style={{
          width: `${page.width * scale}px`,
          height: `${page.height * scale}px`,
          position: 'relative',
          flexShrink: 0,
        }}
      >
        <div
          ref={canvasRef}
          style={{
            width: `${page.width}px`,
            height: `${page.height}px`,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            backgroundColor: page.background || '#F5F7FA',
            backgroundImage: editMode
              ? 'radial-gradient(rgba(100,116,139,0.22) 1px, transparent 1px)'
              : undefined,
            backgroundSize: editMode ? '16px 16px' : undefined,
          }}
          className="relative rounded-lg shadow-xl border border-slate-300/70 overflow-hidden"
        >
          {page.visuals.length === 0 && editMode && (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-400 pointer-events-none">
              <p className="text-base font-semibold text-slate-500">Página en blanco</p>
              <p className="text-xs mt-1">
                Haz clic en <strong className="text-slate-700">+ Nuevo gráfico</strong> en el panel derecho y arrastra tus columnas
              </p>
            </div>
          )}

          {page.visuals.map((visual) => {
            const isSelected = editMode && selectedVisualId === visual.id;
            const isDropTarget = editMode && dragOverVisualId === visual.id;

            return (
              <React.Fragment key={visual.id}>
                <VisualRenderer
                  visual={visual}
                  data={visualsData[visual.id]}
                  theme={theme}
                  images={images}
                  activeFilters={activeFilters}
                  onToggleFilter={onToggleFilter}
                  onClearVisualFilter={onClearVisualFilter}
                />

                {/* Edit Mode Interactive Overlay */}
                {editMode && (
                  <div
                    style={{
                      position: 'absolute',
                      left: `${visual.x}px`,
                      top: `${visual.y}px`,
                      width: `${visual.width}px`,
                      height: `${visual.height}px`,
                      zIndex: visual.z + 500 + (isSelected ? 200 : 0),
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectVisual(visual.id);
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOverVisualId(visual.id);
                    }}
                    onDragLeave={() => setDragOverVisualId(null)}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setDragOverVisualId(null);
                      const raw = e.dataTransfer.getData('application/x-bi-field');
                      if (!raw) return;
                      try {
                        const field = JSON.parse(raw) as DraggableField;
                        onDropFieldOnVisual(visual.id, field);
                      } catch {
                        // ignore
                      }
                    }}
                    className={`rounded-xl transition-all cursor-pointer ${
                      isDropTarget
                        ? 'ring-2 ring-emerald-500 bg-emerald-500/10'
                        : isSelected
                          ? 'ring-2 ring-amber-500 bg-amber-500/5'
                          : 'hover:ring-2 hover:ring-blue-400/70'
                    }`}
                  >
                    {isSelected && (
                      <>
                        {/* Move Handle */}
                        <div
                          onPointerDown={(e) => startPointerInteraction(e, visual, 'move')}
                          className="absolute -top-3 left-2 px-2 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[10px] font-bold shadow flex items-center gap-1 cursor-grab active:cursor-grabbing"
                          title="Arrastra para mover"
                        >
                          <Move className="w-3 h-3" />
                          Mover
                        </div>

                        {/* Resize Handle */}
                        <div
                          onPointerDown={(e) => startPointerInteraction(e, visual, 'resize')}
                          className="absolute -bottom-1.5 -right-1.5 w-4 h-4 rounded-full bg-amber-500 border-2 border-white shadow cursor-nwse-resize"
                          title="Arrastra para cambiar tamaño"
                        />
                      </>
                    )}
                  </div>
                )}
              </React.Fragment>
            );
          })}

          {loading && (
            <div className="absolute inset-0 bg-white/35 backdrop-blur-[1px] flex items-center justify-center z-[2000] pointer-events-none">
              <div className="bg-slate-900/85 text-white text-xs font-medium px-3.5 py-2 rounded-full shadow-lg flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
                Actualizando visuales...
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
