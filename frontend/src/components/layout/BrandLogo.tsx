interface BrandLogoProps {
  onClick: () => void;
}

export default function BrandLogo({ onClick }: BrandLogoProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-2.5 text-left group min-w-0 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38BDF8]"
    >
      <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-[#0369A1] to-[#006AE6] flex items-center justify-center shadow-md group-hover:scale-105 transition-transform shrink-0">
        {/* Ícono geométrico minimalista: cubo isométrico 3D con eje de sondaje */}
        <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" aria-hidden="true">
          <path
            d="M12 3.2L19.6 7.6V16.4L12 20.8L4.4 16.4V7.6L12 3.2Z"
            stroke="#FFFFFF"
            strokeWidth="1.65"
            strokeLinejoin="round"
          />
          <path
            d="M4.4 7.6L12 12L19.6 7.6M12 12V20.8"
            stroke="#7DD3FC"
            strokeWidth="1.45"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <line
            x1="8.6"
            y1="5.6"
            x2="15.4"
            y2="18.4"
            stroke="#FFFFFF"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
        </svg>
      </div>
      <div className="min-w-0">
        <h1 className="font-black text-xs tracking-wide text-white uppercase leading-none">
          Ensayos Especiales
        </h1>
        <p className="text-[11px] text-[#38BDF8] font-bold tracking-wide truncate mt-1 leading-none">
          Visualización 3D
        </p>
      </div>
    </button>
  );
}
