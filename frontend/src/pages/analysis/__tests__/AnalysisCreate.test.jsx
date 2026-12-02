import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { analysisService } from '../../../services/analysisService';
import { jobService } from '../../../services/jobService';
import { resumeService } from '../../../services/resumeService';
import AnalysisCreate from '../AnalysisCreate';

vi.mock('../../../services/resumeService', () => ({
  resumeService: { listResumes: vi.fn() },
}));
vi.mock('../../../services/jobService', () => ({
  jobService: { listJobs: vi.fn() },
}));
vi.mock('../../../services/analysisService', () => ({
  analysisService: { createAnalysis: vi.fn() },
}));

describe('AnalysisCreate Page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('loads selectors, shows privacy notice, submits analysis, and navigates to detail', async () => {
    resumeService.listResumes.mockResolvedValue({
      results: [{ id: 'res-1', title: 'Python CV', original_filename: 'cv.pdf', file_type: 'PDF' }],
    });
    jobService.listJobs.mockResolvedValue({
      results: [{ id: 'job-1', title: 'Backend Engineer', company_name: 'Acme' }],
    });
    analysisService.createAnalysis.mockResolvedValue({ id: 'ana-1', status: 'COMPLETED' });

    render(
      <MemoryRouter initialEntries={['/analyses/new']}>
        <Routes>
          <Route path="/analyses/new" element={<AnalysisCreate />} />
          <Route path="/analyses/:id" element={<div>Analysis Detail Destination</div>} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByLabelText(/select resume/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Privacy notice:/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /start analysis/i }));

    await waitFor(() => {
      expect(analysisService.createAnalysis).toHaveBeenCalledWith({
        resume_id: 'res-1',
        job_id: 'job-1',
      });
      expect(screen.getByText('Analysis Detail Destination')).toBeInTheDocument();
    });
  });

  it('displays API error when analysis fails', async () => {
    resumeService.listResumes.mockResolvedValue({
      results: [{ id: 'res-1', title: 'Python CV', original_filename: 'cv.pdf', file_type: 'PDF' }],
    });
    jobService.listJobs.mockResolvedValue({
      results: [{ id: 'job-1', title: 'Backend Engineer', company_name: 'Acme' }],
    });
    analysisService.createAnalysis.mockRejectedValue({
      response: {
        status: 400,
        data: { detail: 'No selectable text found in this PDF.' },
      },
    });

    render(
      <MemoryRouter initialEntries={['/analyses/new']}>
        <Routes>
          <Route path="/analyses/new" element={<AnalysisCreate />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByLabelText(/select resume/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /start analysis/i }));

    await waitFor(() => {
      expect(
        screen.getByText('No selectable text found in this PDF.'),
      ).toBeInTheDocument();
    });
  });
});
