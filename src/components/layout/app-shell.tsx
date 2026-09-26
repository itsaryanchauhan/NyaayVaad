import Link from "next/link";
import type { ReactNode } from "react";

import { logoutAction } from "@/app/actions/auth";

export function AppShell({ children, name }: { children: ReactNode; name: string }) {
  return (
    <div className="app-frame">
      <header className="app-header">
        <Link className="wordmark" href="/dashboard">NyaayVaad</Link>
        <div className="header-account">
          <span>{name}</span>
          <form action={logoutAction}><button className="text-button" type="submit">Sign out</button></form>
        </div>
      </header>
      {children}
    </div>
  );
}
