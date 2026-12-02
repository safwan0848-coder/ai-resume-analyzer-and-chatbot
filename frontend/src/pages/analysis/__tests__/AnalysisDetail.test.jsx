import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { analysisService } from '../../../services/analysisService';
import AnalysisDetail from '../AnalysisDetail';

vi.mock('../../../services/analysisService', () => ({
  analysisService: {
    getAnalysis: vi.fn(),
    retryAnalysis: vi.fn(),
  },
}));

describe('AnalysisDetail Page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders score, matched/missing skills, and improvement suggestions', async () => {
    analysisService.getAnalysis.mockResolvedValue({
      id: 'ana-1',
      status: 'COMPLETED',
      match_score: 76.0,
      score_breakdown: {
        required_skills: { status: 'PARTIAL', score: 0.75 },
        preferred_skills: { status: 'UNKNOWN', score: null },
        experience: { status: 'MET', score: 1.0 },
        education: { status: 'MET', score: 1.0 },
        projects: { status: 'MET', score: 1.0 },
      },
      comparison_result: {
        matched_skills: [
          { skill: 'Python', evidence_level: 'DEMONSTRATED', evidence: 'Built Django APIs' },
        ],
        missing_required_skills: [{ skill: 'Docker', status: 'NOT_MET' }],
        matched_preferred_skills: [],
        missing_preferred_skills: [],
        experience_alignment: { note: '4 years meets 3+ years required.' },
        education_alignment: { note: 'BS in CS meets requirement.' },
      },
      ai_feedback: {
        summary: 'Strong backend alignment.',
        strengths: ['Solid Python and Django experience'],
        improvement_suggestions: ['Add Docker containerization examples'],
        recommended_skills_to_learn: ['Docker'],
        evidence: [
          {
            claim: 'Matched Python',
            resume_evidence: 'Built Django APIs',
            job_requirement: 'Required skill: Python',
          },
        ],
      },
      resume_snapshot: { title: 'Python CV' },
      job_snapshot: { title: 'Backend Engineer', company_name: 'Acme' },
      created_at: '2026-12-02T10:00:00Z',
    });

    render(
      <MemoryRouter initialEntries={['/analyses/ana-1']}>
        <Routes>
          <Route path="/analyses/:id" element={<AnalysisDetail />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('76%')).toBeInTheDocument();
    });
    expect(screen.getByText(/not a probability of getting hired/i)).toBeInTheDocument();
    expect(screen.getByText('Python')).toBeInTheDocument();
    expect(screen.getByText('DEMONSTRATED')).toBeInTheDocument();
    expect(screen.getAllByText('Docker').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Solid Python and Django experience')).toBeInTheDocument();
    expect(screen.getByText('Add Docker containerization examples')).toBeInTheDocument();
    expect(screen.getByText('Matched Python')).toBeInTheDocument();
  });
});
