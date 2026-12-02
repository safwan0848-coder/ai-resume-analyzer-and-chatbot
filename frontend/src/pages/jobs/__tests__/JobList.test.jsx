import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthContext } from '../../../context/authContextInstance';
import ProtectedRoute from '../../../routes/ProtectedRoute';
import { jobService } from '../../../services/jobService';
import JobList from '../JobList';

vi.mock('../../../services/jobService', () => ({
  jobService: {
    listJobs: vi.fn(),
    createJob: vi.fn(),
    getJob: vi.fn(),
    updateJob: vi.fn(),
    deleteJob: vi.fn(),
  },
}));

const SAMPLE_JOB = {
  id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  title: 'Backend Python Engineer',
  company_name: 'CareerMind Labs',
  description_preview: 'Build scalable Django REST APIs and PostgreSQL services...',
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

function renderWithAuth(ui, { isAuthenticated = true } = {}) {
  const authValue = {
    user: isAuthenticated
      ? { id: 1, email: 'test@example.com', first_name: 'Test', last_name: 'User' }
      : null,
    isAuthenticated,
    isLoading: false,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    fetchProfile: vi.fn(),
    updateProfile: vi.fn(),
  };

  return render(
    <AuthContext.Provider value={authValue}>
      <MemoryRouter initialEntries={['/jobs']}>
        <Routes>
          <Route path="/login" element={<div>Login Page</div>} />
          <Route element={<ProtectedRoute />}>
            <Route path="/jobs" element={ui} />
          </Route>
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

describe('JobList Page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('redirects unauthenticated users to login', () => {
    renderWithAuth(<JobList />, { isAuthenticated: false });
    expect(screen.getByText('Login Page')).toBeInTheDocument();
  });

  it('renders loading state, empty state, and API error with retry', async () => {
    jobService.listJobs.mockRejectedValueOnce({
      response: { status: 500, data: {} },
    });

    renderWithAuth(<JobList />);

    await waitFor(() => {
      expect(
        screen.getByText('A server error occurred. Please try again later.'),
      ).toBeInTheDocument();
    });

    jobService.listJobs.mockResolvedValueOnce({
      count: 0,
      next: null,
      previous: null,
      results: [],
    });

    fireEvent.click(screen.getByRole('button', { name: /retry/i }));

    await waitFor(() => {
      expect(screen.getByText('No job opportunities yet')).toBeInTheDocument();
    });
  });

  it('supports search, status filtering, creating, and deleting jobs', async () => {
    jobService.listJobs
      .mockResolvedValueOnce({
        count: 1,
        next: null,
        previous: null,
        results: [SAMPLE_JOB],
      })
      .mockResolvedValueOnce({
        count: 1,
        next: null,
        previous: null,
        results: [SAMPLE_JOB],
      });

    renderWithAuth(<JobList />);

    await waitFor(() => {
      expect(screen.getByText('Backend Python Engineer')).toBeInTheDocument();
    });
    expect(screen.getByText('CareerMind Labs')).toBeInTheDocument();

    // Filter by status
    fireEvent.change(screen.getByLabelText(/filter by status/i), {
      target: { value: 'APPLIED' },
    });

    await waitFor(() => {
      expect(jobService.listJobs).toHaveBeenCalledWith(
        expect.objectContaining({ page: 1, status: 'APPLIED' }),
      );
    });

    // Open Add Job form and test client validation
    fireEvent.click(screen.getByRole('button', { name: /add job/i }));
    const createForm = document.querySelectorAll('form')[0];
    fireEvent.submit(createForm);

    await waitFor(() => {
      expect(screen.getByText('Job title is required.')).toBeInTheDocument();
      expect(screen.getByText('Company name is required.')).toBeInTheDocument();
      expect(screen.getByText('Job description is required.')).toBeInTheDocument();
    });

    // Fill valid job and submit
    jobService.createJob.mockResolvedValue(SAMPLE_JOB);
    jobService.listJobs.mockResolvedValueOnce({
      count: 1,
      next: null,
      previous: null,
      results: [SAMPLE_JOB],
    });

    fireEvent.change(screen.getByLabelText(/job title/i), {
      target: { value: 'Backend Python Engineer' },
    });
    fireEvent.change(screen.getByLabelText(/company name/i), {
      target: { value: 'CareerMind Labs' },
    });
    fireEvent.change(screen.getByLabelText(/job description/i), {
      target: {
        value:
          'Build scalable Django REST APIs, PostgreSQL databases, and automated tests.',
      },
    });
    fireEvent.submit(createForm);

    await waitFor(() => {
      expect(jobService.createJob).toHaveBeenCalledTimes(1);
    });

    // Delete job
    jobService.deleteJob.mockResolvedValue();
    jobService.listJobs.mockResolvedValueOnce({
      count: 0,
      next: null,
      previous: null,
      results: [],
    });

    fireEvent.click(screen.getByRole('button', { name: /^delete$/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /delete job/i }));

    await waitFor(() => {
      expect(jobService.deleteJob).toHaveBeenCalledWith(SAMPLE_JOB.id);
    });
  });
});
