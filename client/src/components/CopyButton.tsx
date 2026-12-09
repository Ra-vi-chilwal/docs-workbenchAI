import { useEffect, useState } from 'react';

/** Fallback for browsers/contexts without the async Clipboard API. */
function legacyCopy(text: string): boolean {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    document.body.removeChild(ta);
  }
}

export function CopyButton({ label, getText }: { label: string; getText: () => string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'error'>('idle');

  useEffect(() => {
    if (state === 'idle') return;
    const t = setTimeout(() => setState('idle'), 2000);
    return () => clearTimeout(t);
  }, [state]);

  const copy = async () => {
    let text: string;
    try {
      text = getText();
    } catch (err) {
      console.error('Could not build text to copy:', err);
      setState('error');
      return;
    }
    try {
      // The Clipboard API exists only in secure contexts (https or localhost) and may be blocked.
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard API unavailable');
      await navigator.clipboard.writeText(text);
      setState('copied');
    } catch {
      setState(legacyCopy(text) ? 'copied' : 'error');
    }
  };

  return (
    <button type="button" className="btn secondary" onClick={copy}>
      {state === 'copied' ? '✓ Copied' : state === 'error' ? 'Copy failed' : label}
    </button>
  );
}
