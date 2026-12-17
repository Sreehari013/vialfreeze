const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
const TIMEOUT_MS = 15000;

async function requestWithTimeout(path, options = {}) {
  if (!API_BASE) {
    throw new Error('VITE_API_URL is not configured. Check frontend/.env or Amplify environment variables.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const response = await fetch(`${API_BASE}${path}`, {
      ...options,
      signal: controller.signal,
      headers: {
        'content-type': 'application/json',
        ...(options.headers || {}),
      },
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || `Server returned HTTP ${response.status}`);
    }
    return data;
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error('Request timed out after 15 seconds. Please check your connection and try again.');
    }
    throw new Error(err.message || 'Unable to reach the VialFreeze backend API.');
  } finally {
    clearTimeout(timer);
  }
}

export function analyzeSession(payload) {
  return requestWithTimeout('/analyze', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function dispatchSession(payload) {
  return requestWithTimeout('/dispatch', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchSessions() {
  return requestWithTimeout('/sessions', {
    method: 'GET',
  });
}
