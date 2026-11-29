/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import { ATELIER_BTN_PRIMARY, ATELIER_BTN_SECONDARY } from '../ui/AtelierPrimitives';

export function createRetryableLazy<TProps extends object>(
  createLazy: () => React.LazyExoticComponent<React.ComponentType<TProps>>
) {
  let LazyComponent = createLazy();
  const retry = () => {
    LazyComponent = createLazy();
  };
  const ComponentWrapper: React.FC<TProps> = (props) => <LazyComponent {...props} />;
  return { Component: ComponentWrapper, retry };
}

interface ChunkErrorBoundaryProps {
  resetKey: string | number;
  viewLabel: string;
  onRetry?: () => void;
  onReturnToWorkspace?: () => void;
  returnLabel?: string;
  children: ReactNode;
}

interface ChunkErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  attempt: number;
}

export default class ChunkErrorBoundary extends Component<
  ChunkErrorBoundaryProps,
  ChunkErrorBoundaryState
> {
  state: ChunkErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
    attempt: 0,
  };

  static getDerivedStateFromError(error: Error): Partial<ChunkErrorBoundaryState> {
    return {
      hasError: true,
      errorMessage: error.message || 'Could not load workspace module.',
    };
  }

  componentDidUpdate(prevProps: ChunkErrorBoundaryProps): void {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.props.onRetry?.();
      this.setState({ hasError: false, errorMessage: '' });
    }
  }

  componentWillUnmount(): void {
    if (this.state.hasError) {
      this.props.onRetry?.();
    }
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Error UI is surfaced via getDerivedStateFromError.
  }

  private handleRetry = () => {
    this.props.onRetry?.();
    this.setState((prev) => ({
      hasError: false,
      errorMessage: '',
      attempt: prev.attempt + 1,
    }));
  };

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="m-4 rounded-xl border border-pcc-danger-ink/40 bg-pcc-danger p-4 text-sm text-pcc-danger-ink dark:border-pcc-dark-danger-ink/40 dark:bg-pcc-dark-danger dark:text-pcc-dark-danger-ink"
        >
          <p className="font-semibold">
            <span aria-hidden="true" className="mr-1.5">◆</span>
            Could not load {this.props.viewLabel}.
          </p>
          <p className="mt-1 text-xs opacity-90">{this.state.errorMessage}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={this.handleRetry}
              className={`${ATELIER_BTN_PRIMARY} min-h-10`}
            >
              Retry
            </button>
            {this.props.onReturnToWorkspace && (
              <button
                type="button"
                onClick={this.props.onReturnToWorkspace}
                className={`${ATELIER_BTN_SECONDARY} min-h-10`}
              >
                {this.props.returnLabel ?? 'Return to workspace'}
              </button>
            )}
          </div>
        </div>
      );
    }

    return <React.Fragment key={this.state.attempt}>{this.props.children}</React.Fragment>;
  }
}
