import { useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import { ACCEPT_ATTR, ALLOWED_EXTENSIONS, MAX_FILE_MB } from '../lib/files';

interface Props {
  onFiles: (files: File[]) => void;
  disabled?: boolean;
}

export function FileDrop({ onFiles, disabled }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  // dragenter/dragleave fire for every child element; count them so the highlight doesn't flicker.
  const depth = useRef(0);

  const openPicker = () => !disabled && inputRef.current?.click();

  const onDragEnter = (e: DragEvent) => {
    e.preventDefault();
    depth.current += 1;
    setOver(true);
  };
  const onDragLeave = (e: DragEvent) => {
    e.preventDefault();
    depth.current = Math.max(0, depth.current - 1);
    if (depth.current === 0) setOver(false);
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    depth.current = 0;
    setOver(false);
    if (disabled) return;
    const files = Array.from(e.dataTransfer.files);
    if (files.length) onFiles(files);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openPicker();
    }
  };

  return (
    <div
      className={`dropzone${over ? ' is-over' : ''}${disabled ? ' is-disabled' : ''}`}
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled}
      onClick={openPicker}
      onKeyDown={onKeyDown}
      onDragEnter={onDragEnter}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <div className="dropzone-icon" aria-hidden>
        ⬆
      </div>
      <p className="dropzone-title">
        Drag &amp; drop files here, or <span className="link">browse</span>
      </p>
      <p className="muted small">
        {ALLOWED_EXTENSIONS.join(', ')} · up to {MAX_FILE_MB} MB each · multiple files allowed
      </p>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ACCEPT_ATTR}
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = ''; // allow re-selecting the same file
          if (files.length) onFiles(files);
        }}
      />
    </div>
  );
}
