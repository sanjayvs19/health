/**
 * HealthSnap Central API Client
 * Connects the React frontend to the FastAPI backend with JWT Bearer authentication.
 */

// Where the API lives:
// - Default (empty): same origin. In production the backend serves this website, and
//   in development Vite proxies /api to http://localhost:8000 (see vite.config.js).
// - Set VITE_API_URL only when the website is hosted separately from the API
//   (e.g. site on Vercel, API on Render). No trailing slash.
import { utcOffsetMinutes } from '../utils/dates';

const BASE_URL = (import.meta.env.VITE_API_URL || '').trim().replace(/\/$/, '');

const TOKEN_KEY = 'healthsnap_jwt_token';

// GitHub Pages only serves static files. If the site is built for Pages without an API
// address, every /api call lands on github.io and fails with a confusing 404/405.
const API_NOT_CONFIGURED =
  !BASE_URL && typeof window !== 'undefined' && /\.github\.io$/i.test(window.location.hostname);
const API_NOT_CONFIGURED_MSG =
  'The HealthSnap backend is not connected to this website yet. The site owner needs to deploy the API ' +
  '(e.g. on Render) and set the VITE_API_URL repository variable. Demo Mode still works.';

// The sign-in lives in sessionStorage on purpose: reloading keeps you signed in, but closing
// the browser or tab signs you out, so reopening the site asks you to sign in again.
// (Older versions kept it in localStorage; drop that copy so nobody stays signed in forever.)
try { localStorage.removeItem(TOKEN_KEY); } catch { /* storage unavailable */ }

export const tokenStorage = {
  get: () => sessionStorage.getItem(TOKEN_KEY),
  set: (token) => sessionStorage.setItem(TOKEN_KEY, token),
  clear: () => sessionStorage.removeItem(TOKEN_KEY)
};

async function request(endpoint, options = {}) {
  if (API_NOT_CONFIGURED) throw new Error(API_NOT_CONFIGURED_MSG);
  const url = `${BASE_URL}${endpoint}`;
  const token = tokenStorage.get();

  const headers = {
    ...options.headers
  };

  if (token && !headers['Authorization']) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  // Tell the server which calendar day it is for this person (it runs in UTC).
  headers['X-UTC-Offset'] = String(utcOffsetMinutes());

  // If body is an object and not FormData, stringify it and set JSON header
  let body = options.body;
  if (body && !(body instanceof FormData) && typeof body === 'object') {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(body);
  }

  try {
    const response = await fetch(url, {
      ...options,
      headers,
      body
    });

    // Handle 204 No Content
    if (response.status === 204) {
      return null;
    }

    let data;
    try {
      data = await response.json();
    } catch {
      data = null;
    }

    if (!response.ok) {
      let errorMsg = data?.detail || response.statusText || 'An error occurred';
      if (Array.isArray(errorMsg)) {
        // FastAPI validation errors
        errorMsg = errorMsg.map(err => err.msg || JSON.stringify(err)).join(', ');
      }
      
      const error = new Error(errorMsg);
      error.status = response.status;
      error.data = data;
      throw error;
    }

    return data;
  } catch (err) {
    if (err.name === 'TypeError') {
      // fetch() only throws a TypeError when the request never got an answer.
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
      throw new Error(
        offline
          ? "You appear to be offline. Check your internet connection and try again."
          : "Can't reach the HealthSnap server right now. If the site has been idle it can take up to a minute to wake up - please try again shortly."
      );
    }
    throw err;
  }
}

// Ping the API so an idle (sleeping) free-tier server starts waking up while the
// visitor is still reading the landing page.
export function warmUpServer() {
  fetch(`${BASE_URL}/api/health`, { method: 'GET', cache: 'no-store' }).catch(() => {});
}

export const api = {
  auth: {
    signup: (userData) => request('/api/auth/signup', { method: 'POST', body: userData }),
    login: (credentials) => request('/api/auth/login', { method: 'POST', body: credentials }),
    getMe: () => request('/api/auth/me', { method: 'GET' }),
    forgotPassword: (email) => request('/api/auth/forgot-password', { method: 'POST', body: { email } }),
    resetPassword: (data) => request('/api/auth/reset-password', { method: 'POST', body: data }),
    logout: () => {
      tokenStorage.clear();
      return request('/api/auth/logout', { method: 'POST' }).catch(() => null);
    }
  },

  users: {
    getProfile: () => request('/api/users/me', { method: 'GET' }),
    updateProfile: (data) => request('/api/users/me', { method: 'PUT', body: data }),
    deleteAccount: () => request('/api/users/me', { method: 'DELETE' })
  },

  wellness: {
    getAll: () => request('/api/wellness', { method: 'GET' }),
    getById: (id) => request(`/api/wellness/${id}`, { method: 'GET' }),
    create: (data) => request('/api/wellness', { method: 'POST', body: data }),
    update: (id, data) => request(`/api/wellness/${id}`, { method: 'PUT', body: data }),
    delete: (id) => request(`/api/wellness/${id}`, { method: 'DELETE' }),
    createSelfReport: (data) => request('/api/wellness/self-report', { method: 'POST', body: data }),
    getSelfReports: () => request('/api/wellness/self-report', { method: 'GET' })
  },

  activity: {
    get: () => request('/api/activity', { method: 'GET' }),
    log: (data) => request('/api/activity', { method: 'POST', body: data })
  },

  sleep: {
    get: () => request('/api/sleep', { method: 'GET' }),
    log: (data) => request('/api/sleep', { method: 'POST', body: data })
  },

  food: {
    analyze: async (file, customName = '') => {
      const formData = new FormData();
      formData.append('file', file);
      if (customName) formData.append('custom_name', customName);
      return request('/api/food/analyze', {
        method: 'POST',
        body: formData
      });
    },
    analyzeStatus: () => request('/api/food/analyze/status', { method: 'GET' }),
    logMeal: (data) => request('/api/food', { method: 'POST', body: data }),
    getLogs: () => request('/api/food', { method: 'GET' })
  },

  voice: {
    transcribe: async ({ file, transcript, autoSaveJournal = false }) => {
      const formData = new FormData();
      if (file) formData.append('file', file);
      if (transcript) formData.append('transcript', transcript);
      formData.append('auto_save_journal', autoSaveJournal ? 'true' : 'false');
      return request('/api/voice/transcribe', {
        method: 'POST',
        body: formData
      });
    }
  },

  ai: {
    analyze: () => request('/api/ai/analyze', { method: 'POST' })
  },

  dashboard: {
    get: () => request('/api/dashboard', { method: 'GET' })
  },

  reports: {
    getDaily: (dateStr) => request(`/api/reports/daily?date=${dateStr}`),
    getWeekly: (startDate, endDate) => request(`/api/reports/weekly?start_date=${startDate}&end_date=${endDate}`),
    getMonthly: (year, month) => request(`/api/reports/monthly?year=${year}&month=${month}`),
    
    // Authenticated binary/text file downloader
    downloadFile: async (path, defaultFilename) => {
      const url = `${BASE_URL}${path}`;
      const token = tokenStorage.get();
      // Same day-of-the-user header as every other request, or the report is built for the server's UTC day.
      const headers = { 'X-UTC-Offset': String(utcOffsetMinutes()) };
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const res = await fetch(url, { headers });
      if (!res.ok) {
        throw new Error(`Download failed with status ${res.status}`);
      }

      const blob = await res.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = defaultFilename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(downloadUrl);
    }
  }
};

export default api;

