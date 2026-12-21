import { EventSubscription } from "expo-modules-core";
import { AppState, NativeEventSubscription } from "react-native";

import native from "./native";
import { ConfigJson } from "./types/config";
import { fromNativeError } from "./types/errors";
import {
  EnableBiometricsOptions,
  IDLE_LOCK_INITIAL_STATE,
  IdleLockOptions,
  IdleLockState,
  IdleLockStateJson,
  idleLockStateFromJson,
} from "./types/idleLock";

/**
 * Locks the session after time in the background; the user unlocks
 * it offline with an app passcode, biometrics, or biometrics alone. Obtain one from
 * `client.idleLock(options)`, call `start()` once, and drive the
 * lock screen from `getState().isLocked` (or `useIdleLock()`).
 *
 * The native side owns the lock. This class mirrors its state: every
 * call applies the state it resolves with, and changes the native
 * side makes on its own (a seal on foreground) arrive as events.
 */
export class IdleLock {
  private state: IdleLockState = IDLE_LOCK_INITIAL_STATE;
  private readonly listeners = new Set<() => void>();
  private subscription: EventSubscription | null = null;
  private appStateSubscription: NativeEventSubscription | null = null;
  private started = false;

  constructor(
    private readonly handle: string,
    private readonly config: ConfigJson,
    private readonly options: IdleLockOptions,
  ) {}

  getState(): IdleLockState {
    return this.state;
  }

  /** Notifies on every state change. Returns the unsubscribe function. */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Start observing the app lifecycle and, with `lockOnStart`, lock
   * now. Resolves once the lock is in place, so a session restore
   * that follows sees the sealed client.
   */
  async start(): Promise<void> {
    this.subscription ??= native.addListener("onIdleLockChange", (event) => {
      if (event.handle === this.handle) this.apply(event);
    });
    // Native sends no event when only biometric availability changes
    // (the user enrolls a fingerprint in Settings), so re-read it on
    // every return to the foreground.
    this.appStateSubscription ??= AppState.addEventListener("change", (status) => {
      if (status === "active") this.refresh().catch(() => {});
    });
    this.started = true;
    await this.call(() =>
      native.idleLockStart(this.handle, this.config, this.options),
    );
  }

  /** Stop observing. The native seal, if any, stays in place. */
  async stop(): Promise<void> {
    this.subscription?.remove();
    this.subscription = null;
    this.appStateSubscription?.remove();
    this.appStateSubscription = null;
    if (!this.started) return;
    this.started = false;
    try {
      await native.idleLockStop(this.handle);
    } catch (e) {
      throw fromNativeError(e);
    }
  }

  /**
   * Re-read the lock state from the native side. Call after
   * `start()`. A result that a newer call or event overtook is dropped.
   */
  async refresh(): Promise<void> {
    const before = this.state;
    let json: IdleLockStateJson;
    try {
      json = await native.idleLockState(this.handle);
    } catch (e) {
      throw fromNativeError(e);
    }
    if (this.state === before) this.apply(json);
  }

  /** Set or replace the passcode (4+ characters). Drops the biometric shortcut. */
  setPasscode(passcode: string): Promise<void> {
    return this.call(() => native.idleLockSetPasscode(this.handle, passcode));
  }

  /**
   * Arm biometrics as a shortcut past the passcode. Needs a passcode
   * first, unless `withoutPasscode` is set: biometrics are then the
   * only way in.
   */
  enableBiometrics(options: EnableBiometricsOptions = {}): Promise<void> {
    const withoutPasscode = options.withoutPasscode === true;
    return this.call(() =>
      native.idleLockEnableBiometrics(this.handle, { withoutPasscode }),
    );
  }

  /** In biometrics-only mode this turns the lock off. */
  disableBiometrics(): Promise<void> {
    return this.call(() => native.idleLockDisableBiometrics(this.handle));
  }

  /** Forget the passcode and the shortcut, and drop the lock. Call on sign-out. */
  disable(): Promise<void> {
    return this.call(() => native.idleLockDisable(this.handle));
  }

  /** Lock now. Does nothing when signed out or when the lock is off. */
  lock(): Promise<void> {
    return this.call(() => native.idleLockLock(this.handle));
  }

  /**
   * Throws `InvalidPasscodeError` while attempts remain and
   * `LockedOutError` once they are spent; sign the user out on the
   * latter.
   */
  unlock(passcode: string): Promise<void> {
    return this.call(() => native.idleLockUnlock(this.handle, passcode));
  }

  /**
   * Throws `LockUnavailableError` on a cancel, a failed match or a
   * biometric lockout; the user can retry. Throws `LockedOutError` in
   * biometrics-only mode when biometrics changed or the key is gone:
   * nothing can open the lock, so sign the user out.
   */
  unlockWithBiometrics(): Promise<void> {
    return this.call(() => native.idleLockUnlockWithBiometrics(this.handle));
  }

  /** Drop the lock without authenticating. For use after signing out. */
  clear(): Promise<void> {
    return this.call(() => native.idleLockClear(this.handle));
  }

  private async call(fn: () => Promise<IdleLockStateJson>): Promise<void> {
    let json: IdleLockStateJson;
    try {
      json = await fn();
    } catch (e) {
      throw fromNativeError(e);
    }
    this.apply(json);
  }

  private apply(json: IdleLockStateJson) {
    const next = idleLockStateFromJson(json);
    const prev = this.state;
    if (
      prev.isLocked === next.isLocked &&
      prev.isEnabled === next.isEnabled &&
      prev.isBiometricsEnabled === next.isBiometricsEnabled &&
      prev.isBiometricsOnly === next.isBiometricsOnly &&
      prev.isBiometricsAvailable === next.isBiometricsAvailable
    ) {
      return;
    }
    this.state = next;
    this.listeners.forEach((listener) => listener());
  }
}
