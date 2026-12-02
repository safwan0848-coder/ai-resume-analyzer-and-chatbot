import { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Eye,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { Link } from 'react-router-dom';

import Alert from '../../components/common/Alert';
import Button from '../../components/common/Button';
import Spinner from '../../components/common/Spinner';
import { useAuth } from '../../hooks/useAuth';
import { knowledgeBaseService } from '../../services/knowledgeBaseService';
import { parseApiError } from '../../utils/errorHandler';
import {
  formatKbDate,
  formatKbFileSize,
  KB_CATEGORIES,
  KB_CATEGORY_LABELS,
  KB_STATUS_BADGES,
} from '../../utils/knowledgeBaseUtils';

export default function KnowledgeDocumentList() {
  const { user } = useAuth();
  const isAdmin = Boolean(user?.is_staff);

  const [documents, setDocuments] = useState([]);
  const [pagination, setPagination] = useState({
    count: 0,
    next: null,
    previous: null,
    page: 1,
  });
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [isLoading, setIsLoading] = useState(() => isAdmin);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionMessage, setActionMessage] = useState('');
  const [reprocessingId, setReprocessingId] = useState(null);
  const [confirmDeleteDoc, setConfirmDeleteDoc] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const fetchDocuments = useCallback(
    async (page = 1) => {
      if (!isAdmin) {
        setIsLoading(false);
        return;
      }
      setIsLoading(true);
      setLoadError('');
      try {
        const data = await knowledgeBaseService.listDocuments({
          page,
          status: statusFilter,
          category: categoryFilter,
        });
        setDocuments(Array.isArray(data.results) ? data.results : []);
        setPagination({
          count: data.count ?? 0,
          next: data.next ?? null,
          previous: data.previous ?? null,
          page,
        });
      } catch (error) {
        const parsed = parseApiError(error, 'Failed to load knowledge documents.');
        setLoadError(parsed.message);
      } finally {
        setIsLoading(false);
      }
    },
    [isAdmin, statusFilter, categoryFilter]
  );

  useEffect(() => {
    if (!isAdmin) {
      return;
    }
    let cancelled = false;

    async function loadInitial() {
      try {
        const data = await knowledgeBaseService.listDocuments({
          page: 1,
          status: statusFilter,
          category: categoryFilter,
        });
        if (!cancelled) {
          setDocuments(Array.isArray(data.results) ? data.results : []);
          setPagination({
            count: data.count ?? 0,
            next: data.next ?? null,
            previous: data.previous ?? null,
            page: 1,
          });
          setLoadError('');
        }
      } catch (error) {
        if (!cancelled) {
          const parsed = parseApiError(error, 'Failed to load knowledge documents.');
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
  }, [isAdmin, statusFilter, categoryFilter]);

  async function handleReprocess(docId) {
    setReprocessingId(docId);
    setActionError('');
    setActionMessage('');
    try {
      const updated = await knowledgeBaseService.reprocessDocument(docId);
      setDocuments((prev) => prev.map((doc) => (doc.id === docId ? updated : doc)));
      setActionMessage(`Reprocessed "${updated.title}" (${updated.total_chunks} chunks).`);
    } catch (error) {
      const parsed = parseApiError(error, 'Failed to reprocess document.');
      setActionError(parsed.message);
      await fetchDocuments(pagination.page);
    } finally {
      setReprocessingId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!confirmDeleteDoc) {
      return;
    }
    setIsDeleting(true);
    setActionError('');
    setActionMessage('');
    try {
      await knowledgeBaseService.deleteDocument(confirmDeleteDoc.id);
      const deletedTitle = confirmDeleteDoc.title;
      setConfirmDeleteDoc(null);
      setActionMessage(`Deleted "${deletedTitle}" and its vector chunks.`);
      await fetchDocuments(pagination.page);
    } catch (error) {
      const parsed = parseApiError(error, 'Failed to delete document.');
      setActionError(parsed.message);
    } finally {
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
              Only administrators can view, upload, or manage shared career knowledge documents.
            </p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Career Knowledge Base
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Manage shared career reference documents, text chunks, and pgvector embeddings.
          </p>
        </div>

        <Link
          to="/knowledge-base/upload"
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Upload Document</span>
        </Link>
      </div>

      <section className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div>
          <label htmlFor="kb-status-filter" className="sr-only">
            Filter by status
          </label>
          <select
            id="kb-status-filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
          >
            <option value="">All Statuses</option>
            <option value="COMPLETED">Completed</option>
            <option value="FAILED">Failed</option>
            <option value="PROCESSING">Processing</option>
            <option value="PENDING">Pending</option>
          </select>
        </div>

        <div>
          <label htmlFor="kb-category-filter" className="sr-only">
            Filter by category
          </label>
          <select
            id="kb-category-filter"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
          >
            <option value="">All Categories</option>
            {KB_CATEGORIES.map((cat) => (
              <option key={cat.value} value={cat.value}>
                {cat.label}
              </option>
            ))}
          </select>
        </div>
      </section>

      {loadError && <Alert variant="error" message={loadError} />}
      {actionError && <Alert variant="error" message={actionError} />}
      {actionMessage && <Alert variant="success" message={actionMessage} />}

      {confirmDeleteDoc && (
        <section
          role="alertdialog"
          aria-labelledby="delete-doc-title"
          className="rounded-2xl border border-rose-200 bg-rose-50 p-5"
        >
          <h2 id="delete-doc-title" className="text-base font-semibold text-rose-900">
            Confirm Document Deletion
          </h2>
          <p className="mt-1 text-sm text-rose-800">
            Delete <strong>{confirmDeleteDoc.title}</strong>? This will permanently remove the
            document and all {confirmDeleteDoc.total_chunks} associated vector chunks.
          </p>
          <div className="mt-4 flex items-center gap-3">
            <Button
              variant="danger"
              onClick={handleConfirmDelete}
              isLoading={isDeleting}
            >
              Confirm Delete
            </Button>
            <Button
              variant="secondary"
              onClick={() => setConfirmDeleteDoc(null)}
              disabled={isDeleting}
            >
              Cancel
            </Button>
          </div>
        </section>
      )}

      {isLoading ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-16">
          <Spinner size="lg" />
        </div>
      ) : documents.length === 0 ? (
        <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <BookOpen className="mx-auto h-10 w-10 text-slate-400" aria-hidden="true" />
          <h2 className="mt-3 text-lg font-semibold text-slate-900">
            No knowledge documents yet
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Upload PDF, DOCX, or TXT career reference documents to build the shared knowledge base.
          </p>
          <div className="mt-5">
            <Link
              to="/knowledge-base/upload"
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Upload First Document</span>
            </Link>
          </div>
        </section>
      ) : (
        <div className="space-y-4">
          {documents.map((doc) => {
            const badge = KB_STATUS_BADGES[doc.status] || KB_STATUS_BADGES.PENDING;
            return (
              <article
                key={doc.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to={`/knowledge-base/${doc.id}`}
                      className="text-base font-semibold text-slate-900 hover:text-indigo-600"
                    >
                      {doc.title}
                    </Link>
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                      {doc.file_type}
                    </span>
                  </div>

                  <p className="text-xs text-slate-500">
                    {KB_CATEGORY_LABELS[doc.category] || doc.category} ·{' '}
                    {formatKbFileSize(doc.file_size)} · {doc.total_chunks} chunks · Uploaded{' '}
                    {formatKbDate(doc.created_at)}
                  </p>

                  {doc.error_message && (
                    <p className="text-xs text-rose-600">{doc.error_message}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    to={`/knowledge-base/${doc.id}`}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Details</span>
                  </Link>

                  <Button
                    variant="secondary"
                    onClick={() => handleReprocess(doc.id)}
                    isLoading={reprocessingId === doc.id}
                    disabled={doc.status === 'PROCESSING'}
                    className="px-3 py-2 text-xs"
                  >
                    {reprocessingId !== doc.id && (
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>Reprocess</span>
                  </Button>

                  <Button
                    variant="danger"
                    onClick={() => setConfirmDeleteDoc(doc)}
                    className="px-3 py-2 text-xs"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Delete</span>
                  </Button>
                </div>
              </article>
            );
          })}

          {(pagination.previous || pagination.next) && (
            <div className="flex items-center justify-between pt-2">
              <Button
                variant="secondary"
                disabled={!pagination.previous}
                onClick={() => fetchDocuments(pagination.page - 1)}
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                <span>Previous</span>
              </Button>
              <span className="text-xs text-slate-500">
                Page {pagination.page} · {pagination.count} total
              </span>
              <Button
                variant="secondary"
                disabled={!pagination.next}
                onClick={() => fetchDocuments(pagination.page + 1)}
              >
                <span>Next</span>
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
