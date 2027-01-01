"use client";

import { createContext, useContext, type ReactNode } from "react";

// The public try-it workspace answers every AI feature from a script (lib/demo/scripted-ai.ts), so
// each place AI output appears there says so. The workspace layout sets this once; anything under
// it can ask whether it is in the demo.
const DemoContext = createContext(false);
export const useInDemo = () => useContext(DemoContext);

export function DemoProvider({ demo, children }: { demo: boolean; children: ReactNode }) {
  return <DemoContext.Provider value={demo}>{children}</DemoContext.Provider>;
}

export const DEMO_AI_LINE = "Sample AI output. Nothing is sent to an AI provider in the demo.";

// The one line, or nothing outside the demo.
export function DemoAiNote({ children = DEMO_AI_LINE }: { children?: ReactNode }) {
  return useInDemo() ? <p className="lg-hint lg-demoai">{children}</p> : null;
}
