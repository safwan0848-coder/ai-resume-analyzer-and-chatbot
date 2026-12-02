import api from './api';

export const jobService = {
  async listJobs({
    page = 1,
    search = '',
    status = '',
    work_mode = '',
    employment_type = '',
  } = {}) {
    const params = { page };
    if (search.trim()) {
      params.search = search.trim();
    }
    if (status) {
      params.status = status;
    }
    if (work_mode) {
      params.work_mode = work_mode;
    }
    if (employment_type) {
      params.employment_type = employment_type;
    }

    const { data } = await api.get('/jobs/', { params });
    return data;
  },

  async createJob(payload) {
    const { data } = await api.post('/jobs/', payload);
    return data;
  },

  async getJob(jobId) {
    const { data } = await api.get(`/jobs/${jobId}/`);
    return data;
  },

  async updateJob(jobId, payload) {
    const { data } = await api.patch(`/jobs/${jobId}/`, payload);
    return data;
  },

  async deleteJob(jobId) {
    await api.delete(`/jobs/${jobId}/`);
  },
};
