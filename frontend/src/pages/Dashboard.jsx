import { ArrowRight, Briefcase, Calendar, FileText, Mail, ShieldCheck, Sparkles, User } from 'lucide-react';
import { Link } from 'react-router-dom';

import { useAuth } from '../hooks/useAuth';

function formatDate(dateString) {
  if (!dateString) {
    return '—';
  }
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export default function Dashboard() {
  const { user } = useAuth();

  const fullName =
    [user?.first_name, user?.last_name].filter(Boolean).join(' ').trim() ||
    'Member';

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Authenticated Session
            </span>
            <h1 className="pt-1 text-2xl font-bold tracking-tight text-slate-900">
              Welcome back, {user?.first_name || fullName}
            </h1>
            <p className="text-sm text-slate-600">
              Your CareerMind AI account is active and ready.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              to="/resumes"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-indigo-700"
            >
              <FileText className="h-4 w-4" aria-hidden="true" />
              <span>My Resumes</span>
            </Link>

            <Link
              to="/jobs"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-xs transition-colors hover:bg-slate-50"
            >
              <Briefcase className="h-4 w-4" aria-hidden="true" />
              <span>Jobs</span>
            </Link>

            <Link
              to="/analyses/new"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm font-semibold text-indigo-700 shadow-xs transition-colors hover:bg-indigo-100"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>Analyze Resume</span>
            </Link>

            <Link
              to="/profile"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-xs transition-colors hover:bg-slate-50"
            >
              <span>View profile</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
              <User className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Account Name
              </p>
              <p className="text-sm font-semibold text-slate-900">{fullName}</p>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
              <Mail className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Email Address
              </p>
              <p className="truncate text-sm font-semibold text-slate-900">
                {user?.email || '—'}
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
              <Calendar className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Member Since
              </p>
              <p className="text-sm font-semibold text-slate-900">
                {formatDate(user?.date_joined)}
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
