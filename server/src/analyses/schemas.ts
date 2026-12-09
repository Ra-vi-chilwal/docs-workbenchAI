import { z } from 'zod';
import { ComparisonRowSchema, FindingSchema, KeyValueSchema } from '../../../shared/types';

/**
 * Shapes the model must return. They are narrower than the public result: the server, not the
 * model, supplies document IDs and names for each per-document result and the IDs of findings.
 */
export const MapOutputSchema = z.object({
  summary: z.string().min(1),
  keyValues: z.array(KeyValueSchema).max(100),
});
export type MapOutput = z.infer<typeof MapOutputSchema>;

export const ModelFindingSchema = FindingSchema.omit({ id: true });
export type ModelFinding = z.infer<typeof ModelFindingSchema>;

export const ReduceOutputSchema = z.object({
  comparisonTable: z.array(ComparisonRowSchema).max(100),
  discrepancies: z.array(ModelFindingSchema).max(100),
  missingInformation: z.array(ModelFindingSchema).max(100),
  consolidatedSummary: z.string().min(1),
});
export type ReduceOutput = z.infer<typeof ReduceOutputSchema>;
