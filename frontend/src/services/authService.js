import api from './api';

export const authService = {
  async register({ email, first_name, last_name, password, password_confirm }) {
    const { data } = await api.post('/auth/register/', {
      email,
      first_name,
      last_name,
      password,
      password_confirm,
    });
    return data;
  },

  async login({ email, password }) {
    const { data } = await api.post('/auth/login/', {
      email,
      password,
    });
    return data;
  },

  async logout(refresh) {
    const { data } = await api.post('/auth/logout/', {
      refresh,
    });
    return data;
  },

  async getProfile() {
    const { data } = await api.get('/auth/profile/');
    return data;
  },

  async updateProfile({ first_name, last_name }) {
    const { data } = await api.patch('/auth/profile/', {
      first_name,
      last_name,
    });
    return data;
  },
};
