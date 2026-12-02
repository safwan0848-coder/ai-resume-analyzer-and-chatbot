import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { resumeService } from '../../../services/resumeService';
import ResumeDetail from '../ResumeDetail';

vi.mock('../../../services/resumeService', () => ({
  resumeService: {
    getResume: vi.fn(),
    updateResume: vi.fn(),
    replaceResumeFile: vi.fn(),
    deleteResume: vi.fn(),
    downloadResume: vi.fn(),
  },
}));

const SAMPLE_RESUME = {
  id: '11111111-1111-1111-1111-111111111111',
  title: 'Original Resume Title',
  original_filename: 'resume.pdf',
  file_type: 'PDF',
  file_size: 102400,
  created_at: '2026-12-02T10:00:00Z',
  updated_at: '2026-12-02T10:00:00Z',
  download_url: '/api/resumes/11111111-1111-1111-1111-111111111111/download/',
};

function renderDetail(id = SAMPLE_RESUME.id) {
  return render(
    <MemoryRouter initialEntries={[`/resumes/${id}`]}>
      <Routes>
        <Route path="/resumes" element={<div>Resumes List Destination</div>} />
        <Route path="/resumes/:id" element={<ResumeDetail />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('ResumeDetail Page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders loading state and then resume details', async () => {
    let resolveDetail;
    resumeService.getResume.mockReturnValue(
      new Promise((resolve) => {
        resolveDetail = resolve;
      }),
    );

    renderDetail();
    expect(screen.getByText('Loading resume details...')).toBeInTheDocument();

    resolveDetail(SAMPLE_RESUME);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Original Resume Title' })).toBeInTheDocument();
    });
    expect(screen.getByText('resume.pdf')).toBeInTheDocument();
  });

  it('renders error state when resume retrieval fails', async () => {
    resumeService.getResume.mockRejectedValue({
      response: { status: 404, data: { detail: 'Not found.' } },
    });

    renderDetail();

    await waitFor(() => {
      expect(screen.getByText('Not found.')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument();
  });

  it('updates resume title metadata', async () => {
    resumeService.getResume.mockResolvedValue(SAMPLE_RESUME);
    resumeService.updateResume.mockResolvedValue({
      ...SAMPLE_RESUME,
      title: 'Renamed Resume Title',
    });

    renderDetail();

    await waitFor(() => {
      expect(screen.getByDisplayValue('Original Resume Title')).toBeInTheDocument();
    });

    const input = screen.getByLabelText(/resume title/i);
    fireEvent.change(input, { target: { value: 'Renamed Resume Title' } });
    fireEvent.click(screen.getByRole('button', { name: /save title/i }));

    await waitFor(() => {
      expect(resumeService.updateResume).toHaveBeenCalledWith(SAMPLE_RESUME.id, {
        title: 'Renamed Resume Title',
      });
    });
    await waitFor(() => {
      expect(screen.getByText('Resume title updated.')).toBeInTheDocument();
    });
  });

  it('deletes resume and redirects to /resumes', async () => {
    resumeService.getResume.mockResolvedValue(SAMPLE_RESUME);
    resumeService.deleteResume.mockResolvedValue();

    renderDetail();

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Original Resume Title' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /^delete$/i }));
    fireEvent.click(screen.getByRole('button', { name: /delete resume/i }));

    await waitFor(() => {
      expect(resumeService.deleteResume).toHaveBeenCalledWith(SAMPLE_RESUME.id);
    });
    await waitFor(() => {
      expect(screen.getByText('Resumes List Destination')).toBeInTheDocument();
    });
  });
});
