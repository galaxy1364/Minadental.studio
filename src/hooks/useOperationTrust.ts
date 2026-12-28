import { useCallback, useState } from 'react';
import {
  classifyOperationErrorToTrustState,
  OperationTrustState,
  resolvePostCommitTrustState,
} from '../domain/operationTrust';

export interface OperationTrustController {
  state: OperationTrustState;
  detail: string;
  setState: (next: OperationTrustState, nextDetail?: string) => void;
  markValidating: () => void;
  markValidationError: (detail?: string) => void;
  markSubmitting: () => void;
  markCommitted: (serverConfirmed?: boolean, detail?: string) => OperationTrustState;
  markError: (err: unknown, fallbackMessage?: string) => {
    state: OperationTrustState;
    message: string;
  };
  reset: () => void;
}

/**
 * Lightweight hook wrapping the 17-state Operation Trust FSM for forms across M01–M07.
 */
export function useOperationTrust(initialState: OperationTrustState = 'IDLE'): OperationTrustController {
  const [state, setRawState] = useState<OperationTrustState>(initialState);
  const [detail, setDetail] = useState('');

  const setState = useCallback((next: OperationTrustState, nextDetail = '') => {
    setRawState(next);
    setDetail(nextDetail);
  }, []);

  const markValidating = useCallback(() => {
    setRawState('VALIDATING');
    setDetail('');
  }, []);

  const markValidationError = useCallback((msg = '') => {
    setRawState('VALIDATION_ERROR');
    setDetail(msg);
  }, []);

  const markSubmitting = useCallback(() => {
    setRawState('SUBMITTING');
    setDetail('');
  }, []);

  const markCommitted = useCallback((serverConfirmed = false, msg = '') => {
    const next = resolvePostCommitTrustState({ serverConfirmed });
    setRawState(next);
    setDetail(msg);
    return next;
  }, []);

  const markError = useCallback((err: unknown, fallbackMessage?: string) => {
    const mapped = classifyOperationErrorToTrustState(err);
    const message = mapped.state === 'FAILED' && fallbackMessage ? fallbackMessage : mapped.message;
    setRawState(mapped.state);
    setDetail(mapped.state === 'CANCELLED' ? '' : message);
    return { state: mapped.state, message };
  }, []);

  const reset = useCallback(() => {
    setRawState('IDLE');
    setDetail('');
  }, []);

  return {
    state,
    detail,
    setState,
    markValidating,
    markValidationError,
    markSubmitting,
    markCommitted,
    markError,
    reset,
  };
}
