import {
  Calendar,
  Download,
  Eye,
  FileText,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { Link } from 'react-router-dom';

import { formatFileSize, formatResumeDate } from '../../utils/resumeUtils';
import Button from '../common/Button';

export default function ResumeCard({
  resume,
  onDownload,
  onReplace,
  onDelete,
  isDownloading = false,
}) {
  return (
    <article className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition-shadow hover:shadow-sm sm:flex-row sm:items-center">
      <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
            <FileText className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <Link
              to={`/resumes/${resume.id}`}
              className="block truncate text-base font-semibold text-slate-900 hover:text-indigo-700"
            >
              {resume.title}
            </Link>
            <p className="truncate text-xs text-slate-500">
              {resume.original_filename}
            </p>
          </div>
          <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
            {resume.file_type}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
          <span>Size: {formatFileSize(resume.file_size)}</span>
          <span className="inline-flex items-center gap-1">
            <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
            Uploaded {formatResumeDate(resume.created_at)}
          </span>
          <span>Updated {formatResumeDate(resume.updated_at)}</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Link
          to={`/resumes/${resume.id}`}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-xs transition-colors hover:bg-slate-50"
        >
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Details</span>
        </Link>

        <Button
          variant="secondary"
          onClick={() => onDownload(resume)}
          isLoading={isDownloading}
          className="px-3 py-2 text-xs"
        >
          {!isDownloading && <Download className="h-3.5 w-3.5" aria-hidden="true" />}
          <span>Download</span>
        </Button>

        <Button
          variant="secondary"
          onClick={() => onReplace(resume)}
          className="px-3 py-2 text-xs"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Replace</span>
        </Button>

        <Button
          variant="secondary"
          onClick={() => onDelete(resume)}
          className="border-red-200 px-3 py-2 text-xs text-red-700 hover:bg-red-50"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Delete</span>
        </Button>
      </div>
    </article>
  );
}
