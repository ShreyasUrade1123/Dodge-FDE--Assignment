/**
 * API configuration for the SAP O2C Graph Explorer.
 *
 * In development: VITE_API_URL is not set → API_BASE = '' → requests use
 * relative paths like '/api/graph' → Vite dev server proxies them to localhost:8000.
 *
 * In production: VITE_API_URL is set to the backend URL (e.g. https://your-app.onrender.com)
 * → API_BASE is that URL → requests go directly to the backend.
 */
export const API_BASE = import.meta.env.VITE_API_URL || '';
