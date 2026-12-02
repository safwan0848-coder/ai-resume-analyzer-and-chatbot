import api from './api';

export const knowledgeBaseService = {
  async listDocuments({ page = 1, status = '', category = '', search = '' } = {}) {
    const params = { page };
    if (status) {
      params.status = status;
    }
    if (category) {
      params.category = category;
    }
    if (search) {
      params.search = search;
    }
    const { data } = await api.get('/knowledge-base/documents/', { params });
    return data;
  },

  async uploadDocument(formData) {
    const { data } = await api.post('/knowledge-base/documents/', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data;
  },

  async getDocument(documentId) {
    const { data } = await api.get(`/knowledge-base/documents/${documentId}/`);
    return data;
  },

  async listDocumentChunks(documentId, { page = 1 } = {}) {
    const { data } = await api.get(`/knowledge-base/documents/${documentId}/chunks/`, {
      params: { page },
    });
    return data;
  },

  async getDocumentStatus(documentId) {
    const { data } = await api.get(`/knowledge-base/documents/${documentId}/status/`);
    return data;
  },

  async reprocessDocument(documentId) {
    const { data } = await api.post(`/knowledge-base/documents/${documentId}/reprocess/`);
    return data;
  },

  async deleteDocument(documentId) {
    await api.delete(`/knowledge-base/documents/${documentId}/`);
  },

  async retrieveKnowledge({ query, top_k = 5, category = '', file_type = '', document_id = '' }) {
    const payload = { query, top_k };
    if (category) {
      payload.category = category;
    }
    if (file_type) {
      payload.file_type = file_type;
    }
    if (document_id) {
      payload.document_id = document_id;
    }
    const { data } = await api.post('/knowledge-base/retrieve/', payload);
    return data;
  },
};
