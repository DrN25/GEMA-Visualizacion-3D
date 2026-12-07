import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface FloatingTooltipProps {
  visible: boolean;
  clientX: number;
  clientY: number;
  borderColor?: string;
  children: ReactNode;
}

/**
 * Tooltip renderizado vía Portal sobre document.body con position:fixed,
 * reubicación automática para evitar recorte en bordes y separación del cursor.
 */
export default function FloatingTooltip({
  visible,
  clientX,
  clientY,
  borderColor,
  children,
}: FloatingTooltipProps) {
  const tipRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ left: number; top: number }>({
    left: clientX + 16,
    top: clientY + 16,
  });

  useLayoutEffect(() => {
    if (!visible || !tipRef.current || typeof window === 'undefined') return;
    const rect = tipRef.current.getBoundingClientRect();
    const gap = 16;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let left = clientX + gap;
    if (left + rect.width > vw - 12) {
      left = clientX - rect.width - gap;
    }
    left = Math.max(8, Math.min(left, vw - rect.width - 8));

    let top = clientY + gap;
    if (top + rect.height > vh - 12) {
      top = clientY - rect.height - gap;
    }
    top = Math.max(8, Math.min(top, vh - rect.height - 8));

    setCoords({ left, top });
  }, [visible, clientX, clientY, children]);

  if (!visible || typeof document === 'undefined') return null;

  return createPortal(
    <div
      ref={tipRef}
      role="tooltip"
      className="pointer-events-none fixed z-[9999] max-w-[260px] rounded-lg border bg-white/95 dark:bg-[#090F1D]/95 px-2.5 py-2 text-[11px] leading-snug text-[#0F172A] dark:text-[#F1F5F9] shadow-xl backdrop-blur"
      style={{
        left: `${coords.left}px`,
        top: `${coords.top}px`,
        borderColor: borderColor || 'rgba(148, 163, 184, 0.45)',
      }}
    >
      {children}
    </div>,
    document.body,
  );
}
