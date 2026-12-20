import React, { useCallback, useEffect, useState } from 'react';
import { signInAnonymously, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Plus,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { auth, BOOTSTRAPPED_ADMIN_EMAIL, googleProvider } from '../lib/firebase';
import {
  addCoAdmin,
  type AdminPasscodeStatus,
  type AdminUserRecord,
  claimAdminWithPasscode,
  getAdminPasscodeStatus,
  listCoAdmins,
  removeCoAdmin,
  saveAdminPasscode,
  toggleAdminPasscodeEnabled,
} from '../lib/apiService';

interface Props {
  user: User | null;
  isAdmin: boolean;
  isPrimaryAdmin: boolean;
  onClose: () => void;
}

export const AdminAuthModal: React.FC<Props> = ({
  user,
  isAdmin,
  isPrimaryAdmin,
  onClose,
}) => {
  const [authTab, setAuthTab] = useState<'passcode' | 'google'>('passcode');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [copiedUid, setCopiedUid] = useState(false);

  // Referee / Co-Admin Passcode Sign-In state
  const [passcodeInput, setPasscodeInput] = useState('');
  const [showPasscodeInput, setShowPasscodeInput] = useState(false);
  const [scorerLabel, setScorerLabel] = useState('');
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [cooldownUntilMs, setCooldownUntilMs] = useState(0);
  const [anonymousDisabledHint, setAnonymousDisabledHint] = useState(false);

  // Primary Admin Passcode Management state
  const [passcodeStatus, setPasscodeStatus] = useState<AdminPasscodeStatus | null>(null);
  const [loadingPasscode, setLoadingPasscode] = useState(false);
  const [newPasscode, setNewPasscode] = useState('');
  const [showNewPasscode, setShowNewPasscode] = useState(false);
  const [passcodeBusy, setPasscodeBusy] = useState(false);
  const [justSavedPasscode, setJustSavedPasscode] = useState('');
  const [copiedSavedPasscode, setCopiedSavedPasscode] = useState(false);

  // Co-Admin list & optional manual UID add
  const [coAdmins, setCoAdmins] = useState<AdminUserRecord[]>([]);
  const [loadingAdmins, setLoadingAdmins] = useState(false);
  const [showManualUidForm, setShowManualUidForm] = useState(false);
  const [newUid, setNewUid] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [adminActionBusy, setAdminActionBusy] = useState(false);

  const refreshPrimaryAdminData = useCallback(async () => {
    if (!isPrimaryAdmin) return;
    setLoadingAdmins(true);
    setLoadingPasscode(true);
    try {
      const [list, status] = await Promise.all([listCoAdmins(), getAdminPasscodeStatus()]);
      setCoAdmins(list);
      setPasscodeStatus(status);
    } catch {
      // Non-fatal
    } finally {
      setLoadingAdmins(false);
      setLoadingPasscode(false);
    }
  }, [isPrimaryAdmin]);

  useEffect(() => {
    void refreshPrimaryAdminData();
  }, [refreshPrimaryAdminData]);

  const handleGoogleSignIn = async () => {
    setError('');
    setSuccessMsg('');
    setBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      if (msg.includes('popup-closed-by-user')) {
        setError('Sign-in popup was closed. Please try again.');
      } else if (msg.includes('popup-blocked')) {
        setError('Your browser blocked the sign-in popup. Allow popups for this site and retry.');
      } else {
        setError(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const handlePasscodeSignIn = async (e: React.FormEvent, usePersonalGoogleFallback = false) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setAnonymousDisabledHint(false);

    const now = Date.now();
    if (now < cooldownUntilMs) {
      const secs = Math.ceil((cooldownUntilMs - now) / 1000);
      setError(`Too many incorrect attempts. Please wait ${secs}s before trying again.`);
      return;
    }

    const cleanCode = passcodeInput.trim();
    if (cleanCode.length < 6) {
      setError('Please enter the tournament admin passcode (at least 6 characters).');
      return;
    }

    setBusy(true);
    let createdAnonymousSession = false;
    try {
      // Authenticate invisibly via Firebase Anonymous Auth (no Google login popup needed!)
      if (!auth.currentUser) {
        if (usePersonalGoogleFallback) {
          await signInWithPopup(auth, googleProvider);
        } else {
          await signInAnonymously(auth);
          createdAnonymousSession = true;
        }
      }
      const role = await claimAdminWithPasscode(cleanCode, scorerLabel.trim());
      if (role.isAdmin) {
        setPasscodeInput('');
        setFailedAttempts(0);
        setSuccessMsg('Admin access unlocked! You can now manage tournaments and live scoring.');
      }
    } catch (err) {
      if (createdAnonymousSession && auth.currentUser?.isAnonymous) {
        await signOut(auth).catch(() => {});
      }
      const msg = err instanceof Error ? err.message : 'Passcode sign-in failed.';
      const lower = msg.toLowerCase();
      if (
        lower.includes('admin-restricted-operation') ||
        lower.includes('operation-not-allowed')
      ) {
        setAnonymousDisabledHint(true);
        setError(
          'Passcode-only sign-in needs Anonymous Auth enabled once in Firebase Console (Authentication → Sign-in method → Anonymous → Enable).'
        );
      } else if (msg.includes('popup-closed-by-user')) {
        setError('Google Sign-In popup was closed. Please try again.');
      } else if (msg.includes('popup-blocked')) {
        setError('Your browser blocked the sign-in popup. Allow popups for this site and retry.');
      } else {
        const nextFails = failedAttempts + 1;
        setFailedAttempts(nextFails);
        if (nextFails >= 5) {
          setCooldownUntilMs(Date.now() + 30_000);
          setFailedAttempts(0);
        }
        setError(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSavePasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    const clean = newPasscode.trim();
    if (clean.length < 6 || clean.length > 64) {
      setError('Admin passcode must be between 6 and 64 characters.');
      return;
    }
    setPasscodeBusy(true);
    try {
      await saveAdminPasscode(clean, true);
      setJustSavedPasscode(clean);
      setNewPasscode('');
      setCopiedSavedPasscode(false);
      setSuccessMsg('Admin passcode saved and activated. Share it with authorized court scorers.');
      await refreshPrimaryAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save admin passcode.');
    } finally {
      setPasscodeBusy(false);
    }
  };

  const handleTogglePasscode = async () => {
    if (!passcodeStatus?.configured) return;
    setError('');
    setSuccessMsg('');
    setPasscodeBusy(true);
    try {
      const nextEnabled = !passcodeStatus.enabled;
      await toggleAdminPasscodeEnabled(nextEnabled);
      setPasscodeStatus((prev) => (prev ? { ...prev, enabled: nextEnabled } : prev));
      setSuccessMsg(
        nextEnabled
          ? 'Admin passcode sign-in is now active.'
          : 'Admin passcode sign-in is paused. Existing co-admins remain active until revoked.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update passcode status.');
    } finally {
      setPasscodeBusy(false);
    }
  };

  const handleCopySavedPasscode = async () => {
    if (!justSavedPasscode) return;
    try {
      await navigator.clipboard.writeText(justSavedPasscode);
      setCopiedSavedPasscode(true);
      window.setTimeout(() => setCopiedSavedPasscode(false), 2500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleSignOut = async () => {
    setError('');
    setSuccessMsg('');
    setBusy(true);
    try {
      await signOut(auth);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sign out.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyUid = async () => {
    if (!user?.uid) return;
    try {
      await navigator.clipboard.writeText(user.uid);
      setCopiedUid(true);
      window.setTimeout(() => setCopiedUid(false), 2500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleAddCoAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUid.trim()) return;
    setError('');
    setAdminActionBusy(true);
    try {
      await addCoAdmin(newUid.trim(), newLabel.trim() || 'Court Scorer');
      setNewUid('');
      setNewLabel('');
      await refreshPrimaryAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add co-admin.');
    } finally {
      setAdminActionBusy(false);
    }
  };

  const handleRemoveCoAdmin = async (uid: string) => {
    setError('');
    setAdminActionBusy(true);
    try {
      await removeCoAdmin(uid);
      await refreshPrimaryAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove co-admin.');
    } finally {
      setAdminActionBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#26303D]/45 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white border border-[#E5E2D9] rounded-2xl w-full max-w-md max-h-[92dvh] overflow-y-auto shadow-xl">
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-3.5 border-b border-[#D5E2F0] bg-[#EDF3F9] text-[#22364D]">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#C96A3B] shrink-0" />
            <h3 className="font-display text-xl font-bold tracking-tight">
              {isAdmin ? 'Admin Access & Passcode' : 'Tournament Admin Sign In'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="p-1.5 rounded-lg text-[#4B5867] hover:text-[#22364D] hover:bg-white/70 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-[#FAEDEE] border border-[#EACCD0] text-xs text-[#8E3C45] font-medium leading-relaxed">
              {error}
            </div>
          )}

          {successMsg && (
            <div className="p-3 rounded-xl bg-[#EAF3EE] border border-[#CCE0D4] text-xs text-[#2E624A] font-medium leading-relaxed">
              {successMsg}
            </div>
          )}

          {!isAdmin ? (
            <>
              {/* Segmented tab switcher: Passcode Sign-In vs Organizer Google Sign-In */}
              <div className="grid grid-cols-2 gap-1 p-1 bg-[#F2F0EA] border border-[#E5E2D9] rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('passcode');
                    setError('');
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    authTab === 'passcode'
                      ? 'bg-white text-[#22364D] shadow-xs'
                      : 'text-[#64707E] hover:text-[#22364D]'
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5 text-[#C96A3B]" />
                  Admin Passcode
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('google');
                    setError('');
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    authTab === 'google'
                      ? 'bg-white text-[#22364D] shadow-xs'
                      : 'text-[#64707E] hover:text-[#22364D]'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-[#2D4561]" />
                  Organizer Google
                </button>
              </div>

              {authTab === 'passcode' ? (
                <form onSubmit={(e) => void handlePasscodeSignIn(e, false)} className="space-y-3.5">
                  <p className="text-xs text-[#586573] leading-relaxed">
                    Enter the tournament admin passcode shared by the organizer to unlock full
                    scoring &amp; management controls — <strong>no Google login required</strong>.
                    {user && user.email ? (
                      <>
                        {' '}
                        Currently signed in as{' '}
                        <span className="font-semibold text-[#22364D]">{user.email}</span>.
                      </>
                    ) : null}
                  </p>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="admin-passcode-input"
                      className="block text-xs font-semibold text-[#3C4B5C]"
                    >
                      Admin Passcode
                    </label>
                    <div className="relative">
                      <input
                        id="admin-passcode-input"
                        type={showPasscodeInput ? 'text' : 'password'}
                        required
                        autoComplete="off"
                        value={passcodeInput}
                        onChange={(e) => setPasscodeInput(e.target.value)}
                        placeholder="Enter shared admin passcode"
                        minLength={6}
                        maxLength={64}
                        className="w-full pl-3.5 pr-10 py-2.5 text-sm text-[#26303D] border border-[#DCD8CD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#7B9BC2]/30 focus:border-[#7B9BC2]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPasscodeInput((v) => !v)}
                        aria-label={showPasscodeInput ? 'Hide passcode' : 'Show passcode'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#64707E] hover:text-[#26303D] cursor-pointer"
                      >
                        {showPasscodeInput ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="scorer-label-input"
                      className="block text-xs font-semibold text-[#3C4B5C]"
                    >
                      Your Name / Court Role <span className="font-normal text-[#7B8694]">(Optional)</span>
                    </label>
                    <input
                      id="scorer-label-input"
                      type="text"
                      value={scorerLabel}
                      onChange={(e) => setScorerLabel(e.target.value)}
                      placeholder="e.g., Ring B Scorer"
                      maxLength={80}
                      className="w-full px-3.5 py-2 text-sm text-[#26303D] border border-[#DCD8CD] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#7B9BC2]/30 focus:border-[#7B9BC2]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busy || !passcodeInput.trim()}
                    className="w-full py-2.5 px-4 bg-[#C96A3B] hover:bg-[#B2592E] text-white text-sm font-bold rounded-lg transition-colors disabled:opacity-50 cursor-pointer min-h-[44px] flex items-center justify-center gap-2"
                  >
                    <KeyRound className="w-4 h-4" />
                    {busy ? 'Verifying Passcode...' : 'Sign In as Admin with Passcode'}
                  </button>

                  {anonymousDisabledHint && !user && (
                    <button
                      type="button"
                      disabled={busy || !passcodeInput.trim()}
                      onClick={(e) => void handlePasscodeSignIn(e, true)}
                      className="w-full py-2 px-3 bg-[#F2F0EA] hover:bg-[#E7E4DC] text-[#26303D] text-xs font-semibold rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      Or Verify Passcode Using Your Own Google Account
                    </button>
                  )}

                  {user && user.email && (
                    <div className="flex items-center justify-between pt-1 text-xs text-[#64707E]">
                      <span className="truncate">Signed in: {user.email}</span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleSignOut}
                        className="font-semibold text-[#2D4561] hover:text-[#22364D] underline underline-offset-2 cursor-pointer shrink-0 ml-2"
                      >
                        Switch Account
                      </button>
                    </div>
                  )}
                </form>
              ) : (
                <div className="space-y-3.5">
                  <p className="text-xs text-[#586573] leading-relaxed">
                    Primary organizer (
                    <span className="font-semibold text-[#22364D]">{BOOTSTRAPPED_ADMIN_EMAIL}</span>)
                    or already-authorized Co-Admins can sign in directly with Google. Spectators
                    never need to sign in.
                  </p>

                  {user ? (
                    <div className="rounded-xl bg-[#FCF6E6] border border-[#EBDCBA] p-3.5 space-y-2 text-xs text-[#7F5E1E]">
                      <div className="font-bold">Signed in as Spectator ({user.email})</div>
                      <p className="leading-relaxed">
                        Switch to the <strong>Admin Passcode</strong> tab to unlock admin access
                        instantly, or share your UID below with the organizer.
                      </p>
                      <div className="flex items-center gap-2 pt-1">
                        <code className="flex-1 px-2.5 py-1.5 bg-white border border-[#EBDCBA] rounded font-mono text-[11px] text-[#26303D] truncate">
                          {user.uid}
                        </code>
                        <button
                          type="button"
                          onClick={handleCopyUid}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#2D4561] hover:bg-[#22364D] text-white rounded-lg font-semibold cursor-pointer shrink-0"
                        >
                          {copiedUid ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          {copiedUid ? 'Copied' : 'Copy UID'}
                        </button>
                      </div>
                    </div>
                  ) : null}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleGoogleSignIn}
                      className="flex-1 py-2.5 px-4 bg-[#2D4561] hover:bg-[#22364D] text-white text-sm font-bold rounded-lg transition-colors disabled:opacity-50 cursor-pointer min-h-[44px] flex items-center justify-center gap-2"
                    >
                      <ShieldCheck className="w-4 h-4 text-[#F4B88E]" />
                      {busy
                        ? 'Opening Google Sign-In...'
                        : user
                        ? 'Switch Google Account'
                        : 'Continue with Google'}
                    </button>
                    {user && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleSignOut}
                        className="py-2.5 px-3 text-xs font-semibold text-[#3C4B5C] bg-[#F2F0EA] hover:bg-[#E7E4DC] rounded-lg cursor-pointer min-h-[44px]"
                      >
                        Sign Out
                      </button>
                    )}
                  </div>
                </div>
              )}
            </>
          ) : (
            <>
              {/* Verified Admin Header */}
              <div className="rounded-xl bg-[#EAF3EE] border border-[#CCE0D4] p-3.5 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#2E624A]">
                    <UserCheck className="w-4 h-4 text-[#3B7A5E] shrink-0" />
                    <span>{isPrimaryAdmin ? 'Primary Organizer Admin' : 'Verified Co-Admin'}</span>
                  </div>
                  <div className="text-sm font-semibold text-[#22364D] truncate mt-1">
                    {user?.isAnonymous
                      ? 'Passcode Admin Session'
                      : user?.displayName || user?.email || 'Authorized Admin'}
                  </div>
                  <div className="text-xs text-[#4B5867] truncate">
                    {user?.isAnonymous
                      ? `Session ID: ${user.uid.slice(0, 12)}…`
                      : user?.email || ''}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#3C4B5C] bg-white border border-[#DCD8CD] hover:bg-[#FAF9F5] rounded-lg cursor-pointer shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out
                </button>
              </div>

              {/* Primary Admin: Shared Admin Passcode Setup & Controls */}
              {isPrimaryAdmin && (
                <div className="border-t border-[#E5E2D9] pt-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#22364D]">
                      <KeyRound className="w-4 h-4 text-[#C96A3B]" />
                      <span>Shared Admin Passcode</span>
                    </div>
                    <span
                      className={`text-xs font-semibold ${
                        passcodeStatus?.configured
                          ? passcodeStatus.enabled
                            ? 'text-[#2E624A]'
                            : 'text-[#7F5E1E]'
                          : 'text-[#64707E]'
                      }`}
                    >
                      {loadingPasscode
                        ? 'Checking...'
                        : !passcodeStatus?.configured
                        ? 'Not Set Yet'
                        : passcodeStatus.enabled
                        ? 'Active'
                        : 'Paused'}
                    </span>
                  </div>

                  <p className="text-xs text-[#586573] leading-relaxed">
                    Set a tournament passcode so other court scorers can sign in directly with{' '}
                    <strong>just the passcode</strong> (no Google login or Gmail sharing needed).
                    Only a secure SHA-256 hash is stored in Firestore.
                  </p>

                  <form onSubmit={handleSavePasscode} className="space-y-2.5">
                    <div className="relative">
                      <input
                        type={showNewPasscode ? 'text' : 'password'}
                        required
                        autoComplete="new-password"
                        value={newPasscode}
                        onChange={(e) => setNewPasscode(e.target.value)}
                        placeholder={
                          passcodeStatus?.configured
                            ? 'Enter new passcode to rotate (min 6 chars)'
                            : 'Create admin passcode (min 6 chars)'
                        }
                        minLength={6}
                        maxLength={64}
                        className="w-full pl-3 pr-10 py-2 text-xs border border-[#DCD8CD] rounded-lg focus:outline-none focus:border-[#7B9BC2]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPasscode((v) => !v)}
                        aria-label={showNewPasscode ? 'Hide passcode' : 'Show passcode'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#64707E] hover:text-[#26303D] cursor-pointer"
                      >
                        {showNewPasscode ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="submit"
                        disabled={passcodeBusy || newPasscode.trim().length < 6}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#C96A3B] hover:bg-[#B2592E] rounded-lg disabled:opacity-50 cursor-pointer"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        {passcodeBusy
                          ? 'Saving...'
                          : passcodeStatus?.configured
                          ? 'Update Passcode'
                          : 'Set & Enable Passcode'}
                      </button>

                      {passcodeStatus?.configured && (
                        <button
                          type="button"
                          disabled={passcodeBusy}
                          onClick={() => void handleTogglePasscode()}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#3C4B5C] bg-[#F2F0EA] hover:bg-[#E7E4DC] border border-[#E5E2D9] rounded-lg disabled:opacity-50 cursor-pointer"
                        >
                          {passcodeStatus.enabled ? 'Pause Passcode Sign-In' : 'Re-Enable Passcode'}
                        </button>
                      )}
                    </div>
                  </form>

                  {justSavedPasscode && (
                    <div className="rounded-xl bg-[#FAF9F5] border border-[#E5E2D9] p-3 flex items-center justify-between gap-2">
                      <div className="min-w-0 text-xs">
                        <div className="text-[#64707E]">Ready to share with scorers:</div>
                        <code className="font-mono font-bold text-[#22364D]">
                          {justSavedPasscode}
                        </code>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleCopySavedPasscode()}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-[#2D4561] hover:bg-[#22364D] rounded-lg cursor-pointer shrink-0"
                      >
                        {copiedSavedPasscode ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedSavedPasscode ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Primary Admin: Active Co-Admins List & Revocation */}
              {isPrimaryAdmin && (
                <div className="border-t border-[#E5E2D9] pt-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#22364D]">
                      <Users className="w-4 h-4 text-[#2D4561]" />
                      <span>Authorized Co-Admins ({coAdmins.length})</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowManualUidForm((v) => !v)}
                      className="text-xs font-semibold text-[#2D4561] hover:underline cursor-pointer"
                    >
                      {showManualUidForm ? 'Hide UID Form' : '+ Add by UID'}
                    </button>
                  </div>

                  {showManualUidForm && (
                    <form onSubmit={handleAddCoAdmin} className="space-y-2">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          required
                          value={newUid}
                          onChange={(e) => setNewUid(e.target.value)}
                          placeholder="Paste Co-Admin User UID"
                          className="px-3 py-2 text-xs border border-[#DCD8CD] rounded-lg focus:outline-none focus:border-[#7B9BC2] font-mono"
                        />
                        <input
                          type="text"
                          value={newLabel}
                          onChange={(e) => setNewLabel(e.target.value)}
                          placeholder="Label (e.g., Ring B Judge)"
                          maxLength={80}
                          className="px-3 py-2 text-xs border border-[#DCD8CD] rounded-lg focus:outline-none focus:border-[#7B9BC2]"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={adminActionBusy || !newUid.trim()}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#2D4561] hover:bg-[#22364D] rounded-lg disabled:opacity-50 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Authorize UID
                      </button>
                    </form>
                  )}

                  {loadingAdmins ? (
                    <div className="text-xs text-[#64707E]">Loading co-admins...</div>
                  ) : coAdmins.length > 0 ? (
                    <div className="divide-y divide-[#ECEAE2] border border-[#E5E2D9] rounded-xl overflow-hidden">
                      {coAdmins.map((a) => (
                        <div
                          key={a.uid}
                          className="flex items-center justify-between gap-2 px-3 py-2 bg-[#FAF9F5] text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-[#22364D] truncate">{a.label}</div>
                            <div className="text-[11px] text-[#64707E] truncate">
                              {a.authMethod === 'passcode' ? 'Unlocked via Passcode' : 'Added by UID'}{' '}
                              · <span className="font-mono">{a.uid.slice(0, 12)}…</span>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={adminActionBusy}
                            onClick={() => void handleRemoveCoAdmin(a.uid)}
                            className="p-1.5 text-[#7B8694] hover:text-[#8E3C45] hover:bg-[#FAEDEE] rounded-lg cursor-pointer shrink-0"
                            title="Revoke co-admin access"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-xs text-[#64707E]">
                      No co-admins unlocked yet. Anyone who signs in with your passcode will appear
                      here so you can revoke access anytime.
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={onClose}
                className="w-full py-2.5 px-4 bg-[#2D4561] hover:bg-[#22364D] text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
              >
                Done
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
