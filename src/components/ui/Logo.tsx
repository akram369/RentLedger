import React from 'react';

interface LogoProps {
  size?: 'sm' | 'md' | 'lg';
  light?: boolean;
  showSubtitle?: boolean;
}

/**
 * RentLedger brand logo: minimal house silhouette combined with a rupee (₹) symbol.
 */
export const Logo: React.FC<LogoProps> = ({ size = 'md', light = false, showSubtitle = false }) => {
  const iconBox = size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-12 w-12' : 'h-9 w-9';
  const textSize = size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-lg';

  return (
    <div className="flex items-center gap-2.5 select-none">
      <div
        className={`${iconBox} flex shrink-0 items-center justify-center rounded-lg ${
          light ? 'bg-white/15 ring-1 ring-white/25' : 'bg-slate-900 shadow-sm'
        }`}
      >
        <svg
          viewBox="0 0 32 32"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={size === 'sm' ? 'h-5 w-5' : size === 'lg' ? 'h-7 w-7' : 'h-5 w-5'}
          aria-hidden="true"
        >
          {/* Minimal house roofline & walls */}
          <path
            d="M4.5 14.5L16 5L27.5 14.5"
            stroke="#FFFFFF"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M7.5 13V25C7.5 26.1046 8.39543 27 9.5 27H22.5C23.6046 27 24.5 26.1046 24.5 25V13"
            stroke="#FFFFFF"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Clean rupee symbol inside the house */}
          <path
            d="M12.5 14.2H19.5M12.5 17.4H19.5M14.5 14.2C16.8 14.2 17.8 15.3 17.8 17.1C17.8 19.1 16.4 20.1 13.8 20.1H12.8L17.9 24.2"
            stroke="#34D399"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
      <div className="leading-tight">
        <div
          className={`${textSize} font-bold tracking-tight ${
            light ? 'text-white' : 'text-slate-900'
          }`}
        >
          Rent<span className={light ? 'text-emerald-300' : 'text-blue-800'}>Ledger</span>
        </div>
        {showSubtitle && (
          <div className={`text-[11px] font-medium ${light ? 'text-slate-300' : 'text-slate-500'}`}>
            Smart Rent Management
          </div>
        )}
      </div>
    </div>
  );
};
