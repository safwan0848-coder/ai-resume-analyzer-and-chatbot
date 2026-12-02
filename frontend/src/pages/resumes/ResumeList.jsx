import { useCallback, useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FileText,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { useLocation } from 'react-router-dom';

import Alert from '../../components/common/Alert';
import Button from '../../components/common/Button';
import Spinner from '../../components/common/Spinner';
import ResumeCard from '../../components/resumes/ResumeCard';
import ResumeDeleteDialog from '../../components/resumes/ResumeDeleteDialog';
import ResumeReplaceDialog from '../../components/resumes/ResumeReplaceDialog';
import ResumeUploadForm from '../../components/resumes/ResumeUploadForm';
import { resumeService } from '../../services/resumeService';
import { parseApiError } from '../../utils/errorHandler';

export default function ResumeList() {
  const location = useLocation();

  const [resumes, setResumes] = useState([]);
  const [pagination, setPagination] = useState({
    count: 0,
    next: null,
    previous: null,
    page: 1,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [bannerMessage, setBannerMessage] = useState(
    location.state?.successMessage || '',
  );
  const [actionError, setActionError] = useState('');

  const [showUploadForm, setShowUploadForm] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState('');
  const [uploadFieldErrors, setUploadFieldErrors] = useState({});

  const [downloadingId, setDownloadingId] = useState(null);

  const [resumeToReplace, setResumeToReplace] = useState(null);
  const [isReplacing, setIsReplacing] = useState(false);
  const [replaceProgress, setReplaceProgress] = useState(0);
  const [replaceError, setReplaceError] = useState('');

  const [resumeToDelete, setResumeToDelete] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const fetchResumes = useCallback(async (page = 1) => {
    setIsLoading(true);
    setLoadError('');
    try {
      const data = await resumeService.listResumes({ page });
      setResumes(Array.isArray(data.results) ? data.results : []);
      setPagination({
        count: data.count ?? 0,
        next: data.next ?? null,
        previous: data.previous ?? null,
        page,
      });
    } catch (error) {
      const parsed = parseApiError(error, 'Failed to load your resumes.');
      setLoadError(parsed.message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadInitialResumes() {
      try {
        const data = await resumeService.listResumes({ page: 1 });
        if (!cancelled) {
          setResumes(Array.isArray(data.results) ? data.results : []);
          setPagination({
            count: data.count ?? 0,
            next: data.next ?? null,
            previous: data.previous ?? null,
            page: 1,
          });
        }
      } catch (error) {
        if (!cancelled) {
          const parsed = parseApiError(error, 'Failed to load your resumes.');
          setLoadError(parsed.message);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    loadInitialResumes();

    return () => {
      cancelled = true;
    };
  }, []);

  async function handleUpload({ title, file }) {
    setIsUploading(true);
    setUploadProgress(0);
    setUploadError('');
    setUploadFieldErrors({});
    setBannerMessage('');

    try {
      await resumeService.uploadResume({
        title,
        file,
        onUploadProgress: (evt) => {
          if (evt.total) {
            setUploadProgress(Math.round((evt.loaded * 100) / evt.total));
          }
        },
      });
      setShowUploadForm(false);
      setBannerMessage('Resume uploaded successfully.');
      await fetchResumes(1);
    } catch (error) {
      const parsed = parseApiError(error, 'Failed to upload resume.');
      setUploadError(parsed.message);
      setUploadFieldErrors(parsed.fieldErrors);
    } finally {
      setIsUploading(false);
      setUploadProgress(0);
    }
  }

  async function handleDownload(resume) {
    setActionError('');
    setDownloadingId(resume.id);
    try {
      await resumeService.downloadResume(resume);
    } catch (error) {
      const parsed = parseApiError(error, 'Unable to download resume file.');
      setActionError(parsed.message);
    } finally {
      setDownloadingId(null);
    }
  }

  async function handleReplaceConfirm(resume, newFile) {
    setIsReplacing(true);
    setReplaceProgress(0);
    setReplaceError('');
    setBannerMessage('');

    try {
      const updated = await resumeService.replaceResumeFile(resume.id, {
        file: newFile,
        onUploadProgress: (evt) => {
          if (evt.total) {
            setReplaceProgress(Math.round((evt.loaded * 100) / evt.total));
          }
        },
      });
      setResumes((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
      setResumeToReplace(null);
      setBannerMessage(`Replaced file for "${updated.title}".`);
    } catch (error) {
      const parsed = parseApiError(error, 'Failed to replace resume file.');
      setReplaceError(parsed.fieldErrors.file || parsed.message);
    } finally {
      setIsReplacing(false);
      setReplaceProgress(0);
    }
  }

  async function handleDeleteConfirm(resume) {
    setIsDeleting(true);
    setDeleteError('');
    setBannerMessage('');

    try {
      await resumeService.deleteResume(resume.id);
      setResumeToDelete(null);
      setBannerMessage(`Deleted "${resume.title}".`);
      const targetPage =
        resumes.length === 1 && pagination.page > 1
          ? pagination.page - 1
          : pagination.page;
      await fetchResumes(targetPage);
    } catch (error) {
      const parsed = parseApiError(error, 'Failed to delete resume.');
      setDeleteError(parsed.message);
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            My Resumes
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Upload, organize, and manage your PDF and DOCX resume files.
          </p>
        </div>

        <Button
          onClick={() => {
            setUploadError('');
            setUploadFieldErrors({});
            setShowUploadForm((prev) => !prev);
          }}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>{showUploadForm ? 'Close Upload' : 'Upload Resume'}</span>
        </Button>
      </div>

      {bannerMessage && <Alert variant="success" message={bannerMessage} />}
      {actionError && <Alert variant="error" message={actionError} />}

      {showUploadForm && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="mb-4 border-b border-slate-100 pb-3">
            <h2 className="text-base font-semibold text-slate-900">
              Upload a new resume
            </h2>
            <p className="text-xs text-slate-500">
              Accepted formats: PDF or DOCX up to 5 MB.
            </p>
          </div>
          <ResumeUploadForm
            onUpload={handleUpload}
            onCancel={() => setShowUploadForm(false)}
            isSubmitting={isUploading}
            uploadProgress={uploadProgress}
            apiError={uploadError}
            serverFieldErrors={uploadFieldErrors}
          />
        </section>
      )}

      {isLoading ? (
        <div className="rounded-2xl border border-slate-200 bg-white py-14 shadow-xs">
          <Spinner label="Loading your resumes..." />
        </div>
      ) : loadError ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
          <Alert variant="error" message={loadError} />
          <div>
            <Button
              variant="secondary"
              onClick={() => fetchResumes(pagination.page)}
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>Retry</span>
            </Button>
          </div>
        </div>
      ) : resumes.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center shadow-xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
            <FileText className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-slate-900">
            No resumes uploaded yet
          </h2>
          <p className="mx-auto mt-1 max-w-sm text-sm text-slate-600">
            Upload your first PDF or DOCX resume to keep it securely stored and
            ready for upcoming CareerMind AI features.
          </p>
          {!showUploadForm && (
            <div className="mt-5">
              <Button onClick={() => setShowUploadForm(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Upload Resume</span>
              </Button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>
              Showing {resumes.length} of {pagination.count} resume
              {pagination.count === 1 ? '' : 's'}
            </span>
          </div>

          <div className="space-y-3">
            {resumes.map((resume) => (
              <ResumeCard
                key={resume.id}
                resume={resume}
                onDownload={handleDownload}
                onReplace={(item) => {
                  setReplaceError('');
                  setResumeToReplace(item);
                }}
                onDelete={(item) => {
                  setDeleteError('');
                  setResumeToDelete(item);
                }}
                isDownloading={downloadingId === resume.id}
              />
            ))}
          </div>

          {(pagination.previous || pagination.next) && (
            <div className="flex items-center justify-between pt-2">
              <Button
                variant="secondary"
                disabled={!pagination.previous}
                onClick={() => fetchResumes(pagination.page - 1)}
                className="px-3 py-2 text-xs"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                <span>Previous</span>
              </Button>

              <span className="text-xs font-medium text-slate-600">
                Page {pagination.page}
              </span>

              <Button
                variant="secondary"
                disabled={!pagination.next}
                onClick={() => fetchResumes(pagination.page + 1)}
                className="px-3 py-2 text-xs"
              >
                <span>Next</span>
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          )}
        </div>
      )}

      <ResumeReplaceDialog
        key={resumeToReplace?.id || 'replace-closed'}
        resume={resumeToReplace}
        onConfirm={handleReplaceConfirm}
        onCancel={() => {
          if (!isReplacing) {
            setResumeToReplace(null);
            setReplaceError('');
          }
        }}
        isReplacing={isReplacing}
        uploadProgress={replaceProgress}
        error={replaceError}
      />

      <ResumeDeleteDialog
        resume={resumeToDelete}
        onConfirm={handleDeleteConfirm}
        onCancel={() => {
          if (!isDeleting) {
            setResumeToDelete(null);
            setDeleteError('');
          }
        }}
        isDeleting={isDeleting}
        error={deleteError}
      />
    </div>
  );
}
