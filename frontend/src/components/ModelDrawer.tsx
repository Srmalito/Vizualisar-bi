import React, { useEffect, useState } from 'react';
import { Code2, Database, GitBranch, Sigma, Table2, X } from 'lucide-react';
import { fetchTablePreview } from '../api';
import type { PbixReport } from '../types';

interface ModelDrawerProps {
  report: PbixReport;
  open: boolean;
  onClose: () => void;
}

export const ModelDrawer: React.FC<ModelDrawerProps> = ({ report, open, onClose }) => {
  const [tab, setTab] = useState<'tables' | 'measures' | 'relationships' | 'powerquery'>('tables');
  const [selectedTable, setSelectedTable] = useState<string>('');
  const [preview, setPreview] = useState<{
    columns: string[];
    rows: Record<string, unknown>[];
    totalRows: number;
  } | null>(null);
  const [loadingTable, setLoadingTable] = useState(false);

  useEffect(() => {
    if (open && report.model.tableSummaries.length > 0 && !selectedTable) {
      setSelectedTable(report.model.tableSummaries[0].name);
    }
  }, [open, report.model.tableSummaries, selectedTable]);

  useEffect(() => {
    if (!open || !selectedTable) return;
    let cancelled = false;
    setLoadingTable(true);
    fetchTablePreview(report.reportId, selectedTable)
      .then((res) => {
        if (!cancelled) setPreview(res);
      })
      .catch(() => {
        if (!cancelled) setPreview(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingTable(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, report.reportId, selectedTable]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]">
      <div className="w-full max-w-3xl bg-white h-full shadow-2xl flex flex-col">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-amber-500" />
            <h2 className="text-sm font-semibold text-slate-900 m-0">
              Inspector del Modelo de Datos
            </h2>
            <span className="text-xs text-slate-400">({report.filename})</span>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-5 pt-2 border-b border-slate-200 flex gap-1 bg-slate-50">
          {[
            { id: 'tables', label: `Tablas (${report.model.tableSummaries.length})`, icon: Table2 },
            { id: 'measures', label: `Medidas DAX (${report.model.measures.length})`, icon: Sigma },
            { id: 'relationships', label: `Relaciones (${report.model.relationships.length})`, icon: GitBranch },
            { id: 'powerquery', label: `Power Query (${report.model.powerQuery.length})`, icon: Code2 },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id as typeof tab)}
                className={`flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 transition-colors ${
                  active
                    ? 'border-amber-500 text-slate-900 bg-white rounded-t-md'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-auto p-5">
          {tab === 'tables' && (
            <div className="space-y-4">
              {report.model.tableSummaries.length === 0 ? (
                <div className="text-sm text-slate-500">
                  No se extrajeron tablas de este archivo.
                  {report.model.error && (
                    <div className="mt-2 text-xs text-rose-600 bg-rose-50 p-2.5 rounded-lg">
                      {report.model.error}
                    </div>
                  )}
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap gap-2">
                    {report.model.tableSummaries.map((t) => (
                      <button
                        key={t.name}
                        onClick={() => setSelectedTable(t.name)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                          selectedTable === t.name
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {t.name} <span className="opacity-65 ml-1">({t.rowCount})</span>
                      </button>
                    ))}
                  </div>

                  {loadingTable ? (
                    <div className="text-xs text-slate-400 py-8 text-center">Cargando filas...</div>
                  ) : preview ? (
                    <div className="border border-slate-200 rounded-lg overflow-auto max-h-[62vh]">
                      <table className="w-full text-xs border-collapse">
                        <thead className="sticky top-0 bg-slate-50 border-b border-slate-200">
                          <tr>
                            {preview.columns.map((c) => (
                              <th key={c} className="px-3 py-2 text-left font-semibold text-slate-600 whitespace-nowrap">
                                {c}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {preview.rows.map((r, i) => (
                            <tr key={i} className="hover:bg-slate-50">
                              {preview.columns.map((c) => (
                                <td key={c} className="px-3 py-1.5 text-slate-700 whitespace-nowrap">
                                  {String(r[c] ?? '')}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : null}
                </>
              )}
            </div>
          )}

          {tab === 'measures' && (
            <div className="space-y-3">
              {report.model.measures.length === 0 ? (
                <p className="text-xs text-slate-500">No se encontraron medidas DAX.</p>
              ) : (
                report.model.measures.map((m, idx) => (
                  <div key={idx} className="rounded-lg border border-slate-200 p-3 bg-slate-50/50">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-xs font-semibold text-slate-900">{String(m.Name || '')}</span>
                      <span className="text-[11px] px-2 py-0.5 rounded bg-slate-200/70 text-slate-600">
                        {String(m.TableName || '')}
                      </span>
                    </div>
                    <pre className="text-xs font-mono text-slate-700 bg-white border border-slate-200 rounded p-2.5 overflow-x-auto m-0">
                      {String(m.Expression || '')}
                    </pre>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'relationships' && (
            <div className="space-y-2.5">
              {report.model.relationships.length === 0 ? (
                <p className="text-xs text-slate-500">No se encontraron relaciones en el modelo.</p>
              ) : (
                report.model.relationships.map((rel, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg border border-slate-200 p-3 flex items-center justify-between text-xs bg-white"
                  >
                    <span className="font-mono text-slate-800">
                      {String(rel.FromTableName)}[{String(rel.FromColumnName)}]
                    </span>
                    <span className="text-amber-600 font-semibold px-2">→</span>
                    <span className="font-mono text-slate-800">
                      {String(rel.ToTableName)}[{String(rel.ToColumnName)}]
                    </span>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'powerquery' && (
            <div className="space-y-3">
              {report.model.powerQuery.length === 0 ? (
                <p className="text-xs text-slate-500">No se encontraron scripts de Power Query (M).</p>
              ) : (
                report.model.powerQuery.map((pq, idx) => (
                  <div key={idx} className="rounded-lg border border-slate-200 p-3 bg-slate-50/50">
                    <div className="text-xs font-semibold text-slate-900 mb-1.5">
                      {String(pq.TableName || `Consulta ${idx + 1}`)}
                    </div>
                    <pre className="text-xs font-mono text-slate-700 bg-white border border-slate-200 rounded p-2.5 overflow-x-auto m-0">
                      {String(pq.Expression || '')}
                    </pre>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
