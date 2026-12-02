import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { jobService } from '../../../services/jobService';
import JobDetail from '../JobDetail';

vi.mock('../../../services/jobService', () => ({
  jobService: {
    getJob: vi.fn(),
    updateJob: vi.fn(),
    deleteJob: vi.fn(),
  },
}));

const SAMPLE_JOB = {
  id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  title: 'Backend Python Engineer',
  company_name: 'CareerMind Labs',
  description:
    'We are looking for a Backend Python Engineer experienced in Django, DRF, and PostgreSQL.',
  location: 'Remote - US',
  employment_type: 'FULL_TIME',
  work_mode: 'REMOTE',
  experience_level: '3+ years',
  salary_range: '$130k - $160k',
  skills: ['Python', 'Django'],
  source_url: 'https://jobs.example.com/1',
  status: 'SAVED',
  created_at: '2026-12-02T10:00:00Z',
  updated_at: '2026-12-02T10:00:00Z',
};

function renderDetail() {
  return render(
    <MemoryRouter initialEntries={[`/jobs/${SAMPLE_JOB.id}`]}>
      <Routes>
        <Route path="/jobs" element={<div>Jobs List Destination</div>} />
        <Route path="/jobs/:id" element={<JobDetail />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('JobDetail Page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders loading state and full job description', async () => {
    jobService.getJob.mockResolvedValue(SAMPLE_JOB);
    renderDetail();

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Backend Python Engineer' }),
      ).toBeInTheDocument();
    });
    expect(screen.getByText(SAMPLE_JOB.description)).toBeInTheDocument();
  });

  it('renders error state when job is not found', async () => {
    jobService.getJob.mockRejectedValue({
      response: { status: 404, data: { detail: 'Not found.' } },
    });

    renderDetail();

    await waitFor(() => {
      expect(screen.getByText('Not found.')).toBeInTheDocument();
    });
  });

  it('edits job details and deletes job with redirect', async () => {
    jobService.getJob.mockResolvedValue(SAMPLE_JOB);
    jobService.updateJob.mockResolvedValue({
      ...SAMPLE_JOB,
      title: 'Lead Python Engineer',
    });
    jobService.deleteJob.mockResolvedValue();

    renderDetail();

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Backend Python Engineer' }),
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /edit job/i }));
    fireEvent.change(screen.getByLabelText(/job title/i), {
      target: { value: 'Lead Python Engineer' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }));

    await waitFor(() => {
      expect(jobService.updateJob).toHaveBeenCalledWith(
        SAMPLE_JOB.id,
        expect.objectContaining({ title: 'Lead Python Engineer' }),
      );
    });
    await waitFor(() => {
      expect(screen.getByText('Job details updated successfully.')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /^delete$/i }));
    fireEvent.click(screen.getByRole('button', { name: /delete job/i }));

    await waitFor(() => {
      expect(jobService.deleteJob).toHaveBeenCalledWith(SAMPLE_JOB.id);
      expect(screen.getByText('Jobs List Destination')).toBeInTheDocument();
    });
  });
});
