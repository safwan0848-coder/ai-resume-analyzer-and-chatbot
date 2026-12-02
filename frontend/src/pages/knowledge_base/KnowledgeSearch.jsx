import { useState } from 'react';
import { BookOpen, Search } from 'lucide-react';

import Alert from '../../components/common/Alert';
import Button from '../../components/common/Button';
import Spinner from '../../components/common/Spinner';
import { knowledgeBaseService } from '../../services/knowledgeBaseService';
import { parseApiError } from '../../utils/errorHandler';
import { KB_CATEGORIES, KB_CATEGORY_LABELS } from '../../utils/knowledgeBaseUtils';

const TOP_K_OPTIONS = [3, 5, 10, 20];

export default function KnowledgeSearch() {
  const [query, setQuery] = useState('');
  const [topK, setTopK] = useState(5);
  const [category, setCategory] = useState('');
  const [results, setResults] = useState([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [validationError, setValidationError] = useState('');
  const [searchError, setSearchError] = useState('');

  async function handleSubmit(event) {
    event.preventDefault();
    setValidationError('');
    setSearchError('');

    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setValidationError('Please enter a search query of at least 2 characters.');
      return;
    }

    setIsSearching(true);
    try {
      const data = await knowledgeBaseService.retrieveKnowledge({
        query: trimmed,
        top_k: Number(topK),
        category,
      });
      setResults(Array.isArray(data.results) ? data.results : []);
      setHasSearched(true);
    } catch (error) {
      const parsed = parseApiError(error, 'Failed to search knowledge base.');
      setSearchError(parsed.message);
      setResults([]);
      setHasSearched(true);
    } finally {
      setIsSearching(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Knowledge Search
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Search shared career guidance, technical skills, and interview preparation materials
          using vector similarity.
        </p>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label
              htmlFor="kb-search-query"
              className="mb-1.5 block text-sm font-medium text-slate-700"
            >
              Search Query
            </label>
            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                id="kb-search-query"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="e.g., What skills are required for a Python backend developer?"
                className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
              <Button type="submit" isLoading={isSearching}>
                {!isSearching && <Search className="h-4 w-4" aria-hidden="true" />}
                <span>Search</span>
              </Button>
            </div>
            {validationError && (
              <p className="mt-1.5 text-xs font-medium text-rose-600">{validationError}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              <label htmlFor="kb-top-k" className="text-xs font-medium text-slate-600">
                Top K:
              </label>
              <select
                id="kb-top-k"
                value={topK}
                onChange={(e) => setTopK(Number(e.target.value))}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700"
              >
                {TOP_K_OPTIONS.map((k) => (
                  <option key={k} value={k}>
                    {k} results
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="kb-search-category" className="text-xs font-medium text-slate-600">
                Category:
              </label>
              <select
                id="kb-search-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700"
              >
                <option value="">All Categories</option>
                {KB_CATEGORIES.map((cat) => (
                  <option key={cat.value} value={cat.value}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </form>
      </section>

      {searchError && <Alert variant="error" message={searchError} />}

      {isSearching ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-14">
          <Spinner size="lg" />
        </div>
      ) : hasSearched && !searchError && results.length === 0 ? (
        <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <BookOpen className="mx-auto h-10 w-10 text-slate-400" aria-hidden="true" />
          <h2 className="mt-3 text-base font-semibold text-slate-900">
            No matching knowledge chunks found
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Try broadening your query or clearing the category filter.
          </p>
        </section>
      ) : (
        results.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-slate-700">
              Retrieved Chunks ({results.length})
            </h2>
            {results.map((item) => (
              <article
                key={item.chunk_id}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">
                      {item.document_title}
                    </h3>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                      {KB_CATEGORY_LABELS[item.document_category] || item.document_category}
                    </span>
                    <span className="text-xs text-slate-500">
                      Chunk #{item.chunk_index}
                    </span>
                  </div>
                  <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
                    Cosine similarity: {Number(item.similarity).toFixed(4)}
                  </span>
                </div>
                <p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">
                  {item.content}
                </p>
              </article>
            ))}
          </section>
        )
      )}
    </div>
  );
}
