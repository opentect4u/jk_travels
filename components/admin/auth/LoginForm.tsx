"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent, type KeyboardEvent } from "react";
import { ArrowLeft, ArrowRight, CircleAlert, Eye, EyeOff, Info, Loader2, LockKeyhole, Smartphone } from "lucide-react";
import { authRoutes, loginReasonMessages } from "@/config/auth";
import { authKeys } from "@/lib/admin/auth";
import { AuthApiError, getCaptcha, getPublicKey, login, resetPublicKey, type CaptchaData } from "@/lib/auth/api";
import { encryptPayload, SecureContextError } from "@/lib/auth/crypto";
import { cn } from "@/lib/utils/cn";
import { AuthInput as Input } from "./AuthInput";
import { Captcha } from "./Captcha";

type Mode = "login" | "forgot";

/** Turn an API/network error into the sentence shown to the user. */
function describeError(err: unknown): string {
  if (err instanceof SecureContextError) return err.message;
  if (!(err instanceof AuthApiError)) return "Something went wrong. Please try again.";
  switch (err.code) {
    case "INVALID_CREDENTIALS": {
      const left = err.extra.attemptsRemaining;
      return typeof left === "number" && left <= 2
        ? `Invalid username or password. ${left} attempt${left === 1 ? "" : "s"} left before your account is locked.`
        : "Invalid username or password.";
    }
    case "PAYLOAD_EXPIRED":
      return "Your device's date and time look incorrect. Please correct them and try again.";
    case "DECRYPTION_FAILED":
      return "Secure connection expired. Please try again.";
    case "ALREADY_LOGGED_IN":
    case "ACCOUNT_LOCKED":
    case "CAPTCHA_INVALID":
    case "RATE_LIMITED":
    case "VALIDATION_ERROR":
      return err.message;
    default:
      return err.status >= 500 || err.status === 0 ? err.message : err.message || "Sign in failed.";
  }
}

export function LoginForm() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const reason = useSearchParams().get("reason");

  const [mode, setMode] = useState<Mode>("login");
  const [showPassword, setShowPassword] = useState(false);
  const [capsOn, setCapsOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);

  const [captcha, setCaptcha] = useState<CaptchaData | null>(null);
  const [captchaLoading, setCaptchaLoading] = useState(true);
  const [captchaError, setCaptchaError] = useState<string | null>(null);
  const [captchaAnswer, setCaptchaAnswer] = useState("");
  const [spin, setSpin] = useState(0);
  const [formKey, setFormKey] = useState(0); // bumping it remounts the inputs, clearing what was typed

  const loadCaptcha = useCallback(async () => {
    setCaptchaLoading(true);
    setCaptchaError(null);
    setCaptchaAnswer("");
    try {
      setCaptcha(await getCaptcha());
    } catch (err) {
      setCaptcha(null);
      setCaptchaError(describeError(err));
    } finally {
      setCaptchaLoading(false);
    }
  }, []);

  const refreshCaptcha = () => {
    setSpin((s) => s + 1);
    void loadCaptcha();
  };

  // First captcha on page load (state starts as "loading", so nothing is set until the request resolves).
  // Next keeps routes you have left mounted but hidden and runs this cleanup when that happens, then re-runs the
  // effect when you come back (e.g. after signing out). So the cleanup wipes the form - "Signing in...", the typed
  // password and the already-used captcha must not reappear - and the re-run fetches a fresh captcha.
  useEffect(() => {
    let cancelled = false;
    getCaptcha()
      .then((c) => !cancelled && setCaptcha(c))
      .catch((err) => !cancelled && setCaptchaError(describeError(err)))
      .finally(() => !cancelled && setCaptchaLoading(false));
    return () => {
      cancelled = true;
      setCaptcha(null);
      setCaptchaLoading(true);
      setCaptchaError(null);
      setCaptchaAnswer("");
      setBusy(false);
      setError(null);
      setShowPassword(false);
      setCapsOn(false);
      setMode("login");
      setFormKey((k) => k + 1);
    };
  }, []);

  // A new captcha shortly before the current one expires.
  useEffect(() => {
    if (!captcha) return;
    const timer = setTimeout(() => void loadCaptcha(), Math.max(captcha.expiresInSeconds - 10, 5) * 1000);
    return () => clearTimeout(timer);
  }, [captcha, loadCaptcha]);

  function fail(message: string, { newCaptcha = true } = {}) {
    setError(message);
    setShakeKey((k) => k + 1);
    setBusy(false);
    if (newCaptcha) void loadCaptcha(); // a captcha is single-use, so every attempt needs a fresh one
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const data = new FormData(e.currentTarget);
    const username = String(data.get("txt_user_name") ?? "").trim();
    const password = String(data.get("txt_log_password") ?? "");
    setError(null);

    if (!username || !password) return fail("Please enter your username and password.", { newCaptcha: false });
    if (!captcha) return fail("Captcha is not ready yet. Please wait or refresh it.", { newCaptcha: false });
    if (captchaAnswer.trim().length < 5) return fail("Please type the 5 characters shown in the captcha.", { newCaptcha: false });

    setBusy(true);
    try {
      const { publicKey } = await getPublicKey();
      // The payload is bound to this captcha id and timestamp, so a captured request cannot be replayed.
      const encryptedPassword = await encryptPayload(publicKey, { p: password, c: captcha.captchaId, t: Date.now() });
      const session = await login({ username, captchaId: captcha.captchaId, captchaAnswer: captchaAnswer.trim(), encryptedPassword });
      queryClient.setQueryData(authKeys.session, session);
      router.replace(session.scope ? authRoutes.home : authRoutes.selectScope); // stay in the "busy" state while the portal loads
    } catch (err) {
      if (err instanceof AuthApiError && (err.code === "DECRYPTION_FAILED" || err.code === "PAYLOAD_EXPIRED")) resetPublicKey();
      fail(describeError(err));
    }
  }

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => setCapsOn(e.getModifierState("CapsLock"));
  const reasonMessage = reason ? loginReasonMessages[reason] : null;

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5" key={`${mode}-${formKey}`}>
      {mode === "login" && reasonMessage && (
        <div role="status" className="auth-rise flex items-start gap-3 rounded-xl bg-amber-400/20 px-4 py-3 text-sm font-medium text-amber-50 ring-1 ring-amber-300/50">
          <Info className="mt-0.5 size-5 shrink-0" /> {reasonMessage}
        </div>
      )}

      {mode === "login" ? (
        <>
          <Input
            id="username"
            name="txt_user_name"
            label="Username"
            hint="Your registered mobile number"
            icon={<Smartphone className="size-5" />}
            type="text"
            inputMode="tel"
            autoComplete="username"
            placeholder="e.g. 9876543210"
            delay={0.05}
            autoFocus
          />
          <Input
            id="password"
            name="txt_log_password"
            label="Password"
            icon={<LockKeyhole className="size-5" />}
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            placeholder="Enter your password"
            delay={0.12}
            onKeyUp={onKey}
            onKeyDown={onKey}
            trailing={
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="grid size-9 place-items-center rounded-lg text-white/70 transition hover:bg-white/15 hover:text-white"
              >
                {showPassword ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
              </button>
            }
          />
          {capsOn && (
            <p className="auth-rise -mt-2 flex items-center gap-2 text-xs font-medium text-amber-300">
              <CircleAlert className="size-4" /> Caps Lock is on
            </p>
          )}
          <Captcha
            image={captcha?.image ?? null}
            loading={captchaLoading}
            error={captchaError}
            spin={spin}
            onRefresh={refreshCaptcha}
            value={captchaAnswer}
            onChange={setCaptchaAnswer}
            delay={0.18}
          />
          <div className="auth-rise flex justify-end" style={{ animationDelay: "0.24s" }}>
            <button
              type="button"
              onClick={() => { setMode("forgot"); setError(null); }}
              className="text-sm font-semibold text-white/90 transition hover:text-white hover:underline"
            >
              Forgot password?
            </button>
          </div>
        </>
      ) : (
        <div className="auth-rise space-y-4 text-white">
          <div className="grid size-12 place-items-center rounded-xl bg-white/15 ring-1 ring-white/25">
            <LockKeyhole className="size-6" />
          </div>
          <h2 className="text-lg font-bold">Reset your password</h2>
          <p className="text-sm text-white/80">
            Passwords are reset by your administrator. Contact them with your registered mobile number and they will set a new
            password for you. The same applies if your account has been locked after too many failed attempts.
          </p>
        </div>
      )}

      {error && mode === "login" && (
        <div key={shakeKey} role="alert" className="auth-shake flex items-start gap-3 rounded-xl bg-red-500/25 px-4 py-3 text-sm font-medium text-red-50 ring-1 ring-red-300/50">
          <CircleAlert className="mt-0.5 size-5 shrink-0" /> {error}
        </div>
      )}

      {mode === "login" ? (
        <button
          type="submit"
          disabled={busy}
          className={cn(
            "auth-rise group relative flex h-12 w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-white font-bold text-navy shadow-lg shadow-black/20 transition hover:bg-white/95 hover:shadow-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white active:scale-[0.99] disabled:cursor-wait disabled:opacity-80",
          )}
          style={{ animationDelay: "0.3s" }}
        >
          <span className="pointer-events-none absolute inset-0 -translate-x-full bg-linear-to-r from-transparent via-brand/20 to-transparent transition-transform duration-700 group-hover:translate-x-full" />
          {busy ? (
            <>
              <Loader2 className="auth-spin size-5" /> Signing in…
            </>
          ) : (
            <>
              Sign in <ArrowRight className="size-5 transition-transform group-hover:translate-x-1" />
            </>
          )}
        </button>
      ) : (
        <button
          type="button"
          onClick={() => { setMode("login"); setError(null); }}
          className="auth-rise flex items-center gap-2 text-sm font-semibold text-white/80 transition hover:text-white"
        >
          <ArrowLeft className="size-4" /> Back to sign in
        </button>
      )}
    </form>
  );
}
