import React, { createContext, useCallback, useContext, useMemo } from 'react';
import { Lock, ShieldAlert } from 'lucide-react';
import {
  AdminAuthorizationError,
  getAdminAuthState,
  runAsAdmin,
} from '../lib/adminGuard';

interface AdminGuardContextValue {
  isAdmin: boolean;
  isPrimaryAdmin: boolean;
  onRequireAdminSignIn?: () => void;
  executeProtected: <T>(
    operation: string,
    action: () => Promise<T> | T,
    options?: {
      requirePrimary?: boolean;
      onDenied?: (error: AdminAuthorizationError) => void;
    }
  ) => Promise<T | undefined>;
}

const AdminGuardContext = createContext<AdminGuardContextValue>({
  isAdmin: false,
  isPrimaryAdmin: false,
  executeProtected: async (operation, _action, options) => {
    const err = new AdminAuthorizationError(operation, options?.requirePrimary);
    if (options?.onDenied) {
      options.onDenied(err);
      return undefined;
    }
    throw err;
  },
});

export interface AdminGuardProviderProps {
  isAdmin: boolean;
  isPrimaryAdmin: boolean;
  onRequireAdminSignIn?: () => void;
  children: React.ReactNode;
}

export const AdminGuardProvider: React.FC<AdminGuardProviderProps> = ({
  isAdmin,
  isPrimaryAdmin,
  onRequireAdminSignIn,
  children,
}) => {
  const executeProtected = useCallback(
    async <T,>(
      operation: string,
      action: () => Promise<T> | T,
      options?: {
        requirePrimary?: boolean;
        onDenied?: (error: AdminAuthorizationError) => void;
      }
    ): Promise<T | undefined> => {
      const effectiveAllowed = options?.requirePrimary ? isAdmin && isPrimaryAdmin : isAdmin;
      return runAsAdmin(effectiveAllowed, operation, action, {
        requirePrimary: options?.requirePrimary,
        onDenied: (err) => {
          if (options?.onDenied) {
            options.onDenied(err);
          } else if (onRequireAdminSignIn) {
            onRequireAdminSignIn();
          }
        },
      });
    },
    [isAdmin, isPrimaryAdmin, onRequireAdminSignIn]
  );

  const value = useMemo<AdminGuardContextValue>(
    () => ({
      isAdmin,
      isPrimaryAdmin,
      onRequireAdminSignIn,
      executeProtected,
    }),
    [isAdmin, isPrimaryAdmin, onRequireAdminSignIn, executeProtected]
  );

  return <AdminGuardContext.Provider value={value}>{children}</AdminGuardContext.Provider>;
};

export function useAdminGuard(): AdminGuardContextValue {
  return useContext(AdminGuardContext);
}

export interface WithAdminProtectionOptions {
  /** Label displayed in the optional locked fallback banner. */
  operationLabel?: string;
  /** Require primary organizer privileges in addition to admin status. */
  requirePrimary?: boolean;
  /** Custom fallback node rendered when the user is not an authorized admin. */
  fallback?: React.ReactNode;
  /** Render a compact read-only notice instead of null when unauthorized. */
  showLockedNotice?: boolean;
}

export interface AdminProtectionInjectedProps {
  isAdmin?: boolean;
  isPrimaryAdmin?: boolean;
}

/**
 * Higher-Order Component (HOC) that wraps protected admin components
 * (such as Tournament Management modals or admin control panels) and
 * verifies `isAdmin` before rendering or permitting Firestore writes.
 */
export function withAdminProtection<P extends object>(
  WrappedComponent: React.ComponentType<P>,
  options: WithAdminProtectionOptions = {}
): React.FC<P & AdminProtectionInjectedProps> {
  const {
    operationLabel = 'this admin panel',
    requirePrimary = false,
    fallback = null,
    showLockedNotice = false,
  } = options;

  const ProtectedComponent: React.FC<P & AdminProtectionInjectedProps> = (props) => {
    const ctx = useAdminGuard();
    const verifiedStore = getAdminAuthState();

    const effectiveIsAdmin =
      (props.isAdmin ?? ctx.isAdmin) && verifiedStore.isAdmin;
    const effectiveIsPrimary =
      (props.isPrimaryAdmin ?? ctx.isPrimaryAdmin) && verifiedStore.isPrimaryAdmin;

    const authorized = requirePrimary
      ? effectiveIsAdmin && effectiveIsPrimary
      : effectiveIsAdmin;

    if (!authorized) {
      if (fallback !== null) {
        return <>{fallback}</>;
      }
      if (!showLockedNotice) {
        return null;
      }
      return (
        <div className="bg-[#FCF6E6] border border-[#EBDCBA] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-[#7F5E1E]">
            <ShieldAlert className="w-4 h-4 text-[#7F5E1E] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">
                {requirePrimary ? 'Primary Organizer Access Required' : 'Admin Access Required'}
              </p>
              <p className="text-[#7F5E1E]/90 mt-0.5">
                Sign in with an authorized admin account to use {operationLabel}.
              </p>
            </div>
          </div>
          {ctx.onRequireAdminSignIn && (
            <button
              type="button"
              onClick={ctx.onRequireAdminSignIn}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#2D4561] hover:bg-[#22364D] rounded-lg cursor-pointer shrink-0"
            >
              <Lock className="w-3.5 h-3.5" />
              Admin Sign In
            </button>
          )}
        </div>
      );
    }

    return <WrappedComponent {...props} />;
  };

  const wrappedName = WrappedComponent.displayName || WrappedComponent.name || 'Component';
  ProtectedComponent.displayName = `withAdminProtection(${wrappedName})`;

  return ProtectedComponent;
}

/**
 * Declarative component gate for wrapping protected admin UI sections.
 */
export const AdminOnly: React.FC<{
  requirePrimary?: boolean;
  fallback?: React.ReactNode;
  children: React.ReactNode;
}> = ({ requirePrimary = false, fallback = null, children }) => {
  const { isAdmin, isPrimaryAdmin } = useAdminGuard();
  const verifiedStore = getAdminAuthState();
  const allowed = requirePrimary
    ? isAdmin && isPrimaryAdmin && verifiedStore.isPrimaryAdmin
    : isAdmin && verifiedStore.isAdmin;

  if (!allowed) {
    return <>{fallback}</>;
  }
  return <>{children}</>;
};
