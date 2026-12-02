const ACCESS_TOKEN_KEY = 'careermind_access_token';
const REFRESH_TOKEN_KEY = 'careermind_refresh_token';

let sessionEpoch = 0;

export function getSessionEpoch() {
  return sessionEpoch;
}

export function getAccessToken() {
  return window.sessionStorage.getItem(ACCESS_TOKEN_KEY);
}

export function getRefreshToken() {
  return window.sessionStorage.getItem(REFRESH_TOKEN_KEY);
}

export function setTokens({ access, refresh }) {
  if (access) {
    window.sessionStorage.setItem(ACCESS_TOKEN_KEY, access);
  }
  if (refresh) {
    window.sessionStorage.setItem(REFRESH_TOKEN_KEY, refresh);
  }
}

export function clearTokens() {
  sessionEpoch += 1;
  window.sessionStorage.removeItem(ACCESS_TOKEN_KEY);
  window.sessionStorage.removeItem(REFRESH_TOKEN_KEY);
}

export function hasTokens() {
  return Boolean(getAccessToken() || getRefreshToken());
}
