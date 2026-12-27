// The only file that knows where the API is.
const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:4000';

export const MATCH_ID = 'demo';
export const MATCH_PATH = `/matches/${MATCH_ID}`;

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export async function api(path, { method = 'GET', body, token, signal } = {}) {
  let res;
  try {
    res = await fetch(`${API_URL}/api${path}`, {
      method,
      signal,
      headers: {
        ...(body && { 'Content-Type': 'application/json' }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: body && JSON.stringify(body),
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError(0, "Can't reach the server. Check your connection and try again.");
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? 'Something went wrong');
  return data;
}

export function liveUrl(since) {
  const url = new URL('/ws', API_URL);
  url.protocol = url.protocol.replace('http', 'ws');
  url.search = new URLSearchParams({ matchId: MATCH_ID, since });
  return url;
}
