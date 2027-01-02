"use client";

import { useState } from "react";
import { VariantDialog } from "./variant-dialog";

// The Template Lab before its first test: pick an email, press Start a test. Opens the same panel as
// "Try a variant" in a template's own menu.
export function StartTest({ workspaceId, templates }: { workspaceId: string; templates: { id: string; name: string }[] }) {
  const [picked, setPicked] = useState(templates[0].id);
  const [open, setOpen] = useState(false);
  const template = templates.find((t) => t.id === picked) ?? templates[0];
  return (
    <div className="lg-lab-start">
      {templates.length > 1 && (
        <select className="lg-select" aria-label="Email to test" value={template.id} onChange={(e) => setPicked(e.target.value)}>
          {templates.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      )}
      <button type="button" className="lg-btn lg-btn-primary" onClick={() => setOpen(true)}>
        Start a test
      </button>
      {open && <VariantDialog workspaceId={workspaceId} templateId={template.id} templateName={template.name} onClose={() => setOpen(false)} />}
    </div>
  );
}
