import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('Application ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      let displayMsg = this.state.errorMessage;
      try {
        const parsed = JSON.parse(this.state.errorMessage);
        if (parsed?.error) {
          displayMsg = `Database ${parsed.operationType || 'operation'} failed on ${parsed.path || 'resource'}: ${parsed.error}`;
        }
      } catch {
        // Keep original string
      }

      return (
        <div className="min-h-screen bg-[#F7F6F2] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-[#E5E2D9] rounded-2xl p-8 shadow-sm">
            <div className="flex items-center gap-3 text-[#8E3C45] mb-4">
              <div className="p-2 rounded-xl bg-[#FAEDEE] border border-[#EACCD0]">
                <AlertTriangle className="w-5 h-5 shrink-0" />
              </div>
              <h2 className="text-2xl font-bold tracking-tight text-[#26303D]">
                Something Went Wrong
              </h2>
            </div>
            <p className="text-sm text-[#586573] leading-relaxed mb-6 break-words">
              {displayMsg}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#2D4561] text-white text-sm font-semibold rounded-xl hover:bg-[#22364D] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Reload Application
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
