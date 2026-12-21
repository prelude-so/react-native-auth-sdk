import { RequestStepUpOptions } from "../client";
import { PreludeIdentifier } from "../types/identifier";
import { EnableBiometricsOptions } from "../types/idleLock";
import {
  FinalizeOAuthLoginResult,
  OAuthEmailChallenge,
  OAuthLoginOptions,
} from "../types/oauth";
import {
  PasskeyLoginOptions,
  PasskeyRegistrationResult,
  RegisterPasskeyOptions,
} from "../types/passkey";
import { StepUpChallenge } from "../types/stepUp";

import { RestoreOutcome } from "./restore";

/**
 * Hook-layer actions. Every action resolves — never rejects.
 *
 *   - Failures populate `state.error` and resolve to `undefined`.
 *   - Cancellations (`cancelOtp` / `cancelStepUp` / `signOut`) clear
 *     `error` synchronously and the racing call resolves to
 *     `undefined`.
 *   - Value-returning actions encode outcome in their return type:
 *     `requestStepUp`   → `challenge | undefined`,
 *     `submitStepUpOtp` → `nextChallenge | null | undefined`,
 *     `sendStepUpOtp`   → `true | undefined`,
 *     `changePassword`  → `true | undefined`,
 *     `registerPasskey` → `result | undefined`,
 *     where `undefined` is the failure / cancel sentinel.
 *
 * Code that needs throw-on-error semantics (sequencing, background
 * tasks) can drop down to `PreludeAuthClient` via `useAuth().client`.
 */
export interface AuthActions {
  startOtpLogin: (
    identifier: PreludeIdentifier,
    loginConfigID?: string,
  ) => Promise<void>;
  resendOtp: () => Promise<void>;
  verifyOtp: (code: string) => Promise<void>;
  cancelOtp: () => void;
  loginWithPassword: (emailAddress: string, password: string) => Promise<void>;
  /** Exchange a legacy bearer token for a session; lands on `signedIn`. */
  migrate: (legacyToken: string) => Promise<void>;
  /**
   * OAuth login via the system web session. On success transitions to
   * `signedIn` and resolves with the result. A provider email that
   * still needs verification resolves with an `otpRequired` result and
   * leaves the stage untouched. A dismissed page or a failure resolves
   * with `undefined` — failures populate `state.error`, cancellation
   * does not.
   */
  loginWithOAuth: (
    options: OAuthLoginOptions,
  ) => Promise<FinalizeOAuthLoginResult | undefined>;
  /**
   * Complete an OAuth login that resolved with an `otpRequired`
   * result by submitting the email `code` for `challenge`. On success
   * transitions to `signedIn`; a failure populates `state.error` and
   * leaves the stage untouched.
   */
  checkOAuthEmailOtp: (
    code: string,
    challenge: OAuthEmailChallenge,
  ) => Promise<void>;
  /**
   * Passkey login via the platform authenticator. On success
   * transitions to `signedIn`. A dismissed sheet resolves without
   * populating `state.error`; any other failure populates it.
   */
  loginWithPasskey: (options?: PasskeyLoginOptions) => Promise<void>;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
  /** Resolves with `true` on success, `undefined` on failure / cancellation. */
  changePassword: (password: string) => Promise<boolean | undefined>;
  /**
   * Register a passkey for the signed-in user; needs a completed
   * step-up for `prld:passkey:write`. Resolves with the result, or
   * `undefined` on failure / a dismissed sheet (which leaves
   * `state.error` untouched).
   */
  registerPasskey: (
    options: RegisterPasskeyOptions,
  ) => Promise<PasskeyRegistrationResult | undefined>;
  requestStepUp: (
    scope: string | RequestStepUpOptions,
  ) => Promise<StepUpChallenge | undefined>;
  /**
   * Trigger OTP delivery for the active step-up challenge. The
   * challenge is read from `state.stepUp` at call time, so a
   * concurrent `requestStepUp` won't redirect this call to a new
   * challenge mid-flight. Resolves with `true` on success, or
   * `undefined` on failure / cancellation.
   */
  sendStepUpOtp: () => Promise<boolean | undefined>;
  /**
   * Submit `code` against the active step-up challenge. Resolves
   * with the next challenge, `null` when step-up is complete, or
   * `undefined` on failure / cancellation. The active challenge is
   * read from `state.stepUp` at call time; a concurrent
   * `requestStepUp` won't redirect this call.
   */
  submitStepUpOtp: (
    code: string,
  ) => Promise<StepUpChallenge | null | undefined>;
  /**
   * Assert a passkey against the active `verify_passkey` step. Same
   * return contract as `submitStepUpOtp`; a dismissed sheet resolves
   * with `undefined` and leaves both `state.error` and the active
   * challenge untouched, so the UI can offer a fallback step.
   */
  continueStepUpWithPasskey: () => Promise<StepUpChallenge | null | undefined>;
  cancelStepUp: () => void;
  clearError: () => void;

  // Idle lock. Each resolves with `true` on success and `undefined`
  // on failure; every failure populates `state.error`. Without
  // `idleLock` options on the provider they fail with
  // `LockUnavailableError`, as do the enrollment actions while
  // locked: changing the credential needs an unlocked session.
  /**
   * Unlock with the passcode. On success the session is read back
   * from the native cache (no network) and the stage returns to
   * `signedIn`. `LockedOutError` signs the user out first, then is
   * recorded in `state.error`.
   */
  unlock: (passcode: string) => Promise<boolean | undefined>;
  /**
   * Unlock with biometrics. Offer the passcode when this fails, if
   * one is set. In biometrics-only mode, `LockedOutError` (biometrics
   * changed on the device) signs the user out first, then is recorded
   * in `state.error`; a cancel or failed match can be retried.
   */
  unlockWithBiometrics: () => Promise<boolean | undefined>;
  /** Lock now. Does nothing when signed out or when the lock is off. */
  lock: () => Promise<boolean | undefined>;
  /** Set or replace the passcode (4+ characters). Drops the biometric shortcut. */
  setPasscode: (passcode: string) => Promise<boolean | undefined>;
  /**
   * Arm biometrics as a shortcut past the passcode. Needs a passcode
   * first, unless `withoutPasscode` is set: biometrics are then the
   * only way in.
   */
  enableBiometrics: (
    options?: EnableBiometricsOptions,
  ) => Promise<boolean | undefined>;
  /** In biometrics-only mode this turns the lock off. */
  disableBiometrics: () => Promise<boolean | undefined>;
  /** Forget the passcode and the shortcut. `signOut` does this on its own. */
  disableIdleLock: () => Promise<boolean | undefined>;
}

/** Provider-internal wrapper that runs the restore probe under the session gate. */
export type GatedRestore = (
  isCancelled: () => boolean,
) => Promise<RestoreOutcome | null>;

export interface AuthRuntime {
  actions: AuthActions;
  restore: GatedRestore;
  /**
   * Reconcile `stage` with the lock: a seal moves a live session to
   * `locked` and drops `user`; a lifted seal reads the session back.
   * The provider subscribes it to the lock.
   */
  syncLock: () => void;
}
