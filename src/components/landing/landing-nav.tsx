"use client";

import { ArrowUpRight, Menu, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { NyaayVaadMark } from "@/components/brand/nyaayvaad-mark";

const navItems = [
  { href: "#workflow", code: "01", label: "Workflow" },
  { href: "#verification", code: "02", label: "Verification" },
  { href: "#architecture", code: "03", label: "Get started" },
];

export function LandingNav({ signedIn = false }: { signedIn?: boolean }) {
  const [scrolled, setScrolled] = useState(false);
  const [activeHref, setActiveHref] = useState<string>("#workflow");
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setMobileOpen(false);
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [mobileOpen]);

  return (
    <div className={`bp-nav-wrap ${scrolled ? "is-scrolled" : ""}`}>
      <header className="bp-nav">
        <div className="bp-nav-main">
          <Link className="bp-nav-brand" href="/">
            <NyaayVaadMark size={20} />
            <span>NyaayVaad</span>
          </Link>

          <nav className="bp-nav-cells" aria-label="Primary">
            {navItems.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className={`bp-nav-cell ${activeHref === item.href ? "is-active" : ""}`}
                aria-current={activeHref === item.href ? "location" : undefined}
                onClick={() => setActiveHref(item.href)}
              >
                <span className="bp-cell-code">{item.code}</span>
                <span>{item.label}</span>
              </a>
            ))}
          </nav>

          <div className="bp-nav-actions">
            {!signedIn && <Link className="bp-nav-signin" href="/login">Sign in</Link>}
            <Link className="bp-nav-cta" href={signedIn ? "/dashboard" : "/signup"} aria-label={signedIn ? "Open workspace" : "Create an account"}>
              <span>{signedIn ? "Open workspace" : "Create an account"}</span>
              <ArrowUpRight size={14} aria-hidden="true" />
            </Link>
            <button
              type="button"
              className="bp-nav-menu-btn"
              aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen((open) => !open)}
            >
              {mobileOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </div>
      </header>

      {mobileOpen ? (
        <div className="bp-nav-drawer">
          {navItems.map((item) => (
            <a
              key={item.href}
              href={item.href}
              aria-current={activeHref === item.href ? "location" : undefined}
              onClick={() => {
                setActiveHref(item.href);
                setMobileOpen(false);
              }}
            >
              <span className="bp-cell-code">{item.code}</span>
              <span>{item.label}</span>
            </a>
          ))}
          <div className="bp-nav-drawer-actions">
            {!signedIn && <Link href="/login" onClick={() => setMobileOpen(false)}>Sign in</Link>}
            <Link className="bp-nav-cta" href={signedIn ? "/dashboard" : "/signup"} onClick={() => setMobileOpen(false)}>
              <span>{signedIn ? "Open workspace" : "Create an account"}</span>
              <ArrowUpRight size={14} aria-hidden="true" />
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
