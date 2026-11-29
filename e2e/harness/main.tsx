// Test-only entry: mounts the real calculator panel with no auth, routing or backend.
import React from 'react';
import { createRoot } from 'react-dom/client';
import '../../src/index.css';
import { GraphingCalculatorPanel } from '../../src/components/GraphingCalculatorPanel.tsx';

createRoot(document.getElementById('root')!).render(
  <div style={{ height: '100dvh', display: 'flex' }}>
    <GraphingCalculatorPanel isOpen preferBuiltin onClose={() => undefined} className="flex-1" />
  </div>
);
