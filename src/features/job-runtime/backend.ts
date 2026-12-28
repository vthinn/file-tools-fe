// This address is only used by Next.js on the server.
import { parsePdfResourceLimits } from './pdf-resources';

export function backendRequest(path: string, headers?: HeadersInit) {
  const origin = process.env.BACKEND_API_ORIGIN ?? process.env.BACKEND_INTERNAL_ORIGIN ?? 'http://127.0.0.1:3179';
  return fetch(new URL(path, origin), {
    headers,
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
  });
}

export async function pdfResourceLimits() {
  try {
    const response = await backendRequest('/api/capabilities');
    return parsePdfResourceLimits(response.ok ? (await response.json()).pdfResources : undefined);
  } catch {
    return parsePdfResourceLimits(undefined);
  }
}

export async function strongCompressionEnabled() {
  try {
    const response = await backendRequest('/api/capabilities');
    return response.ok && (await response.json()).pdfStrongCompression === true;
  } catch {
    return false;
  }
}

export async function scanXlsxEnabled() {
  try {
    const response = await backendRequest('/api/capabilities');
    return response.ok && (await response.json()).scanXlsx === true;
  } catch {
    return false;
  }
}

export async function smartXlsxEnabled() {
  try {
    const response = await backendRequest('/api/capabilities');
    return response.ok && (await response.json()).xlsxSmart === true;
  } catch {
    return false;
  }
}

export async function structuredXlsxEnabled() {
  try {
    const response = await backendRequest('/api/capabilities');
    if (!response.ok) return false;
    const capabilities = await response.json();
    return capabilities.xlsxSmart === true && capabilities.xlsxStructure === true;
  } catch {
    return false;
  }
}

export async function dataXlsxEnabled() {
  try {
    const response = await backendRequest('/api/capabilities');
    if (!response.ok) return false;
    const capabilities = await response.json();
    return capabilities.xlsxSmart === true && capabilities.xlsxStructure === true && capabilities.xlsxData === true;
  } catch {
    return false;
  }
}
