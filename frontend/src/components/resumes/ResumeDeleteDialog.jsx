import { AlertTriangle } from 'lucide-react';

import Alert from '../common/Alert';
import Button from '../common/Button';

export default function ResumeDeleteDialog({
  resume,
  onConfirm,
  onCancel,
  isDeleting = false,
  error = '',
}) {
  if (!resume) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-resume-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-lg">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-600">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h2
              id="delete-resume-title"
              className="text-lg font-semibold text-slate-900"
            >
              Delete resume
            </h2>
            <p className="text-sm text-slate-600">
              Are you sure you want to delete{' '}
              <span className="font-semibold text-slate-900">{resume.title}</span>{' '}
              ({resume.original_filename})? This action permanently removes the file
              and cannot be undone.
            </p>
          </div>
        </div>

        {error && <Alert variant="error" message={error} className="mt-4" />}

        <div className="mt-6 flex justify-end gap-2.5">
          <Button
            variant="secondary"
            onClick={onCancel}
            disabled={isDeleting}
          >
            Cancel
          </Button>
          <Button
            variant="danger"
            onClick={() => onConfirm(resume)}
            isLoading={isDeleting}
          >
            {isDeleting ? 'Deleting...' : 'Delete resume'}
          </Button>
        </div>
      </div>
    </div>
  );
}
