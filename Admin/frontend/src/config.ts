const rawApiBaseUrl = import.meta.env.VITE_API_BASE_URL as string | undefined;
const rawSocketUrl = import.meta.env.VITE_SOCKET_URL as string | undefined;

export const API_BASE_URL = (rawApiBaseUrl ?? "").trim().replace(/\/+$/, "");
export const SOCKET_URL =
  (rawSocketUrl ?? "").trim().replace(/\/+$/, "") || API_BASE_URL || window.location.origin;

export function apiUrl(path: string): string {
  return `${API_BASE_URL}${path}`;
}
