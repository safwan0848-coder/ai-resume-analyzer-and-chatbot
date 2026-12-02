import { Loader2 } from 'lucide-react';

export default function Spinner({ label = 'Loading...', fullScreen = false }) {
  const content = (
    <div
      className="flex flex-col items-center justify-center gap-3 text-slate-600"
      role="status"
      aria-live="polite"
    >
      <Loader2 className="h-6 w-6 animate-spin text-indigo-600" aria-hidden="true" />
      <span className="text-sm font-medium">{label}</span>
    </div>
  );

  if (fullScreen) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        {content}
      </div>
    );
  }

  return content;
}
