"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, MessageSquare } from "lucide-react";

const examples = [
 { label: "A tenancy issue", question: "My lease has ended, but the tenant is still there. Where do I begin?", answer: "Let’s put the facts in order first. Which city is the property in, and have you accepted rent since the lease ended?", followup: "It’s in Delhi. Yes, I’ve continued accepting rent.", response: "I’ll keep that in the summary. Before research, we’ll also need the rent amount and any renewal or notice terms." },
 { label: "A workplace issue", question: "I lost my job and I’m not sure what documents I should keep.", answer: "We can start by organising what happened. Do you have an appointment letter, recent payslips or a written termination notice?", followup: "I have my appointment letter and payslips, but no written notice.", response: "We’ll record what you have and keep the missing notice explicit. Tell me your role, location and the date you were told." },
 { label: "An unanswered complaint", question: "I submitted a written complaint, but I haven’t heard anything back.", answer: "When and where did you submit it? Do you have an acknowledgment or a copy of the complaint?", followup: "I have a copy and an acknowledgment dated 14 March.", response: "That helps establish your reported timeline. We’ll review the issue and the steps already taken before looking for relevant legal sources." },
] as const;

export function HeroChatPreview({ signedIn }: { signedIn: boolean }) {
 const [selected, setSelected] = useState(0);
 const [expanded, setExpanded] = useState(false);
 const example = examples[selected] ?? examples[0];
 return <div className="hero-chat-example">
  <div className="hero-chat-top"><span><MessageSquare size={14}/>A conversation with NyaayVaad</span><span>Illustrative example</span></div>
  <div className="hero-chat-transcript" key={`${selected}-${expanded}`}>
   <div className="hero-chat-row"><span>You</span><p>{example.question}</p></div>
   <div className="hero-chat-row"><span>NyaayVaad</span><p>{example.answer}</p></div>
   {expanded && <><div className="hero-chat-row"><span>You</span><p>{example.followup}</p></div><div className="hero-chat-row"><span>NyaayVaad</span><p>{example.response}</p></div></>}
  </div>
  <div className="hero-chat-bottom"><button type="button" onClick={()=>setExpanded(!expanded)}>{expanded ? "Show shorter example" : "See how the conversation continues"}</button><Link href={signedIn ? "/dashboard" : "/signup"}>Try your own case <ArrowUpRight size={14}/></Link></div>
  <div className="hero-chat-examples" aria-label="Choose an example conversation">{examples.map((item,i)=><button type="button" key={item.label} aria-pressed={selected===i} onClick={()=>{setSelected(i);setExpanded(false);}}>{item.label}</button>)}</div>
 </div>;
}
