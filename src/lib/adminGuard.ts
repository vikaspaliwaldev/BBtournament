import { auth, BOOTSTRAPPED_ADMIN_EMAIL } from './firebase';

/**
 * Snapshot of the currently verified admin authorization state.
 * Synchronized in real time with Firebase Auth + Firestore `/admins/{uid}`.
 *
 * Note: This client-side security layer prevents unauthorized write calls
 * from being triggered by the UI and provides clear feedback, while
 * `firestore.rules` remains the authoritative server-side enforcement layer.
 */
export interface AdminAuthSnapshot {
  uid: string | null;
  isAdmin: boolean;
  isPrimaryAdmin: boolean;
}

export interface AdminGuardOptions {
  /** Human-readable name of the protected operation (e.g. "Match Scoring"). */
  operation?: string;
  /** When true, requires the primary/bootstrapped organizer account. */
  requirePrimary?: boolean;
  /** Optional React-side `isAdmin` state to cross-check alongside the verified store. */
  isAdminState?: boolean;
}

export class AdminAuthorizationError extends Error {
  readonly code = 'ADMIN_ACCESS_DENIED';
  readonly operation: string;
  readonly requirePrimary: boolean;

  constructor(operation = 'this admin operation', requirePrimary = false) {
    const message = requirePrimary
      ? `Primary organizer access is required to perform ${operation}.`
      : `Admin sign-in is required to perform ${operation}. Please sign in as an authorized admin.`;
    super(message);
    this.name = 'AdminAuthorizationError';
    this.operation = operation;
    this.requirePrimary = requirePrimary;
  }
}

let currentAdminState: AdminAuthSnapshot = {
  uid: null,
  isAdmin: false,
  isPrimaryAdmin: false,
};

/**
 * Updates the central admin authorization snapshot.
 * Called automatically when Firebase Auth or `/admins/{uid}` changes.
 */
export function syncAdminAuthState(next: AdminAuthSnapshot): void {
  currentAdminState = {
    uid: next.uid,
    isAdmin: Boolean(next.uid && next.isAdmin),
    isPrimaryAdmin: Boolean(next.uid && next.isPrimaryAdmin),
  };
}

/**
 * Clears the cached admin state (for example on sign-out).
 */
export function clearAdminAuthState(): void {
  currentAdminState = {
    uid: null,
    isAdmin: false,
    isPrimaryAdmin: false,
  };
}

/**
 * Returns the verified admin state cross-checked against the active Firebase Auth user.
 */
export function getAdminAuthState(): AdminAuthSnapshot {
  const user = auth.currentUser;
  if (!user) {
    return { uid: null, isAdmin: false, isPrimaryAdmin: false };
  }

  const isPrimaryEmail =
    Boolean(user.emailVerified) &&
    (user.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
  if (isPrimaryEmail) {
    return { uid: user.uid, isAdmin: true, isPrimaryAdmin: true };
  }

  if (currentAdminState.uid === user.uid && currentAdminState.isAdmin) {
    return {
      uid: user.uid,
      isAdmin: true,
      isPrimaryAdmin: currentAdminState.isPrimaryAdmin,
    };
  }

  return { uid: user.uid, isAdmin: false, isPrimaryAdmin: false };
}

/**
 * Synchronously verifies that the active user holds the required admin privilege
 * before any Firestore write request is dispatched.
 */
export function assertAdminAccess(options: AdminGuardOptions = {}): string {
  const { operation = 'this admin operation', requirePrimary = false, isAdminState } = options;

  if (isAdminState === false) {
    throw new AdminAuthorizationError(operation, requirePrimary);
  }

  const state = getAdminAuthState();
  if (!state.uid || !state.isAdmin) {
    throw new AdminAuthorizationError(operation, requirePrimary);
  }
  if (requirePrimary && !state.isPrimaryAdmin) {
    throw new AdminAuthorizationError(operation, true);
  }
  return state.uid;
}

/**
 * Higher-order security utility function that wraps an async Firestore mutation
 * so it explicitly checks `isAdmin` (and optionally `isPrimaryAdmin`) before
 * triggering any write request to Firestore.
 */
export function withAdminGuard<TArgs extends unknown[], TResult>(
  operationFn: (...args: TArgs) => Promise<TResult>,
  options: Omit<AdminGuardOptions, 'isAdminState'> = {}
): (...args: TArgs) => Promise<TResult> {
  return async (...args: TArgs): Promise<TResult> => {
    assertAdminAccess(options);
    return operationFn(...args);
  };
}

/**
 * Component-level helper that explicitly checks both the UI `isAdmin` prop and
 * the central verified admin state before invoking a protected action.
 */
export async function runAsAdmin<T>(
  isAdmin: boolean,
  operation: string,
  action: () => Promise<T> | T,
  options?: {
    requirePrimary?: boolean;
    onDenied?: (error: AdminAuthorizationError) => void;
  }
): Promise<T | undefined> {
  try {
    assertAdminAccess({
      operation,
      requirePrimary: options?.requirePrimary,
      isAdminState: isAdmin,
    });
  } catch (err) {
    const authErr =
      err instanceof AdminAuthorizationError
        ? err
        : new AdminAuthorizationError(operation, options?.requirePrimary);
    if (options?.onDenied) {
      options.onDenied(authErr);
      return undefined;
    }
    throw authErr;
  }

  return await action();
}
