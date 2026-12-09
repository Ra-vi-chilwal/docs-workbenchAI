import type { AnalysisResult, FindingKind, SourceRef } from '../../../shared/types';

export const KIND_LABEL: Record<FindingKind, string> = {
  extracted_fact: 'Extracted fact',
  ai_interpretation: 'AI interpretation',
};

/** Escape characters that would break a Markdown table cell. */
const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');

const sources = (refs: SourceRef[]) =>
  refs.length ? refs.map((r) => `${r.documentName}: "${r.excerpt}"`).join('; ') : 'none';

export function analysisToMarkdown(a: AnalysisResult): string {
  const docName = new Map(a.documents.map((d) => [d.id, d.name]));
  const out: string[] = [];

  out.push('# Document analysis', '', `**Instruction:** ${a.instruction}`, '');
  out.push(`**Documents:** ${a.documents.map((d) => d.name).join(', ')}`, '');

  out.push('## Summary', '');
  if (a.summary.length === 0) out.push('_No summary._');
  a.summary.forEach((s) => out.push(`- ${s.text} _(${KIND_LABEL[s.kind]}; sources: ${sources(s.sources)})_`));
  out.push('');

  out.push('## Discrepancies', '');
  if (a.discrepancies.length === 0) out.push('_No discrepancies found._');
  a.discrepancies.forEach((d) =>
    out.push(
      `- **${d.field}** [${d.severity}]: ${d.description} _(${KIND_LABEL[d.kind]}; sources: ${sources(d.sources)})_`,
    ),
  );
  out.push('');

  out.push('## Comparison', '');
  if (a.comparison.length === 0) {
    out.push('_No comparable fields._');
  } else {
    out.push(`| Field | ${a.documents.map((d) => cell(d.name)).join(' | ')} |`);
    out.push(`| --- | ${a.documents.map(() => '---').join(' | ')} |`);
    a.comparison.forEach((row) => {
      const vals = a.documents.map((d) => cell(row.cells[d.id]?.value ?? '—'));
      out.push(`| ${cell(row.field)}${row.consistent ? '' : ' ⚠'} | ${vals.join(' | ')} |`);
    });
  }
  out.push('');

  out.push('## Missing information', '');
  if (a.missingInfo.length === 0) out.push('_Nothing missing._');
  a.missingInfo.forEach((m) => {
    const where = m.documentId ? docName.get(m.documentId) ?? m.documentId : 'all documents';
    out.push(`- **${m.item}** (missing from ${where}): ${m.description} _(${KIND_LABEL[m.kind]})_`);
  });
  out.push('');

  out.push('## Key values per document', '');
  a.keyValues.forEach((doc) => {
    out.push(`### ${doc.documentName}`, '');
    if (doc.values.length === 0) out.push('_No key values._');
    doc.values.forEach((v) =>
      out.push(`- **${v.field}** (${v.category}): ${v.value} _(${KIND_LABEL[v.kind]}; sources: ${sources(v.sources)})_`),
    );
    out.push('');
  });

  return out.join('\n').trim() + '\n';
}
