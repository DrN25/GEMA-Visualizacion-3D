import { useRef, useState } from 'react';
import { RefreshCw, Trash2, UploadCloud } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';

export default function DataUploadView() {
  const {
    bootstrap,
    project,
    sourceMode,
    isUploading,
    uploadFeedback,
    uploadTabularFiles,
    uploadTopographyFile,
    runSessionAction,
  } = useAppStore();

  const [dragActive, setDragActive] = useState(false);
  const autoInputRef = useRef<HTMLInputElement | null>(null);
  const dxfInputRef = useRef<HTMLInputElement | null>(null);
  const tableInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const summary = bootstrap?.tables_summary;
  const rows = summary?.rows ?? [];
  const totalRecords = summary?.total_records ?? 0;
  const activeLithos = summary?.active_lithos ?? [];

  const handleDrop = (ev: React.DragEvent) => {
    ev.preventDefault();
    setDragActive(false);
    const files = Array.from(ev.dataTransfer.files || []);
    if (!files.length) return;
    if (files.length === 1 && /\.(dxf|xyz)$/i.test(files[0].name)) {
      void uploadTopographyFile(files[0]);
    } else {
      void uploadTabularFiles(files, 'auto');
    }
  };

  const feedbackStyle =
    uploadFeedback?.level === 'success'
      ? 'border-emerald-700/40 bg-emerald-50 text-emerald-950 dark:border-emerald-500/40 dark:bg-emerald-950/60 dark:text-emerald-200'
      : uploadFeedback?.level === 'warning'
      ? 'border-amber-700/40 bg-amber-50 text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/60 dark:text-amber-200'
      : uploadFeedback?.level === 'danger'
      ? 'border-rose-700/40 bg-rose-50 text-rose-950 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-200'
      : 'border-[#0B6BCB]/30 bg-[#E8F3FC] text-[#0F2942] dark:border-[#1E293B] dark:bg-[#090F1D] dark:text-[#E2E8F0]';

  return (
    <div className="space-y-4 view-dashboard text-left">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-black tracking-wide text-slate-100">Carga de Datos</h2>
          <p className="text-xs text-slate-400">
            Importa archivos locales en sesión aislada sin afectar a otros usuarios conectados.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={isUploading}
            onClick={() => void runSessionAction('restore-defaults')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-navy-800 bg-navy-950 hover:bg-navy-850 px-3 py-1.5 text-xs font-bold text-slate-100 disabled:opacity-50"
          >
            <RefreshCw size={13} className={isUploading ? 'animate-spin' : ''} />
            <span>Restaurar base</span>
          </button>
          <button
            type="button"
            disabled={isUploading}
            onClick={() => void runSessionAction('clear-all')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-700/45 bg-rose-50 hover:bg-rose-100 px-3 py-1.5 text-xs font-bold text-rose-900 dark:border-rose-500/40 dark:bg-rose-950/60 dark:hover:bg-rose-900/70 dark:text-rose-200 disabled:opacity-50"
          >
            <Trash2 size={13} />
            <span>Limpiar todo</span>
          </button>
        </div>
      </div>

      {/* Mode Banner */}
      <div className="rounded-xl border border-[#0B6BCB]/30 bg-[#E8F3FC] dark:border-[#1E293B] dark:bg-[#090F1D] px-4 py-2.5 text-xs flex flex-wrap items-center gap-2">
        <span className="font-black text-[#0F2942] dark:text-[#E2E8F0]">
          {sourceMode === 'sql' ? 'BD del Sistema (SQL Server)' : 'Archivos Excel / CSV locales'}
        </span>
        <span className="text-slate-200">· Proyecto activo: <b>{project}</b></span>
        {isUploading && (
          <span className="ml-auto inline-flex items-center gap-1.5 font-bold text-[var(--accent-text)]">
            <span className="w-3 h-3 rounded-full border-2 border-[var(--accent)] dark:border-[#7DD3FC] border-t-transparent animate-spin" />
            Procesando archivo...
          </span>
        )}
      </div>

      {uploadFeedback && (
        <div role="status" className={`rounded-xl border px-4 py-2.5 text-xs font-semibold ${feedbackStyle}`}>
          {uploadFeedback.message}
        </div>
      )}

      {/* Auto-detect Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
        onClick={() => autoInputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') autoInputRef.current?.click();
        }}
        className={`rounded-xl border-2 border-dashed px-4 py-5 text-center cursor-pointer transition-colors ${
          dragActive
            ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
            : 'border-navy-800 bg-navy-950 hover:border-[var(--accent)]'
        }`}
      >
        <input
          ref={autoInputRef}
          type="file"
          multiple
          accept=".xlsx,.xls,.csv,.dxf,.xyz"
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files || []);
            if (files.length) void uploadTabularFiles(files, 'auto');
            e.target.value = '';
          }}
        />
        <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-slate-200">
          <UploadCloud size={18} className="text-[var(--accent-text)]" />
          <span>Arrastrar archivos .xlsx / .csv / .dxf aquí o</span>
          <span className="font-bold text-[var(--accent-text)] underline">seleccionar archivos</span>
          <span className="text-slate-400">(detección automática)</span>
        </div>
      </div>

      {/* Tables Status Card */}
      <div className="surface-card rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-navy-800 bg-navy-900">
          <span className="text-xs font-black uppercase tracking-wider text-slate-100">
            Tablas activas en sesión
          </span>
          <span className="text-xs font-semibold text-slate-300 tabular-nums">
            {totalRecords.toLocaleString('es-PE')} registros totales
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse text-left">
            <thead>
              <tr className="bg-navy-900 text-slate-300 uppercase text-[10.5px] border-b border-navy-800">
                <th className="py-2.5 px-3 font-bold">Tabla / Archivos compatibles</th>
                <th className="py-2.5 px-3 font-bold">Archivo</th>
                <th className="py-2.5 px-3 font-bold">Estado</th>
                <th className="py-2.5 px-3 text-right font-bold">Registros</th>
                <th className="py-2.5 px-3 font-bold">Columnas mapeadas</th>
                <th className="py-2.5 px-3 text-right font-bold">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-navy-800">
              {rows.map((r) => {
                const isTopo = r.key === 'topografia';
                const statusTone =
                  r.status === 'empty'
                    ? 'text-amber-800 dark:text-amber-300'
                    : r.status === 'memory'
                    ? 'text-emerald-800 dark:text-emerald-300'
                    : r.status === 'sql'
                    ? 'text-[var(--accent-text)]'
                    : 'text-indigo-800 dark:text-indigo-300';

                return (
                  <tr key={r.key} className="hover:bg-navy-900/60">
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-slate-100">{r.title}</div>
                      <div className="text-[10.5px] text-slate-400">{r.recognized_files}</div>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-200">{r.filename}</td>
                    <td className={`py-2.5 px-3 font-bold whitespace-nowrap ${statusTone}`}>
                      ● {r.status_label}
                    </td>
                    <td className="py-2.5 px-3 text-right font-bold text-slate-100 tabular-nums whitespace-nowrap">
                      {isTopo
                        ? r.rows_count > 0
                          ? r.sub_count_label
                          : '0'
                        : `${r.rows_count.toLocaleString('es-PE')} ${r.sub_count_label}`}
                    </td>
                    <td className="py-2.5 px-3 text-[11px] text-slate-400" title={r.tooltip}>
                      {r.columns_preview}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center justify-end gap-1.5">
                        {isTopo ? (
                          <input
                            ref={dxfInputRef}
                            type="file"
                            accept=".dxf,.xyz,.csv,.txt"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) void uploadTopographyFile(file);
                              e.target.value = '';
                            }}
                          />
                        ) : (
                          <input
                            ref={(el) => {
                              tableInputRefs.current[r.key] = el;
                            }}
                            type="file"
                            accept=".xlsx,.xls,.csv"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) void uploadTabularFiles([file], r.key);
                              e.target.value = '';
                            }}
                          />
                        )}
                        <button
                          type="button"
                          disabled={isUploading}
                          onClick={() =>
                            isTopo ? dxfInputRef.current?.click() : tableInputRefs.current[r.key]?.click()
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] px-2.5 py-1 text-[11px] font-bold text-white shadow-sm disabled:opacity-50"
                        >
                          <UploadCloud size={12} />
                          <span>Cargar</span>
                        </button>
                        <button
                          type="button"
                          disabled={isUploading || r.rows_count === 0}
                          onClick={() => void runSessionAction(`clear-${r.key}`)}
                          className="inline-flex items-center gap-1 rounded-lg border border-navy-800 bg-navy-900 hover:bg-navy-850 px-2.5 py-1 text-[11px] font-bold text-slate-200 disabled:opacity-45"
                        >
                          <Trash2 size={12} />
                          <span>Limpiar</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Active Lithology Combo Chips */}
      {activeLithos.length > 0 && (
        <div className="surface-card rounded-xl p-4">
          <div className="text-xs font-bold text-slate-100 mb-2.5">
            Combinaciones litológicas activas en sesión (LITO1 | LITO2 | LITO3)
          </div>
          <div className="flex flex-wrap gap-1.5">
            {activeLithos.map((info) => (
              <span
                key={info.combo_key}
                title={info.group}
                className="lito-chip rounded px-2 py-0.5 text-[10.5px] font-bold border"
                style={{
                  backgroundColor: info.bg,
                  color: info.text,
                  borderColor: info.border,
                }}
              >
                {info.combo_key}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
