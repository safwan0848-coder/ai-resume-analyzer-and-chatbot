import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { analysisService } from '../../../services/analysisService';
import AnalysisHistory from '../AnalysisHistory';

vi.mock('../../../services/analysisService', () => ({
  analysisService: {
    listAnalyses: vi.fn(),
    retryAnalysis: vi.fn(),
  },
}));

describe('AnalysisHistory Page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders analysis history and retries failed analysis', async () => {
    analysisService.listAnalyses.mockResolvedValue({
      count: 2,
      next: null,
      previous: null,
      results: [
        {
          id: 'ana-1',
          status: 'COMPLETED',
          match_score: 82.5,
          resume_snapshot: { title: 'Python CV' },
          job_snapshot: { title: 'Backend Engineer', company_name: 'Acme' },
          error_message: '',
          created_at: '2026-12-02T10:00:00Z',
        },
        {
          id: 'ana-2',
          status: 'FAILED',
          match_score: null,
          resume_snapshot: { title: 'Python CV' },
          job_snapshot: { title: 'Staff Engineer', company_name: 'Beta' },
          error_message: 'Provider timeout.',
          created_at: '2026-12-02T11:00:00Z',
        },
      ],
    });
    analysisService.retryAnalysis.mockResolvedValue({ id: 'ana-2', status: 'COMPLETED' });

    render(
      <MemoryRouter initialEntries={['/analyses']}>
        <Routes>
          <Route path="/analyses" element={<AnalysisHistory />} />
          <Route path="/analyses/:id" element={<div>Retried Detail</div>} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Backend Engineer — Acme')).toBeInTheDocument();
    });
    expect(screen.getByText('82.5%')).toBeInTheDocument();
    expect(screen.getByText('Provider timeout.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /retry/i }));

    await waitFor(() => {
      expect(analysisService.retryAnalysis).toHaveBeenCalledWith('ana-2');
      expect(screen.getByText('Retried Detail')).toBeInTheDocument();
    });
  });
});
