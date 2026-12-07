interface BrandLogoProps {
  onClick: () => void;
}

export default function BrandLogo({ onClick }: BrandLogoProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-2.5 text-left group min-w-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#60A5FA] rounded-lg"
    >
      <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-[#0B1E36] via-[#1B4978] to-[#2563EB] border border-white/20 flex items-center justify-center shadow-lg group-hover:scale-105 transition-transform shrink-0">
        {/* Icono representativo: sondaje/testigo geológico 3D con disco de ensayo y trazas estratigráficas */}
        <svg viewBox="0 0 28 28" className="w-5 h-5" fill="none" aria-hidden="true">
          <path d="M4 19.5C8 22 20 22 24 19.5" stroke="#93C5FD" strokeWidth="1.6" strokeLinecap="round" opacity="0.7" />
          <path d="M5 13.5C9.5 16 18.5 16 23 13.5" stroke="#DBEAFE" strokeWidth="1.4" strokeLinecap="round" opacity="0.6" />
          <line x1="11" y1="5" x2="17" y2="23" stroke="#FFFFFF" strokeWidth="2.8" strokeLinecap="round" />
          <ellipse cx="14" cy="14" rx="6.2" ry="2.1" transform="rotate(-18 14 14)" stroke="#FBBF24" strokeWidth="1.7" />
          <circle cx="11" cy="5" r="2.2" fill="#38BDF8" stroke="#FFFFFF" strokeWidth="1.1" />
        </svg>
      </div>
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <h1 className="font-black text-xs tracking-wide text-white uppercase leading-none">
            Ensayos
          </h1>
          <span className="text-[9px] px-1.5 py-0.5 rounded font-mono font-bold bg-[#1D4ED8] text-white border border-[#60A5FA]/50 shrink-0 leading-none">
            2.0
          </span>
        </div>
        <p className="text-[11px] text-[#BFDBFE] font-bold tracking-wide truncate mt-1 leading-none">
          Visualización 3D
        </p>
      </div>
    </button>
  );
}
