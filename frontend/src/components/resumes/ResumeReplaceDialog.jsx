import { useState } from 'react';
import { FileText, RefreshCw, UploadCloud } from 'lucide-react';

import {
  formatFileSize,
  validateResumeFileSelection,
} from '../../utils/resumeUtils';
import Alert from '../common/Alert';
import Button from '../common/Button';

export default function ResumeReplaceDialog({
  resume,
  onConfirm,
  onCancel,
  isReplacing = false,
  uploadProgress = 0,
  error = '',
}) {
  const [selectedFile, setSelectedFile] = useState(null);
  const [validationError, setValidationError] = useState('');

  if (!resume) {
    return null;
  }

  function handleFileChange(event) {
    const file = event.target.files?.[0] || null;
    setSelectedFile(file);
    setValidationError('');
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (isReplacing) {
      return;
    }

    const fileError = validateResumeFileSelection(selectedFile);
    if (fileError) {
      setValidationError(fileError);
      return;
    }

    await onConfirm(resume, selectedFile);
  }

  function handleCancel() {
    setSelectedFile(null);
    setValidationError('');
    onCancel();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="replace-resume-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-lg">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
            <RefreshCw className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h2
              id="replace-resume-title"
              className="text-lg font-semibold text-slate-900"
            >
              Replace resume file
            </h2>
            <p className="text-sm text-slate-600">
              Select a new PDF or DOCX file for{' '}
              <span className="font-semibold text-slate-900">{resume.title}</span>.
              Current file: <span className="font-medium">{resume.original_filename}</span>.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {error && <Alert variant="error" message={error} />}

          <div className="rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-4 text-center">
            <input
              id="replace-file-input"
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={handleFileChange}
              disabled={isReplacing}
              className="sr-only"
            />
            {selectedFile ? (
              <div className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-left">
                <FileText className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-900">
                    {selectedFile.name}
                  </p>
                  <p className="text-xs text-slate-500">
                    {formatFileSize(selectedFile.size)}
                  </p>
                </div>
                <label
                  htmlFor="replace-file-input"
                  className="cursor-pointer text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                >
                  Change
                </label>
              </div>
            ) : (
              <div className="space-y-1.5">
                <UploadCloud className="mx-auto h-7 w-7 text-slate-400" aria-hidden="true" />
                <div>
                  <label
                    htmlFor="replace-file-input"
                    className="cursor-pointer text-sm font-semibold text-indigo-600 hover:text-indigo-700"
                  >
                    Choose replacement file
                  </label>
                </div>
                <p className="text-xs text-slate-500">
                  PDF (.pdf) or DOCX (.docx) &bull; Max 5 MB
                </p>
              </div>
            )}
          </div>

          {validationError && (
            <p className="text-xs font-medium text-red-600">{validationError}</p>
          )}

          {isReplacing && uploadProgress > 0 && (
            <div className="space-y-1">
              <div className="flex justify-between text-xs text-slate-600">
                <span>Uploading replacement...</span>
                <span>{uploadProgress}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full bg-indigo-600 transition-all duration-150"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2.5 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={handleCancel}
              disabled={isReplacing}
            >
              Cancel
            </Button>
            <Button type="submit" isLoading={isReplacing}>
              {isReplacing ? 'Replacing...' : 'Replace File'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
