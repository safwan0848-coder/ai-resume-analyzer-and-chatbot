import { describe, expect, it } from 'vitest';

import {
  DESCRIPTION_MAX_LENGTH,
  DESCRIPTION_MIN_LENGTH,
  isValidHttpUrl,
  validateJobForm,
} from '../jobUtils';

describe('jobUtils', () => {
  const validForm = {
    title: 'Senior Python Engineer',
    company_name: 'Acme Labs',
    description: 'A'.repeat(DESCRIPTION_MIN_LENGTH),
    source_url: 'https://jobs.example.com/123',
    skills: ['Python', 'Django'],
  };

  it('validates http/https URLs and rejects unsafe schemes', () => {
    expect(isValidHttpUrl('https://example.com/job')).toBe(true);
    expect(isValidHttpUrl('http://localhost:8000')).toBe(true);
    expect(isValidHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isValidHttpUrl('not-a-url')).toBe(false);
  });

  it('returns empty errors for valid job form', () => {
    expect(validateJobForm(validForm)).toEqual({});
  });

  it('rejects missing fields, short/oversized descriptions, and invalid URLs', () => {
    const errors = validateJobForm({
      title: ' ',
      company_name: '',
      description: 'Short',
      source_url: 'ftp://invalid',
      skills: ['S'.repeat(61)],
    });

    expect(errors.title).toBe('Job title is required.');
    expect(errors.company_name).toBe('Company name is required.');
    expect(errors.description).toMatch(/at least 30 characters/);
    expect(errors.source_url).toBe('Enter a valid HTTP or HTTPS URL.');
    expect(errors.skills).toMatch(/60 characters/);

    const tooLong = validateJobForm({
      ...validForm,
      description: 'A'.repeat(DESCRIPTION_MAX_LENGTH + 1),
    });
    expect(tooLong.description).toMatch(/cannot exceed 30000 characters/);
  });
});
