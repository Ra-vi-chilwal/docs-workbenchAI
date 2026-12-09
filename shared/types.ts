export interface HealthResponse {
  status: 'ok';
}

export interface ApiError {
  error: { code: string; message: string };
}

export type DocumentStatus = 'ready' | 'failed';

export interface DocumentSummary {
  id: string;
  originalName: string;
  mimeType: string | null;
  sizeBytes: number;
  status: DocumentStatus;
  error: string | null;
  chunkCount: number;
  createdAt: string;
}

export interface UploadDocumentsResponse {
  documents: DocumentSummary[];
}

export interface ListDocumentsResponse {
  documents: DocumentSummary[];
}
