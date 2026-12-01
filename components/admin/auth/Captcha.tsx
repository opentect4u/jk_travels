"use client";

import { RefreshCw, ShieldCheck } from "lucide-react";
import { AuthInput } from "./AuthInput";

interface CaptchaProps {
  /** SVG data-URI issued by the backend (null while loading / on error). */
  image: string | null;
  loading: boolean;
  error: string | null;
  spin: number;
  onRefresh: () => void;
  value: string;
  onChange: (value: string) => void;
  delay?: number;
}

/** Presentational captcha: the image comes from the backend and is single-use, so every refresh asks for a new one. */
export function Captcha({ image, loading, error, spin, onRefresh, value, onChange, delay = 0 }: CaptchaProps) {
  return (
    <div className="auth-rise" style={{ animationDelay: `${delay}s` }}>
      <div className="flex items-stretch gap-3">
        <div className="relative flex h-12 flex-1 items-center justify-center overflow-hidden rounded-xl border border-white/40 bg-linear-to-br from-white to-blue-50 select-none">
          {image && !loading ? (
            // eslint-disable-next-line @next/next/no-img-element -- a data-URI SVG from the API; next/image adds nothing here
            <img src={image} alt="Captcha: type the characters shown" className="auth-rise size-full object-contain" style={{ animationDuration: "0.35s" }} draggable={false} />
          ) : error ? (
            <button type="button" onClick={onRefresh} className="px-3 text-xs font-semibold text-red-600 hover:underline">
              Couldn&apos;t load captcha. Tap to retry
            </button>
          ) : (
            <span className="absolute inset-0 animate-pulse bg-slate-200/70" aria-label="Loading captcha" />
          )}
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          aria-label="Refresh captcha"
          title="Refresh captcha"
          className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border border-white/25 bg-white/10 text-white transition hover:border-white/60 hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white active:scale-95 disabled:opacity-60"
        >
          <RefreshCw className="size-5 transition-transform duration-500" style={{ transform: `rotate(${spin * 360}deg)` }} />
        </button>
      </div>

      <div className="mt-3">
        <AuthInput
          id="captcha"
          name="txt_captcha"
          label="Captcha"
          hint="Type the characters above"
          icon={<ShieldCheck className="size-5" />}
          type="text"
          autoComplete="off"
          autoCapitalize="characters"
          maxLength={5}
          placeholder="Enter captcha"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </div>
    </div>
  );
}
