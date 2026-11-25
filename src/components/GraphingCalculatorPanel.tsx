import React from 'react';
import { Calculator, X } from 'lucide-react';
import { SatCalculator } from './calculator/SatCalculator.tsx';

interface GraphingCalculatorPanelProps {
  isOpen: boolean;
  onClose: () => void;
  className?: string;
}

/**
 * Docked SatlyPrep graphing calculator. It stays mounted while hidden so expressions survive
 * closing and reopening the panel (and are kept for the browser tab via sessionStorage).
 */
export function GraphingCalculatorPanel({ isOpen, onClose, className = '' }: GraphingCalculatorPanelProps) {
  return (
    <section
      aria-label="Graphing calculator"
      className={`${isOpen ? 'flex' : 'hidden'} flex-col bg-white text-slate-900 overflow-hidden ${className}`}
    >
      <div className="flex items-center justify-between px-3.5 py-2 border-b border-slate-200 bg-white shrink-0">
        <div className="flex items-center gap-2 text-xs font-display font-bold text-slate-900">
          <Calculator className="h-4 w-4 text-blue-600" />
          <span>SatlyPrep Graphing Calculator</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close calculator"
          className="p-1.5 rounded-md text-slate-500 hover:text-rose-600 hover:bg-slate-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="flex-1 min-h-[340px]">
        <SatCalculator />
      </div>
    </section>
  );
}
