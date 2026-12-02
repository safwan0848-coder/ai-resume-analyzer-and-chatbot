import { Outlet } from 'react-router-dom';

import BrandLogo from '../components/common/BrandLogo';

export default function AuthLayout() {
  return (
    <div className="flex min-h-screen flex-col justify-center bg-slate-50 px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-md space-y-6">
        <div className="flex justify-center">
          <BrandLogo size="lg" subtitle />
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <Outlet />
        </div>

        <p className="text-center text-xs text-slate-500">
          Protected by JWT authentication &bull; CareerMind AI
        </p>
      </div>
    </div>
  );
}
