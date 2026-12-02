import { useState } from 'react';
import { ArrowLeft, ShieldAlert, Upload } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';

import Alert from '../../components/common/Alert';
import Button from '../../components/common/Button';
import InputField from '../../components/common/InputField';
import { useAuth } from '../../hooks/useAuth';
import { knowledgeBaseService } from '../../services/knowledgeBaseService';
import { parseApiError } from '../../utils/errorHandler';
import {
  KB_CATEGORIES,
  validateKnowledgeUpload,
} from '../../utils/knowledgeBaseUtils';

export default function KnowledgeDocumentUpload() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isAdmin = Boolean(user?.is_staff);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('GENERAL');
  const [description, setDescription] = useState('');
  const [sourceName, setSourceName] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [file, setFile] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isAdmin) {
    return (
      <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-900">
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
          <div>
            <h1 className="text-lg font-semibold">Administrator Access Required</h1>
            <p className="mt-1 text-sm text-amber-800">
              Only administrators can upload documents to the shared knowledge base.
            </p>
          </div>
        </div>
      </section>
    );
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitError('');

    const validationErrors = validateKnowledgeUpload({ title, file, sourceUrl });
    if (Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors);
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);

    try {
      const formData = new FormData();
      formData.append('title', title.trim());
      formData.append('category', category);
      formData.append('description', description.trim());
      formData.append('source_name', sourceName.trim());
      formData.append('source_url', sourceUrl.trim());
      formData.append('file', file);

      const created = await knowledgeBaseService.uploadDocument(formData);
      navigate(`/knowledge-base/${created.id}`);
    } catch (error) {
      const parsed = parseApiError(error, 'Failed to upload and process document.');
      if (parsed.fieldErrors) {
        setFieldErrors(parsed.fieldErrors);
      }
      setSubmitError(parsed.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex items-center gap-3">
        <Link
          to="/knowledge-base"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Knowledge Base</span>
        </Link>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <h1 className="text-xl font-bold text-slate-900">Upload Knowledge Document</h1>
        <p className="mt-1 text-sm text-slate-600">
          Supported formats: PDF, DOCX, and TXT (up to 10 MB). Documents are automatically
          extracted, chunked, and embedded.
        </p>

        {submitError && (
          <div className="mt-4">
            <Alert variant="error" message={submitError} />
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
          <InputField
            id="kb-title"
            label="Document Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Python Backend Interview Guide"
            error={fieldErrors.title}
            required
          />

          <div>
            <label
              htmlFor="kb-category"
              className="mb-1.5 block text-sm font-medium text-slate-700"
            >
              Category
            </label>
            <select
              id="kb-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            >
              {KB_CATEGORIES.map((cat) => (
                <option key={cat.value} value={cat.value}>
                  {cat.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="kb-description"
              className="mb-1.5 block text-sm font-medium text-slate-700"
            >
              Description (optional)
            </label>
            <textarea
              id="kb-description"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief overview of what this reference material covers..."
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <InputField
              id="kb-source-name"
              label="Source Name (optional)"
              value={sourceName}
              onChange={(e) => setSourceName(e.target.value)}
              placeholder="e.g., Official Docs"
              error={fieldErrors.source_name}
            />
            <InputField
              id="kb-source-url"
              label="Source URL (optional)"
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
              placeholder="https://example.com/guide"
              error={fieldErrors.source_url}
            />
          </div>

          <div>
            <label
              htmlFor="kb-file"
              className="mb-1.5 block text-sm font-medium text-slate-700"
            >
              Document File (PDF, DOCX, or TXT)
            </label>
            <input
              id="kb-file"
              type="file"
              accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="block w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-700 file:mr-4 file:rounded-lg file:border-0 file:bg-indigo-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-indigo-700 hover:file:bg-indigo-100"
            />
            {fieldErrors.file && (
              <p className="mt-1 text-xs font-medium text-rose-600">{fieldErrors.file}</p>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <Link
              to="/knowledge-base"
              className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </Link>
            <Button type="submit" isLoading={isSubmitting}>
              {!isSubmitting && <Upload className="h-4 w-4" aria-hidden="true" />}
              <span>Upload &amp; Process</span>
            </Button>
          </div>
        </form>
      </section>
    </div>
  );
}
