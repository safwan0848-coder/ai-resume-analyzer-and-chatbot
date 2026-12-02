import { describe, expect, it } from 'vitest';

import {
  formatFileSize,
  MAX_RESUME_SIZE_BYTES,
  validateResumeFileSelection,
  validateResumeTitle,
  validateResumeUpload,
} from '../resumeUtils';

describe('resumeUtils', () => {
  it('formats byte sizes cleanly', () => {
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(2048)).toBe('2.0 KB');
    expect(formatFileSize(1024 * 1024)).toBe('1.00 MB');
    expect(formatFileSize(-1)).toBe('—');
  });

  it('validates resume title and rejects blank or oversized titles', () => {
    expect(validateResumeTitle('   ')).toBe('Resume title is required.');
    expect(validateResumeTitle('a'.repeat(256))).toBe(
      'Resume title must be 255 characters or fewer.',
    );
    expect(validateResumeTitle('Backend Engineer')).toBe('');
  });

  it('validates resume file selection edge cases', () => {
    expect(validateResumeFileSelection(null)).toBe(
      'Please select a PDF or DOCX resume file.',
    );

    const exeFile = new File(['MZ'], 'malware.exe');
    expect(validateResumeFileSelection(exeFile)).toMatch(/Unsupported file format/);

    const emptyPdf = new File([], 'empty.pdf', { type: 'application/pdf' });
    expect(validateResumeFileSelection(emptyPdf)).toBe('The selected file is empty.');

    const oversizedPdf = {
      name: 'huge.pdf',
      size: MAX_RESUME_SIZE_BYTES + 1,
    };
    expect(validateResumeFileSelection(oversizedPdf)).toBe(
      'File size exceeds the 5 MB maximum limit.',
    );

    const validDocx = new File(['PK'], 'cv.docx');
    expect(validateResumeFileSelection(validDocx)).toBe('');
  });

  it('validates combined upload payload', () => {
    expect(validateResumeUpload({ title: '', file: null })).toEqual({
      title: 'Resume title is required.',
      file: 'Please select a PDF or DOCX resume file.',
    });
  });
});
