"use client";

import { useState } from "react";
import { Lock, Mail, ShieldCheck, User as UserIcon } from "lucide-react";
import type { OralCaptureApiClient } from "../lib/apiClient";
import { ApiError } from "../lib/apiClient";
import type { TokenResponse } from "../types";

interface AuthGateCardProps {
  apiClient: OralCaptureApiClient;
  onAuthenticated: (tokenResponse: TokenResponse) => void;
}

export function AuthGateCard({ apiClient, onAuthenticated }: AuthGateCardProps) {
  const [mode, setMode] = useState<"register" | "login">("register");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      if (mode === "register") {
        await apiClient.register({
          email: email.trim(),
          full_name: fullName.trim(),
          password,
        });
      }
      const tokenResponse = await apiClient.login(email.trim(), password);
      onAuthenticated(tokenResponse);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("مش قادرين نوصل للسيرفر دلوقتي. اتأكد إن الخدمة شغّالة وجرّب تاني.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-clinical-50 text-clinical-700">
          <ShieldCheck className="h-6 w-6" />
        </div>
        <div>
          <h2 className="text-lg font-semibold text-slate-900">تأكيد حساب المريض</h2>
          <p className="text-sm text-slate-500">
            صور أسنانك بتتحفظ بشكل خاص وآمن على حسابك بس.
          </p>
        </div>
      </div>

      <div className="mb-6 grid grid-cols-2 rounded-xl bg-slate-100 p-1">
        <button
          type="button"
          data-testid="auth-tab-register"
          onClick={() => {
            setMode("register");
            setError(null);
          }}
          className={`rounded-lg py-2 text-sm font-medium transition ${
            mode === "register"
              ? "bg-white text-clinical-800 shadow-sm"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          حساب جديد
        </button>
        <button
          type="button"
          data-testid="auth-tab-login"
          onClick={() => {
            setMode("login");
            setError(null);
          }}
          className={`rounded-lg py-2 text-sm font-medium transition ${
            mode === "login"
              ? "bg-white text-clinical-800 shadow-sm"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          تسجيل الدخول
        </button>
      </div>

      {error && (
        <div
          role="alert"
          data-testid="auth-error"
          className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
        >
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {mode === "register" && (
          <div>
            <label
              htmlFor="patient-full-name"
              className="mb-1.5 block text-sm font-medium text-slate-700"
            >
              الاسم بالكامل
            </label>
            <div className="relative">
              <UserIcon className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="patient-full-name"
                data-testid="auth-full-name"
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="مثال: سارة حسن"
                className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-3 pr-10 text-sm text-slate-900 outline-none transition focus:border-clinical-600 focus:ring-2 focus:ring-clinical-100"
              />
            </div>
          </div>
        )}

        <div>
          <label
            htmlFor="patient-email"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            البريد الإلكتروني
          </label>
          <div className="relative">
            <Mail className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="patient-email"
              data-testid="auth-email"
              type="email"
              dir="ltr"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-3 pr-10 text-right text-sm text-slate-900 outline-none transition focus:border-clinical-600 focus:ring-2 focus:ring-clinical-100"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="patient-password"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            كلمة السر
          </label>
          <div className="relative">
            <Lock className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="patient-password"
              data-testid="auth-password"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="على الأقل 8 حروف أو أرقام"
              className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-3 pr-10 text-sm text-slate-900 outline-none transition focus:border-clinical-600 focus:ring-2 focus:ring-clinical-100"
            />
          </div>
        </div>

        <button
          type="submit"
          data-testid="auth-submit-btn"
          disabled={submitting}
          className="w-full rounded-xl bg-clinical-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-clinical-800 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting
            ? "ثانية واحدة..."
            : mode === "register"
              ? "اعمل حساب وابدأ التصوير"
              : "ادخل وكمّل التصوير"}
        </button>
      </form>
    </div>
  );
}
