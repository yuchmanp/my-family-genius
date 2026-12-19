"use client";

import { useEffect, useState } from "react";
import { FAMILY_MEMBERS } from "@/lib/family";

// Shown once per app open (per tab session), over the first page after sign-in:
// a house draws itself, its window lights up, a dot for each family member
// pops in, then "Welcome home, <name>" and it fades away. About 2 seconds, tap
// to skip. It is pure CSS (globals.css, .welcome-*), so it plays and leaves
// even before JavaScript has loaded; JS only remembers that it was shown.

// The <head> of app/layout.tsx checks this key before first paint and marks
// <html data-welcomed> so the CSS hides the overlay without a flash.
const KEY = "welcomed";
const DOT_COLORS = [
  "bg-lavender",
  "bg-sage",
  "bg-honey",
  "bg-peach",
  "bg-rose",
  "bg-teal",
];

export default function WelcomeSplash({ name }: { name: string }) {
  const [skipped, setSkipped] = useState(false);

  useEffect(() => {
    try {
      sessionStorage.setItem(KEY, "1");
    } catch {}
  }, []);

  if (skipped) return null;

  return (
    <div
      className="welcome-splash fixed inset-0 z-[100] flex flex-col items-center justify-center gap-6 bg-background"
      onClick={() => setSkipped(true)}
      role="status"
      aria-label={`Welcome home, ${name}`}
    >
      <svg viewBox="0 0 120 110" className="w-32 h-32" aria-hidden>
        <path
          className="welcome-draw"
          pathLength={1}
          d="M10 55 L60 12 L110 55 M22 45 V100 H98 V45"
          fill="none"
          stroke="var(--accent-peach)"
          strokeWidth="6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          className="welcome-draw welcome-draw-late"
          pathLength={1}
          d="M50 100 V74 a10 10 0 0 1 20 0 V100"
          fill="none"
          stroke="var(--accent-lavender)"
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <rect
          className="welcome-window"
          x="76"
          y="56"
          width="14"
          height="14"
          rx="3"
          fill="var(--accent-honey)"
        />
      </svg>

      <div className="flex gap-2" aria-hidden>
        {FAMILY_MEMBERS.map((m, i) => (
          <span
            key={m}
            className={`welcome-dot w-3 h-3 rounded-full ${DOT_COLORS[i % DOT_COLORS.length]}`}
            style={{ animationDelay: `${0.95 + i * 0.09}s` }}
          />
        ))}
      </div>

      <p className="welcome-text text-center">
        <span className="block text-3xl font-bold tracking-tight">
          Welcome home
        </span>
        <span className="block mt-1 text-lg text-muted">{name}</span>
      </p>
    </div>
  );
}
