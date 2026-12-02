import api from './api';

export const analysisService = {
  async createAnalysis({ resume_id, job_id }) {
    const { data } = await api.post('/analyses/', { resume_id, job_id });
    return data;
  },

  async listAnalyses({ page = 1, status = '' } = {}) {
    const params = { page };
    if (status) {
      params.status = status;
    }
    const { data } = await api.get('/analyses/', { params });
    return data;
  },

  async getAnalysis(analysisId) {
    const { data } = await api.get(`/analyses/${analysisId}/`);
    return data;
  },

  async getAnalysisStatus(analysisId) {
    const { data } = await api.get(`/analyses/${analysisId}/status/`);
    return data;
  },

  async retryAnalysis(analysisId) {
    const { data } = await api.post(`/analyses/${analysisId}/retry/`);
    return data;
  },
};
