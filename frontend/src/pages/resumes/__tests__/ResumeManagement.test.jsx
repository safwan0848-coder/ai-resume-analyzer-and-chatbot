import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthContext } from '../../../context/authContextInstance';
import ProtectedRoute from '../../../routes/ProtectedRoute';
import { resumeService } from '../../../services/resumeService';
import ResumeList from '../ResumeList';

vi.mock('../../../services/resumeService', () => ({
  resumeService: {
    listResumes: vi.fn(),
    uploadResume: vi.fn(),
    getResume: vi.fn(),
    updateResume: vi.fn(),
    replaceResumeFile: vi.fn(),
    deleteResume: vi.fn(),
    downloadResume: vi.fn(),
  },
}));

const SAMPLE_RESUME = {
  id: '11111111-1111-1111-1111-111111111111',
  title: 'Python Backend Resume',
  original_filename: 'python_cv.pdf',
  file_type: 'PDF',
  file_size: 204800,
  created_at: '2026-12-02T10:00:00Z',
  updated_at: '2026-12-02T10:00:00Z',
  download_url: '/api/resumes/11111111-1111-1111-1111-111111111111/download/',
};

function renderWithAuth(ui, { isAuthenticated = true, isLoading = false } = {}) {
  const authValue = {
    user: isAuthenticated
      ? { id: 1, email: 'test@example.com', first_name: 'Test', last_name: 'User' }
      : null,
    isAuthenticated,
    isLoading,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    fetchProfile: vi.fn(),
    updateProfile: vi.fn(),
  };

  return render(
    <AuthContext.Provider value={authValue}>
      <MemoryRouter initialEntries={['/resumes']}>
        <Routes>
          <Route path="/login" element={<div>Login Page</div>} />
          <Route element={<ProtectedRoute />}>
            <Route path="/resumes" element={ui} />
          </Route>
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

describe('Resume Management UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('redirects unauthenticated users away from protected resume routes', () => {
    renderWithAuth(<ResumeList />, { isAuthenticated: false, isLoading: false });
    expect(screen.getByText('Login Page')).toBeInTheDocument();
  });

  it('renders loading state and then resume list', async () => {
    let resolveList;
    resumeService.listResumes.mockReturnValue(
      new Promise((resolve) => {
        resolveList = resolve;
      }),
    );

    renderWithAuth(<ResumeList />);
    expect(screen.getByText('Loading your resumes...')).toBeInTheDocument();

    resolveList({
      count: 1,
      next: null,
      previous: null,
      results: [SAMPLE_RESUME],
    });

    await waitFor(() => {
      expect(screen.getByText('Python Backend Resume')).toBeInTheDocument();
    });
    expect(screen.getByText('python_cv.pdf')).toBeInTheDocument();
    expect(screen.getByText('PDF')).toBeInTheDocument();
  });

  it('renders empty state when user has no resumes', async () => {
    resumeService.listResumes.mockResolvedValue({
      count: 0,
      next: null,
      previous: null,
      results: [],
    });

    renderWithAuth(<ResumeList />);

    await waitFor(() => {
      expect(screen.getByText('No resumes uploaded yet')).toBeInTheDocument();
    });
  });

  it('renders API error state with retry action', async () => {
    resumeService.listResumes.mockRejectedValue({
      response: { status: 500, data: {} },
    });

    renderWithAuth(<ResumeList />);

    await waitFor(() => {
      expect(
        screen.getByText('A server error occurred. Please try again later.'),
      ).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument();
  });

  it('validates and submits resume upload form', async () => {
    resumeService.listResumes
      .mockResolvedValueOnce({ count: 0, next: null, previous: null, results: [] })
      .mockResolvedValueOnce({
        count: 1,
        next: null,
        previous: null,
        results: [SAMPLE_RESUME],
      });
    resumeService.uploadResume.mockResolvedValue(SAMPLE_RESUME);

    renderWithAuth(<ResumeList />);
    await waitFor(() => {
      expect(screen.getByText('No resumes uploaded yet')).toBeInTheDocument();
    });

    // Open upload form via header button
    fireEvent.click(screen.getAllByRole('button', { name: /upload resume/i })[0]);

    // Submit empty form to trigger client-side validation
    const form = document.querySelector('form');
    fireEvent.submit(form);

    await waitFor(() => {
      expect(screen.getByText('Resume title is required.')).toBeInTheDocument();
      expect(
        screen.getByText('Please select a PDF or DOCX resume file.'),
      ).toBeInTheDocument();
    });

    // Fill title and attach valid PDF
    const titleInput = screen.getByLabelText(/resume title/i);
    fireEvent.change(titleInput, { target: { value: 'Python Backend Resume' } });

    const fileInput = document.getElementById('resume-file-input');
    const pdfFile = new File(['%PDF-1.4 sample'], 'python_cv.pdf', {
      type: 'application/pdf',
    });
    fireEvent.change(fileInput, { target: { files: [pdfFile] } });

    fireEvent.submit(form);

    await waitFor(() => {
      expect(resumeService.uploadResume).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Python Backend Resume',
          file: pdfFile,
        }),
      );
    });

    await waitFor(() => {
      expect(screen.getByText('Resume uploaded successfully.')).toBeInTheDocument();
      expect(screen.getByText('Python Backend Resume')).toBeInTheDocument();
    });
  });

  it('confirms and deletes a resume', async () => {
    resumeService.listResumes
      .mockResolvedValueOnce({
        count: 1,
        next: null,
        previous: null,
        results: [SAMPLE_RESUME],
      })
      .mockResolvedValueOnce({ count: 0, next: null, previous: null, results: [] });
    resumeService.deleteResume.mockResolvedValue();

    renderWithAuth(<ResumeList />);

    await waitFor(() => {
      expect(screen.getByText('Python Backend Resume')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /^delete$/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /delete resume/i }));

    await waitFor(() => {
      expect(resumeService.deleteResume).toHaveBeenCalledWith(SAMPLE_RESUME.id);
    });
    await waitFor(() => {
      expect(screen.getByText('No resumes uploaded yet')).toBeInTheDocument();
    });
  });

  it('displays API error when deletion fails', async () => {
    resumeService.listResumes.mockResolvedValue({
      count: 1,
      next: null,
      previous: null,
      results: [SAMPLE_RESUME],
    });
    resumeService.deleteResume.mockRejectedValue({
      response: { status: 403, data: { detail: 'Permission denied.' } },
    });

    renderWithAuth(<ResumeList />);

    await waitFor(() => {
      expect(screen.getByText('Python Backend Resume')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /^delete$/i }));
    fireEvent.click(screen.getByRole('button', { name: /delete resume/i }));

    await waitFor(() => {
      expect(screen.getByText('Permission denied.')).toBeInTheDocument();
    });
  });

  it('resets replace dialog state when cancelled and reopened for another resume, and submits replacement', async () => {
    const SECOND_RESUME = {
      ...SAMPLE_RESUME,
      id: '22222222-2222-2222-2222-222222222222',
      title: 'Data Engineer Resume',
      original_filename: 'data_cv.docx',
      file_type: 'DOCX',
    };

    resumeService.listResumes.mockResolvedValue({
      count: 2,
      next: null,
      previous: null,
      results: [SAMPLE_RESUME, SECOND_RESUME],
    });
    resumeService.replaceResumeFile.mockResolvedValue({
      ...SECOND_RESUME,
      original_filename: 'updated_data.pdf',
      file_type: 'PDF',
    });

    renderWithAuth(<ResumeList />);

    await waitFor(() => {
      expect(screen.getByText('Python Backend Resume')).toBeInTheDocument();
      expect(screen.getByText('Data Engineer Resume')).toBeInTheDocument();
    });

    const replaceButtons = screen.getAllByRole('button', { name: /replace/i });

    // Open replace for first resume and select a file
    fireEvent.click(replaceButtons[0]);
    const fileInput1 = document.getElementById('replace-file-input');
    const firstFile = new File(['%PDF-1.4 first'], 'stale_choice.pdf', {
      type: 'application/pdf',
    });
    fireEvent.change(fileInput1, { target: { files: [firstFile] } });
    expect(screen.getByText('stale_choice.pdf')).toBeInTheDocument();

    // Cancel and open replace for second resume
    fireEvent.click(screen.getByRole('button', { name: /^cancel$/i }));
    fireEvent.click(replaceButtons[1]);

    // Stale selection must NOT carry over
    expect(screen.queryByText('stale_choice.pdf')).not.toBeInTheDocument();
    expect(within(screen.getByRole('dialog')).getByText(/data_cv\.docx/i)).toBeInTheDocument();

    // Select valid replacement and submit
    const fileInput2 = document.getElementById('replace-file-input');
    const newFile = new File(['%PDF-1.4 new'], 'updated_data.pdf', {
      type: 'application/pdf',
    });
    fireEvent.change(fileInput2, { target: { files: [newFile] } });
    fireEvent.click(screen.getByRole('button', { name: /replace file/i }));

    await waitFor(() => {
      expect(resumeService.replaceResumeFile).toHaveBeenCalledWith(
        SECOND_RESUME.id,
        expect.objectContaining({ file: newFile }),
      );
    });
    await waitFor(() => {
      expect(
        screen.getByText('Replaced file for "Data Engineer Resume".'),
      ).toBeInTheDocument();
    });
  });
});
