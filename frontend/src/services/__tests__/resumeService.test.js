import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { parseApiError } from '../../utils/errorHandler';
import api from '../api';
import { resumeService } from '../resumeService';

vi.mock('../api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}));

describe('resumeService.downloadResume', () => {
  const sampleResume = {
    id: '11111111-1111-1111-1111-111111111111',
    original_filename: 'my_resume.pdf',
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    window.URL.createObjectURL = vi.fn(() => 'blob:mock-url');
    window.URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('creates an object URL, triggers download, and revokes the URL', async () => {
    const fileBlob = new Blob(['%PDF-1.4 content'], { type: 'application/pdf' });
    api.get.mockResolvedValue({ data: fileBlob });
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});

    await resumeService.downloadResume(sampleResume);

    expect(api.get).toHaveBeenCalledWith(
      `/resumes/${sampleResume.id}/download/`,
      { responseType: 'blob' },
    );
    expect(window.URL.createObjectURL).toHaveBeenCalledWith(fileBlob);
    expect(clickSpy).toHaveBeenCalledTimes(1);

    vi.runAllTimers();
    expect(window.URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock-url');
    clickSpy.mockRestore();
  });

  it('parses JSON Blob error responses and extracts backend detail message', async () => {
    const jsonErrorBlob = new Blob(
      [JSON.stringify({ detail: 'Resume file could not be found in storage.' })],
      { type: 'application/json' },
    );
    // jsdom Blob may not always expose .text() in older environments; ensure it exists
    if (typeof jsonErrorBlob.text !== 'function') {
      jsonErrorBlob.text = async () =>
        JSON.stringify({ detail: 'Resume file could not be found in storage.' });
    }

    api.get.mockRejectedValue({
      response: {
        status: 404,
        data: jsonErrorBlob,
      },
    });

    let caught;
    try {
      await resumeService.downloadResume(sampleResume);
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeDefined();
    const parsed = parseApiError(caught, 'Fallback');
    expect(parsed.status).toBe(404);
    expect(parsed.message).toBe('Resume file could not be found in storage.');
  });

  it('falls back safely when Blob error response contains invalid JSON', async () => {
    const badBlob = new Blob(['<html>Not JSON</html>'], { type: 'text/html' });
    if (typeof badBlob.text !== 'function') {
      badBlob.text = async () => '<html>Not JSON</html>';
    }

    api.get.mockRejectedValue({
      response: {
        status: 404,
        data: badBlob,
      },
    });

    let caught;
    try {
      await resumeService.downloadResume(sampleResume);
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeDefined();
    const parsed = parseApiError(caught, 'Fallback');
    expect(parsed.status).toBe(404);
    expect(parsed.message).toBe('The requested service endpoint could not be found.');
  });
});
