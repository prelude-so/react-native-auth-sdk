// PreludeReactNativeAuthSdkModule
//
// iOS Expo module for the React Native Auth SDK. Bridges the
// JS `PreludeAuthClient` API onto the native `PreludeAuth`
// `PreludeAuthClient` value type.
//
// Wiring layer only — the registry, codecs, decoders, and method
// bodies live in `AuthBridge*.swift`. Each `AsyncFunction`
// resolves the bridge instance and delegates, and `wrap` funnels
// every throw through `mapBridgeError` so JS sees a typed error
// matching the `fromNativeError` registry on the JS side.

import ExpoModulesCore

public class PreludeReactNativeAuthSdkModule: Module {
    private let bridge = AuthBridge.shared

    public func definition() -> ModuleDefinition {
        Name("PreludeReactNativeAuthSdk")

        Events("onIdleLockChange")

        OnCreate {
            self.bridge.onIdleLockChange = { [weak self] handle, state in
                var body = state
                body["handle"] = handle
                self?.sendEvent("onIdleLockChange", body)
            }
        }

        AsyncFunction("dispose") { (handle: String) in
            // Funnel through `wrap` for parity with every other
            // method, even though the current bridge path is
            // non-throwing — keeps the surface uniform if dispose
            // ever grows network or keystore work.
            try await self.wrap { self.bridge.dispose(handle: handle) }
        }

        // OTP -------------------------------------------------------
        AsyncFunction("startOTPLogin") { (h: String, c: [String: Any], o: [String: Any]) in
            try await self.wrap { try await self.bridge.startOTPLogin(handle: h, configRaw: c, options: o) }
        }
        AsyncFunction("resendOTP") { (h: String, c: [String: Any]) in
            try await self.wrap { try await self.bridge.resendOTP(handle: h, configRaw: c) }
        }
        AsyncFunction("checkOTP") { (h: String, c: [String: Any], code: String) -> [String: Any] in
            try await self.wrap { try await self.bridge.checkOTP(handle: h, configRaw: c, code: code) }
        }

        // Password --------------------------------------------------
        AsyncFunction("loginWithPassword") { (h: String, c: [String: Any], o: [String: Any]) -> [String: Any] in
            try await self.wrap { try await self.bridge.loginWithPassword(handle: h, configRaw: c, options: o) }
        }
        AsyncFunction("passwordCompliancy") { (h: String, c: [String: Any]) -> [String: Any] in
            try await self.wrap { try await self.bridge.passwordCompliancy(handle: h, configRaw: c) }
        }
        AsyncFunction("changePassword") { (h: String, c: [String: Any], pwd: String) in
            try await self.wrap { try await self.bridge.changePassword(handle: h, configRaw: c, newPassword: pwd) }
        }
        AsyncFunction("canChangePassword") { (h: String, c: [String: Any]) -> Bool in
            try await self.wrap { try await self.bridge.canChangePassword(handle: h, configRaw: c) }
        }

        // Migration -------------------------------------------------
        AsyncFunction("migrate") { (h: String, c: [String: Any], o: [String: Any]) -> [String: Any] in
            try await self.wrap { try await self.bridge.migrate(handle: h, configRaw: c, options: o) }
        }

        // Social / OAuth login --------------------------------------
        AsyncFunction("loginWithOAuth") { (h: String, c: [String: Any], o: [String: Any]) -> [String: Any] in
            try await self.wrap { try await self.bridge.loginWithOAuth(handle: h, configRaw: c, options: o) }
        }
        AsyncFunction("initiateOAuthLogin") { (h: String, c: [String: Any], o: [String: Any]) -> String in
            try await self.wrap { try await self.bridge.initiateOAuthLogin(handle: h, configRaw: c, options: o) }
        }
        AsyncFunction("finalizeOAuthLogin") { (h: String, c: [String: Any], token: String) -> [String: Any] in
            try await self.wrap { try await self.bridge.finalizeOAuthLogin(handle: h, configRaw: c, challengeToken: token) }
        }
        AsyncFunction("checkOAuthEmailOTP") { (h: String, c: [String: Any], id: String, code: String) -> [String: Any] in
            try await self.wrap { try await self.bridge.checkOAuthEmailOTP(handle: h, configRaw: c, challengeID: id, code: code) }
        }

        // Refresh / logout / invalidate -----------------------------
        AsyncFunction("refresh") { (h: String, c: [String: Any]) -> [String: Any] in
            try await self.wrap { try await self.bridge.refresh(handle: h, configRaw: c) }
        }
        AsyncFunction("logout") { (h: String, c: [String: Any]) in
            try await self.wrap { try await self.bridge.logout(handle: h, configRaw: c) }
        }
        AsyncFunction("invalidateSession") { (h: String, c: [String: Any]) in
            try await self.wrap { try await self.bridge.invalidateSession(handle: h, configRaw: c) }
        }

        // Device key ------------------------------------------------
        AsyncFunction("resetDeviceKey") { (h: String, c: [String: Any]) in
            try await self.wrap { try await self.bridge.resetDeviceKey(handle: h, configRaw: c) }
        }

        // Manage sessions -------------------------------------------
        AsyncFunction("listSessions") { (h: String, c: [String: Any], o: [String: Any]) -> [String: Any] in
            try await self.wrap { try await self.bridge.listSessions(handle: h, configRaw: c, options: o) }
        }
        AsyncFunction("revokeSessions") { (h: String, c: [String: Any], t: [String: Any]) in
            try await self.wrap { try await self.bridge.revokeSessions(handle: h, configRaw: c, target: t) }
        }

        // Idle lock -------------------------------------------------
        // Every call resolves with the lock state it left behind.
        AsyncFunction("idleLockStart") { (h: String, c: [String: Any], o: [String: Any]) -> [String: Any] in
            try await self.wrap { try await self.bridge.idleLockStart(handle: h, configRaw: c, options: o) }
        }
        AsyncFunction("idleLockStop") { (h: String) in
            try await self.wrap { self.bridge.idleLockStop(handle: h) }
        }
        AsyncFunction("idleLockState") { (h: String) -> [String: Any] in
            try await self.wrap { try await self.bridge.idleLockState(handle: h) }
        }
        AsyncFunction("idleLockSetPasscode") { (h: String, passcode: String) -> [String: Any] in
            try await self.wrap { try await self.bridge.idleLockSetPasscode(handle: h, passcode: passcode) }
        }
        AsyncFunction("idleLockEnableBiometrics") { (h: String) -> [String: Any] in
            try await self.wrap { try await self.bridge.idleLockEnableBiometrics(handle: h) }
        }
        AsyncFunction("idleLockDisableBiometrics") { (h: String) -> [String: Any] in
            try await self.wrap { try await self.bridge.idleLockDisableBiometrics(handle: h) }
        }
        AsyncFunction("idleLockDisable") { (h: String) -> [String: Any] in
            try await self.wrap { try await self.bridge.idleLockDisable(handle: h) }
        }
        AsyncFunction("idleLockLock") { (h: String) -> [String: Any] in
            try await self.wrap { try await self.bridge.idleLockLock(handle: h) }
        }
        AsyncFunction("idleLockUnlock") { (h: String, passcode: String) -> [String: Any] in
            try await self.wrap { try await self.bridge.idleLockUnlock(handle: h, passcode: passcode) }
        }
        AsyncFunction("idleLockUnlockWithBiometrics") { (h: String) -> [String: Any] in
            try await self.wrap { try await self.bridge.idleLockUnlockWithBiometrics(handle: h) }
        }
        AsyncFunction("idleLockClear") { (h: String) -> [String: Any] in
            try await self.wrap { try await self.bridge.idleLockClear(handle: h) }
        }

        // Step-up ---------------------------------------------------
        // `metadata` arrives as `Any` so a JS `null` → NSNull is
        // accepted alongside an object-shaped payload; the bridge
        // decodes both into the same `[String: String]?`.
        AsyncFunction("requestStepUp") { (h: String, c: [String: Any], scope: String, metadata: [String: Any]?) -> [String: Any] in
            try await self.wrap {
                try await self.bridge.requestStepUp(
                    handle: h, configRaw: c, scope: scope, metadataRaw: metadata
                )
            }
        }
        AsyncFunction("sendStepUpOTP") { (h: String, c: [String: Any], id: String) in
            try await self.wrap { try await self.bridge.sendStepUpOTP(handle: h, configRaw: c, challengeID: id) }
        }
        AsyncFunction("submitStepUpOTP") { (h: String, c: [String: Any], id: String, code: String) -> [String: Any]? in
            try await self.wrap { try await self.bridge.submitStepUpOTP(handle: h, configRaw: c, challengeID: id, code: code) }
        }
        AsyncFunction("continueStepUpWithPasskey") { (h: String, c: [String: Any], id: String) -> [String: Any]? in
            try await self.wrap { try await self.bridge.continueStepUpWithPasskey(handle: h, configRaw: c, challengeID: id) }
        }
        AsyncFunction("getActiveStepUp") { (h: String, c: [String: Any]) -> [String: Any]? in
            try await self.wrap { try await self.bridge.getActiveStepUp(handle: h, configRaw: c) }
        }

        // Passkey ---------------------------------------------------
        AsyncFunction("loginWithPasskey") { (h: String, c: [String: Any], o: [String: Any]) -> [String: Any] in
            try await self.wrap { try await self.bridge.loginWithPasskey(handle: h, configRaw: c, options: o) }
        }
        AsyncFunction("registerPasskey") { (h: String, c: [String: Any], o: [String: Any]) -> [String: Any] in
            try await self.wrap { try await self.bridge.registerPasskey(handle: h, configRaw: c, options: o) }
        }
        AsyncFunction("listPasskeys") { (h: String, c: [String: Any]) -> [[String: Any]] in
            try await self.wrap { try await self.bridge.listPasskeys(handle: h, configRaw: c) }
        }
        AsyncFunction("renamePasskey") { (h: String, c: [String: Any], id: String, nickname: String) in
            try await self.wrap { try await self.bridge.renamePasskey(handle: h, configRaw: c, credentialID: id, nickname: nickname) }
        }
        AsyncFunction("deletePasskey") { (h: String, c: [String: Any], id: String) in
            try await self.wrap { try await self.bridge.deletePasskey(handle: h, configRaw: c, credentialID: id) }
        }

        // Cached readers --------------------------------------------
        AsyncFunction("getProfile") { (h: String, c: [String: Any]) -> [String: Any]? in
            try await self.wrap { try await self.bridge.getProfile(handle: h, configRaw: c) }
        }
        AsyncFunction("getSessionID") { (h: String, c: [String: Any]) -> String? in
            try await self.wrap { try await self.bridge.getSessionID(handle: h, configRaw: c) }
        }
        AsyncFunction("getAccessToken") { (h: String, c: [String: Any]) -> String? in
            try await self.wrap { try await self.bridge.getAccessToken(handle: h, configRaw: c) }
        }
        AsyncFunction("getAccessTokenExpiresAt") { (h: String, c: [String: Any]) -> Int? in
            try await self.wrap { try await self.bridge.getAccessTokenExpiresAt(handle: h, configRaw: c) }
        }

        OnDestroy {
            // Engine teardown: drop everything so the next load
            // doesn't observe a stale challenge cache or leaked
            // native client.
            self.bridge.onIdleLockChange = nil
            self.bridge.clearAll()
        }
    }

    /// Single error-translation hop so every method gets a JS
    /// `code` that matches the `fromNativeError` registry — keeps
    /// `definition()` flat. Cooperative cancellation propagates
    /// as-is so Expo's task-cancellation machinery isn't fed a
    /// typed `generic` error.
    private func wrap<T>(_ body: () async throws -> T) async throws -> T {
        do {
            return try await body()
        } catch let cancel as CancellationError {
            throw cancel
        } catch {
            throw mapBridgeError(error)
        }
    }
}
