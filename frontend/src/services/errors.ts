import axios from 'axios';

/** Safely extract API errors without weakening TypeScript with `any`. */
export function getErrorResponseData(error: unknown): { detail?: string; message?: string } {
  if (axios.isAxiosError(error)) {
    return (error.response?.data || {}) as { detail?: string; message?: string };
  }
  if (typeof error === 'object' && error !== null && 'response' in error) {
    const response = (error as { response?: { data?: unknown } }).response;
    if (response && typeof response.data === 'object' && response.data !== null) {
      return response.data as { detail?: string; message?: string };
    }
  }
  return {};
}
