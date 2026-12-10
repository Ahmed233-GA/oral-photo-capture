import { CheckCircle2, Info } from "lucide-react";
import type { MouthPoseConfig } from "../types";

interface PoseReferenceCardProps {
  pose: MouthPoseConfig;
  stepNumber: number;
  totalSteps: number;
  isCaptured: boolean;
}

export function PoseReferenceCard({
  pose,
  stepNumber,
  totalSteps,
  isCaptured,
}: PoseReferenceCardProps) {
  return (
    <section className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center rounded-full bg-clinical-50 px-3 py-1 text-xs font-semibold text-clinical-800">
            Reference Guide · Step {stepNumber} of {totalSteps}
          </span>
          {isCaptured && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Captured
            </span>
          )}
        </div>
        {pose.isPlaceholderGuide && (
          <span className="text-[11px] font-medium text-slate-400">
            Clinical diagram guide
          </span>
        )}
      </div>

      <div className="mb-4 overflow-hidden rounded-xl border border-clinical-100 bg-clinical-50/40">
        <img
          src={pose.guideImageUrl}
          alt={`Reference mouth guide for ${pose.title}`}
          className="aspect-[3/2] w-full object-contain"
        />
      </div>

      <h2 className="mb-1.5 text-lg font-semibold text-slate-900">{pose.title}</h2>
      <p className="mb-4 text-sm leading-relaxed text-slate-600">{pose.patientInstruction}</p>

      <div className="mt-auto rounded-xl bg-slate-50 p-3.5">
        <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
          <Info className="h-3.5 w-3.5 text-clinical-700" />
          Positioning Checklist
        </div>
        <ul className="space-y-1.5 text-sm text-slate-700">
          {pose.tips.map((tip) => (
            <li key={tip} className="flex items-start gap-2">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-clinical-600" />
              <span>{tip}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
