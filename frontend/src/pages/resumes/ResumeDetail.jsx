import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Check,
  Clock,
  Download,
  FileText,
  HardDrive,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';

import Alert from '../../components/common/Alert';
import Button from '../../components/common/Button';
import InputField from '../../components/common/InputField';
import Spinner from '../../components/common/Spinner';
import ResumeDeleteDialog from '../../components/resumes/ResumeDeleteDialog';
import ResumeReplaceDialog from '../../components/resumes/ResumeReplaceDialog';
import { resumeService } from '../../services/resumeService';
import { parseApiError } from '../../utils/errorHandler';
import {
  formatFileSize,
  formatResumeDate,
  validateResumeTitle,
} from '../../utils/resumeUtils';

export default function ResumeDetail() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [resume, setResume] = useState(null);
  const [title, setTitle] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [titleError, setTitleError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const [isDownloading, setIsDownloading] = useState(false);
  const [actionError, setActionError] = useState('');

  const [showReplaceDialog, setShowReplaceDialog] = useState(false);
  const [isReplacing, setIsReplacing] = useState(false);
  const [replaceProgress, setReplaceProgress] = useState(0);
  const [replaceError, setReplaceError] = useState('');

  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const fetchDetail = useCallback(async () => {
    setIsLoading(true);
    setLoadError('');
    try {
      const data = await resumeService.getResume(id);
      setResume(data);
      setTitle(data.title || '');
    } catch (error) {
      const parsed = parseApiError(error, 'Resume not found.');
      setLoadError(parsed.message);
    } finally {
      setIsLoading(false);
    }
  }, [id]);

  useEffect(() => {
    let cancelled = false;

    async function loadInitialDetail() {
      try {
        const data = await resumeService.getResume(id);
        if (!cancelled) {
          setResume(data);
          setTitle(data.title || '');
        }
      } catch (error) {
        if (!cancelled) {
          const parsed = parseApiError(error, 'Resume not found.');
          setLoadError(parsed.message);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    loadInitialDetail();

    return () => {
      cancelled = true;
    };
  }, [id]);

  async function handleUpdateTitle(event) {
    event.preventDefault();
    setSaveError('');
    setSuccessMessage('');

    const error = validateResumeTitle(title);
    if (error) {
      setTitleError(error);
      return;
    }

    setIsSaving(true);
    try {
      const updated = await resumeService.updateResume(id, {
        title: title.trim(),
      });
      setResume(updated);
      setTitle(updated.title || '');
      setSuccessMessage('Resume title updated.');
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to update resume title.');
      setTitleError(parsed.fieldErrors.title || '');
      setSaveError(parsed.message);
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDownload() {
    if (!resume) {
      return;
    }
    setActionError('');
    setIsDownloading(true);
    try {
      await resumeService.downloadResume(resume);
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to download resume file.');
      setActionError(parsed.message);
    } finally {
      setIsDownloading(false);
    }
  }

  async function handleReplaceConfirm(targetResume, newFile) {
    setIsReplacing(true);
    setReplaceProgress(0);
    setReplaceError('');
    setSuccessMessage('');

    try {
      const updated = await resumeService.replaceResumeFile(targetResume.id, {
        file: newFile,
        onUploadProgress: (evt) => {
          if (evt.total) {
            setReplaceProgress(Math.round((evt.loaded * 100) / evt.total));
          }
        },
      });
      setResume(updated);
      setShowReplaceDialog(false);
      setSuccessMessage('Resume file replaced successfully.');
    } catch (err) {
      const parsed = parseApiError(err, 'Failed to replace resume file.');
      setReplaceError(parsed.fieldErrors.file || parsed.message);
    } finally {
      setIsReplacing(false);
      setReplaceProgress(0);
    }
  }

  async function handleDeleteConfirm(targetResume) {
    setIsDeleting(true);
    setDeleteError('');
    try {
      await resumeService.deleteResume(targetResume.id);
      navigate('/resumes', {
        replace: true,
        state: { successMessage: `Deleted "${targetResume.title}".` },
      });
    } catch (err) {
      const parsed = parseApiError(err, 'Failed to delete resume.');
      setDeleteError(parsed.message);
      setIsDeleting(false);
    }
  }

  if (isLoading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white py-14 shadow-xs">
        <Spinner label="Loading resume details..." />
      </div>
    );
  }

  if (loadError || !resume) {
    return (
      <div className="space-y-4">
        <Link
          to="/resumes"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to My Resumes</span>
        </Link>
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
          <Alert variant="error" message={loadError || 'Resume not found.'} />
          <Button variant="secondary" onClick={fetchDetail}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Retry</span>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="space-y-1">
          <Link
            to="/resumes"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to My Resumes</span>
          </Link>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {resume.title}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="secondary"
            onClick={handleDownload}
            isLoading={isDownloading}
          >
            {!isDownloading && <Download className="h-4 w-4" aria-hidden="true" />}
            <span>Download</span>
          </Button>

          <Button
            variant="secondary"
            onClick={() => {
              setReplaceError('');
              setShowReplaceDialog(true);
            }}
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Replace File</span>
          </Button>

          <Button
            variant="secondary"
            onClick={() => {
              setDeleteError('');
              setShowDeleteDialog(true);
            }}
            className="border-red-200 text-red-700 hover:bg-red-50"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>Delete</span>
          </Button>
        </div>
      </div>

      {successMessage && <Alert variant="success" message={successMessage} />}
      {actionError && <Alert variant="error" message={actionError} />}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-1">
          <h2 className="border-b border-slate-100 pb-3 text-base font-semibold text-slate-900">
            File Information
          </h2>
          <dl className="mt-4 space-y-4 text-sm">
            <div className="flex items-start gap-3">
              <FileText className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              <div className="min-w-0">
                <dt className="text-xs font-medium text-slate-500">Original filename</dt>
                <dd className="break-all font-medium text-slate-900">
                  {resume.original_filename}
                </dd>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <HardDrive className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              <div>
                <dt className="text-xs font-medium text-slate-500">Format &amp; Size</dt>
                <dd className="font-medium text-slate-900">
                  {resume.file_type} &bull; {formatFileSize(resume.file_size)}
                </dd>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              <div>
                <dt className="text-xs font-medium text-slate-500">Uploaded</dt>
                <dd className="font-medium text-slate-900">
                  {formatResumeDate(resume.created_at, true)}
                </dd>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              <div>
                <dt className="text-xs font-medium text-slate-500">Last updated</dt>
                <dd className="font-medium text-slate-900">
                  {formatResumeDate(resume.updated_at, true)}
                </dd>
              </div>
            </div>
          </dl>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-2">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-base font-semibold text-slate-900">
              Update Metadata
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Rename this resume without modifying the uploaded file.
            </p>
          </div>

          <form onSubmit={handleUpdateTitle} noValidate className="mt-5 space-y-4">
            {saveError && <Alert variant="error" message={saveError} />}

            <InputField
              name="title"
              label="Resume title"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (titleError) {
                  setTitleError('');
                }
                if (successMessage) {
                  setSuccessMessage('');
                }
              }}
              placeholder="Resume title"
              icon={FileText}
              error={titleError}
              disabled={isSaving}
              required
            />

            <div className="flex justify-end pt-2">
              <Button type="submit" isLoading={isSaving}>
                {!isSaving && <Check className="h-4 w-4" aria-hidden="true" />}
                <span>{isSaving ? 'Saving...' : 'Save title'}</span>
              </Button>
            </div>
          </form>
        </section>
      </div>

      <ResumeReplaceDialog
        key={showReplaceDialog ? resume.id : 'replace-closed'}
        resume={showReplaceDialog ? resume : null}
        onConfirm={handleReplaceConfirm}
        onCancel={() => {
          if (!isReplacing) {
            setShowReplaceDialog(false);
            setReplaceError('');
          }
        }}
        isReplacing={isReplacing}
        uploadProgress={replaceProgress}
        error={replaceError}
      />

      <ResumeDeleteDialog
        resume={showDeleteDialog ? resume : null}
        onConfirm={handleDeleteConfirm}
        onCancel={() => {
          if (!isDeleting) {
            setShowDeleteDialog(false);
            setDeleteError('');
          }
        }}
        isDeleting={isDeleting}
        error={deleteError}
      />
    </div>
  );
}
