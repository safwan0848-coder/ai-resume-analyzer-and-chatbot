import { Sparkles } from 'lucide-react';

export default function BrandLogo({ size = 'md', subtitle = false }) {
  const iconBoxSize = size === 'lg' ? 'h-10 w-10 rounded-xl' : 'h-9 w-9 rounded-lg';
  const iconSize = size === 'lg' ? 'h-5 w-5' : 'h-4 w-4';
  const titleSize = size === 'lg' ? 'text-xl' : 'text-lg';

  return (
    <div className="flex items-center gap-2.5">
      <div
        className={`${iconBoxSize} flex items-center justify-center bg-indigo-600 text-white shadow-sm`}
      >
        <Sparkles className={iconSize} aria-hidden="true" />
      </div>
      <div className="leading-tight">
        <span className={`${titleSize} font-semibold tracking-tight text-slate-900`}>
          CareerMind <span className="text-indigo-600">AI</span>
        </span>
        {subtitle && (
          <p className="text-xs font-medium text-slate-500">
            Career Development Platform
          </p>
        )}
      </div>
    </div>
  );
}
