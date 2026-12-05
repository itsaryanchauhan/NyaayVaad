"use client";

import { useEffect, useRef, useState } from "react";
import { MessageSquare, Search, CheckCircle2, FileText, Pause, Play } from "lucide-react";

const stages = [
  { title: "Tell your story", icon: MessageSquare, body: "Describe what happened in your own words. Add documents when they help explain the situation.", detail: "A conversation that starts with you", items: ["The people and events involved", "The dates and documents you have", "What you want to understand"] },
  { title: "Review the facts", icon: CheckCircle2, body: "Review the case summary and correct anything missing before research begins.", detail: "Your account, clearly organised", items: ["Review the captured timeline", "Keep unknown details explicit", "Confirm when the summary is accurate"] },
  { title: "Explore the sources", icon: Search, body: "Research searches the available Indian legal collection. Read the saved passages and see where they came from.", detail: "Evidence you can return to", items: ["Inspect selected legal sources", "Read the supporting passages", "Follow links to the original material"] },
  { title: "Take your report", icon: FileText, body: "Read the analysis, its citations and limitations. Download a PDF to discuss with a qualified lawyer.", detail: "Research that stays with your case", items: ["Read the source-cited analysis", "Understand gaps and limitations", "Download your saved report"] },
] as const;

export function WorkflowShowcase() {
 const [active, setActive] = useState(0);
 const [playing, setPlaying] = useState(true);
 const [visible, setVisible] = useState(false);
 const [reduced, setReduced] = useState(true);
 const root = useRef<HTMLDivElement>(null);
 useEffect(() => {
  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  const update = () => setReduced(media.matches);
  update(); media.addEventListener("change", update);
  const observer = new IntersectionObserver(([entry]) => setVisible(entry?.isIntersecting ?? false), { threshold: .2 });
  if (root.current) observer.observe(root.current);
  return () => { media.removeEventListener("change", update); observer.disconnect(); };
 }, []);
 const moving = playing && visible && !reduced;
 useEffect(() => {
  if (!moving) return;
  const timer = window.setInterval(() => setActive(value => (value + 1) % stages.length), 6000);
  return () => window.clearInterval(timer);
 }, [moving]);
 const choose = (index: number) => { setActive(index); setPlaying(false); };
 const stage = stages[active] ?? stages[0];
 return <div className="ink-workflow animated-workflow" ref={root} data-moving={moving}>
   <div className="workflow-motion-toolbar"><span><span className="workflow-motion-dot" />An illustrated walkthrough</span><button type="button" onClick={() => setPlaying(!playing)} disabled={reduced} aria-label={playing ? "Pause walkthrough animation" : "Play walkthrough animation"}>{playing && !reduced ? <Pause size={14}/> : <Play size={14}/>} {reduced ? "Motion reduced" : playing ? "Pause" : "Play"}</button></div>
   <div className="ink-workflow-tabs" role="tablist" aria-label="How NyaayVaad works">
    {stages.map((item, index) => <button key={item.title} id={`workflow-tab-${index}`} role="tab" aria-selected={active === index} aria-controls="workflow-detail" onFocus={() => setPlaying(false)} onClick={() => choose(index)} onKeyDown={event => { if(event.key === "ArrowRight" || event.key === "ArrowLeft") { event.preventDefault(); const next = (index + (event.key === "ArrowRight" ? 1 : 3)) % 4; choose(next); document.getElementById(`workflow-tab-${next}`)?.focus(); } }}><item.icon size={20} /><span>{item.title}</span><span className="workflow-tab-timer" key={`${active}-${index}-${moving}`} /></button>)}
   </div>
   <div id="workflow-detail" role="tabpanel" aria-labelledby={`workflow-tab-${active}`} className="ink-workflow-detail workflow-live-detail">
    <div className="workflow-live-copy" key={active}><h3>{stage.detail}</h3><p>{stage.body}</p><ul>{stage.items.map(item => <li key={item}><CheckCircle2 size={17} />{item}</li>)}</ul></div>
    <div className="workflow-drawing stage-drawing" data-stage={active} key={`drawing-${active}`} aria-hidden="true">
      {active === 0 && <div className="demo-conversation">
        <div className="demo-window-label"><MessageSquare size={15}/>A conversation, at your pace</div>
        <div className="demo-bubble demo-bubble-user"><span>You</span>I sent a complaint, but haven’t heard back.</div>
        <div className="demo-bubble demo-bubble-assistant"><span>NyaayVaad</span>When did you send it, and do you have a copy?</div>
        <div className="demo-typing"><i/><i/><i/><span>Making room for the details</span></div>
      </div>}
      {active === 1 && <div className="demo-fact-sheet">
        <div className="demo-window-label"><CheckCircle2 size={15}/>Review your case summary</div>
        <div className="demo-fact-row"><span>Event</span><strong>Written complaint submitted</strong><CheckCircle2 size={16}/></div>
        <div className="demo-fact-row"><span>Response</span><strong>No reply reported</strong><CheckCircle2 size={16}/></div>
        <div className="demo-fact-row demo-fact-missing"><span>Date</span><strong>Still to be confirmed</strong><span>?</span></div>
        <div className="demo-confirm-strip"><CheckCircle2 size={15}/>You confirm. Research follows.</div>
      </div>}
      {active === 2 && <div className="demo-source-search">
        <div className="demo-search-input"><Search size={17}/><span>Searching the legal collection</span><span className="demo-search-beam"/></div>
        <div className="demo-source-result"><FileText size={19}/><div><strong>Judgment passages</strong><span>Read the reasoning in context</span><i/></div><span className="demo-source-number">01</span></div>
        <div className="demo-source-result"><FileText size={19}/><div><strong>Statutory provisions</strong><span>Check scope and conditions</span><i/></div><span className="demo-source-number">02</span></div>
        <div className="demo-source-footnote"><Search size={13}/>Saved passages with original source links</div>
      </div>}
      {active === 3 && <div className="demo-final-report">
        <div className="demo-report-page"><div className="demo-window-label"><FileText size={17}/>Your research report</div><h4>A clearer view of your case</h4><div className="demo-report-line"/><div className="demo-report-line short"/><div className="demo-report-citation"><span>[1]</span> A source you can open</div><div className="demo-report-line"/><div className="demo-report-line short"/><div className="demo-report-footer">Analysis · Sources · Limitations</div></div>
        <div className="demo-download"><FileText size={17}/><span>PDF ready to take with you</span><CheckCircle2 size={16}/></div>
      </div>}
      <span className="workflow-drawing-caption">Illustrative example, not a live case</span>
    </div>
   </div>
 </div>;
}
