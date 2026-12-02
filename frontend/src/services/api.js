import axios from 'axios';

import {
  clearTokens,
  getAccessToken,
  getRefreshToken,
  getSessionEpoch,
  setTokens,
} from '../utils/tokenStorage';

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL ||
  (import.meta.env.DEV ? '/api' : 'http://127.0.0.1:8000/api')
).replace(/\/+$/, '');

const PUBLIC_AUTH_PATHS = [
  '/auth/login/',
  '/auth/register/',
  '/auth/token/refresh/',
];

let isRefreshing = false;
let refreshSubscribers = [];
let unauthorizedHandler = null;

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}

function isPublicAuthRequest(url = '') {
  return PUBLIC_AUTH_PATHS.some((path) => url.includes(path));
}

function subscribeTokenRefresh(resolve, reject) {
  refreshSubscribers.push({ resolve, reject });
}

function notifyRefreshSuccess(newAccessToken, newRefreshToken) {
  refreshSubscribers.forEach(({ resolve }) =>
    resolve({ access: newAccessToken, refresh: newRefreshToken }),
  );
  refreshSubscribers = [];
}

function notifyRefreshFailure(error) {
  refreshSubscribers.forEach(({ reject }) => reject(error));
  refreshSubscribers = [];
}

function updateLogoutPayloadIfNeeded(config, newRefreshToken) {
  if (config.url?.includes('/auth/logout/') && newRefreshToken) {
    config.data = JSON.stringify({ refresh: newRefreshToken });
  }
}

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 15000,
});

api.interceptors.request.use(
  (config) => {
    if (!isPublicAuthRequest(config.url)) {
      const accessToken = getAccessToken();
      if (accessToken) {
        config.headers.Authorization = `Bearer ${accessToken}`;
      }
    }
    return config;
  },
  (error) => Promise.reject(error),
);

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    if (
      !error.response ||
      error.response.status !== 401 ||
      !originalRequest ||
      originalRequest._retry ||
      isPublicAuthRequest(originalRequest.url)
    ) {
      return Promise.reject(error);
    }

    const refreshToken = getRefreshToken();
    if (!refreshToken) {
      clearTokens();
      if (unauthorizedHandler) {
        unauthorizedHandler();
      }
      return Promise.reject(error);
    }

    const requestEpoch = getSessionEpoch();

    if (isRefreshing) {
      return new Promise((resolve, reject) => {
        subscribeTokenRefresh(
          ({ access, refresh }) => {
            if (getSessionEpoch() !== requestEpoch) {
              reject(error);
              return;
            }
            originalRequest._retry = true;
            originalRequest.headers.Authorization = `Bearer ${access}`;
            updateLogoutPayloadIfNeeded(originalRequest, refresh);
            resolve(api(originalRequest));
          },
          (refreshError) => {
            reject(refreshError);
          },
        );
      });
    }

    originalRequest._retry = true;
    isRefreshing = true;

    try {
      const { data } = await axios.post(
        `${API_BASE_URL}/auth/token/refresh/`,
        { refresh: refreshToken },
        {
          headers: { 'Content-Type': 'application/json' },
          timeout: 15000,
        },
      );

      // If the user logged out while refresh was in flight, abort storing new tokens.
      if (getSessionEpoch() !== requestEpoch) {
        const abortedError = new Error('Session cleared during token refresh.');
        notifyRefreshFailure(abortedError);
        return Promise.reject(abortedError);
      }

      const rotatedRefresh = data.refresh || refreshToken;
      setTokens({
        access: data.access,
        refresh: rotatedRefresh,
      });

      notifyRefreshSuccess(data.access, rotatedRefresh);
      originalRequest.headers.Authorization = `Bearer ${data.access}`;
      updateLogoutPayloadIfNeeded(originalRequest, rotatedRefresh);
      return api(originalRequest);
    } catch (refreshError) {
      clearTokens();
      notifyRefreshFailure(refreshError);
      if (unauthorizedHandler) {
        unauthorizedHandler();
      }
      return Promise.reject(refreshError);
    } finally {
      isRefreshing = false;
    }
  },
);

export { API_BASE_URL };
export default api;
