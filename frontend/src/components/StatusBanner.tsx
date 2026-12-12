import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { PredictionResult } from "@/types/api";

interface StatusBannerProps {
  prediction: PredictionResult;
}

export function StatusBanner({ prediction }: StatusBannerProps) {
  const probPct = (prediction.failure_probability * 100).toFixed(1);
  const thresholdPct = (prediction.threshold * 100).toFixed(1);

  const styleMap = {
    OK: {
      wrapper: "border-emerald-200 bg-emerald-50/90",
      iconColor: "text-emerald-600",
      titleColor: "text-emerald-800",
      barColor: "bg-emerald-500",
      label: "Machine Operating Normally",
      Icon: CheckCircle2,
    },
    BORDERLINE: {
      wrapper: "border-amber-200 bg-amber-50/95",
      iconColor: "text-amber-600",
      titleColor: "text-amber-900",
      barColor: "bg-amber-500",
      label: prediction.failure_predicted
        ? "Borderline Failure Risk!"
        : "Borderline Risk — Near Threshold",
      Icon: AlertTriangle,
    },
    FAILURE: {
      wrapper: "border-[#f6c4c4] bg-[#fdecec]",
      iconColor: "text-[#e11d48]",
      titleColor: "text-[#be123c]",
      barColor: "bg-[#e11d48]",
      label: "Failure Predicted!",
      Icon: AlertTriangle,
    },
  }[prediction.status];

  const { Icon } = styleMap;

  return (
    <div className={cn("rounded-2xl border px-6 py-4 shadow-sm", styleMap.wrapper)}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <Icon className={cn("h-10 w-10 shrink-0", styleMap.iconColor)} />
          <div>
            <h2 className={cn("text-xl font-bold tracking-tight sm:text-2xl", styleMap.titleColor)}>
              {styleMap.label}
            </h2>
            <p className="text-sm font-medium text-slate-700 sm:text-base">
              Probability:{" "}
              <span className="font-semibold tabular-nums">{probPct}%</span>{" "}
              <span className="text-slate-600">(Threshold: {thresholdPct}%)</span>
            </p>
          </div>
        </div>

        {/* Compact threshold visual bar */}
        <div className="w-full sm:w-56">
          <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-white/90 ring-1 ring-slate-200/80">
            <div
              className={cn("h-full rounded-full transition-all duration-300", styleMap.barColor)}
              style={{ width: `${Math.min(100, Math.max(3, Number(probPct)))}%` }}
            />
            <div
              title={`Threshold (${thresholdPct}%)`}
              className="absolute inset-y-0 w-0.5 bg-slate-900"
              style={{ left: `${Math.min(99, Math.max(1, Number(thresholdPct)))}%` }}
            />
          </div>
          <div className="mt-1 flex justify-between text-[11px] tabular-nums text-slate-500">
            <span>0%</span>
            <span>Cut-off {thresholdPct}%</span>
            <span>100%</span>
          </div>
        </div>
      </div>
    </div>
  );
}
