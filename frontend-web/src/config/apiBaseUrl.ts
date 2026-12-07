export function resolveDefaultApiBaseUrl() {
  const envApiBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim();
  if (envApiBaseUrl) {
    return envApiBaseUrl.replace(/\/+$/, '');
  }

  if (typeof window === 'undefined') {
    return 'http://localhost:8080';
  }

  const { protocol, hostname, port, origin } = window.location;
  const isLocalHostname = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';

  if (isLocalHostname && port && port !== '8080') {
    return `${protocol}//${hostname}:8080`;
  }

  return origin;
}

export const defaultApiBaseUrl = resolveDefaultApiBaseUrl();
