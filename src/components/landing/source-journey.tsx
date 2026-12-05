"use client";

import { useState } from "react";
import { ArrowRight, Check, FileText, MessageSquare, Quote } from "lucide-react";

const steps = [
 { label: "Your account", icon: MessageSquare, title: "It starts with what you tell us.", text: "“I sent a written complaint on 14 March. I haven’t received a reply.”", note: "Illustrative example: a reported fact, not independently verified evidence.", foot: "You review the summary before research begins." },
 { label: "The support check", icon: Quote, title: "Each statement needs the right support.", text: "A date from your account can support a reported fact. A legal proposition needs a supporting legal source.", note: "The system checks the claim against its assigned facts or saved source passages. Related material alone is not enough.", foot: "Claims that fail the checks are revised or withheld." },
 { label: "Your report", icon: FileText, title: "Read the reasoning. Inspect the evidence.", text: "“The user reports submitting a written complaint on 14 March and receiving no reply.”", note: "The report keeps reported facts separate from legal analysis. Citations let you open the saved passages behind legal claims.", foot: "Automated checks can miss errors. Important findings need professional review." },
] as const;
export function SourceJourney() {
 const [active,setActive] = useState(0); const step = steps[active] ?? steps[0];
 return <section className="source-journey" aria-label="From a fact to a supported report">
  <div className="source-journey-nav" role="tablist" aria-label="Explore the support process">{steps.map((item,i)=><button key={item.label} id={`source-step-${i}`} role="tab" aria-selected={i===active} aria-controls="source-journey-panel" onClick={()=>setActive(i)} onKeyDown={e=>{if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();const next=(i+(e.key==='ArrowRight'?1:2))%3;setActive(next);document.getElementById(`source-step-${next}`)?.focus();}}}><item.icon size={18}/>{item.label}{i<2&&<ArrowRight className="journey-arrow" size={15}/>}</button>)}</div>
  <div id="source-journey-panel" className="source-journey-panel" role="tabpanel" aria-labelledby={`source-step-${active}`} key={active}>
   <div><span className="journey-example">An illustrative walkthrough</span><h3>{step.title}</h3><p>{step.note}</p><button className="text-button" onClick={()=>setActive((active+1)%3)}>{active===2?'Explore again':'Follow the next step'} <ArrowRight size={15}/></button></div>
   <div className="journey-paper"><Quote size={24}/><blockquote>{step.text}</blockquote><div><Check size={16}/><span>{step.foot}</span></div></div>
  </div>
 </section>;
}
