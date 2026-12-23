import { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  public state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  public componentDidCatch(error: Error, _info: ErrorInfo): void {
    console.error('Application ErrorBoundary:', error.name);
  }

  private handleReload = () => {
    this.setState({ hasError: false, message: '' });
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FFFFFF] flex items-center justify-center px-5">
          <div className="scamern-card max-w-md w-full p-8 text-center space-y-4">
            <span className="w-12 h-12 rounded-xl bg-[#FEF2F2] border border-[#F5C7C7] text-[#9B1C1C] flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </span>
            <h1 className="font-display text-xl font-bold text-[#172B4D]">
              Something went wrong
            </h1>
            <p className="text-sm text-[#4A5D7A] leading-relaxed">
              We ran into a temporary issue loading this view. Please reload the
              page to continue.
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="scamern-btn-primary"
            >
              <RotateCcw className="w-4 h-4" />
              Reload Page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
