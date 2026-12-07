import { useEffect, useRef, type ReactNode } from 'react';
import { Download, Image as ImageIcon, X } from 'lucide-react';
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
        className="fixed inset-0 bg-[#071324]/75 backdrop-blur-sm"
        aria-hidden="true"
      />

      {/* Dialog */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative z-10 w-[96vw] max-w-6xl max-h-[92vh] surface-card rounded-2xl shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Marine Navy Modal Header */}
        <div className="bg-[#0F2942] px-4 sm:px-6 py-3.5 text-white border-b border-[#1E3A5F] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-black tracking-wide truncate">{title}</h3>
            {subtitle && <p className="text-xs text-[#BFDBFE] font-medium truncate mt-0.5">{subtitle}</p>}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => void downloadChartPng(contentRef.current, title, darkMode)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#60A5FA]/60 bg-[#1D4ED8] hover:bg-[#2563EB] px-3 py-1.5 text-xs font-bold text-white shadow-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
            >
              <ImageIcon size={14} aria-hidden="true" />
              <span>Descargar PNG</span>
            </button>
            <button
              type="button"
              onClick={() => downloadChartSvg(contentRef.current, title, darkMode)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-[#163659] hover:bg-[#1E4775] px-3 py-1.5 text-xs font-bold text-white transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
            >
              <Download size={14} aria-hidden="true" />
              <span>SVG</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar pantalla completa"
              className="inline-flex items-center gap-1 rounded-lg border border-white/25 bg-[#091A2E] hover:bg-[#B91C1C] hover:border-[#FCA5A5] px-2.5 py-1.5 text-xs font-bold text-white transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
            >
              <X size={15} aria-hidden="true" />
              <span className="hidden sm:inline">Cerrar (Esc)</span>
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
        <div ref={contentRef} className="flex-1 overflow-y-auto p-4 sm:p-6 bg-navy-950">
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
