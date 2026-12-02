import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { knowledgeBaseService } from '../../../services/knowledgeBaseService';
import KnowledgeSearch from '../KnowledgeSearch';

vi.mock('../../../services/knowledgeBaseService', () => ({
  knowledgeBaseService: {
    retrieveKnowledge: vi.fn(),
  },
}));

describe('KnowledgeSearch Page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('validates short query and renders retrieved chunks with cosine similarity', async () => {
    knowledgeBaseService.retrieveKnowledge.mockResolvedValueOnce({
      query: 'Python backend skills',
      total_results: 1,
      results: [
        {
          chunk_id: 'chunk-1',
          document_id: 'doc-1',
          document_title: 'Python Backend Developer Guide',
          document_category: 'TECHNICAL_SKILLS',
          file_type: 'PDF',
          chunk_index: 2,
          content: 'Django REST Framework, PostgreSQL indexing, and clean API design.',
          token_count: 10,
          similarity: 0.8742,
        },
      ],
    });

    render(
      <MemoryRouter>
        <KnowledgeSearch />
      </MemoryRouter>
    );

    // Empty submit -> validation message
    fireEvent.click(screen.getByRole('button', { name: /search/i }));
    expect(
      screen.getByText('Please enter a search query of at least 2 characters.')
    ).toBeInTheDocument();

    // Valid search
    fireEvent.change(screen.getByLabelText(/search query/i), {
      target: { value: 'Python backend skills' },
    });
    fireEvent.change(screen.getByLabelText(/top k/i), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: /search/i }));

    await waitFor(() => {
      expect(screen.getByText('Python Backend Developer Guide')).toBeInTheDocument();
    });
    expect(knowledgeBaseService.retrieveKnowledge).toHaveBeenCalledWith({
      query: 'Python backend skills',
      top_k: 10,
      category: '',
    });
    expect(screen.getByText('Cosine similarity: 0.8742')).toBeInTheDocument();
    expect(screen.getByText(/Chunk #2/i)).toBeInTheDocument();
  });

  it('renders empty state and backend error state cleanly', async () => {
    knowledgeBaseService.retrieveKnowledge.mockResolvedValueOnce({
      query: 'Unknown topic',
      total_results: 0,
      results: [],
    });

    render(
      <MemoryRouter>
        <KnowledgeSearch />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/search query/i), {
      target: { value: 'Unknown topic' },
    });
    fireEvent.click(screen.getByRole('button', { name: /search/i }));

    await waitFor(() => {
      expect(screen.getByText('No matching knowledge chunks found')).toBeInTheDocument();
    });

    // Unsupported SQLite backend (501) or provider error
    knowledgeBaseService.retrieveKnowledge.mockRejectedValueOnce({
      response: {
        data: {
          detail: 'Semantic vector search requires PostgreSQL with the pgvector extension.',
        },
      },
    });
    fireEvent.click(screen.getByRole('button', { name: /search/i }));

    await waitFor(() => {
      expect(
        screen.getByText(
          'Semantic vector search requires PostgreSQL with the pgvector extension.'
        )
      ).toBeInTheDocument();
    });
  });
});
