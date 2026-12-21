export interface IdleLockOptions {
  /** Seconds in the background before the session locks. */
  thresholdSeconds: number;
  /** Shown on the system biometric prompt. Default "Unlock to continue". */
  unlockReason?: string;
  /**
   * Lock as soon as `start()` runs, so relaunching the app is not a
   * way past the lock. Default `true`.
   */
  lockOnStart?: boolean;
  /** Wrong passcodes allowed before `unlock` throws `LockedOutError`. Default 5. */
  maxAttempts?: number;
}

export interface IdleLockState {
  /** The session is sealed; protected calls throw `SessionLockedError`. */
  isLocked: boolean;
  /**
   * The lock is armed: a passcode is set, or biometrics alone
   * (`enableBiometrics({ withoutPasscode: true })`). The lock does
   * nothing until then.
   */
  isEnabled: boolean;
  /** The biometric key is armed. */
  isBiometricsEnabled: boolean;
  /**
   * Biometrics are the only way in; show no passcode field. Stays
   * `true` after biometrics change on the device: the lock stays on
   * and `unlockWithBiometrics` throws `LockedOutError`.
   */
  isBiometricsOnly: boolean;
  /** The device can enroll biometrics. */
  isBiometricsAvailable: boolean;
}

export interface EnableBiometricsOptions {
  /**
   * Arm biometrics with no passcode, as the only way in. Default
   * `false`: without a passcode, `enableBiometrics` throws. When
   * biometrics change on the device (a fingerprint or face added or
   * removed), `unlockWithBiometrics` throws `LockedOutError` and the
   * user must sign in again. With a passcode set, this changes
   * nothing.
   */
  withoutPasscode?: boolean;
}

export type IdleLockOptionsJson = IdleLockOptions;
export type EnableBiometricsOptionsJson = { withoutPasscode: boolean };
export type IdleLockStateJson = IdleLockState;

export const IDLE_LOCK_INITIAL_STATE: IdleLockState = {
  isLocked: false,
  isEnabled: false,
  isBiometricsEnabled: false,
  isBiometricsOnly: false,
  isBiometricsAvailable: false,
};

export function idleLockStateFromJson(json: IdleLockStateJson): IdleLockState {
  return {
    isLocked: json.isLocked === true,
    isEnabled: json.isEnabled === true,
    isBiometricsEnabled: json.isBiometricsEnabled === true,
    isBiometricsOnly: json.isBiometricsOnly === true,
    isBiometricsAvailable: json.isBiometricsAvailable === true,
  };
}
