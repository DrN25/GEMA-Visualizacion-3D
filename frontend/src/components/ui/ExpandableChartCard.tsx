import { useState, type ReactNode } from 'react';
import { Maximize2 } from 'lucide-react';
import ChartModal from './ChartModal';

interface ExpandableChartCardProps {
  title: string;
  modalTitle?: string;
  subtitle?: string;
  badges?: ReactNode;
  footer?: ReactNode;
  headerExtra?: ReactNode;
  children: ReactNode;
  renderModalContent: () => ReactNode;
  className?: string;
}

export default function ExpandableChartCard({
  title,
  modalTitle,
  subtitle,
  badges,
  footer,
  headerExtra,
  children,
  renderModalContent,
  className = '',
}: ExpandableChartCardProps) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <section className={`surface-card rounded-xl overflow-hidden flex flex-col ${className}`}>
        <div className="px-3.5 py-2.5 border-b border-navy-800 bg-navy-900 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-100 truncate">
              {title}
            </h3>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {headerExtra}
            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-label={`Ampliar ${title} en pantalla completa`}
              title="Ver en pantalla completa"
              className="w-7 h-7 grid place-items-center rounded-lg border border-navy-800 bg-navy-950 text-slate-200 hover:bg-[var(--accent)] hover:text-white hover:border-[var(--accent)] shadow-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
            >
              <Maximize2 size={14} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="p-3 flex-1">{children}</div>
      </section>

      <ChartModal
        open={open}
        onClose={() => setOpen(false)}
        title={modalTitle || title}
        subtitle={subtitle}
        badges={badges}
        footer={footer}
      >
        {renderModalContent()}
      </ChartModal>
    </>
  );
}
