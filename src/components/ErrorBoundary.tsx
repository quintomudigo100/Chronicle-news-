import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Application error caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[var(--color-paper)] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-[var(--color-rule)] p-8 space-y-4">
            <h1 className="font-[var(--font-display)] text-2xl font-bold text-[var(--color-ink)]">
              Unable to complete request
            </h1>
            <p className="text-sm text-[var(--color-ink-muted)] leading-relaxed">
              {this.state.message.includes('Missing or insufficient permissions')
                ? 'Your account does not have permission for this newsroom operation.'
                : 'An unexpected error occurred while loading this page.'}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-xs font-semibold bg-[var(--color-ink)] text-white rounded"
            >
              Reload page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
