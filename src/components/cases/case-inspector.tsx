"use client";

import { FileCheck2, FileText, Search } from "lucide-react";
import { useRef } from "react";

import { CaseProfilePanel } from "@/components/cases/case-profile-panel";
import { ResearchPanel, type ResearchViewClient } from "@/components/research/research-panel";
import { ReportPanel, type ReportViewClient } from "@/components/reports/report-panel";
import type { CaseProfileState } from "@/domain/case-profile";
import type { CaseStatusValue } from "@/repositories/contracts";

export type InspectorTab = "details" | "research" | "report";
const tabs: Array<{ id: InspectorTab; label: string; icon: typeof FileText }> = [
  { id: "details", label: "Case details", icon: FileText },
  { id: "research", label: "Legal research", icon: Search },
  { id: "report", label: "Final report", icon: FileCheck2 },
];

export function CaseInspector({
  activeTab,
  onTabChange,
  profile,
  status,
  research,
  report,
  hasEvidence,
  caseId,
  id,
}: {
  activeTab: InspectorTab;
  onTabChange(tab: InspectorTab): void;
  profile: CaseProfileState;
  status: CaseStatusValue;
  research?: ResearchViewClient | null;
  report: ReportViewClient;
  hasEvidence: boolean;
  caseId: string;
  id?: string;
}) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  function move(current: number, key: string) {
    const next =
      key === "Home"
        ? 0
        : key === "End"
          ? tabs.length - 1
          : key === "ArrowRight"
            ? (current + 1) % tabs.length
            : key === "ArrowLeft"
              ? (current - 1 + tabs.length) % tabs.length
              : current;
    if (next !== current || key === "Home" || key === "End") {
      onTabChange(tabs[next]!.id);
      tabRefs.current[next]?.focus();
    }
  }
  return (
    <aside className="case-inspector" id={id} aria-label="Case inspector">
      <div className="inspector-tabs" role="tablist" aria-label="Case information">
        {tabs.map((tab, index) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              ref={(node) => {
                tabRefs.current[index] = node;
              }}
              role="tab"
              id={`tab-${tab.id}`}
              aria-controls={`panel-${tab.id}`}
              aria-selected={activeTab === tab.id}
              tabIndex={activeTab === tab.id ? 0 : -1}
              onClick={() => onTabChange(tab.id)}
              onKeyDown={(event) => move(index, event.key)}
            >
              <Icon size={13} aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>
      <div className="inspector-body" role="tabpanel" id={`panel-${activeTab}`} aria-labelledby={`tab-${activeTab}`}>
        {activeTab === "details" ? <CaseProfilePanel profile={profile} status={status} /> : null}
        {activeTab === "research" ? (
          <ResearchPanel
            caseId={caseId}
            caseStatus={status}
            initialResearch={research}
            onStatusChange={() => undefined}
            readOnly
          />
        ) : null}
        {activeTab === "report" ? (
          <ReportPanel
            caseId={caseId}
            caseStatus={status}
            hasResearchEvidence={hasEvidence}
            initialReport={report}
            onStatusChange={() => undefined}
            readOnly
          />
        ) : null}
      </div>
    </aside>
  );
}
