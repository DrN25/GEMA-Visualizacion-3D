import { useEffect, useRef, type ReactNode } from 'react';
import { Download, X } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { downloadChartPng, downloadChartSvg } from '../../utils/chartExport';

interface ChartModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  badges?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}

export default function ChartModal({
  open,
  onClose,
  title,
  subtitle,
  badges,
  children,
  footer,
}: ChartModalProps) {
  const darkMode = useAppStore((s) => s.darkMode);
  const contentRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-2 sm:p-5">
      {/* Backdrop */}
      <div
        onClick={onClose}
        className="fixed inset-0 bg-[#02040A]/75 backdrop-blur-sm"
        aria-hidden="true"
      />

      {/* Dialog (sin borde blanco alrededor de la cabecera oscura) */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative z-10 w-[96vw] max-w-6xl max-h-[92vh] bg-white dark:bg-[#090F1D] border-0 ring-1 ring-black/25 dark:ring-white/10 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="bg-[#0F2942] dark:bg-[#0B1426] px-4 sm:px-6 py-3.5 text-white border-b border-black/15 dark:border-[#1E293B] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-black tracking-wide truncate text-white">{title}</h3>
            {subtitle && (
              <p className="text-xs text-[#CBD5E1] font-medium truncate mt-0.5">{subtitle}</p>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => void downloadChartPng(contentRef.current, title, darkMode)}
              title="Descargar gráfico como PNG"
              aria-label="Descargar gráfico PNG"
              className="inline-flex items-center gap-1.5 rounded-lg border-0 bg-white/15 hover:bg-white/25 px-2.5 py-1.5 text-xs font-bold text-white transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
            >
              <Download size={13} aria-hidden="true" />
              <span>PNG</span>
            </button>
            <button
              type="button"
              onClick={() => downloadChartSvg(contentRef.current, title, darkMode)}
              title="Descargar gráfico como SVG"
              aria-label="Descargar gráfico SVG"
              className="inline-flex items-center gap-1.5 rounded-lg border-0 bg-white/15 hover:bg-white/25 px-2.5 py-1.5 text-xs font-bold text-white transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
            >
              <Download size={13} aria-hidden="true" />
              <span>SVG</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Cerrar (Esc)"
              aria-label="Cerrar pantalla completa"
              className="w-8 h-8 grid place-items-center rounded-lg border-0 bg-white/10 hover:bg-rose-700 text-white transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Optional KPI / Legend Strip */}
        {badges && (
          <div className="px-4 sm:px-6 py-2.5 border-b border-navy-800 bg-navy-900 flex flex-wrap items-center gap-2 shrink-0">
            {badges}
          </div>
        )}

        {/* Enlarged Chart Canvas */}
        <div ref={contentRef} className="flex-1 overflow-y-auto p-4 sm:p-6 bg-white dark:bg-[#090F1D]">
          {children}
        </div>

        {footer && (
          <div className="px-4 sm:px-6 py-2.5 border-t border-navy-800 bg-navy-900 text-xs text-slate-300 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
