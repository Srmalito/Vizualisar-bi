import React, { useRef, useState } from 'react';
import { BarChart3, FileUp, Layers, Sparkles } from 'lucide-react';

interface UploadLandingProps {
  onFileSelected: (file: File) => void;
  onLoadDemo: () => void;
  loading: boolean;
  error: string | null;
}

export const UploadLanding: React.FC<UploadLandingProps> = ({
  onFileSelected,
  onLoadDemo,
  loading,
  error,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) onFileSelected(file);
  };

  return (
    <div className="flex-1 flex items-center justify-center bg-gradient-to-br from-slate-100 via-slate-50 to-amber-50/40 p-6">
      <div className="max-w-xl w-full bg-white rounded-2xl shadow-xl border border-slate-200/80 p-8 text-center">
        <div className="w-14 h-14 rounded-2xl bg-amber-500/15 text-amber-600 flex items-center justify-center mx-auto mb-4">
          <BarChart3 className="w-8 h-8" />
        </div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
          Visor BI Universal (.pbix, Excel y CSV)
        </h1>
        <p className="text-sm text-slate-500 mt-2 leading-relaxed">
          Abre reportes{' '}
          <code className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-xs">.pbix</code>{' '}
          o sube cualquier archivo{' '}
          <code className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-mono text-xs">.xlsx</code> /{' '}
          <code className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 font-mono text-xs">.csv</code>{' '}
          para generar automáticamente un dashboard interactivo estilo Power BI con gráficos y filtros cruzados.
        </p>

        {/* Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          onClick={() => inputRef.current?.click()}
          className={`mt-6 rounded-xl border-2 border-dashed p-8 cursor-pointer transition-all ${
            dragging
              ? 'border-amber-500 bg-amber-50/60 scale-[1.01]'
              : 'border-slate-300 hover:border-amber-400 hover:bg-slate-50/70'
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".pbix,.xlsx,.xlsm,.xls,.csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onFileSelected(f);
            }}
          />
          <FileUp className="w-9 h-9 text-slate-400 mx-auto mb-3" />
          <div className="text-sm font-semibold text-slate-800">
            {loading ? 'Procesando archivo y generando dashboard...' : 'Arrastra tu archivo .pbix, Excel (.xlsx) o .csv aquí'}
          </div>
          <div className="text-xs text-slate-400 mt-1">
            Soporta Power BI (.pbix), hojas de cálculo Excel (.xlsx / .xls) y archivos CSV
          </div>
        </div>

        {error && (
          <div className="mt-4 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs px-3.5 py-2.5 text-left">
            {error}
          </div>
        )}

        <div className="mt-6 flex items-center gap-3">
          <div className="h-px flex-1 bg-slate-200" />
          <span className="text-xs text-slate-400">o prueba al instante</span>
          <div className="h-px flex-1 bg-slate-200" />
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={onLoadDemo}
          className="mt-4 w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors shadow-sm cursor-pointer"
        >
          <Sparkles className="w-4 h-4 text-amber-400" />
          Cargar Reporte Demo (Ventas Globales)
        </button>

        <div className="mt-5 flex items-center justify-center gap-5 text-[11px] text-slate-400">
          <span className="flex items-center gap-1">
            <Layers className="w-3.5 h-3.5" /> Multi-página
          </span>
          <span>•</span>
          <span>Filtros cruzados</span>
          <span>•</span>
          <span>Motor Python pbixray</span>
        </div>
      </div>
    </div>
  );
};
