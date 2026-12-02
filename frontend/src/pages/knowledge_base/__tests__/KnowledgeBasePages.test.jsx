import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useAuth } from '../../../hooks/useAuth';
import { knowledgeBaseService } from '../../../services/knowledgeBaseService';
import KnowledgeDocumentDetail from '../KnowledgeDocumentDetail';
import KnowledgeDocumentList from '../KnowledgeDocumentList';
import KnowledgeDocumentUpload from '../KnowledgeDocumentUpload';

vi.mock('../../../hooks/useAuth', () => ({
  useAuth: vi.fn(),
}));

vi.mock('../../../services/knowledgeBaseService', () => ({
  knowledgeBaseService: {
    listDocuments: vi.fn(),
    uploadDocument: vi.fn(),
    getDocument: vi.fn(),
    getDocumentStatus: vi.fn(),
    reprocessDocument: vi.fn(),
    deleteDocument: vi.fn(),
  },
}));

describe('Knowledge Base Admin Pages', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuth.mockReturnValue({
      user: { id: 'admin-1', email: 'admin@example.com', is_staff: true },
    });
  });

  it('renders document list, status badges, reprocess, and delete confirmation', async () => {
    knowledgeBaseService.listDocuments.mockResolvedValue({
      count: 1,
      next: null,
      previous: null,
      results: [
        {
          id: 'doc-1',
          title: 'Python Backend Guide',
          category: 'PROGRAMMING_CONCEPTS',
          file_type: 'PDF',
          file_size: 2048,
          status: 'COMPLETED',
          total_chunks: 4,
          error_message: '',
          created_at: '2026-12-02T10:00:00Z',
        },
      ],
    });
    knowledgeBaseService.reprocessDocument.mockResolvedValue({
      id: 'doc-1',
      title: 'Python Backend Guide',
      category: 'PROGRAMMING_CONCEPTS',
      file_type: 'PDF',
      file_size: 2048,
      status: 'COMPLETED',
      total_chunks: 5,
      error_message: '',
      created_at: '2026-12-02T10:00:00Z',
    });
    knowledgeBaseService.deleteDocument.mockResolvedValue();

    render(
      <MemoryRouter initialEntries={['/knowledge-base']}>
        <Routes>
          <Route path="/knowledge-base" element={<KnowledgeDocumentList />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Python Backend Guide')).toBeInTheDocument();
    });
    expect(screen.getByText('Completed', { selector: 'span' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /reprocess/i }));
    await waitFor(() => {
      expect(knowledgeBaseService.reprocessDocument).toHaveBeenCalledWith('doc-1');
    });

    fireEvent.click(screen.getByRole('button', { name: /delete/i }));
    expect(screen.getByText('Confirm Document Deletion')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /confirm delete/i }));
    await waitFor(() => {
      expect(knowledgeBaseService.deleteDocument).toHaveBeenCalledWith('doc-1');
    });
  });

  it('renders empty state and blocks non-admin users', async () => {
    knowledgeBaseService.listDocuments.mockResolvedValue({
      count: 0,
      next: null,
      previous: null,
      results: [],
    });

    const { rerender } = render(
      <MemoryRouter initialEntries={['/knowledge-base']}>
        <Routes>
          <Route path="/knowledge-base" element={<KnowledgeDocumentList />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('No knowledge documents yet')).toBeInTheDocument();
    });

    useAuth.mockReturnValue({
      user: { id: 'user-2', email: 'member@example.com', is_staff: false },
    });

    rerender(
      <MemoryRouter initialEntries={['/knowledge-base']}>
        <Routes>
          <Route path="/knowledge-base" element={<KnowledgeDocumentList />} />
        </Routes>
      </MemoryRouter>
    );
    expect(screen.getByText('Administrator Access Required')).toBeInTheDocument();
  });

  it('validates upload form, handles success redirect, and handles upload failure', async () => {
    knowledgeBaseService.uploadDocument.mockResolvedValueOnce({ id: 'doc-99' });

    const { container } = render(
      <MemoryRouter initialEntries={['/knowledge-base/upload']}>
        <Routes>
          <Route path="/knowledge-base/upload" element={<KnowledgeDocumentUpload />} />
          <Route path="/knowledge-base/:id" element={<div>Uploaded Detail Page</div>} />
        </Routes>
      </MemoryRouter>
    );

    // Submit empty form -> client validation
    fireEvent.click(screen.getByRole('button', { name: /upload & process/i }));
    expect(screen.getByText('Document title is required.')).toBeInTheDocument();
    expect(screen.getByText('Please select a PDF, DOCX, or TXT file.')).toBeInTheDocument();

    // Fill valid inputs and submit
    fireEvent.change(screen.getByLabelText(/document title/i), {
      target: { value: 'SQL Indexing Guide' },
    });
    const fileInput = container.querySelector('#kb-file');
    const txtFile = new File(['PostgreSQL indexing content'], 'sql.txt', { type: 'text/plain' });
    fireEvent.change(fileInput, { target: { files: [txtFile] } });
    fireEvent.click(screen.getByRole('button', { name: /upload & process/i }));

    await waitFor(() => {
      expect(screen.getByText('Uploaded Detail Page')).toBeInTheDocument();
    });

    // Upload failure test
    knowledgeBaseService.uploadDocument.mockRejectedValueOnce({
      response: { data: { detail: 'Scanned PDF requires OCR.' } },
    });

    const { container: failContainer } = render(
      <MemoryRouter initialEntries={['/knowledge-base/upload']}>
        <Routes>
          <Route path="/knowledge-base/upload" element={<KnowledgeDocumentUpload />} />
        </Routes>
      </MemoryRouter>
    );
    fireEvent.change(screen.getByLabelText(/document title/i), {
      target: { value: 'Scanned Guide' },
    });
    const failInput = failContainer.querySelector('#kb-file');
    const pdfFile = new File(['%PDF-1.4'], 'scan.pdf', { type: 'application/pdf' });
    fireEvent.change(failInput, { target: { files: [pdfFile] } });
    fireEvent.click(screen.getByRole('button', { name: /upload & process/i }));

    await waitFor(() => {
      expect(screen.getByText('Scanned PDF requires OCR.')).toBeInTheDocument();
    });
  });

  it('renders document detail chunks and status', async () => {
    knowledgeBaseService.getDocument.mockResolvedValue({
      id: 'doc-1',
      title: 'System Design Notes',
      description: 'Core distributed systems concepts.',
      category: 'PROGRAMMING_CONCEPTS',
      original_filename: 'notes.txt',
      file_type: 'TXT',
      file_size: 512,
      status: 'COMPLETED',
      total_chunks: 1,
      embedding_model: 'mock-embedding-v1',
      embedding_dimensions: 1536,
      error_message: '',
      created_at: '2026-12-02T10:00:00Z',
      chunks: [
        {
          id: 'chunk-1',
          chunk_index: 0,
          content: 'Load balancers distribute incoming traffic across servers.',
          token_count: 8,
          embedding_model: 'mock-embedding-v1',
          embedding_dimensions: 1536,
        },
      ],
    });

    render(
      <MemoryRouter initialEntries={['/knowledge-base/doc-1']}>
        <Routes>
          <Route path="/knowledge-base/:id" element={<KnowledgeDocumentDetail />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('System Design Notes')).toBeInTheDocument();
    });
    expect(screen.getByText('Stored Chunks (1)')).toBeInTheDocument();
    expect(
      screen.getByText('Load balancers distribute incoming traffic across servers.')
    ).toBeInTheDocument();
  });
});
