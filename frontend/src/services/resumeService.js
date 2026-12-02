import { normalizeBlobError } from '../utils/errorHandler';
import api from './api';

export const resumeService = {
  async listResumes({ page = 1 } = {}) {
    const { data } = await api.get('/resumes/', {
      params: { page },
    });
    return data;
  },

  async uploadResume({ title, file, onUploadProgress }) {
    const formData = new FormData();
    formData.append('title', title);
    formData.append('file', file);

    const { data } = await api.post('/resumes/', formData, {
      headers: { 'Content-Type': undefined },
      onUploadProgress,
    });
    return data;
  },

  async getResume(resumeId) {
    const { data } = await api.get(`/resumes/${resumeId}/`);
    return data;
  },

  async updateResume(resumeId, { title }) {
    const { data } = await api.patch(`/resumes/${resumeId}/`, { title });
    return data;
  },

  async replaceResumeFile(resumeId, { file, onUploadProgress }) {
    const formData = new FormData();
    formData.append('file', file);

    const { data } = await api.put(`/resumes/${resumeId}/file/`, formData, {
      headers: { 'Content-Type': undefined },
      onUploadProgress,
    });
    return data;
  },

  async deleteResume(resumeId) {
    await api.delete(`/resumes/${resumeId}/`);
  },

  async downloadResume(resume) {
    let response;
    try {
      response = await api.get(`/resumes/${resume.id}/download/`, {
        responseType: 'blob',
      });
    } catch (error) {
      throw await normalizeBlobError(error);
    }

    const blobUrl = window.URL.createObjectURL(response.data);
    try {
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = resume.original_filename || 'resume';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } finally {
      window.setTimeout(() => {
        window.URL.revokeObjectURL(blobUrl);
      }, 1000);
    }
  },
};
