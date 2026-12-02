import { useRef, useState } from 'react';
import { FileText, UploadCloud, X } from 'lucide-react';

import {
  formatFileSize,
  validateResumeUpload,
} from '../../utils/resumeUtils';
import Alert from '../common/Alert';
import Button from '../common/Button';
import InputField from '../common/InputField';

export default function ResumeUploadForm({
  onUpload,
  onCancel,
  isSubmitting = false,
  uploadProgress = 0,
  apiError = '',
  serverFieldErrors = {},
}) {
  const fileInputRef = useRef(null);
  const [title, setTitle] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [localErrors, setLocalErrors] = useState({});

  const mergedErrors = {
    ...localErrors,
    ...serverFieldErrors,
  };

  function handleFileSelect(file) {
    if (!file) {
      return;
    }
    setSelectedFile(file);
    if (!title.trim() && file.name) {
      const baseTitle = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
      if (baseTitle) {
        setTitle(baseTitle.slice(0, 255));
      }
    }
    setLocalErrors((prev) => ({ ...prev, file: '' }));
  }

  function handleDrop(event) {
    event.preventDefault();
    setIsDragging(false);
    if (isSubmitting) {
      return;
    }
    const droppedFile = event.dataTransfer?.files?.[0];
    if (droppedFile) {
      handleFileSelect(droppedFile);
    }
  }

  function handleClearFile() {
    setSelectedFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }

    const errors = validateResumeUpload({ title, file: selectedFile });
    if (Object.keys(errors).length > 0) {
      setLocalErrors(errors);
      return;
    }

    setLocalErrors({});
    await onUpload({
      title: title.trim(),
      file: selectedFile,
    });
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {apiError && <Alert variant="error" message={apiError} />}

      <InputField
        name="title"
        label="Resume title"
        value={title}
        onChange={(e) => {
          setTitle(e.target.value);
          if (localErrors.title) {
            setLocalErrors((prev) => ({ ...prev, title: '' }));
          }
        }}
        placeholder="e.g. Senior Backend Engineer Resume"
        icon={FileText}
        error={mergedErrors.title}
        disabled={isSubmitting}
        required
      />

      <div className="space-y-1.5">
        <label className="block text-sm font-medium text-slate-800">
          Resume file <span className="text-indigo-600">*</span>
        </label>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (!isSubmitting) {
              setIsDragging(true);
            }
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`rounded-xl border-2 border-dashed p-5 text-center transition-colors ${
            isDragging
              ? 'border-indigo-500 bg-indigo-50/60'
              : mergedErrors.file
                ? 'border-red-300 bg-red-50/30'
                : 'border-slate-300 bg-slate-50/60 hover:border-slate-400'
          }`}
        >
          <input
            ref={fileInputRef}
            id="resume-file-input"
            type="file"
            accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            onChange={(e) => handleFileSelect(e.target.files?.[0] || null)}
            disabled={isSubmitting}
            className="sr-only"
          />

          {selectedFile ? (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-left">
              <div className="flex min-w-0 items-center gap-2.5">
                <FileText className="h-5 w-5 shrink-0 text-indigo-600" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-900">
                    {selectedFile.name}
                  </p>
                  <p className="text-xs text-slate-500">
                    {formatFileSize(selectedFile.size)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleClearFile}
                disabled={isSubmitting}
                aria-label="Remove selected file"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <UploadCloud className="mx-auto h-8 w-8 text-slate-400" aria-hidden="true" />
              <div className="text-sm text-slate-600">
                <label
                  htmlFor="resume-file-input"
                  className="cursor-pointer font-semibold text-indigo-600 hover:text-indigo-700"
                >
                  Choose a file
                </label>{' '}
                or drag and drop it here
              </div>
              <p className="text-xs text-slate-500">
                Supported formats: PDF (.pdf) and DOCX (.docx) &bull; Max size: 5 MB
              </p>
            </div>
          )}
        </div>

        {mergedErrors.file && (
          <p className="text-xs font-medium text-red-600">{mergedErrors.file}</p>
        )}
      </div>

      {isSubmitting && uploadProgress > 0 && (
        <div className="space-y-1">
          <div className="flex justify-between text-xs text-slate-600">
            <span>Uploading resume...</span>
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

      <div className="flex flex-wrap justify-end gap-2.5 pt-2">
        {onCancel && (
          <Button
            type="button"
            variant="secondary"
            onClick={onCancel}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
        )}
        <Button type="submit" isLoading={isSubmitting}>
          {isSubmitting ? 'Uploading...' : 'Upload Resume'}
        </Button>
      </div>
    </form>
  );
}
