import { HeroChatPreview } from "@/components/landing/hero-chat-preview";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

export function HeroStage({ signedIn = false }: { signedIn?: boolean }) {
  return (
    <section className="ink-hero">
      <div className="ink-hero-copy">
        <span className="ink-caption">A clearer place to begin</span>
        <h1>Your story.<br />A clearer way forward.</h1>
        <p>Bring the facts together. Explore Indian legal sources.<br className="desktop-break" /> Leave with research you can read, check and share.</p>
        <div className="ink-hero-actions">
          <Link className="primary-button" href={signedIn ? "/dashboard" : "/signup"}>{signedIn ? "Open workspace" : "Start your case"} <ArrowRight size={16} /></Link>
          {!signedIn && <Link className="text-button" href="/login">Return to your workspace</Link>}
        </div>
      </div>
      <div className="hero-engraving" aria-hidden="true" />
      <HeroChatPreview signedIn={signedIn} />
      <div className="ink-hero-note"><span>Private by default</span><span>Sources you can inspect</span><span>A report to take with you</span></div>
    </section>
  );
}
