import React from 'react';
import { AlertTriangle, RefreshCw, RotateCcw } from 'lucide-react';
import { isChunkLoadError } from '../lib/lazyWithRetry.ts';

interface PageErrorBoundaryProps {
  children: React.ReactNode;
  resetKey?: string;
  variant?: 'page' | 'shell' | 'silent';
}

interface PageErrorBoundaryState {
  error: Error | null;
}

export class PageErrorBoundary extends React.Component<
  PageErrorBoundaryProps,
  PageErrorBoundaryState
> {
  state: PageErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): PageErrorBoundaryState {
    return { error };
  }

  componentDidUpdate(prevProps: PageErrorBoundaryProps) {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    if (this.props.variant !== 'silent') {
      console.error('SatlyPrep render error:', error, info.componentStack);
    }
  }

  private handleRetry = () => {
    this.setState({ error: null });
  };

  private handleReload = () => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render() {
    const { error } = this.state;
    const { children, variant = 'page' } = this.props;

    if (!error) {
      return children;
    }

    if (variant === 'silent') {
      return null;
    }

    const chunkErr = isChunkLoadError(error);
    const wrapperClass =
      variant === 'shell'
        ? 'min-h-screen flex items-center justify-center p-6 bg-[#F4F7FC] dark:bg-[#071426] text-[#0B1F3B] dark:text-slate-100'
        : 'py-16 px-4 flex items-center justify-center';

    return (
      <div className={wrapperClass}>
        <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm text-center space-y-4">
          <div className="mx-auto h-11 w-11 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
              {chunkErr ? 'Page Update Available' : 'Unable to Load This Page'}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              {chunkErr
                ? 'A newer version of this page was loaded on the server. Refresh to open the latest version.'
                : 'Something interrupted loading this section. Try loading it again or refresh the page.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={this.handleRetry}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Try Again</span>
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Refresh Page</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
