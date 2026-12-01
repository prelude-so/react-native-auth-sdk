import {
  BadRequestError,
  CancelledError,
  ConflictError,
  CryptoFailureError,
  DisposedError,
  ExpiredChallengeTokenError,
  ForbiddenError,
  InsufficientScopeError,
  InternalServerError,
  InvalidChallengeTokenError,
  InvalidConfigurationError,
  InvalidDeviceProofError,
  InvalidOTPCodeError,
  InvalidPasscodeError,
  InvalidPasswordError,
  LockUnavailableError,
  LockedOutError,
  MissingChallengeTokenError,
  NetworkError,
  NotFoundError,
  PreludeAuthError,
  RateLimitedError,
  RefreshFailedError,
  TimeoutError,
  TokenReusedError,
  SessionLockedError,
  UnauthorizedError,
  fromNativeError,
  NoLoginConfigError,
  PasskeyAlreadyRegisteredError,
  PasskeyNotConfiguredError,
  PasskeyNotSupportedError,
  PasskeyRegistrationFailedError,
  PasskeyStepUnavailableError,
  PasswordNotSetError,
} from "../types/errors";

describe("fromNativeError", () => {
  const cases: Array<[string, new (m: string) => PreludeAuthError]> = [
    ["bad_request", BadRequestError],
    ["unauthorized", UnauthorizedError],
    ["forbidden", ForbiddenError],
    ["not_found", NotFoundError],
    ["conflict", ConflictError],
    ["rate_limited", RateLimitedError],
    ["internal_server_error", InternalServerError],
    ["missing_challenge_token", MissingChallengeTokenError],
    ["invalid_challenge_token", InvalidChallengeTokenError],
    ["expired_challenge_token", ExpiredChallengeTokenError],
    ["token_reused", TokenReusedError],
    ["invalid_otp_code", InvalidOTPCodeError],
    ["refresh_failed", RefreshFailedError],
    ["timeout", TimeoutError],
    ["cancelled", CancelledError],
    ["invalid_configuration", InvalidConfigurationError],
    ["invalid_password", InvalidPasswordError],
    ["no_login_config", NoLoginConfigError],
    ["insufficient_scope", InsufficientScopeError],
    ["crypto_failure", CryptoFailureError],
    ["network", NetworkError],
    ["password_not_set", PasswordNotSetError],
    ["passkey_not_configured", PasskeyNotConfiguredError],
    ["passkey_registration_failed", PasskeyRegistrationFailedError],
    ["passkey_already_registered", PasskeyAlreadyRegisteredError],
    ["session_locked", SessionLockedError],
    ["lock_unavailable", LockUnavailableError],
    ["invalid_passcode", InvalidPasscodeError],
    ["locked_out", LockedOutError],
    ["invalid_device_proof", InvalidDeviceProofError],
    ["passkey_step_unavailable", PasskeyStepUnavailableError],
    ["passkey_not_supported", PasskeyNotSupportedError],
  ];

  it.each(cases)("decodes `%s` into the matching subclass", (code, Cls) => {
    const e = fromNativeError({ code, message: "boom" });
    expect(e).toBeInstanceOf(Cls);
    expect(e.code).toBe(code);
    expect(e.message).toBe("boom");
  });

  it("falls through to a generic PreludeAuthError for unknown codes", () => {
    const e = fromNativeError({ code: "tea_pot", message: "418" });
    expect(e).toBeInstanceOf(PreludeAuthError);
    expect(e.code).toBe("tea_pot");
  });

  it("passes existing PreludeAuthError instances through unchanged", () => {
    const original = new BadRequestError("nope");
    expect(fromNativeError(original)).toBe(original);
  });

  it("synthesises an `unknown` code when nothing decodable is present", () => {
    const e = fromNativeError(new Error("something"));
    expect(e.code).toBe("unknown");
  });
});

describe("DisposedError", () => {
  it("is a PreludeAuthError with code 'disposed'", () => {
    const e = new DisposedError();
    expect(e).toBeInstanceOf(PreludeAuthError);
    expect(e.code).toBe("disposed");
    expect(e.name).toBe("DisposedError");
  });
});
