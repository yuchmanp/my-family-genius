"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { navAreas } from "@/config/navigation";

// Phone-only tab bar, so moving between areas is one tap instead of
// back-to-home-then-in. Hidden from sm: up, where the home grid is enough.
const TABS = [
  { href: "/", icon: "🏠", label: "Home" },
  ...navAreas.map((a) => ({ href: a.href, icon: a.icon, label: a.short, parentOnly: a.parentOnly })),
];

export default function BottomNav({ isParent }: { isParent: boolean }) {
  const pathname = usePathname();
  const tabs = TABS.filter((t) => !("parentOnly" in t && t.parentOnly) || isParent);

  return (
    <nav
      aria-label="Sections"
      className="sm:hidden fixed bottom-0 inset-x-0 z-40 bg-card/95 backdrop-blur-md border-t border-card-border pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="flex">
        {tabs.map((t) => {
          const active = t.href === "/" ? pathname === "/" : pathname.startsWith(t.href);
          return (
            <li key={t.href} className="flex-1 min-w-0">
              <Link
                href={t.href}
                aria-current={active ? "page" : undefined}
                className={`flex flex-col items-center justify-center gap-0.5 h-14 text-[10px] leading-none transition-colors ${
                  active ? "text-foreground font-semibold" : "text-muted"
                }`}
              >
                <span className={`text-xl leading-none ${active ? "" : "opacity-70 grayscale-[40%]"}`}>{t.icon}</span>
                <span className="truncate max-w-full px-0.5">{t.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
