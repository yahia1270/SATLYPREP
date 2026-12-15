import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, ExternalLink, Maximize2, Minimize2, X } from 'lucide-react';
import { SatCalculator } from './calculator/SatCalculator.tsx';
import type { CalculatorMode } from './calculator/types.ts';
import { loadDesmosApi, type DesmosCalculatorInstance } from '../lib/desmosLoader.ts';

interface GraphingCalculatorPanelProps {
  isOpen: boolean;
  onClose: () => void;
  className?: string;
  preferBuiltin?: boolean;
}

const MODE_KEY = 'satly-calculator-mode';
const MODE_LABELS: Record<CalculatorMode, string> = {
  graphing: 'Graphing',
  scientific: 'Scientific',
};

function loadMode(): CalculatorMode {
  try {
    const m = window.sessionStorage.getItem(MODE_KEY);
    if (m === 'graphing' || m === 'scientific') return m;
  } catch {
    // ignore
  }
  return 'graphing';
}

interface HeaderProps {
  mode: CalculatorMode;
  onMode: (m: CalculatorMode) => void;
  popped: boolean;
  onTogglePop: () => void;
  full: boolean;
  onToggleFull: () => void;
  onClose: () => void;
  /** Pointer handlers that make the floating window draggable by its header. */
  dragProps?: React.HTMLAttributes<HTMLDivElement>;
}

function Header({ mode, onMode, popped, onTogglePop, full, onToggleFull, onClose, dragProps }: HeaderProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  return (
    <div
      className={`@container grid grid-cols-[1fr_auto_1fr] items-center h-[42px] px-3 sm:px-4 bg-white shrink-0 ${popped ? 'cursor-move' : ''}`}
      {...dragProps}
    >
      <span className="truncate text-[15px] font-semibold text-[#111]" style={{ fontFamily: 'Arial, "Liberation Sans", Helvetica, sans-serif' }}>
        Calculator
      </span>
      <div className="relative" ref={ref} onPointerDown={(e) => e.stopPropagation()}>
        <button
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-2 rounded-full bg-[#efefef] hover:bg-[#e6e6e6] px-4 @[480px]:px-5 py-2 text-[16px] @[480px]:text-[15px] font-semibold text-[#111] whitespace-nowrap"
          style={{ fontFamily: 'Arial, "Liberation Sans", Helvetica, sans-serif' }}
        >
          {MODE_LABELS[mode]}
          <ChevronDown className="h-4 w-4 text-[#666]" />
        </button>
        {open && (
          <div role="menu" className="absolute left-1/2 -translate-x-1/2 top-10 z-40 w-48 rounded-lg border border-[#d0d0d0] bg-white shadow-lg py-1" style={{ fontFamily: 'Arial, "Liberation Sans", Helvetica, sans-serif' }}>
            {(Object.keys(MODE_LABELS) as CalculatorMode[]).map((m) => (
              <button
                key={m}
                role="menuitemradio"
                aria-checked={mode === m}
                type="button"
                onClick={() => {
                  onMode(m);
                  setOpen(false);
                }}
                className="flex w-full items-center justify-between px-4 py-2 text-[16px] text-left hover:bg-[#f2f2f2]"
              >
                {MODE_LABELS[m]}
                {mode === m && <Check className="h-4 w-4 text-[#3e73cc]" />}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="flex items-center justify-end gap-3 @[480px]:gap-4" onPointerDown={(e) => e.stopPropagation()}>
        <button
          type="button"
          onClick={onTogglePop}
          aria-label={popped ? 'Dock calculator' : 'Pop out calculator'}
          className="inline-flex items-center gap-2 text-[15px] text-[#555] hover:text-black whitespace-nowrap"
          style={{ fontFamily: 'Arial, "Liberation Sans", Helvetica, sans-serif' }}
        >
          <ExternalLink className="h-[18px] w-[18px]" />
          <span className="hidden @[420px]:inline">{popped ? 'Dock' : 'Pop Out'}</span>
        </button>
        <button
          type="button"
          onClick={onToggleFull}
          aria-label={full ? 'Exit full screen' : 'Full screen'}
          aria-pressed={full}
          className="p-1 rounded text-[#444] hover:text-black"
        >
          {full ? <Minimize2 className="h-[20px] w-[20px]" /> : <Maximize2 className="h-[20px] w-[20px]" />}
        </button>
        <button type="button" onClick={onClose} aria-label="Close calculator" className="p-1 rounded text-[#444] hover:text-black">
          <X className="h-[22px] w-[22px]" />
        </button>
      </div>
    </div>
  );
}

/**
 * Real Desmos Graphing & Scientific calculator panel, docked next to the question.
 * "Pop Out" lifts it into a floating window you can drag and resize (expressions stay intact);
 * "Dock" puts it back. Falls back to the built-in offline engine if Desmos fails to load.
 */
export function GraphingCalculatorPanel({
  isOpen,
  onClose,
  className = '',
  preferBuiltin = false,
}: GraphingCalculatorPanelProps) {
  const [mode, setModeState] = useState<CalculatorMode>(loadMode);
  const [popped, setPopped] = useState(false);
  const [full, setFull] = useState(false);
  const [desmosReady, setDesmosReady] = useState(false);
  const [desmosFailed, setDesmosFailed] = useState(false);
  const floatRef = useRef<HTMLElement | null>(null);
  const [box, setBox] = useState(() => ({
    left: typeof window === 'undefined' ? 40 : Math.max(12, window.innerWidth - 640),
    top: 72,
  }));
  const dockedSlot = useRef<HTMLDivElement | null>(null);
  const floatSlot = useRef<HTMLDivElement | null>(null);
  const graphMountRef = useRef<HTMLDivElement | null>(null);
  const sciMountRef = useRef<HTMLDivElement | null>(null);
  const graphCalcRef = useRef<DesmosCalculatorInstance | null>(null);
  const sciCalcRef = useRef<DesmosCalculatorInstance | null>(null);

  // One host element holds the calculator; it is *moved* between the docked and floating slots,
  // so popping out never remounts the calculator (nothing typed is lost).
  const [host] = useState(() => {
    const el = document.createElement('div');
    el.style.cssText = 'display:flex;flex-direction:column;flex:1 1 0%;min-height:0;min-width:0;height:100%;width:100%';
    return el;
  });

  const setMode = (m: CalculatorMode) => {
    setModeState(m);
    try {
      window.sessionStorage.setItem(MODE_KEY, m);
    } catch {
      // ignore
    }
  };

  useLayoutEffect(() => {
    const target = popped && isOpen ? floatSlot.current : dockedSlot.current;
    if (target && host.parentElement !== target) target.appendChild(host);
  });

  // Lazily load the real Desmos API script the first time the panel is opened.
  useEffect(() => {
    if (preferBuiltin || !isOpen || desmosReady || desmosFailed) return;
    let cancelled = false;
    loadDesmosApi()
      .then(() => {
        if (!cancelled) setDesmosReady(true);
      })
      .catch((err) => {
        console.warn('[Desmos] Falling back to built-in calculator:', err);
        if (!cancelled) setDesmosFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [preferBuiltin, isOpen, desmosReady, desmosFailed]);

  // Mount real Desmos Graphing / Scientific instances on demand and keep them alive across mode switches.
  useEffect(() => {
    if (preferBuiltin || !isOpen || !desmosReady || desmosFailed) return;
    const Desmos = window.Desmos;
    if (!Desmos) return;

    if (mode === 'graphing' && !graphCalcRef.current && graphMountRef.current) {
      graphCalcRef.current = Desmos.GraphingCalculator(graphMountRef.current, {
        expressions: true,
        keypad: true,
        settingsMenu: true,
        zoomButtons: true,
        expressionsTopbar: true,
        border: false,
        autosize: true,
      });
    } else if (mode === 'scientific' && !sciCalcRef.current && sciMountRef.current) {
      sciCalcRef.current = Desmos.ScientificCalculator(sciMountRef.current, {
        keypad: true,
        settingsMenu: true,
        autosize: true,
      });
    }

    const active = mode === 'graphing' ? graphCalcRef.current : sciCalcRef.current;
    const raf = requestAnimationFrame(() => active?.resize?.());
    return () => cancelAnimationFrame(raf);
  }, [preferBuiltin, isOpen, desmosReady, desmosFailed, mode, popped, full]);

  // Keep Desmos canvas crisp whenever the docked panel or floating window resizes.
  useEffect(() => {
    if (preferBuiltin || !isOpen || !desmosReady || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      const active = mode === 'graphing' ? graphCalcRef.current : sciCalcRef.current;
      active?.resize?.();
    });
    observer.observe(host);
    return () => observer.disconnect();
  }, [preferBuiltin, isOpen, desmosReady, mode, host]);

  // Clean up Desmos instances only when this panel unmounts completely.
  useEffect(() => {
    return () => {
      try {
        graphCalcRef.current?.destroy?.();
      } catch {
        // ignore
      }
      try {
        sciCalcRef.current?.destroy?.();
      } catch {
        // ignore
      }
      graphCalcRef.current = null;
      sciCalcRef.current = null;
    };
  }, []);

  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const dragProps: React.HTMLAttributes<HTMLDivElement> = {
    onPointerDown: (e) => {
      try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* ignore */ }
      drag.current = { x: e.clientX, y: e.clientY, left: box.left, top: box.top };
    },
    onPointerMove: (e) => {
      const d = drag.current;
      if (!d) return;
      setBox({
        left: Math.min(window.innerWidth - 80, Math.max(-200, d.left + e.clientX - d.x)),
        top: Math.min(window.innerHeight - 52, Math.max(0, d.top + e.clientY - d.y)),
      });
    },
    onPointerUp: () => {
      drag.current = null;
    },
  };

  // Full screen = the floating window maximised, plus the browser Fullscreen API where available.
  // Esc (which the browser handles itself) is mirrored back into state.
  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement) setFull(false);
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  useEffect(() => {
    if (!isOpen && full) setFull(false);
  }, [isOpen, full]);
  const toggleFull = () => {
    const next = !full;
    setFull(next);
    if (next) setPopped(true);
    // The floating section only exists after the re-render, so enter browser fullscreen next frame.
    requestAnimationFrame(() => {
      try {
        if (next) void floatRef.current?.requestFullscreen?.().catch(() => undefined);
        else if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
      } catch {
        // CSS maximise still applies
      }
    });
  };

  const useFallback = preferBuiltin || desmosFailed;
  const body = useFallback ? (
    <SatCalculator key={mode} variant={mode} stacked={popped} />
  ) : (
    <div className="relative flex-1 min-h-0 min-w-0 flex flex-col bg-white">
      {!desmosReady && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-white text-xs font-medium text-slate-500 dark:text-slate-400">
          Loading Desmos {MODE_LABELS[mode]} Calculator…
        </div>
      )}
      <div
        ref={graphMountRef}
        className={mode === 'graphing' ? 'flex-1 min-h-0 w-full h-full' : 'hidden'}
      />
      <div
        ref={sciMountRef}
        className={mode === 'scientific' ? 'flex-1 min-h-0 w-full h-full' : 'hidden'}
      />
    </div>
  );

  const headerProps = {
    mode,
    onMode: setMode,
    onTogglePop: () => {
      setFull(false);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
      setPopped((p) => !p);
    },
    full,
    onToggleFull: toggleFull,
    onClose,
  };

  return (
    <>
      {/* docked panel */}
      <section
        aria-label="Calculator"
        className={`${isOpen && !popped ? 'flex' : 'hidden'} flex-col bg-white text-slate-900 overflow-hidden ${className}`}
      >
        <Header {...headerProps} popped={false} />
        <div ref={dockedSlot} className="flex-1 min-h-[340px] min-w-0 flex border-t border-[#d4d4d4]" />
      </section>

      {/* floating window */}
      {isOpen && popped && (
        <section
          ref={floatRef}
          aria-label="Calculator (floating)"
          className={`fixed z-[85] flex flex-col bg-white overflow-hidden ${full ? 'border-0 rounded-none' : 'border border-[#b9b9b9] shadow-2xl rounded-md'}`}
          style={
            full
              ? { left: 0, top: 0, width: '100vw', height: '100dvh' }
              : { left: box.left, top: box.top, width: 620, height: 560, minWidth: 320, minHeight: 300, maxWidth: '98vw', maxHeight: '96vh', resize: 'both' }
          }
        >
          <Header {...headerProps} popped dragProps={full ? undefined : dragProps} />
          <div ref={floatSlot} className="flex-1 min-h-0 min-w-0 flex border-t border-[#d4d4d4]" />
        </section>
      )}

      {createPortal(body, host)}
    </>
  );
}
