'use client';

import type { BlockerStudyMode } from '@/plugins/app-blocker/definitions';
import {
  CUSTOM_PLAN_ID,
  SESSION_PLANS,
  getPlan,
  resolvePlan,
  type SessionPlanId,
} from '@/lib/review/session-plan';

export interface SessionPlanPickerProps {
  studyMode: BlockerStudyMode;
  learningRatio?: number;
  onChange: (updates: { studyMode: BlockerStudyMode; learningRatio: number }) => void;
}

/**
 * 2-column preset card grid for Focus Guard session plans.
 */
export default function SessionPlanPicker({
  studyMode,
  learningRatio,
  onChange,
}: SessionPlanPickerProps) {
  const activeId = resolvePlan(studyMode, learningRatio);
  const activePlan = getPlan(activeId);

  function handleSelect(id: SessionPlanId) {
    const plan = getPlan(id);
    if (plan) {
      onChange({ studyMode: plan.studyMode, learningRatio: plan.learningRatio });
    }
  }

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Session plan">
        {SESSION_PLANS.map((plan) => {
          const selected = activeId === plan.id;
          return (
            <button
              key={plan.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => handleSelect(plan.id)}
              className={`flex flex-col items-start rounded-xl border-2 px-2.5 py-2 text-left transition cursor-pointer ${
                selected
                  ? 'border-indigo-ai bg-indigo-ai/10 text-indigo-ai'
                  : 'border-border bg-background text-foreground hover:border-indigo-ai/50'
              }`}
            >
              <span className="text-[11px] font-bold leading-tight">{plan.label}</span>
              <span
                className={`mt-0.5 text-[9px] font-medium leading-tight ${
                  selected ? 'text-indigo-ai/80' : 'text-muted'
                }`}
              >
                {plan.badge}
              </span>
            </button>
          );
        })}
      </div>

      {activePlan ? (
        <p className="text-[10px] leading-relaxed text-muted">{activePlan.hint}</p>
      ) : (
        activeId === CUSTOM_PLAN_ID && (
          <p className="text-[10px] leading-relaxed text-muted">
            Custom mix ({studyMode}, {Math.round((learningRatio ?? 0) * 100)}% new). Pick a preset above to switch.
          </p>
        )
      )}
    </div>
  );
}
