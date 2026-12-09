import type { Finding, Source } from '../../../shared/types';
import { KIND_LABEL } from '../lib/markdown';

type FindingKind = Finding['kind'];

export function KindTag({ kind }: { kind: FindingKind }) {
  return <span className={`kind-tag ${kind}`}>{KIND_LABEL[kind]}</span>;
}

/** Document-name badges; hovering (or focusing) a badge reveals the supporting excerpt. */
export function SourceBadges({ sources }: { sources: Source[] }) {
  if (sources.length === 0) return <span className="muted small">No source</span>;
  return (
    <span className="sources">
      {sources.map((s, i) => (
        <span key={`${s.documentId}-${i}`} className="source-badge" tabIndex={0} aria-label={`${s.documentName}: ${s.excerpt}`}>
          📄 {s.documentName}
          <span className="tooltip" role="tooltip">
            “{s.excerpt}”
          </span>
        </span>
      ))}
    </span>
  );
}

export function FindingMeta({ kind, sources }: { kind: FindingKind; sources: Source[] }) {
  return (
    <div className="finding-meta">
      <KindTag kind={kind} />
      <SourceBadges sources={sources} />
    </div>
  );
}
