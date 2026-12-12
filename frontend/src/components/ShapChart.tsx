import { useState } from "react";
import { BarChart2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { ShapFeature, ShapOutput } from "@/types/api";

interface ShapChartProps {
  shap: ShapOutput;
  failureType: string | null;
}

export function ShapChart({ shap, failureType }: ShapChartProps) {
  const hasStage2 = shap.stage2 !== null && shap.stage2.top_features.length > 0;
  const [stage, setStage] = useState<"stage1" | "stage2">("stage1");
  const activeStage = stage === "stage2" && hasStage2 ? "stage2" : "stage1";
  const stageData = activeStage === "stage2" && shap.stage2 ? shap.stage2 : shap.stage1;
  const items: ShapFeature[] = stageData.top_features;
  const targetLabel =
    activeStage === "stage2" ? stageData.target || failureType || "Predicted Failure" : stageData.target || "Failure";
  const maxImpact = Math.max(...items.map((i) => Math.abs(i.impact)), 0.01);

  return (
    <Card className="flex h-full flex-col rounded-2xl border-slate-200 bg-white shadow-sm">
      <CardContent className="flex flex-1 flex-col justify-between p-5">
        <div className="space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <BarChart2 className="h-5 w-5 text-[#1a73e8]" />
              <h3 className="text-base font-bold text-slate-900">Why this Prediction?</h3>
            </div>
            {hasStage2 && (
              <div className="inline-flex rounded-lg border bg-slate-100 p-0.5 text-[11px] font-medium">
                <button
                  type="button"
                  onClick={() => setStage("stage1")}
                  className={cn(
                    "rounded-md px-2 py-0.5 transition-colors",
                    activeStage === "stage1" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"
                  )}
                >
                  Stage 1
                </button>
                <button
                  type="button"
                  onClick={() => setStage("stage2")}
                  className={cn(
                    "rounded-md px-2 py-0.5 transition-colors",
                    activeStage === "stage2" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"
                  )}
                >
                  Stage 2
                </button>
              </div>
            )}
          </div>

          {activeStage === "stage2" && targetLabel && (
            <p className="text-xs text-muted-foreground">
              Drivers for <span className="font-medium text-slate-700">{targetLabel}</span>
            </p>
          )}

          <ol className="space-y-2.5 pt-1">
            {items.map((item, idx) => {
              const increases = item.direction === "increases";
              const absImpact = Math.abs(item.impact);
              const widthPct = Math.max(10, Math.round((absImpact / maxImpact) * 100));
              const directionTitle = `${item.direction} the likelihood of ${targetLabel}`;
              return (
                <li key={item.feature} className="space-y-1" title={directionTitle}>
                  <div className="flex items-center justify-between gap-2 text-sm text-slate-800">
                    <span className="font-medium">
                      {idx + 1}. {item.feature} –{" "}
                      <span className="tabular-nums text-slate-700">
                        {item.value}
                        {item.unit ? ` ${item.unit}` : ""}
                      </span>{" "}
                      <span
                        className={cn(
                          "font-semibold",
                          increases ? "text-rose-600" : "text-emerald-600"
                        )}
                      >
                        ({increases ? "↑" : "↓"})
                      </span>
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">
                      {item.impact > 0 ? "+" : ""}
                      {item.impact.toFixed(2)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={cn(
                        "h-full rounded-full transition-all",
                        increases ? "bg-rose-500/80" : "bg-emerald-500/80"
                      )}
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                </li>
              );
            })}
          </ol>
        </div>

        <p className="mt-4 text-[11px] text-slate-400">
          ↑ increases the likelihood of {targetLabel} · ↓ decreases the likelihood of {targetLabel}
        </p>
      </CardContent>
    </Card>
  );
}
