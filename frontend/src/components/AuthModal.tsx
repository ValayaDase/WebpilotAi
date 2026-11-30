"use client";

import React, { useState, type FormEvent } from "react";
import { AlertCircle, Loader2, Lock, Mail, UserRound, X } from "lucide-react";
import { loginUser, registerUser } from "@/lib/api";
import type { AuthUser } from "@/types/task";
import { WebPilotLogo } from "./WebPilotLogo";

interface AuthModalProps {
  isOpen: boolean;
  initialMode?: "login" | "register";
  onClose: () => void;
  onAuthSuccess: (user: AuthUser) => void;
}

export function AuthModal({
  isOpen,
  initialMode = "login",
  onClose,
  onAuthSuccess,
}: AuthModalProps) {
  const [mode, setMode] = useState<"login" | "register">(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMsg(null);

    if (mode === "register" && name.trim().length < 2) {
      setErrorMsg("Please enter your full name (at least 2 characters).");
      return;
    }
    if (!email.trim() || !email.includes("@")) {
      setErrorMsg("Please enter a valid email address.");
      return;
    }
    if (password.length < 6) {
      setErrorMsg("Password must be at least 6 characters long.");
      return;
    }

    setIsSubmitting(true);
    try {
      const resp =
        mode === "register"
          ? await registerUser({
              name: name.trim(),
              email: email.trim(),
              password,
            })
          : await loginUser({
              email: email.trim(),
              password,
            });
      setPassword("");
      onAuthSuccess(resp.user);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not sign in. Please try again."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Sign in to WebPilot"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#2D1A10]/65 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="wp-surface wp-animate-enter relative w-full max-w-md overflow-hidden rounded-[2rem] border border-[#D8BE9F] bg-[#FDFBF8] text-[#2D1A10] shadow-2xl">
        {/* Top Warm Espresso Banner */}
        <div className="bg-gradient-to-br from-[#3A2215] via-[#5B3520] to-[#7D4B2B] px-6 py-5 text-[#FDFBF8]">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <WebPilotLogo size={48} variant="darkBadge" />
              <div>
                <h2 className="text-[18px] font-bold tracking-tight text-[#FDFBF8]">
                  {mode === "login" ? "Welcome back" : "Create your account"}
                </h2>
                <p className="text-[12.5px] text-[#EBD6BE]">
                  {mode === "login"
                    ? "Sign in to unlock your tasks, live browser & weekly jobs."
                    : "Your tasks and schedules stay private to your account."}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close login window"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#4A2B18] text-[#FAF4EC] hover:bg-[#643A22] transition-colors cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-5">
          {/* Switch Tabs */}
          <div className="grid grid-cols-2 gap-2 rounded-full bg-[#F3E8D9] p-1 border border-[#E4D1BA]">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setErrorMsg(null);
              }}
              className={`rounded-full py-2 text-[13px] font-bold transition-all cursor-pointer ${
                mode === "login"
                  ? "bg-gradient-to-r from-[#7B492A] to-[#58321C] text-[#FDFBF8] shadow-sm"
                  : "text-[#6B4E3B] hover:text-[#2D1A10]"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setErrorMsg(null);
              }}
              className={`rounded-full py-2 text-[13px] font-bold transition-all cursor-pointer ${
                mode === "register"
                  ? "bg-gradient-to-r from-[#7B492A] to-[#58321C] text-[#FDFBF8] shadow-sm"
                  : "text-[#6B4E3B] hover:text-[#2D1A10]"
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "register" && (
              <div className="space-y-1.5">
                <label className="block text-[12px] font-semibold text-[#4A2B18]">
                  Full Name
                </label>
                <div className="relative">
                  <UserRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A6D57]" />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Rahul Sharma"
                    className="w-full rounded-2xl border border-[#DFCBB3] bg-[#FAF4EC] py-2.5 pl-10 pr-4 text-[13.5px] text-[#2D1A10] placeholder:text-[#9D826D] focus:border-[#9E6D43] focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-[12px] font-semibold text-[#4A2B18]">
                Email Address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A6D57]" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-2xl border border-[#DFCBB3] bg-[#FAF4EC] py-2.5 pl-10 pr-4 text-[13.5px] text-[#2D1A10] placeholder:text-[#9D826D] focus:border-[#9E6D43] focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[12px] font-semibold text-[#4A2B18]">
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A6D57]" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full rounded-2xl border border-[#DFCBB3] bg-[#FAF4EC] py-2.5 pl-10 pr-4 text-[13.5px] text-[#2D1A10] placeholder:text-[#9D826D] focus:border-[#9E6D43] focus:outline-none"
                />
              </div>
            </div>

            {errorMsg && (
              <div className="flex items-center gap-2 rounded-2xl border border-[#E8B3AC] bg-[#FBE5E2] px-3.5 py-2.5 text-[12.5px] font-medium text-[#9A2F26]">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="wp-btn-brown flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#7B492A] to-[#58321C] px-6 py-3 text-[14px] font-bold text-[#FDFBF8] shadow-md disabled:opacity-60 cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>
                    {mode === "login" ? "Signing in..." : "Creating account..."}
                  </span>
                </>
              ) : (
                <span>
                  {mode === "login" ? "Sign In to Continue" : "Create Account"}
                </span>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

export default AuthModal;
