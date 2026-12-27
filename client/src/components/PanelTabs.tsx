"use client";

import { useRef, type KeyboardEvent } from "react";

export type PanelTab = "feed" | "predict" | "chat" | "ask";

const tabs: { id: PanelTab; label: string }[] = [
  { id: "feed", label: "Feed" },
  { id: "predict", label: "Predict" },
  { id: "chat", label: "Chat" },
  { id: "ask", label: "Ask AI" }
];

interface PanelTabsProps {
  active: PanelTab;
  onChange: (tab: PanelTab) => void;
  idPrefix: string;
  excludeFeed?: boolean;
}

export function PanelTabs({
  active,
  onChange,
  idPrefix,
  excludeFeed = false
}: PanelTabsProps) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const visibleTabs = excludeFeed ? tabs.filter((tab) => tab.id !== "feed") : tabs;

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const currentIndex = visibleTabs.findIndex((tab) => tab.id === active);
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      nextIndex = (currentIndex + 1) % visibleTabs.length;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      nextIndex = (currentIndex - 1 + visibleTabs.length) % visibleTabs.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = visibleTabs.length - 1;
    }
    if (nextIndex === null) return;
    event.preventDefault();
    const nextTab = visibleTabs[nextIndex];
    onChange(nextTab.id);
    tabRefs.current[nextIndex]?.focus();
  }

  return (
    <div
      aria-label="Match centre panels"
      className={`grid gap-1 rounded-2xl border border-white/[0.07] bg-[#0b1512] p-1 ${
        excludeFeed ? "grid-cols-3" : "grid-cols-4"
      }`}
      role="tablist"
    >
      {visibleTabs.map((tab, index) => (
        <button
          aria-controls={`${idPrefix}-panel-${tab.id}`}
          aria-selected={active === tab.id}
          className={`rounded-xl px-2 py-3 text-xs font-bold transition sm:text-sm ${
            active === tab.id
              ? "bg-lime-300 text-[#122018] shadow-lg"
              : "text-slate-400 hover:bg-white/[0.05] hover:text-white"
          }`}
          id={`${idPrefix}-tab-${tab.id}`}
          key={tab.id}
          onClick={() => onChange(tab.id)}
          onKeyDown={handleKeyDown}
          ref={(element) => {
            tabRefs.current[index] = element;
          }}
          role="tab"
          tabIndex={active === tab.id ? 0 : -1}
          type="button"
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
