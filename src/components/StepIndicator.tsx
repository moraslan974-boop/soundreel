"use client";

import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export type WorkflowStep = 1 | 2 | 3 | 4;

interface StepDef {
  id: WorkflowStep;
  label: string;
  caption: string;
}

const STEPS: StepDef[] = [
  { id: 1, label: "Import", caption: "Connect & load playlist" },
  { id: 2, label: "Match", caption: "Find official music videos" },
  { id: 3, label: "Review", caption: "Verify, swap, or skip" },
  { id: 4, label: "Export", caption: "Create YouTube playlist" },
];

interface StepIndicatorProps {
  currentStep: WorkflowStep;
  canAccessStep: (step: WorkflowStep) => boolean;
  onSelectStep: (step: WorkflowStep) => void;
}

export function StepIndicator({
  currentStep,
  canAccessStep,
  onSelectStep,
}: StepIndicatorProps) {
  return (
    <nav aria-label="Conversion steps" className="mb-8">
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        {STEPS.map((step) => {
          const isCurrent = currentStep === step.id;
          const isComplete = currentStep > step.id;
          const accessible = canAccessStep(step.id);

          return (
            <li key={step.id}>
              <button
                id={`step-nav-${step.id}`}
                type="button"
                disabled={!accessible}
                onClick={() => onSelectStep(step.id)}
                className={cn(
                  "flex w-full items-center gap-3 rounded-2xl border px-3.5 py-3 text-left transition-all",
                  isCurrent
                    ? "border-[var(--ink)] bg-[var(--surface)] shadow-sm"
                    : isComplete
                      ? "border-[var(--border)] bg-[var(--surface)]/80 hover:border-[var(--border-strong)]"
                      : accessible
                        ? "border-[var(--border)] bg-[var(--surface-subtle)] hover:border-[var(--border-strong)] hover:bg-[var(--surface)]"
                        : "cursor-not-allowed border-[var(--border)]/60 bg-[var(--surface-subtle)]/50 opacity-55"
                )}
              >
                <span
                  className={cn(
                    "flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-xs font-semibold transition-colors",
                    isCurrent
                      ? "bg-[var(--ink)] text-white"
                      : isComplete
                        ? "bg-[var(--spotify)] text-white"
                        : "bg-[var(--surface-muted)] text-[var(--ink-secondary)]"
                  )}
                >
                  {isComplete ? <Check className="h-3.5 w-3.5" strokeWidth={2.5} /> : step.id}
                </span>
                <div className="min-w-0">
                  <div
                    className={cn(
                      "truncate text-sm font-semibold",
                      isCurrent ? "text-[var(--ink)]" : "text-[var(--ink-secondary)]"
                    )}
                  >
                    {step.label}
                  </div>
                  <div className="hidden truncate text-[11px] text-[var(--ink-tertiary)] lg:block">
                    {step.caption}
                  </div>
                </div>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
