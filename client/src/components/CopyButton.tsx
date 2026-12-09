import { useEffect, useState } from 'react';

export function CopyButton({ label, getText }: { label: string; getText: () => string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'error'>('idle');

  useEffect(() => {
    if (state === 'idle') return;
    const t = setTimeout(() => setState('idle'), 2000);
    return () => clearTimeout(t);
  }, [state]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(getText());
      setState('copied');
    } catch {
      setState('error');
    }
  };

  return (
    <button type="button" className="btn secondary" onClick={copy}>
      {state === 'copied' ? '✓ Copied' : state === 'error' ? 'Copy failed' : label}
    </button>
  );
}
