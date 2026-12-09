import type { AnalysisResponse, AnalysisResult, Finding, Source } from '../../../shared/types';

export const KIND_LABEL: Record<Finding['kind'], string> = {
  extracted_fact: 'Extracted fact',
  ai_interpretation: 'AI interpretation',
};

export interface DocColumn {
  id: string;
  name: string;
}

/**
 * Documents in result order. Columns come from perDocument, plus any document that only
 * appears in the comparison table. `fallbackNames` covers ids the result doesn't name.
 */
export function documentColumns(result: AnalysisResult, fallbackNames: Map<string, string>): DocColumn[] {
  const cols = new Map<string, string>();
  result.perDocument.forEach((d) => cols.set(d.documentId, d.documentName));
  result.comparisonTable.forEach((row) =>
    row.values.forEach((v) => {
      if (!cols.has(v.documentId)) cols.set(v.documentId, fallbackNames.get(v.documentId) ?? v.documentId);
    }),
  );
  return [...cols].map(([id, name]) => ({ id, name }));
}

const normalise = (v: string) => v.trim().toLowerCase().replace(/\s+/g, ' ');

/** A comparison row is a mismatch when two or more documents give different non-empty values. */
export function isMismatch(row: AnalysisResult['comparisonTable'][number]) {
  const vals = new Set(row.values.map((v) => v.value).filter((v): v is string => !!v?.trim()).map(normalise));
  return vals.size > 1;
}

/** Escape characters that would break a Markdown table cell. */
const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
const sources = (refs: Source[]) => refs.map((r) => `${r.documentName}: "${r.excerpt}"`).join('; ');

function findingLines(list: Finding[], empty: string) {
  if (list.length === 0) return [`_${empty}_`];
  return list.flatMap((f) => [
    `- **${f.title}** [${f.severity} · ${KIND_LABEL[f.kind]}]: ${f.detail}`,
    `  - Sources: ${sources(f.sources)}`,
  ]);
}

export function analysisToMarkdown(a: AnalysisResponse, fallbackNames: Map<string, string>): string {
  const r = a.result;
  const cols = documentColumns(r, fallbackNames);
  const out: string[] = [];

  out.push('# Document analysis', '');
  out.push(`**Instruction:** ${a.instruction}  `, `**Documents:** ${cols.map((c) => c.name).join(', ')}  `);
  out.push(`**Created:** ${new Date(a.createdAt).toLocaleString()}`, '');

  out.push(`## Summary _(${KIND_LABEL.ai_interpretation})_`, '', r.consolidatedSummary || '_No summary._', '');

  out.push('## Discrepancies', '', ...findingLines(r.discrepancies, 'No discrepancies found.'), '');

  out.push('## Comparison table', '');
  if (r.comparisonTable.length === 0) {
    out.push('_No comparable fields._');
  } else {
    out.push(`| Field | ${cols.map((c) => cell(c.name)).join(' | ')} |`);
    out.push(`| --- | ${cols.map(() => '---').join(' | ')} |`);
    r.comparisonTable.forEach((row) => {
      const byDoc = new Map(row.values.map((v) => [v.documentId, v.value]));
      const vals = cols.map((c) => cell(byDoc.get(c.id) ?? '—'));
      out.push(`| ${cell(row.field)}${isMismatch(row) ? ' ⚠' : ''} | ${vals.join(' | ')} |`);
    });
  }
  out.push('');

  out.push('## Missing information', '', ...findingLines(r.missingInformation, 'Nothing missing.'), '');

  out.push('## Per-document key values', '');
  r.perDocument.forEach((d) => {
    out.push(`### ${d.documentName}`, '');
    if (d.summary) out.push(`${d.summary} _(${KIND_LABEL.ai_interpretation})_`, '');
    if (d.keyValues.length === 0) out.push('_No key values._');
    d.keyValues.forEach((kv) => out.push(`- **${kv.key}:** ${kv.value} — "${kv.excerpt}" _(${KIND_LABEL.extracted_fact})_`));
    out.push('');
  });

  return out.join('\n').trim() + '\n';
}
