import { useEffect, useMemo, useRef, useState } from 'react';
import type { AnalysisResponse, DocumentSummary } from '../../shared/types';
import { analyse, listDocuments, RequestError, uploadDocuments } from './api';
import { FileDrop } from './components/FileDrop';
import { FileList, type FileItem } from './components/FileList';
import { Results } from './components/Results';
import { ANALYSIS, chunk, MAX_FILES_PER_REQUEST, validateFile } from './lib/files';

const EXAMPLES = [
  'Compare the information across all uploaded documents',
  'Identify inconsistencies between the application form and supporting documents',
  'Extract key dates, obligations, financial values and missing information',
  'Highlight discrepancies in names, addresses, licence details or revenue figures',
];

const errorMessage = (err: unknown) =>
  err instanceof RequestError ? err.message : 'Something went wrong. Please try again.';

const fromSummary = (d: DocumentSummary): FileItem => ({
  key: d.id,
  name: d.originalName,
  size: d.sizeBytes,
  status: d.status,
  reason: d.error ?? undefined,
  docId: d.id,
  chunkCount: d.chunkCount,
});

let keySeq = 0;
const newKey = () => `local-${++keySeq}`;

export default function App() {
  const [items, setItems] = useState<FileItem[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [listError, setListError] = useState<string | null>(null);

  const [instruction, setInstruction] = useState('');
  const [analysing, setAnalysing] = useState(false);
  const [analyseError, setAnalyseError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<AnalysisResponse | null>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    listDocuments()
      .then((docs) => {
        if (cancelled) return;
        // Skip documents already in the list (e.g. uploaded before this request returned).
        setItems((cur) => {
          const known = new Set(cur.map((i) => i.docId).filter(Boolean));
          return [...cur, ...docs.filter((d) => !known.has(d.id)).map(fromSummary)];
        });
      })
      .catch((err) => {
        if (!cancelled) setListError(errorMessage(err));
      });
    // StrictMode runs effects twice in development; ignore the first, discarded run.
    return () => {
      cancelled = true;
    };
  }, []);

  const uploading = items.some((i) => i.status === 'uploading');
  const readyIds = useMemo(
    () => new Set(items.filter((i) => i.status === 'ready' && i.docId).map((i) => i.docId!)),
    [items],
  );
  const selectedReady = [...selected].filter((id) => readyIds.has(id));
  const docNames = useMemo(() => new Map(items.filter((i) => i.docId).map((i) => [i.docId!, i.name])), [items]);

  const patchItems = (updates: Map<string, Partial<FileItem>>) =>
    setItems((cur) => cur.map((i) => (updates.has(i.key) ? { ...i, ...updates.get(i.key) } : i)));

  async function handleFiles(files: File[]) {
    const fresh = files.map((file) => {
      const reason = validateFile(file);
      const item: FileItem = {
        key: newKey(),
        name: file.name,
        size: file.size,
        status: reason ? 'failed' : 'uploading',
        reason: reason ?? undefined,
      };
      return { file, item };
    });
    setItems((cur) => [...fresh.map((f) => f.item), ...cur]);

    const toUpload = fresh.filter((f) => f.item.status === 'uploading');
    for (const batch of chunk(toUpload, MAX_FILES_PER_REQUEST)) {
      const updates = new Map<string, Partial<FileItem>>();
      try {
        // The server ingests files in order and returns one summary per file, in the same order.
        const docs = await uploadDocuments(batch.map((b) => b.file));
        batch.forEach((b, i) => {
          const d = docs[i];
          updates.set(
            b.item.key,
            d ? { ...fromSummary(d), key: b.item.key } : { status: 'failed', reason: 'No response for this file' },
          );
        });
        const newReady = docs.filter((d) => d.status === 'ready').map((d) => d.id);
        setSelected((cur) => new Set([...cur, ...newReady]));
      } catch (err) {
        batch.forEach((b) => updates.set(b.item.key, { status: 'failed', reason: errorMessage(err) }));
      }
      patchItems(updates);
    }
  }

  const toggle = (docId: string) =>
    setSelected((cur) => {
      const next = new Set(cur);
      if (next.has(docId)) next.delete(docId);
      else next.add(docId);
      return next;
    });

  const remove = (key: string) => {
    const item = items.find((i) => i.key === key);
    setItems((cur) => cur.filter((i) => i.key !== key));
    if (item?.docId) {
      setSelected((cur) => {
        const next = new Set(cur);
        next.delete(item.docId!);
        return next;
      });
    }
  };

  const trimmed = instruction.trim();
  const blocker = uploading
    ? 'Wait for uploads to finish.'
    : selectedReady.length === 0
      ? 'Select at least one ready document.'
      : selectedReady.length > ANALYSIS.maxDocuments
        ? `Select at most ${ANALYSIS.maxDocuments} documents (${selectedReady.length} selected).`
        : trimmed.length < ANALYSIS.minInstructionChars
          ? trimmed
            ? `Instruction must be at least ${ANALYSIS.minInstructionChars} characters.`
            : 'Enter an instruction or pick an example.'
          : null;

  async function runAnalysis() {
    if (blocker || analysing) return;
    setAnalysing(true);
    setAnalyseError(null);
    try {
      const result = await analyse({ instruction: trimmed, documentIds: selectedReady });
      setAnalysis(result);
      requestAnimationFrame(() => resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    } catch (err) {
      setAnalyseError(errorMessage(err));
    } finally {
      setAnalysing(false);
    }
  }

  return (
    <div className="app">
      <header className="app-header">
        <h1>Docs Workbench</h1>
        <p className="muted">Upload documents, describe what to check, and review sourced findings.</p>
      </header>

      <main className="layout">
        <section className="card">
          <h2>1. Documents</h2>
          <FileDrop onFiles={handleFiles} />
          {listError && (
            <p className="alert error" role="alert">
              Could not load existing documents: {listError}
            </p>
          )}
          <div className="list-head">
            <span className="small muted">
              {items.length} file{items.length === 1 ? '' : 's'} · {selectedReady.length} selected for analysis
            </span>
          </div>
          <FileList items={items} selected={selected} onToggle={toggle} onRemove={remove} />
        </section>

        <section className="card">
          <h2>2. Instruction</h2>
          <label htmlFor="instruction" className="sr-only">
            Instruction
          </label>
          <textarea
            id="instruction"
            className="instruction"
            rows={5}
            maxLength={ANALYSIS.maxInstructionChars}
            placeholder="What should be checked across the documents?"
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) runAnalysis();
            }}
          />
          <div className="row between small muted">
            <span>Ctrl+Enter to analyse</span>
            <span>
              {instruction.length}/{ANALYSIS.maxInstructionChars}
            </span>
          </div>

          <div className="chips" aria-label="Example instructions">
            {EXAMPLES.map((ex) => (
              <button
                key={ex}
                type="button"
                className={`chip${instruction === ex ? ' active' : ''}`}
                onClick={() => setInstruction(ex)}
              >
                {ex}
              </button>
            ))}
          </div>

          <div className="analyse-row">
            <button
              type="button"
              className="btn primary"
              onClick={runAnalysis}
              disabled={!!blocker || analysing}
              aria-busy={analysing}
            >
              {analysing ? (
                <>
                  <span className="spinner" aria-hidden /> Analysing…
                </>
              ) : (
                'Analyse'
              )}
            </button>
            {blocker && !analysing && <span className="small muted">{blocker}</span>}
          </div>

          {analyseError && (
            <p className="alert error" role="alert">
              <strong>Analysis failed.</strong> {analyseError}
            </p>
          )}
        </section>

        <div ref={resultsRef} className="results-slot">
          {analysis && <Results analysis={analysis} docNames={docNames} />}
        </div>
      </main>
    </div>
  );
}
