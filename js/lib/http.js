import { REQUEST_TIMEOUT_MS } from '../config.js';

const cache = new Map();

export function httpError(status) {
  const error = new Error(`status ${status}`);
  error.kind = 'http';
  error.status = status;
  return error;
}

async function request(url, options) {
  const res = await fetch(url, { ...options, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (!res.ok) throw httpError(res.status);
  return res.json();
}

/* Remembers successful answers until the page closes, so that changing the language or
   the audience redraws the page without asking the databases again. */
export function fetchJson(url, options) {
  const key = url + (options?.body || '');
  if (!cache.has(key)) {
    const pending = request(url, options);
    cache.set(key, pending);
    pending.catch(() => cache.delete(key));
  }
  return cache.get(key);
}

export const withParams = (url, params) => `${url}?${new URLSearchParams(params)}`;

/* For optional data: a failure becomes null, and the page says that part is missing. */
export const soft = (promise) => promise.catch(() => null);
