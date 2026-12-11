// Mock the native module before importing anything that touches it,
// otherwise `requireNativeModule` blows up at import time on Node.
const mockNative = {
  dispose: jest.fn().mockResolvedValue(undefined),
  resendOTP: jest.fn().mockResolvedValue(undefined),
  requestStepUp: jest.fn().mockResolvedValue({
    status: "continue",
    challengeID: "c_1",
    currentStep: "verify_email",
    requestedScope: "prld:pwd:write",
  }),
  sendStepUpOTP: jest.fn().mockResolvedValue(undefined),
  // Default to "completed" so any test that doesn't override sees a
  // null return; multi-step / non-null cases are mocked per-test.
  submitStepUpOTP: jest.fn().mockResolvedValue(null),
  getActiveStepUp: jest.fn().mockResolvedValue(null),
  continueStepUpWithPasskey: jest.fn().mockResolvedValue(null),
  loginWithPasskey: jest.fn().mockResolvedValue({
    accessToken: "tok",
    profile: { extras: {} },
  }),
  registerPasskey: jest.fn().mockResolvedValue({
    credential: {
      credentialID: "cred_1",
      nickname: null,
      transports: ["internal", "hybrid"],
      backupState: false,
      createdAt: 1_700_000_000,
      lastUsedAt: 1_700_000_000,
    },
    alreadyRegistered: true,
  }),
  listPasskeys: jest.fn().mockResolvedValue([]),
  renamePasskey: jest.fn().mockResolvedValue(undefined),
  deletePasskey: jest.fn().mockResolvedValue(undefined),
  resetDeviceKey: jest.fn().mockResolvedValue(undefined),
  migrate: jest.fn().mockResolvedValue({
    accessToken: "tok",
    profile: { extras: {} },
  }),
};

jest.mock("expo-modules-core", () => ({
  requireNativeModule: () => mockNative,
}));

import { PreludeAuthClient } from "../client";
import {
  CryptoFailureError,
  DisposedError,
  InvalidDeviceProofError,
} from "../types/errors";
import { RedactedString } from "../types/redactedString";

beforeEach(() => {
  Object.values(mockNative).forEach((fn) => fn.mockClear?.());
});

describe("PreludeAuthClient.dispose", () => {
  it("calls native dispose exactly once", async () => {
    const c = new PreludeAuthClient();
    await c.dispose();
    await c.dispose(); // idempotent
    expect(mockNative.dispose).toHaveBeenCalledTimes(1);
  });

  it("does not deadlock on its own internal `disposed` check", async () => {
    // Regression: an earlier scaffold flipped `disposed = true` and then
    // routed the native call through `invoke`, which would refuse it.
    const c = new PreludeAuthClient();
    await expect(c.dispose()).resolves.toBeUndefined();
  });

  it("rejects subsequent calls with DisposedError", async () => {
    const c = new PreludeAuthClient();
    await c.dispose();
    await expect(c.resendOTP()).rejects.toBeInstanceOf(DisposedError);
    expect(mockNative.resendOTP).not.toHaveBeenCalled();
  });
});

describe("PreludeAuthClient signals + step-up surface", () => {
  it("forwards `signalsKeyOverride` (trimmed) to the config", async () => {
    const c = new PreludeAuthClient({ signalsKeyOverride: "  sdk_test_xyz  " });
    await c.resendOTP();
    expect(mockNative.resendOTP).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ signalsKeyOverride: "sdk_test_xyz" }),
    );
  });

  it("collapses blank `signalsKeyOverride` into null", async () => {
    const c = new PreludeAuthClient({ signalsKeyOverride: "   " });
    await c.resendOTP();
    expect(mockNative.resendOTP).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ signalsKeyOverride: null }),
    );
  });

  it("requestStepUp accepts a string scope", async () => {
    const c = new PreludeAuthClient();
    await c.requestStepUp("prld:pwd:write");
    expect(mockNative.requestStepUp).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(Object),
      "prld:pwd:write",
      null,
    );
  });

  it("requestStepUp forwards metadata when given an options object", async () => {
    const c = new PreludeAuthClient();
    await c.requestStepUp({
      scope: "prld:pwd:write",
      metadata: { reason: "settings" },
    });
    expect(mockNative.requestStepUp).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(Object),
      "prld:pwd:write",
      { reason: "settings" },
    );
  });

  it("requestStepUp collapses empty metadata `{}` to null", async () => {
    const c = new PreludeAuthClient();
    await c.requestStepUp({ scope: "prld:pwd:write", metadata: {} });
    expect(mockNative.requestStepUp).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(Object),
      "prld:pwd:write",
      null,
    );
  });

  it("sendStepUpOTP only forwards the challengeID, not the bearer token", async () => {
    const c = new PreludeAuthClient();
    await c.sendStepUpOTP({
      status: "continue",
      challengeID: "c_42",
      currentStep: "verify_email",
      requestedScope: "prld:pwd:write",
    });
    expect(mockNative.sendStepUpOTP).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(Object),
      "c_42",
    );
  });

  it("getActiveStepUp returns null when nothing is in flight", async () => {
    const c = new PreludeAuthClient();
    expect(await c.getActiveStepUp()).toBeNull();
  });

  it("getActiveStepUp decodes a non-null cached challenge", async () => {
    mockNative.getActiveStepUp.mockResolvedValueOnce({
      status: "continue",
      challengeID: "c_active",
      currentStep: "verify_email",
      requestedScope: "prld:pwd:write",
    });
    const c = new PreludeAuthClient();
    expect(await c.getActiveStepUp()).toEqual({
      status: "continue",
      challengeID: "c_active",
      currentStep: "verify_email",
      requestedScope: "prld:pwd:write",
    });
  });

  it("submitStepUpOTP returns null when the native call signals completion", async () => {
    const c = new PreludeAuthClient();
    const result = await c.submitStepUpOTP(
      {
        status: "continue",
        challengeID: "c_1",
        currentStep: "verify_email",
        requestedScope: "prld:pwd:write",
      },
      "123456",
    );
    expect(result).toBeNull();
    // Only `challengeID` + the code cross — the bearer token stays
    // in the native cache.
    expect(mockNative.submitStepUpOTP).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(Object),
      "c_1",
      "123456",
    );
  });

  it("submitStepUpOTP decodes the next challenge for multi-step flows", async () => {
    mockNative.submitStepUpOTP.mockResolvedValueOnce({
      status: "continue",
      challengeID: "c_2",
      currentStep: "verify_sms",
      requestedScope: "prld:pwd:write",
    });
    const c = new PreludeAuthClient();
    const next = await c.submitStepUpOTP(
      {
        status: "continue",
        challengeID: "c_1",
        currentStep: "verify_email",
        requestedScope: "prld:pwd:write",
      },
      "123456",
    );
    expect(next).toEqual({
      status: "continue",
      challengeID: "c_2",
      currentStep: "verify_sms",
      requestedScope: "prld:pwd:write",
    });
  });
});

describe("PreludeAuthClient.submitStepUpOTP cache state machine", () => {
  // The bearer challenge token never crosses the bridge — only the
  // public `challengeID` does. These tests assert the JS side
  // correctly threads the *next* challenge's id into a follow-up
  // call, so the native step-up cache is keyed correctly across
  // multi-step transitions.
  const initial = {
    status: "continue" as const,
    challengeID: "c_initial",
    currentStep: "verify_email",
    requestedScope: "prld:pwd:write",
  };

  it("threads next.challengeID into the follow-up submit", async () => {
    const next = {
      status: "continue" as const,
      challengeID: "c_next",
      currentStep: "verify_sms",
      requestedScope: "prld:pwd:write",
    };
    mockNative.submitStepUpOTP.mockResolvedValueOnce(next);
    mockNative.submitStepUpOTP.mockResolvedValueOnce(null);

    const c = new PreludeAuthClient();
    const step1 = await c.submitStepUpOTP(initial, "111111");
    expect(step1).not.toBeNull();
    await c.submitStepUpOTP(step1!, "222222");

    // Second native call must use the *new* challengeID, not the
    // initial one — otherwise the native cache lookup misses and the
    // user sees `InvalidChallengeTokenError` mid-flow.
    expect(mockNative.submitStepUpOTP).toHaveBeenLastCalledWith(
      expect.any(String),
      expect.any(Object),
      "c_next",
      "222222",
    );
  });

  it("returns the blocked challenge to JS but the JS side still surfaces it", async () => {
    // Terminal verdict — the SDK contract documents this as a
    // render-only state. The JS layer must hand it back unchanged so
    // consumers can `instanceof`-check the status without losing
    // metadata. The native side won't accept a follow-up submit
    // (cached challenge has been evicted), but the JS side doesn't
    // pre-empt the call — the typed error from the bridge does.
    const blocked = {
      status: "block" as const,
      challengeID: "",
      currentStep: null,
      requestedScope: "prld:pwd:write",
    };
    mockNative.submitStepUpOTP.mockResolvedValueOnce(blocked);
    const c = new PreludeAuthClient();
    const result = await c.submitStepUpOTP(initial, "111111");
    expect(result).toEqual(blocked);
  });

  it("preserves the original challenge handle on InvalidOTPCode so a retry can use it", async () => {
    // Mirrors the native state machine: a wrong code keeps the
    // challenge cached up to the server's bucket limit. Verify the
    // JS side can issue a retry against the same `challenge` object.
    mockNative.submitStepUpOTP.mockRejectedValueOnce({
      code: "invalid_otp_code",
      message: "wrong",
    });
    mockNative.submitStepUpOTP.mockResolvedValueOnce(null);

    const c = new PreludeAuthClient();
    await expect(c.submitStepUpOTP(initial, "000000")).rejects.toMatchObject({
      code: "invalid_otp_code",
    });
    await c.submitStepUpOTP(initial, "111111");

    // Both calls hit the native side with the *original* challengeID;
    // the JS side never silently rewrites it.
    expect(mockNative.submitStepUpOTP).toHaveBeenNthCalledWith(
      1, expect.any(String), expect.any(Object), "c_initial", "000000",
    );
    expect(mockNative.submitStepUpOTP).toHaveBeenNthCalledWith(
      2, expect.any(String), expect.any(Object), "c_initial", "111111",
    );
  });
});

describe("PreludeAuthClient.resetDeviceKey", () => {
  it("calls the native reset with the handle and config", async () => {
    const c = new PreludeAuthClient();
    await expect(c.resetDeviceKey()).resolves.toBeUndefined();
    expect(mockNative.resetDeviceKey).toHaveBeenCalledTimes(1);
    expect(mockNative.resetDeviceKey).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(Object),
    );
  });

  it("decodes a native key store failure into CryptoFailureError", async () => {
    mockNative.resetDeviceKey.mockRejectedValueOnce({
      code: "crypto_failure",
      message: "keystore",
    });
    const c = new PreludeAuthClient();
    await expect(c.resetDeviceKey()).rejects.toBeInstanceOf(CryptoFailureError);
  });

  it("rejects with DisposedError after dispose", async () => {
    const c = new PreludeAuthClient();
    await c.dispose();
    await expect(c.resetDeviceKey()).rejects.toBeInstanceOf(DisposedError);
    expect(mockNative.resetDeviceKey).not.toHaveBeenCalled();
  });
});

describe("PreludeAuthClient step-up with a stale device key", () => {
  it("rejects submitStepUpOTP with InvalidDeviceProofError", async () => {
    mockNative.submitStepUpOTP.mockRejectedValueOnce({
      code: "invalid_device_proof",
      message: "The device proof is invalid.",
    });
    const c = new PreludeAuthClient();
    const challenge = await c.requestStepUp("prld:pwd:write");
    await expect(c.submitStepUpOTP(challenge, "123456")).rejects.toBeInstanceOf(
      InvalidDeviceProofError,
    );
  });
});

describe("PreludeAuthClient.migrate", () => {
  it("forwards the unwrapped token and returns a user", async () => {
    const c = new PreludeAuthClient();
    const user = await c.migrate({ token: new RedactedString("legacy_xyz") });
    expect(mockNative.migrate).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(Object),
      { token: "legacy_xyz" },
    );
    expect(user.accessToken).toBe("tok");
  });
});

describe("PreludeAuthClient passkey surface", () => {
  const challenge = {
    status: "continue" as const,
    challengeID: "c_pk",
    currentStep: "verify_passkey",
    requestedScope: "prld:passkey:write",
  };

  it("loginWithPasskey defaults autofill to false", async () => {
    const c = new PreludeAuthClient();
    const user = await c.loginWithPasskey();
    expect(user.accessToken).toBe("tok");
    expect(mockNative.loginWithPasskey).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(Object),
      { autofill: false },
    );
  });

  it("registerPasskey nulls absent optionals and decodes unix-second timestamps", async () => {
    const c = new PreludeAuthClient();
    const result = await c.registerPasskey({ username: "a@b.co" });
    expect(mockNative.registerPasskey).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(Object),
      { username: "a@b.co", displayName: null, nickname: null },
    );
    expect(result.alreadyRegistered).toBe(true);
    expect(result.credential.credentialID).toBe("cred_1");
    expect(result.credential.nickname).toBeNull();
    expect(result.credential.transports).toEqual(["internal", "hybrid"]);
    expect(result.credential.createdAt.getTime()).toBe(1_700_000_000_000);
  });

  it("listPasskeys decodes each credential", async () => {
    mockNative.listPasskeys.mockResolvedValueOnce([
      {
        credentialID: "cred_2",
        nickname: "Pixel",
        transports: [],
        backupState: true,
        createdAt: 1,
        lastUsedAt: 2,
      },
    ]);
    const c = new PreludeAuthClient();
    const [cred] = await c.listPasskeys();
    expect(cred.nickname).toBe("Pixel");
    expect(cred.lastUsedAt.getTime()).toBe(2000);
  });

  it("renamePasskey / deletePasskey forward the credential id", async () => {
    const c = new PreludeAuthClient();
    await c.renamePasskey("cred_1", "Work");
    await c.deletePasskey("cred_1");
    expect(mockNative.renamePasskey).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(Object),
      "cred_1",
      "Work",
    );
    expect(mockNative.deletePasskey).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(Object),
      "cred_1",
    );
  });

  it("continueStepUpWithPasskey only forwards the challengeID and decodes the next step", async () => {
    const c = new PreludeAuthClient();
    expect(await c.continueStepUpWithPasskey(challenge)).toBeNull();
    expect(mockNative.continueStepUpWithPasskey).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(Object),
      "c_pk",
    );

    mockNative.continueStepUpWithPasskey.mockResolvedValueOnce({
      ...challenge,
      challengeID: "c_next",
      currentStep: "verify_email",
    });
    const next = await c.continueStepUpWithPasskey(challenge);
    expect(next?.challengeID).toBe("c_next");
  });

  it("passkey methods reject after dispose", async () => {
    const c = new PreludeAuthClient();
    await c.dispose();
    await expect(c.loginWithPasskey()).rejects.toBeInstanceOf(DisposedError);
    expect(mockNative.loginWithPasskey).not.toHaveBeenCalled();
  });
});
