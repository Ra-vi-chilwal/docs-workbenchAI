import type {
  AnalyseRequest,
  AnalyseResponse,
  AnalysisResult,
  ApiError,
  DocumentSummary,
  ListDocumentsResponse,
  UploadDocumentsResponse,
} from '../../shared/types';

export class RequestError extends Error {
  constructor(
    message: string,
    public code: string,
    public status: number,
  ) {
    super(message);
  }
}

const FRIENDLY: Record<string, string> = {
  FILE_TOO_LARGE: 'A file is larger than the server allows.',
  TOO_MANY_FILES: 'Too many files in one upload.',
};

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    throw new RequestError('Cannot reach the server. Check that it is running and try again.', 'NETWORK', 0);
  }

  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const err = (body as ApiError | null)?.error;
    const message = err?.message || FRIENDLY[err?.code ?? ''] || `Request failed (HTTP ${res.status})`;
    throw new RequestError(message, err?.code ?? 'HTTP_ERROR', res.status);
  }
  if (body === null) throw new RequestError('The server returned an unreadable response.', 'BAD_RESPONSE', res.status);
  return body as T;
}

export async function listDocuments(): Promise<DocumentSummary[]> {
  return (await request<ListDocumentsResponse>('/api/documents')).documents;
}

export async function uploadDocuments(files: File[]): Promise<DocumentSummary[]> {
  const form = new FormData();
  files.forEach((f) => form.append('files', f, f.name));
  return (await request<UploadDocumentsResponse>('/api/documents', { method: 'POST', body: form })).documents;
}

export async function analyse(payload: AnalyseRequest): Promise<AnalysisResult> {
  try {
    const res = await request<AnalyseResponse>('/api/analyses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return res.analysis;
  } catch (err) {
    if (err instanceof RequestError && err.code === 'NOT_FOUND') {
      throw new RequestError('The analysis endpoint is not available on the server yet.', err.code, err.status);
    }
    throw err;
  }
}
