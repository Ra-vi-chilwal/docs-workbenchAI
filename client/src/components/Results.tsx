import { useMemo, useState } from 'react';
import type { AnalysisResponse, Finding, Source } from '../../../shared/types';
import { analysisToMarkdown, documentColumns, isMismatch } from '../lib/markdown';
import { CopyButton } from './CopyButton';
import { FindingMeta, KindTag } from './Sources';

type TabId = 'discrepancies' | 'comparison' | 'missing' | 'perDocument' | 'summary';

const Empty = ({ children }: { children: string }) => <p className="muted empty">{children}</p>;
const keyOf = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ');

interface Props {
  analysis: AnalysisResponse;
  /** Names of known documents by id, used when the result itself doesn't name one. */
  docNames: Map<string, string>;
}

export function Results({ analysis, docNames }: Props) {
  const [tab, setTab] = useState<TabId>('discrepancies');
  const r = analysis.result;
  const columns = useMemo(() => documentColumns(r, docNames), [r, docNames]);

  const tabs: { id: TabId; label: string; count?: number }[] = [
    { id: 'discrepancies', label: 'Discrepancies', count: r.discrepancies.length },
    { id: 'comparison', label: 'Comparison table', count: r.comparisonTable.length },
    { id: 'missing', label: 'Missing info', count: r.missingInformation.length },
    { id: 'perDocument', label: 'Per-document key values', count: r.perDocument.length },
    { id: 'summary', label: 'Summary' },
  ];

  return (
    <section className="card">
      <div className="results-header">
        <div>
          <h2>Results</h2>
          <p className="muted small">
            “{analysis.instruction}” · {columns.length} document{columns.length === 1 ? '' : 's'} ·{' '}
            {new Date(analysis.createdAt).toLocaleString()}
          </p>
        </div>
        <div className="row gap">
          <CopyButton label="Copy as Markdown" getText={() => analysisToMarkdown(analysis, docNames)} />
          <CopyButton label="Copy JSON" getText={() => JSON.stringify(analysis, null, 2)} />
        </div>
      </div>

      <div className="tabs" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            className={`tab${tab === t.id ? ' active' : ''}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
            {t.count != null && <span className="tab-count">{t.count}</span>}
          </button>
        ))}
      </div>

      <div className="tab-panel" role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'discrepancies' && <Findings list={r.discrepancies} empty="No discrepancies found." />}
        {tab === 'comparison' && <Comparison analysis={analysis} columns={columns} />}
        {tab === 'missing' && <Findings list={r.missingInformation} empty="No missing information detected." />}
        {tab === 'perDocument' && <PerDocument analysis={analysis} />}
        {tab === 'summary' && <Summary analysis={analysis} />}
      </div>
    </section>
  );
}

function Findings({ list, empty }: { list: Finding[]; empty: string }) {
  if (list.length === 0) return <Empty>{empty}</Empty>;
  return (
    <ul className="findings">
      {list.map((f) => (
        <li key={f.id} className="finding">
          <div className="finding-head">
            <strong>{f.title}</strong>
            <span className={`severity ${f.severity}`}>{f.severity}</span>
          </div>
          {f.detail && <p>{f.detail}</p>}
          <FindingMeta kind={f.kind} sources={f.sources} />
        </li>
      ))}
    </ul>
  );
}

function Comparison({ analysis, columns }: { analysis: AnalysisResponse; columns: { id: string; name: string }[] }) {
  const r = analysis.result;

  // Comparison values carry no excerpt; borrow one from the document's key values when the field matches.
  const excerptFor = useMemo(() => {
    const m = new Map<string, Source>();
    r.perDocument.forEach((d) =>
      d.keyValues.forEach((kv) =>
        m.set(`${d.documentId}::${keyOf(kv.key)}`, {
          documentId: d.documentId,
          documentName: d.documentName,
          excerpt: kv.excerpt,
        }),
      ),
    );
    return (docId: string, field: string) => m.get(`${docId}::${keyOf(field)}`);
  }, [r]);

  if (r.comparisonTable.length === 0) return <Empty>No comparable fields.</Empty>;

  return (
    <div className="table-wrap">
      <table className="compare">
        <thead>
          <tr>
            <th>Field</th>
            {columns.map((c) => (
              <th key={c.id}>📄 {c.name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {r.comparisonTable.map((row, i) => {
            const mismatch = isMismatch(row);
            const byDoc = new Map(row.values.map((v) => [v.documentId, v.value]));
            return (
              <tr key={`${row.field}-${i}`} className={mismatch ? 'inconsistent' : ''}>
                <th scope="row">
                  {row.field}
                  {mismatch && (
                    <span className="mismatch" title="Values differ across documents">
                      mismatch
                    </span>
                  )}
                </th>
                {columns.map((c) => {
                  const value = byDoc.get(c.id);
                  if (!value) {
                    return (
                      <td key={c.id}>
                        <span className="muted">— not found</span>
                      </td>
                    );
                  }
                  const src = excerptFor(c.id, row.field);
                  return (
                    <td key={c.id}>
                      <div className="cell-value">{value}</div>
                      {src ? (
                        <FindingMeta kind="extracted_fact" sources={[src]} />
                      ) : (
                        <div className="finding-meta">
                          <KindTag kind="extracted_fact" />
                        </div>
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function PerDocument({ analysis }: { analysis: AnalysisResponse }) {
  const docs = analysis.result.perDocument;
  if (docs.length === 0) return <Empty>No per-document results.</Empty>;
  return (
    <div className="kv-docs">
      {docs.map((d) => (
        <div key={d.documentId} className="kv-doc">
          <h3>📄 {d.documentName}</h3>
          {d.summary && (
            <div className="finding doc-summary">
              <p>{d.summary}</p>
              <div className="finding-meta">
                <KindTag kind="ai_interpretation" />
              </div>
            </div>
          )}
          {d.keyValues.length === 0 ? (
            <Empty>No key values in this document.</Empty>
          ) : (
            <table className="kv">
              <tbody>
                {d.keyValues.map((kv, i) => (
                  <tr key={`${kv.key}-${i}`}>
                    <th scope="row">{kv.key}</th>
                    <td>
                      <div className="cell-value">{kv.value}</div>
                      <FindingMeta
                        kind="extracted_fact"
                        sources={[{ documentId: d.documentId, documentName: d.documentName, excerpt: kv.excerpt }]}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ))}
    </div>
  );
}

function Summary({ analysis }: { analysis: AnalysisResponse }) {
  const { consolidatedSummary, perDocument } = analysis.result;
  if (!consolidatedSummary) return <Empty>No summary.</Empty>;
  return (
    <div className="finding">
      {consolidatedSummary.split(/\n{2,}/).map((para, i) => (
        <p key={i} className="summary-text">
          {para}
        </p>
      ))}
      <div className="finding-meta">
        <KindTag kind="ai_interpretation" />
        <span className="muted small">Based on: {perDocument.map((d) => d.documentName).join(', ') || '—'}</span>
      </div>
    </div>
  );
}
