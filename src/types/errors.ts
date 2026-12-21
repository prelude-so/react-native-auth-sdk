/**
 * Base type for every error thrown by `PreludeAuthClient`.
 *
 * Native `CodedError`s are decoded into matching subclasses by
 * `fromNativeError`; consumers `instanceof`-match the case they
 * care about.
 */
export class PreludeAuthError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "PreludeAuthError";
  }
}

const subclass = (code: string, name: string) =>
  class extends PreludeAuthError {
    constructor(message: string) {
      super(code, message);
      this.name = name;
    }
  };

export const BadRequestError = subclass("bad_request", "BadRequestError");
export const UnauthorizedError = subclass("unauthorized", "UnauthorizedError");
export const ForbiddenError = subclass("forbidden", "ForbiddenError");
export const NotFoundError = subclass("not_found", "NotFoundError");
export const ConflictError = subclass("conflict", "ConflictError");
export const RateLimitedError = subclass("rate_limited", "RateLimitedError");
export const InternalServerError = subclass(
  "internal_server_error",
  "InternalServerError",
);
export const MissingChallengeTokenError = subclass(
  "missing_challenge_token",
  "MissingChallengeTokenError",
);
export const InvalidChallengeTokenError = subclass(
  "invalid_challenge_token",
  "InvalidChallengeTokenError",
);
/** Step-up challenge token exceeded its TTL. Recover via `requestStepUp`. */
export const ExpiredChallengeTokenError = subclass(
  "expired_challenge_token",
  "ExpiredChallengeTokenError",
);
/** Bearer token was already redeemed. Same recovery: start a fresh challenge. */
export const TokenReusedError = subclass("token_reused", "TokenReusedError");
export const InvalidOTPCodeError = subclass(
  "invalid_otp_code",
  "InvalidOTPCodeError",
);
/**
 * Thrown by React hook actions when the caller invokes a step-up
 * action without an active challenge in store state (e.g. calling
 * `sendStepUpOtp()` before `requestStepUp()`).
 */
export const NoActiveStepUpError = subclass(
  "no_active_step_up",
  "NoActiveStepUpError",
);
export const RefreshFailedError = subclass(
  "refresh_failed",
  "RefreshFailedError",
);
export const TimeoutError = subclass("timeout", "TimeoutError");
// Native operation was cancelled before completing (e.g. a login
// UI dismissed by the user). Not retryable on its own.
export const CancelledError = subclass("cancelled", "CancelledError");
export const InvalidConfigurationError = subclass(
  "invalid_configuration",
  "InvalidConfigurationError",
);
export const InvalidPasswordError = subclass(
  "invalid_password",
  "InvalidPasswordError",
);
/**
 * Raised by /login/email/password when the user exists but has no
 * password credential stored.
 * @deprecated The backend no longer returns it: a user without a password gets unauthorized. Offer sign in with a code instead.
 */
export const PasswordNotSetError = subclass(
  "password_not_set",
  "PasswordNotSetError",
);
// The app has no login configuration accepting this identifier's
// channel. Create one via the Auth Management API.
export const NoLoginConfigError = subclass(
  "no_login_config",
  "NoLoginConfigError",
);
export const InsufficientScopeError = subclass(
  "insufficient_scope",
  "InsufficientScopeError",
);
/**
 * Local crypto / Keychain / Keystore failure on the device. Recovery
 * is platform-specific (e.g. clearing app data); not retryable.
 * Currently surfaced by the Android native SDK only.
 */
export const CryptoFailureError = subclass(
  "crypto_failure",
  "CryptoFailureError",
);
export const NetworkError = subclass("network", "NetworkError");
// Raised when an OTP or other login method is refused because the
// identifier's email domain is enforced to authenticate via SAML SSO.
// The host app should restart the flow via the SAML initiate endpoint.
export const SAMLLoginRequiredError = subclass(
  "saml_login_required",
  "SAMLLoginRequiredError",
);

// App has no PasskeyConfig set (Relying Party identity is missing).
// Route the user to a different MFA factor.
export const PasskeyNotConfiguredError = subclass(
  "passkey_not_configured",
  "PasskeyNotConfiguredError",
);

// Server rejected the attestation from the registration ceremony —
// bad challenge, bad origin, or malformed authenticator response.
export const PasskeyRegistrationFailedError = subclass(
  "passkey_registration_failed",
  "PasskeyRegistrationFailedError",
);

// The account already holds a passkey on this authenticator. Reported
// by Android; iOS surfaces a generic registration failure instead.
export const PasskeyAlreadyRegisteredError = subclass(
  "passkey_already_registered",
  "PasskeyAlreadyRegisteredError",
);

// verify_passkey step cannot be driven — no credentials, assertion
// failed, or no PasskeyConfig. Fall back to a different step.
export const PasskeyStepUnavailableError = subclass(
  "passkey_step_unavailable",
  "PasskeyStepUnavailableError",
);

// The device cannot run a passkey ceremony (iOS < 16, or an Android
// build without platform WebAuthn support).
export const PasskeyNotSupportedError = subclass(
  "passkey_not_supported",
  "PasskeyNotSupportedError",
);

// The session is sealed by the idle lock. Unlock it before making
// protected calls.
export const SessionLockedError = subclass(
  "session_locked",
  "SessionLockedError",
);

// The lock could not be armed or the unlock was not confirmed.
export const LockUnavailableError = subclass(
  "lock_unavailable",
  "LockUnavailableError",
);

// Wrong app-lock passcode; the message says how many attempts remain.
export const InvalidPasscodeError = subclass(
  "invalid_passcode",
  "InvalidPasscodeError",
);

// App-lock attempts are spent. Sign the user out.
export const LockedOutError = subclass("locked_out", "LockedOutError");

// A step-up was refused because the device proof did not match the
// device key of the session: the key was reset or lost after
// sign-in. A retry gets the same answer; sign the user in again.
export const InvalidDeviceProofError = subclass(
  "invalid_device_proof",
  "InvalidDeviceProofError",
);

/**
 * Thrown when a method is called on a disposed `PreludeAuthClient`.
 * Programmer error — distinct from API errors. Subclasses
 * `PreludeAuthError` so a single `catch` covers both.
 */
export class DisposedError extends PreludeAuthError {
  constructor() {
    super(
      "disposed",
      "PreludeAuthClient has been disposed. Create a new instance " +
        "to start a new logical session.",
    );
    this.name = "DisposedError";
  }
}

const REGISTRY: Record<string, new (m: string) => PreludeAuthError> = {
  bad_request: BadRequestError,
  unauthorized: UnauthorizedError,
  forbidden: ForbiddenError,
  not_found: NotFoundError,
  conflict: ConflictError,
  rate_limited: RateLimitedError,
  internal_server_error: InternalServerError,
  missing_challenge_token: MissingChallengeTokenError,
  invalid_challenge_token: InvalidChallengeTokenError,
  expired_challenge_token: ExpiredChallengeTokenError,
  token_reused: TokenReusedError,
  invalid_otp_code: InvalidOTPCodeError,
  refresh_failed: RefreshFailedError,
  timeout: TimeoutError,
  cancelled: CancelledError,
  invalid_configuration: InvalidConfigurationError,
  invalid_password: InvalidPasswordError,
  password_not_set: PasswordNotSetError,
  no_login_config: NoLoginConfigError,
  insufficient_scope: InsufficientScopeError,
  crypto_failure: CryptoFailureError,
  network: NetworkError,
  saml_login_required: SAMLLoginRequiredError,
  passkey_not_configured: PasskeyNotConfiguredError,
  passkey_registration_failed: PasskeyRegistrationFailedError,
  passkey_already_registered: PasskeyAlreadyRegisteredError,
  passkey_step_unavailable: PasskeyStepUnavailableError,
  passkey_not_supported: PasskeyNotSupportedError,
  session_locked: SessionLockedError,
  lock_unavailable: LockUnavailableError,
  invalid_passcode: InvalidPasscodeError,
  locked_out: LockedOutError,
  invalid_device_proof: InvalidDeviceProofError,
};

/**
 * Decode an Expo `CodedError` into the matching `PreludeAuthError`
 * subclass. Unknown codes fall through to a generic `PreludeAuthError`
 * — keeps forward compat with new server-side codes cheap.
 */
export function fromNativeError(e: unknown): PreludeAuthError {
  if (e instanceof PreludeAuthError) return e;
  const err = e as { code?: string; message?: string };
  const code = err?.code ?? "unknown";
  const message = err?.message ?? String(e);
  const Cls = REGISTRY[code];
  return Cls ? new Cls(message) : new PreludeAuthError(code, message);
}
