import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, RefreshCw, ShieldAlert, Trash2 } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';

import Alert from '../../components/common/Alert';
import Button from '../../components/common/Button';
import Spinner from '../../components/common/Spinner';
import { useAuth } from '../../hooks/useAuth';
import { knowledgeBaseService } from '../../services/knowledgeBaseService';
import { parseApiError } from '../../utils/errorHandler';
import {
  formatKbDate,
  formatKbFileSize,
  KB_CATEGORY_LABELS,
  KB_STATUS_BADGES,
} from '../../utils/knowledgeBaseUtils';

export default function KnowledgeDocumentDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isAdmin = Boolean(user?.is_staff);

  const [document, setDocument] = useState(null);
  const [isLoading, setIsLoading] = useState(() => isAdmin);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionMessage, setActionMessage] = useState('');
  const [isReprocessing, setIsReprocessing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadDocument = useCallback(async () => {
    if (!isAdmin) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setLoadError('');
    try {
      const data = await knowledgeBaseService.getDocument(id);
      setDocument(data);
    } catch (error) {
      const parsed = parseApiError(error, 'Failed to load knowledge document.');
      setLoadError(parsed.message);
    } finally {
      setIsLoading(false);
    }
  }, [id, isAdmin]);

  useEffect(() => {
    if (!isAdmin) {
      return;
    }
    let cancelled = false;

    async function loadInitial() {
      try {
        const data = await knowledgeBaseService.getDocument(id);
        if (!cancelled) {
          setDocument(data);
          setLoadError('');
        }
      } catch (error) {
        if (!cancelled) {
          const parsed = parseApiError(error, 'Failed to load knowledge document.');
          setLoadError(parsed.message);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    loadInitial();
    return () => {
      cancelled = true;
    };
  }, [id, isAdmin]);

  async function handleRefreshStatus() {
    setActionError('');
    try {
      const statusData = await knowledgeBaseService.getDocumentStatus(id);
      setDocument((prev) => (prev ? { ...prev, ...statusData } : prev));
    } catch (error) {
      const parsed = parseApiError(error, 'Failed to refresh document status.');
      setActionError(parsed.message);
    }
  }

  async function handleReprocess() {
    setIsReprocessing(true);
    setActionError('');
    setActionMessage('');
    try {
      const updated = await knowledgeBaseService.reprocessDocument(id);
      setDocument(updated);
      setActionMessage(`Document reprocessed (${updated.total_chunks} chunks stored).`);
    } catch (error) {
      const parsed = parseApiError(error, 'Failed to reprocess document.');
      setActionError(parsed.message);
      await loadDocument();
    } finally {
      setIsReprocessing(false);
    }
  }

  async function handleDelete() {
    setIsDeleting(true);
    setActionError('');
    try {
      await knowledgeBaseService.deleteDocument(id);
      navigate('/knowledge-base', { replace: true });
    } catch (error) {
      const parsed = parseApiError(error, 'Failed to delete document.');
      setActionError(parsed.message);
      setIsDeleting(false);
    }
  }

  if (!isAdmin) {
    return (
      <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-900">
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
          <div>
            <h1 className="text-lg font-semibold">Administrator Access Required</h1>
            <p className="mt-1 text-sm text-amber-800">
              Only administrators can inspect shared knowledge base documents.
            </p>
          </div>
        </div>
      </section>
    );
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-16">
        <Spinner size="lg" />
      </div>
    );
  }

  if (loadError || !document) {
    return (
      <div className="space-y-4">
        <Link
          to="/knowledge-base"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Knowledge Base</span>
        </Link>
        <Alert variant="error" message={loadError || 'Document not found.'} />
      </div>
    );
  }

  const badge = KB_STATUS_BADGES[document.status] || KB_STATUS_BADGES.PENDING;
  const chunks = Array.isArray(document.chunks) ? document.chunks : [];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <Link
          to="/knowledge-base"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Knowledge Base</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={handleRefreshStatus} className="text-xs">
            Refresh Status
          </Button>
          <Button
            variant="secondary"
            onClick={handleReprocess}
            isLoading={isReprocessing}
            disabled={document.status === 'PROCESSING'}
            className="text-xs"
          >
            {!isReprocessing && <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
            <span>Reprocess</span>
          </Button>
          <Button
            variant="danger"
            onClick={() => setConfirmDelete(true)}
            className="text-xs"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Delete</span>
          </Button>
        </div>
      </div>

      {actionError && <Alert variant="error" message={actionError} />}
      {actionMessage && <Alert variant="success" message={actionMessage} />}

      {confirmDelete && (
        <section
          role="alertdialog"
          aria-labelledby="detail-delete-heading"
          className="rounded-2xl border border-rose-200 bg-rose-50 p-5"
        >
          <h2 id="detail-delete-heading" className="text-base font-semibold text-rose-900">
            Delete Knowledge Document?
          </h2>
          <p className="mt-1 text-sm text-rose-800">
            This will delete <strong>{document.title}</strong> and all {document.total_chunks}{' '}
            vector chunks permanently.
          </p>
          <div className="mt-4 flex items-center gap-3">
            <Button variant="danger" onClick={handleDelete} isLoading={isDeleting}>
              Confirm Delete
            </Button>
            <Button
              variant="secondary"
              onClick={() => setConfirmDelete(false)}
              disabled={isDeleting}
            >
              Cancel
            </Button>
          </div>
        </section>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold text-slate-900">{document.title}</h1>
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${badge.className}`}
          >
            {badge.label}
          </span>
        </div>

        {document.description && (
          <p className="mt-2 text-sm text-slate-600">{document.description}</p>
        )}

        {document.error_message && (
          <div className="mt-4">
            <Alert variant="error" message={document.error_message} />
          </div>
        )}

        <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-slate-100 pt-5 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-xs font-medium text-slate-500">Category</dt>
            <dd className="mt-1 font-medium text-slate-900">
              {KB_CATEGORY_LABELS[document.category] || document.category}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">File</dt>
            <dd className="mt-1 font-medium text-slate-900">
              {document.original_filename} ({document.file_type}, {formatKbFileSize(document.file_size)})
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">Chunks / Model</dt>
            <dd className="mt-1 font-medium text-slate-900">
              {document.total_chunks} chunks · {document.embedding_model || '—'} (
              {document.embedding_dimensions || '—'}d)
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">Uploaded</dt>
            <dd className="mt-1 font-medium text-slate-900">
              {formatKbDate(document.created_at)}
            </dd>
          </div>
        </dl>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">
            Stored Chunks ({document.total_chunks})
          </h2>
          {document.chunks_truncated && (
            <span className="text-xs text-slate-500">
              Showing first {chunks.length} of {document.total_chunks} chunks
            </span>
          )}
        </div>

        {chunks.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
            No chunks stored for this document.
          </div>
        ) : (
          chunks.map((chunk) => (
            <article
              key={chunk.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span className="font-semibold text-slate-700">
                  Chunk #{chunk.chunk_index}
                </span>
                <span>
                  {chunk.token_count} est. tokens · {chunk.embedding_model} ({chunk.embedding_dimensions}d)
                </span>
              </div>
              <p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">
                {chunk.content}
              </p>
            </article>
          ))
        )}
      </section>
    </div>
  );
}
