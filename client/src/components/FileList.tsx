import { formatBytes } from '../lib/files';

export interface FileItem {
  key: string;
  name: string;
  size: number;
  status: 'uploading' | 'ready' | 'failed';
  reason?: string;
  /** Server document id, set once the server has accepted the file. */
  docId?: string;
  chunkCount?: number;
}

interface Props {
  items: FileItem[];
  selected: Set<string>;
  onToggle: (docId: string) => void;
  onRemove: (key: string) => void;
}

const STATUS_LABEL: Record<FileItem['status'], string> = {
  uploading: 'Uploading…',
  ready: 'Ready',
  failed: 'Failed',
};

export function FileList({ items, selected, onToggle, onRemove }: Props) {
  if (items.length === 0) return <p className="muted small empty">No files yet.</p>;

  return (
    <ul className="file-list">
      {items.map((f) => {
        const selectable = f.status === 'ready' && f.docId;
        return (
          <li key={f.key} className={`file-item status-${f.status}`}>
            <label className="file-main">
              <input
                type="checkbox"
                disabled={!selectable}
                checked={!!f.docId && selected.has(f.docId)}
                onChange={() => f.docId && onToggle(f.docId)}
                aria-label={`Include ${f.name} in analysis`}
              />
              <span className="file-text">
                <span className="file-name" title={f.name}>
                  {f.name}
                </span>
                <span className="muted small">
                  {formatBytes(f.size)}
                  {f.status === 'ready' && f.chunkCount != null && ` · ${f.chunkCount} chunk${f.chunkCount === 1 ? '' : 's'}`}
                </span>
                {f.status === 'failed' && f.reason && <span className="file-reason">{f.reason}</span>}
              </span>
            </label>
            <span className={`status-pill ${f.status}`}>
              {f.status === 'uploading' && <span className="spinner small" aria-hidden />}
              {STATUS_LABEL[f.status]}
            </span>
            <button
              type="button"
              className="icon-btn"
              onClick={() => onRemove(f.key)}
              disabled={f.status === 'uploading'}
              aria-label={`Remove ${f.name} from list`}
              title="Remove from list"
            >
              ×
            </button>
          </li>
        );
      })}
    </ul>
  );
}
