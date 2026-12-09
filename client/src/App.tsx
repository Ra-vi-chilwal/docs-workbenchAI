import { useEffect, useState } from 'react';
import type { HealthResponse } from '../../shared/types';

export default function App() {
  const [health, setHealth] = useState<HealthResponse['status'] | 'down'>('down');

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json() as Promise<HealthResponse>)
      .then((d) => setHealth(d.status))
      .catch(() => setHealth('down'));
  }, []);

  return (
    <main>
      <h1>Docs Workbench</h1>
      <p>API: {health}</p>
    </main>
  );
}
