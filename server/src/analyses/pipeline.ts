import type { z } from 'zod';
import {
  AnalysisResultSchema,
  type AnalysisResult,
  type Finding,
  type PerDocumentResult,
} from '../../../shared/types';
import { AppError } from '../errors';
import { InvalidModelOutputError, type LLMProvider } from './llm';
import {
  MAP_SYSTEM_PROMPT,
  mapUserPrompt,
  REDUCE_SYSTEM_PROMPT,
  reduceUserPrompt,
  retryUserPrompt,
} from './prompts';
import { MapOutputSchema, ReduceOutputSchema, type ModelFinding, type ReduceOutput } from './schemas';

export interface AnalysisDocument {
  id: string;
  name: string;
  text: string;
  truncated: boolean;
}

const MAP_CONCURRENCY = 3;
const MAX_EXCERPT = 500;

const clip = (s: string, max = MAX_EXCERPT) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

function describeIssues(error: z.ZodError): string {
  return error.issues
    .slice(0, 5)
    .map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`)
    .join('; ');
}

/**
 * Calls the model and validates its reply against `schema`. An invalid reply is retried once,
 * with the validation problems appended to the prompt; a second failure is a 502.
 */
async function completeValidated<T>(
  llm: LLMProvider,
  system: string,
  user: string,
  schema: z.ZodType<T>,
  what: string,
): Promise<T> {
  let problem = '';
  for (let attempt = 1; attempt <= 2; attempt++) {
    let raw: unknown;
    try {
      raw = await llm.completeJSON(system, attempt === 1 ? user : retryUserPrompt(user, problem));
    } catch (err) {
      if (err instanceof InvalidModelOutputError) {
        problem = err.message;
        continue;
      }
      console.error(`LLM call failed (${what}):`, err);
      throw new AppError(502, 'LLM_UNAVAILABLE', 'The AI provider could not be reached or returned an error. Please try again.');
    }
    const parsed = schema.safeParse(raw);
    if (parsed.success) return parsed.data;
    problem = describeIssues(parsed.error);
  }
  console.error(`Invalid AI output for ${what} after 2 attempts: ${problem}`);
  throw new AppError(
    502,
    'INVALID_AI_RESPONSE',
    `The AI returned a response in an unexpected format for the ${what}, even after a retry. Please try again.`,
  );
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/**
 * Drops anything that points at a document outside this analysis, takes document names from the
 * database rather than the model, and gives findings stable IDs.
 */
function sanitise(reduced: ReduceOutput, docs: AnalysisDocument[]) {
  const names = new Map(docs.map((d) => [d.id, d.name]));

  const findings = (list: ModelFinding[], prefix: string): Finding[] =>
    list
      .map((f) => ({
        ...f,
        sources: f.sources
          .filter((s) => names.has(s.documentId))
          .map((s) => ({ documentId: s.documentId, documentName: names.get(s.documentId)!, excerpt: clip(s.excerpt) })),
      }))
      .filter((f) => f.sources.length > 0)
      .map((f, i) => ({ id: `${prefix}-${i + 1}`, ...f }));

  const comparisonTable = reduced.comparisonTable.map((row) => {
    const byDoc = new Map<string, string | null>();
    for (const v of row.values) if (names.has(v.documentId) && !byDoc.has(v.documentId)) byDoc.set(v.documentId, v.value);
    return { field: row.field, values: docs.map((d) => ({ documentId: d.id, value: byDoc.get(d.id) ?? null })) };
  });

  return {
    comparisonTable,
    discrepancies: findings(reduced.discrepancies, 'discrepancy'),
    missingInformation: findings(reduced.missingInformation, 'missing'),
    consolidatedSummary: reduced.consolidatedSummary,
  };
}

export async function runAnalysis(llm: LLMProvider, instruction: string, docs: AnalysisDocument[]): Promise<AnalysisResult> {
  // MAP: each document on its own, so one document's text can never leak into another's results.
  const perDocument: PerDocumentResult[] = await mapLimit(docs, MAP_CONCURRENCY, async (doc) => {
    const out = await completeValidated(llm, MAP_SYSTEM_PROMPT, mapUserPrompt(instruction, doc), MapOutputSchema, `analysis of "${doc.name}"`);
    return {
      documentId: doc.id,
      documentName: doc.name,
      summary: out.summary,
      keyValues: out.keyValues.map((kv) => ({ key: kv.key, value: kv.value, excerpt: clip(kv.excerpt) })),
    };
  });

  // REDUCE: only the structured per-document results, never the raw text.
  const reduced = await completeValidated(
    llm,
    REDUCE_SYSTEM_PROMPT,
    reduceUserPrompt(instruction, perDocument),
    ReduceOutputSchema,
    'cross-document comparison',
  );

  return AnalysisResultSchema.parse({ perDocument, ...sanitise(reduced, docs) });
}
