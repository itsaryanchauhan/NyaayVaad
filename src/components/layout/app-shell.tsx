import { LogOut } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { logoutAction } from "@/app/actions/auth";
import { NyaayVaadMark } from "@/components/brand/nyaayvaad-mark";

function initialsFor(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "NV";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[parts.length - 1]![0] ?? ""}`.toUpperCase();
}

export function AppShell({ children, name }: { children: ReactNode; name: string }) {
  return (
    <div className="app-frame">
      <header className="app-header">
        <div className="app-header-left">
          <Link className="wordmark" href="/dashboard">
            <NyaayVaadMark size={22} />
            <span>NyaayVaad</span>
          </Link>
          <Link className="app-nav-link is-active" href="/dashboard">
            Case files
          </Link>
        </div>
        <div className="header-account">
          <div className="account-pill">
            <span className="account-avatar" aria-hidden="true">
              {initialsFor(name)}
            </span>
            <span className="account-name">{name}</span>
          </div>
          <form action={logoutAction}>
            <button className="text-button" type="submit">
              <LogOut size={14} aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </form>
        </div>
      </header>
      {children}
    </div>
  );
}
