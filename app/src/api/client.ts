import { Platform } from 'react-native';

const rawOrigin =
  process.env.EXPO_PUBLIC_API_URL ||
  'https://api.sikchakhub.in';

export const API_ORIGIN = rawOrigin.replace(/\/+$/, '').replace(/\/api(\/v1)?$/, '');
export const API_BASE_URL = `${API_ORIGIN}/api/v1`;

let authTokenMemory: string | null = null;

export function setApiAuthToken(token: string | null) {
  authTokenMemory = token;
}

export function getApiAuthToken(): string | null {
  return authTokenMemory;
}

export function resolveAssetUrl(path?: string | null): string | undefined {
  if (!path) return undefined;
  if (path.startsWith('http://') || path.startsWith('https://') || path.startsWith('data:')) {
    return path;
  }
  const clean = path.startsWith('/') ? path : `/${path}`;
  return `${API_ORIGIN}${clean}`;
}

export async function fetchFromApi<T = any>(
  endpoint: string,
  options: RequestInit = {},
  explicitToken?: string | null
): Promise<T> {
  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const url = `${API_BASE_URL}${cleanEndpoint}`;
  const token = explicitToken !== undefined ? explicitToken : authTokenMemory;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };

  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(url, {
    ...options,
    headers,
  });

  const text = await res.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    return { success: false, message: text || `Request failed (${res.status})` } as unknown as T;
  }
}
