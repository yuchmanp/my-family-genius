"use client";

import { createClient } from "@/lib/supabase";
import BackgroundImage from "@/components/BackgroundImage";
import { useEffect, useState } from "react";

export default function LoginPage() {
  const [busy, setBusy] = useState(false);

  // If there is already a session (sign-in finished in another window, or we
  // were sent here by mistake), go straight in instead of asking again. Checked
  // on load and whenever the app comes back to the foreground, which is what
  // happens on a phone after the Google step.
  useEffect(() => {
    const supabase = createClient();
    let leaving = false;
    const goIn = () => {
      if (leaving) return;
      // Loop guard: if we already sent you in from here moments ago and the
      // server sent you straight back, stay and let you sign in again.
      const last = Number(sessionStorage.getItem("login-auto-redirect") ?? 0);
      if (Date.now() - last < 15_000) return;
      sessionStorage.setItem("login-auto-redirect", String(Date.now()));
      leaving = true;
      window.location.replace("/");
    };
    const check = async () => {
      const { data } = await supabase.auth.getUser();
      if (data.user) goIn();
    };
    check();
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        setBusy(false);
        check();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onVisible);
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN") goIn();
    });
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onVisible);
      subscription.unsubscribe();
    };
  }, []);

  const handleSignIn = async () => {
    if (busy) return; // one Google round-trip at a time
    setBusy(true);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    if (error) setBusy(false);
  };

  return (
    <div className="min-h-screen flex items-center justify-center">
      <BackgroundImage />
      <div className="bg-card/95 backdrop-blur-md border border-card-border rounded-2xl shadow-sm p-8 w-full max-w-sm text-center">
        <h1 className="text-2xl font-bold text-foreground mb-2">
          My Family Genius
        </h1>
        <p className="text-muted mb-8">Welcome home! Sign in to continue.</p>
        <button
          onClick={handleSignIn}
          disabled={busy}
          className="w-full disabled:opacity-60 flex items-center justify-center gap-3 px-4 py-3 bg-peach/30 hover:bg-peach/50 text-foreground font-medium rounded-2xl border border-peach/40 transition-colors cursor-pointer"
        >
          <svg className="w-5 h-5" viewBox="0 0 24 24">
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
            />
            <path
              fill="#EA4335"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
            />
          </svg>
          {busy ? "Signing in…" : "Sign in with Google"}
        </button>
      </div>
    </div>
  );
}
