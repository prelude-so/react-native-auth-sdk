// PreludeReactNativeAuthSdkModule
//
// Android Expo module for the React Native Auth SDK. Bridges the
// JS `PreludeAuthClient` API onto `so.prelude.android:auth-sdk`'s
// `PreludeAuthClient` class.
//
// One JS instance maps to one native client, looked up by the
// per-instance `handle` string the JS side stamps at construction.
// Native clients are created lazily on first use and reused for the
// lifetime of the handle so DPoP keys, refresh tokens, and the
// access-token cache stay stable across calls.
//
// In-flight step-up challenges are cached natively, keyed by
// (handle, challengeID), so the wire form sent across the bridge can
// omit the bearer challenge token.

package so.prelude.reactnative.auth.sdk

import android.app.Activity
import android.content.Context
import androidx.fragment.app.FragmentActivity
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import so.prelude.android.auth.FinalizeOAuthLoginResult
import so.prelude.android.auth.PreludeAuthClient
import so.prelude.android.auth.PreludeAuthError
import so.prelude.android.auth.PreludeStepUpChallenge
import so.prelude.android.auth.PreludeStepUpStatus
import so.prelude.android.auth.RedactedString
import so.prelude.android.auth.changePassword
import so.prelude.android.auth.canChangePassword
import so.prelude.android.auth.checkOAuthEmailOTP
import so.prelude.android.auth.checkOTP
import so.prelude.android.auth.continueStepUpWithPasskey
import so.prelude.android.auth.deletePasskey
import so.prelude.android.auth.finalizeOAuthLogin
import so.prelude.android.auth.initiateOAuthLogin
import so.prelude.android.auth.getPasswordCompliancy
import so.prelude.android.auth.listPasskeys
import so.prelude.android.auth.listSessions
import so.prelude.android.auth.loginWithPasskey
import so.prelude.android.auth.loginWithPassword
import so.prelude.android.auth.migrate
import so.prelude.android.auth.logout
import so.prelude.android.auth.registerPasskey
import so.prelude.android.auth.renamePasskey
import so.prelude.android.auth.requestStepUp
import so.prelude.android.auth.resendOTP
import so.prelude.android.auth.resetDeviceKey
import so.prelude.android.auth.revokeSessions
import so.prelude.android.auth.sendStepUpOTP
import so.prelude.android.auth.startOTPLogin
import so.prelude.android.auth.social.loginWithOAuth
import so.prelude.android.auth.submitStepUpOTP

class PreludeReactNativeAuthSdkModule : Module() {
    private val clientRegistry =
        ClientRegistry { handle, state ->
            sendEvent("onIdleLockChange", state + ("handle" to handle))
        }
    private val idleLocks
        get() = clientRegistry.idleLocks

    override fun definition() =
        ModuleDefinition {
            Name("PreludeReactNativeAuthSdk")

            Events("onIdleLockChange")

            // Drop the native client and step-up cache for this handle
            // when the JS instance is disposed. Synchronous: nothing
            // here touches the network or the keystore.
            AsyncFunction("dispose") { handle: String ->
                clientRegistry.dispose(handle)
            }

            // OTP ---------------------------------------------------
            AsyncFunction("startOTPLogin") Coroutine {
                handle: String, config: Map<String, Any?>, options: Map<String, Any?> ->
                withClient(handle, config) {
                    it.startOTPLogin(decodeStartOTPLoginOptions(options))
                }
            }
            AsyncFunction("resendOTP") Coroutine { handle: String, config: Map<String, Any?> ->
                withClient(handle, config) { it.resendOTP() }
            }
            AsyncFunction("checkOTP") Coroutine {
                handle: String, config: Map<String, Any?>, code: String ->
                withClient(handle, config) { Codec.encodeUser(it.checkOTP(code)) }
            }

            // Password ----------------------------------------------
            AsyncFunction("loginWithPassword") Coroutine {
                handle: String, config: Map<String, Any?>, options: Map<String, Any?> ->
                withClient(handle, config) {
                    Codec.encodeUser(it.loginWithPassword(decodeLoginWithPasswordOptions(options)))
                }
            }
            // `validatePassword` is intentionally absent — JS classifies
            // locally against the cached compliancy.
            AsyncFunction("passwordCompliancy") Coroutine {
                handle: String, config: Map<String, Any?> ->
                withClient(handle, config) {
                    Codec.encodeCompliancy(it.getPasswordCompliancy())
                }
            }
            AsyncFunction("changePassword") Coroutine {
                handle: String, config: Map<String, Any?>, newPassword: String ->
                withClient(handle, config) { it.changePassword(RedactedString(newPassword)) }
            }
            AsyncFunction("canChangePassword") Coroutine {
                handle: String, config: Map<String, Any?> ->
                withClient(handle, config) { it.canChangePassword() }
            }

            // Migration ---------------------------------------------
            AsyncFunction("migrate") Coroutine {
                handle: String, config: Map<String, Any?>, options: Map<String, Any?> ->
                withClient(handle, config) {
                    Codec.encodeUser(it.migrate(decodeMigrateOptions(options)))
                }
            }

            // Social / OAuth login ----------------------------------
            // `loginWithOAuth` opens a Custom Tab, so it needs an
            // Android context; the others are pure network calls.
            AsyncFunction("loginWithOAuth") Coroutine {
                handle: String, config: Map<String, Any?>, options: Map<String, Any?> ->
                val context = appContext.reactContext
                    ?: throw CodedException("generic", "module detached", null)
                withClient(handle, config) {
                    encodeOAuthResult(
                        handle,
                        it.loginWithOAuth(context, decodeOAuthLoginOptions(options)),
                    )
                }
            }
            AsyncFunction("initiateOAuthLogin") Coroutine {
                handle: String, config: Map<String, Any?>, options: Map<String, Any?> ->
                withClient(handle, config) {
                    val context = it.initiateOAuthLogin(decodeInitiateOAuthLoginOptions(options))
                    clientRegistry.cacheOAuthContext(handle, context)
                    context.authorizationUrl.toString()
                }
            }
            AsyncFunction("finalizeOAuthLogin") Coroutine {
                handle: String, config: Map<String, Any?>, challengeToken: String ->
                withClient(handle, config) {
                    val context = clientRegistry.lookupOAuthContext(handle)
                    val result = it.finalizeOAuthLogin(context, challengeToken)
                    clientRegistry.evictOAuthContext(handle)
                    encodeOAuthResult(handle, result)
                }
            }
            AsyncFunction("checkOAuthEmailOTP") Coroutine {
                handle: String, config: Map<String, Any?>, id: String, code: String ->
                withClient(handle, config) { client ->
                    handleCheckOAuthEmailOTP(handle, client, id, code)
                }
            }

            // Idle lock ---------------------------------------------
            // Every call resolves with the lock state it left behind.
            AsyncFunction("idleLockStart") Coroutine {
                handle: String, config: Map<String, Any?>, options: Map<String, Any?> ->
                withClient(handle, config) { idleLocks.start(handle, it, options) }
            }
            AsyncFunction("idleLockStop") { handle: String ->
                idleLocks.stop(handle)
            }
            AsyncFunction("idleLockState") Coroutine { handle: String ->
                withLock(handle) { it.snapshot() }
            }
            AsyncFunction("idleLockSetPasscode") Coroutine { handle: String, passcode: String ->
                withLock(handle) { it.lock.setPasscode(passcode) }
            }
            AsyncFunction("idleLockEnableBiometrics") Coroutine { handle: String ->
                withLock(handle) { it.lock.enableBiometrics() }
            }
            AsyncFunction("idleLockDisableBiometrics") Coroutine { handle: String ->
                withLock(handle) { it.lock.disableBiometrics() }
            }
            AsyncFunction("idleLockDisable") Coroutine { handle: String ->
                withLock(handle) { it.lock.disable() }
            }
            AsyncFunction("idleLockLock") Coroutine { handle: String ->
                withLock(handle) { it.lock.lock() }
            }
            AsyncFunction("idleLockUnlock") Coroutine { handle: String, passcode: String ->
                withLock(handle) { it.lock.unlock(passcode) }
            }
            // BiometricPrompt needs the hosting Activity; Expo's is a
            // FragmentActivity. Resolved inside `withLock` so a missing
            // one reaches JS as a typed error.
            AsyncFunction("idleLockUnlockWithBiometrics") Coroutine { handle: String ->
                withLock(handle) {
                    val activity =
                        requireActivity("unlockWithBiometrics") as? FragmentActivity
                            ?: throw PreludeAuthError.LockUnavailable("Biometrics need a FragmentActivity host")
                    it.lock.unlockWithBiometrics(activity)
                }
            }
            AsyncFunction("idleLockClear") Coroutine { handle: String ->
                withLock(handle) { it.lock.clear() }
            }

            // Refresh / logout / invalidate -------------------------
            AsyncFunction("refresh") Coroutine { handle: String, config: Map<String, Any?> ->
                withClient(handle, config) { Codec.encodeUser(it.refresh()) }
            }
            AsyncFunction("logout") Coroutine { handle: String, config: Map<String, Any?> ->
                withClient(handle, config) { it.logout() }
            }
            // Marks the cached access token stale without removing it.
            // No network call; the refresh token is untouched.
            AsyncFunction("invalidateSession") Coroutine {
                handle: String, config: Map<String, Any?> ->
                withClient(handle, config) { it.invalidateCache() }
            }

            // Device key --------------------------------------------
            AsyncFunction("resetDeviceKey") Coroutine { handle: String, config: Map<String, Any?> ->
                withClient(handle, config) { it.resetDeviceKey() }
            }

            // Manage sessions ---------------------------------------
            AsyncFunction("listSessions") Coroutine {
                handle: String, config: Map<String, Any?>, options: Map<String, Any?> ->
                withClient(handle, config) {
                    Codec.encodeListSessions(it.listSessions(decodeListSessionsOptions(options)))
                }
            }
            AsyncFunction("revokeSessions") Coroutine {
                handle: String, config: Map<String, Any?>, target: Map<String, Any?> ->
                withClient(handle, config) { it.revokeSessions(decodeRevokeTarget(target)) }
            }

            // Step-up -----------------------------------------------
            // `metadata` is `Any?` so a JS `null` survives the bridge
            // alongside an object-shaped payload. The decoder treats
            // both as "no metadata".
            AsyncFunction("requestStepUp") Coroutine {
                handle: String, config: Map<String, Any?>, scope: String, metadata: Any? ->
                withClient(handle, config) {
                    val challenge = it.requestStepUp(scope, decodeMetadata(metadata))
                    clientRegistry.cacheChallenge(handle, challenge)
                    Codec.encodeChallenge(challenge)
                }
            }
            AsyncFunction("sendStepUpOTP") Coroutine {
                handle: String, config: Map<String, Any?>, id: String ->
                withClient(handle, config) {
                    val challenge = clientRegistry.lookupChallenge(handle, id)
                    it.sendStepUpOTP(challenge)
                }
            }
            AsyncFunction("submitStepUpOTP") Coroutine {
                handle: String, config: Map<String, Any?>, id: String, code: String ->
                withClient(handle, config) { client ->
                    handleSubmitStepUpOTP(handle, client, id, code)
                }
            }
            AsyncFunction("continueStepUpWithPasskey") Coroutine {
                handle: String, config: Map<String, Any?>, id: String ->
                withClient(handle, config) { client ->
                    handleContinueStepUpWithPasskey(handle, client, id)
                }
            }
            AsyncFunction("getActiveStepUp") Coroutine {
                handle: String, config: Map<String, Any?> ->
                withClient(handle, config) { client ->
                    client.activeStepUp?.let {
                        // Mirror into the per-handle cache so a follow-up
                        // `submitStepUpOTP` resolves the bearer challenge
                        // token without the caller threading the handle
                        // through their own state.
                        clientRegistry.cacheChallenge(handle, it)
                        Codec.encodeChallenge(it)
                    }
                }
            }

            // Passkey -----------------------------------------------
            // Ceremonies present a system sheet, so they need the
            // hosting Activity rather than the application context.
            // Login options carry nothing for this platform: the
            // Credential Manager sheet is the only presentation mode.
            AsyncFunction("loginWithPasskey") Coroutine {
                handle: String, config: Map<String, Any?>, options: Map<String, Any?> ->
                withClient(handle, config) {
                    Codec.encodeUser(it.loginWithPasskey(requireActivity("loginWithPasskey")))
                }
            }
            AsyncFunction("registerPasskey") Coroutine {
                handle: String, config: Map<String, Any?>, options: Map<String, Any?> ->
                withClient(handle, config) {
                    Codec.encodeRegistration(
                        it.registerPasskey(
                            requireActivity("registerPasskey"),
                            decodeRegisterPasskeyOptions(options),
                        ),
                    )
                }
            }
            AsyncFunction("listPasskeys") Coroutine {
                handle: String, config: Map<String, Any?> ->
                withClient(handle, config) { client ->
                    client.listPasskeys().map { Codec.encodeCredential(it) }
                }
            }
            AsyncFunction("renamePasskey") Coroutine {
                handle: String, config: Map<String, Any?>, id: String, nickname: String ->
                withClient(handle, config) { it.renamePasskey(id, nickname) }
            }
            AsyncFunction("deletePasskey") Coroutine {
                handle: String, config: Map<String, Any?>, id: String ->
                withClient(handle, config) { it.deletePasskey(id) }
            }

            // Cached readers ----------------------------------------
            AsyncFunction("getProfile") Coroutine { handle: String, config: Map<String, Any?> ->
                withClient(handle, config) { client ->
                    client.getProfile()?.let { Codec.encodeProfile(it) }
                }
            }
            AsyncFunction("getSessionID") Coroutine { handle: String, config: Map<String, Any?> ->
                withClient(handle, config) { it.getSessionId() }
            }
            AsyncFunction("getAccessToken") Coroutine { handle: String, config: Map<String, Any?> ->
                withClient(handle, config) { it.getAccessToken() }
            }
            // Unix seconds, UTC. Already clock-skew-adjusted at storage
            // time so JS can compare against `Date.now() / 1000`.
            AsyncFunction("getAccessTokenExpiresAt") Coroutine {
                handle: String, config: Map<String, Any?> ->
                withClient(handle, config) { it.getAccessTokenExpiresAt()?.epochSecond }
            }

            OnDestroy {
                // Engine teardown: drop everything so the next load
                // doesn't observe a stale challenge cache.
                clientRegistry.clear()
            }
        }

    /**
     * Run [block] against the lock for [handle] and resolve with the
     * state it left behind, translating throws like [withClient].
     * Lock work hits the Keystore, so it runs on `Dispatchers.IO`;
     * the lock moves its own prompt to the main thread.
     */
    private suspend fun withLock(
        handle: String,
        block: suspend (IdleLockEntry) -> Any?,
    ): Map<String, Any?> = withContext(Dispatchers.IO) {
        try {
            val entry = idleLocks.get(handle)
            block(entry)
            entry.snapshot()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            throw mapError(e)
        }
    }

    /**
     * Resolve the native client for [handle] (constructing it on first
     * use), invoke [block], and translate any throw into a
     * [CodedException] whose code matches the JS-side switch.
     *
     * Resolution + dispatch run on `Dispatchers.IO` (not the modules
     * queue) because client construction hydrates SharedPreferences
     * and probes AndroidKeystore on first use; doing that on the
     * shared module queue would block other modules' async functions.
     */
    private suspend fun <R> withClient(
        handle: String,
        configRaw: Map<*, *>,
        block: suspend (PreludeAuthClient) -> R,
    ): R = withContext(Dispatchers.IO) {
        val context: Context = appContext.reactContext
            ?: throw CodedException("generic", "module detached", null)
        try {
            block(clientRegistry.resolveClient(context, handle, configRaw))
        } catch (e: CancellationException) {
            // Structured-concurrency cancellation must propagate as-is.
            throw e
        } catch (e: Throwable) {
            // Funnel everything through [mapError] so untyped throws
            // (e.g. an NPE from a misconfigured store) still surface
            // to JS with a stable `generic` code instead of leaking
            // an opaque Expo bridge exception.
            throw mapError(e)
        }
    }

    /**
     * The Activity currently hosting the React root. Read at call time
     * rather than at module init so a call that overlaps a
     * configuration change sees the live Activity, not a finished one.
     */
    private fun requireActivity(method: String): Activity {
        val activity = appContext.currentActivity
        if (activity == null || activity.isFinishing || activity.isDestroyed) {
            throw PreludeAuthError.InvalidConfiguration(
                "$method needs a foreground Activity; none is attached.",
            )
        }
        return activity
    }

    /**
     * Submit an OTP against an in-flight step-up challenge. A wrong
     * code keeps the challenge usable up to the server's bucket
     * limit; any other error kills it.
     */
    private suspend fun handleSubmitStepUpOTP(
        handle: String,
        client: PreludeAuthClient,
        challengeId: String,
        code: String,
    ): Map<String, Any?>? {
        val challenge = clientRegistry.lookupChallenge(handle, challengeId)
        return advanceStepUp(
            handle,
            challenge,
            keepsChallenge = { it is PreludeAuthError.InvalidOTPCode },
        ) { client.submitStepUpOTP(challenge, code) }
    }

    /**
     * Assert a passkey against an in-flight `verify_passkey` step.
     * Most passkey failures happen before any request is sent — a
     * dismissed sheet, no usable credential — and leave the challenge
     * good for a fallback step, so it is retired only when the error
     * says the token itself is gone.
     */
    private suspend fun handleContinueStepUpWithPasskey(
        handle: String,
        client: PreludeAuthClient,
        challengeId: String,
    ): Map<String, Any?>? {
        val activity = requireActivity("continueStepUpWithPasskey")
        val challenge = clientRegistry.lookupChallenge(handle, challengeId)
        return advanceStepUp(
            handle,
            challenge,
            keepsChallenge = {
                it !is PreludeAuthError.InvalidChallengeToken &&
                    it !is PreludeAuthError.ExpiredChallengeToken &&
                    it !is PreludeAuthError.TokenReused
            },
        ) { client.continueStepUpWithPasskey(activity, challenge) }
    }

    /**
     * Run one step-up [step] against [challenge] and reconcile the
     * cache with its outcome: swap in the returned challenge, or drop
     * the entry once the flow completes. On a typed failure
     * [keepsChallenge] decides whether the challenge survives for
     * another attempt; an untyped throw always evicts. Cooperative
     * cancellation is exempt so the next attempt can resume.
     */
    private suspend fun advanceStepUp(
        handle: String,
        challenge: PreludeStepUpChallenge,
        keepsChallenge: (PreludeAuthError) -> Boolean,
        step: suspend () -> PreludeStepUpChallenge?,
    ): Map<String, Any?>? {
        val next = try {
            step()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            if (e !is PreludeAuthError || !keepsChallenge(e)) {
                clientRegistry.evictChallenge(handle, challenge.challengeId)
            }
            throw e
        }
        return when {
            next == null -> {
                // Flow completed: post-completion refresh has already
                // minted the scoped access token.
                clientRegistry.evictChallenge(handle, challenge.challengeId)
                null
            }
            next.status == PreludeStepUpStatus.BLOCKED -> {
                // Terminal: a blocked challenge carries no token and
                // is unsubmittable, so don't cache it; just drop the
                // prior entry and surface the verdict to JS.
                clientRegistry.evictChallenge(handle, challenge.challengeId)
                Codec.encodeChallenge(next)
            }
            else -> {
                // Insert before evicting so a concurrent reader observing
                // under the new ID never sees an empty slot during a
                // multi-step transition.
                clientRegistry.cacheChallenge(handle, next)
                if (next.challengeId != challenge.challengeId) {
                    clientRegistry.evictChallenge(handle, challenge.challengeId)
                }
                Codec.encodeChallenge(next)
            }
        }
    }

    /**
     * Tagged wire encoding of an OAuth outcome. An `otp_required`
     * result stashes its challenge in the per-handle registry and
     * crosses only the opaque id, keeping the verification token off
     * the wire.
     */
    private fun encodeOAuthResult(
        handle: String,
        result: FinalizeOAuthLoginResult,
    ): Map<String, Any?> =
        when (result) {
            is FinalizeOAuthLoginResult.LoggedIn ->
                Codec.encodeOAuthLoggedIn(result.user)
            is FinalizeOAuthLoginResult.OtpRequired -> {
                val id = clientRegistry.cacheOAuthChallenge(handle, result.challenge)
                Codec.encodeOAuthOtpRequired(id, result.email)
            }
        }

    /**
     * Redeem the email OTP for an `otp_required` login, resolving the
     * cached challenge by id. Evicts on success and on any
     * non-retryable failure — a wrong code keeps the challenge usable
     * up to the server's bucket limit. Cooperative cancellation is
     * exempt so the next attempt can resume.
     */
    private suspend fun handleCheckOAuthEmailOTP(
        handle: String,
        client: PreludeAuthClient,
        challengeId: String,
        code: String,
    ): Map<String, Any?> {
        val challenge = clientRegistry.lookupOAuthChallenge(handle, challengeId)
        return try {
            val user = client.checkOAuthEmailOTP(code, resuming = challenge)
            clientRegistry.evictOAuthChallenge(handle, challengeId)
            Codec.encodeUser(user)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            if (e !is PreludeAuthError.InvalidOTPCode) {
                clientRegistry.evictOAuthChallenge(handle, challengeId)
            }
            throw e
        }
    }
}
