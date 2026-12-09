import { z } from 'zod';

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

// ---------------------------------------------------------------------------
// Analyses
// ---------------------------------------------------------------------------

export const SourceSchema = z.object({
  documentId: z.string().min(1),
  documentName: z.string(),
  excerpt: z.string(),
});
export type Source = z.infer<typeof SourceSchema>;

export const FindingSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  detail: z.string(),
  kind: z.enum(['extracted_fact', 'ai_interpretation']),
  severity: z.enum(['low', 'medium', 'high']),
  sources: z.array(SourceSchema).min(1),
});
export type Finding = z.infer<typeof FindingSchema>;

export const KeyValueSchema = z.object({
  key: z.string().min(1),
  value: z.string(),
  excerpt: z.string(),
});
export type KeyValue = z.infer<typeof KeyValueSchema>;

export const PerDocumentResultSchema = z.object({
  documentId: z.string().min(1),
  documentName: z.string(),
  summary: z.string(),
  keyValues: z.array(KeyValueSchema),
});
export type PerDocumentResult = z.infer<typeof PerDocumentResultSchema>;

export const ComparisonRowSchema = z.object({
  field: z.string().min(1),
  values: z.array(z.object({ documentId: z.string().min(1), value: z.string().nullable() })),
});
export type ComparisonRow = z.infer<typeof ComparisonRowSchema>;

export const AnalysisResultSchema = z.object({
  perDocument: z.array(PerDocumentResultSchema),
  comparisonTable: z.array(ComparisonRowSchema),
  discrepancies: z.array(FindingSchema),
  missingInformation: z.array(FindingSchema),
  consolidatedSummary: z.string(),
});
export type AnalysisResult = z.infer<typeof AnalysisResultSchema>;

export const ANALYSIS_LIMITS = {
  minDocuments: 1,
  maxDocuments: 10,
  minInstructionChars: 5,
  maxInstructionChars: 2000,
} as const;

export const CreateAnalysisRequestSchema = z.object({
  documentIds: z
    .array(z.string().trim().min(1, 'document IDs must not be empty'))
    .min(ANALYSIS_LIMITS.minDocuments, `select at least ${ANALYSIS_LIMITS.minDocuments} document`)
    .max(ANALYSIS_LIMITS.maxDocuments, `select at most ${ANALYSIS_LIMITS.maxDocuments} documents`)
    .refine((ids) => new Set(ids).size === ids.length, 'must not contain duplicates'),
  instruction: z
    .string()
    .trim()
    .min(ANALYSIS_LIMITS.minInstructionChars, `must be at least ${ANALYSIS_LIMITS.minInstructionChars} characters`)
    .max(ANALYSIS_LIMITS.maxInstructionChars, `must be at most ${ANALYSIS_LIMITS.maxInstructionChars} characters`),
});
export type CreateAnalysisRequest = z.input<typeof CreateAnalysisRequestSchema>;

export interface AnalysisResponse {
  id: string;
  instruction: string;
  documentIds: string[];
  result: AnalysisResult;
  createdAt: string;
}
