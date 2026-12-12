import { CheckCircle2, RefreshCw, Sparkles } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import type { GenAiOutput } from "@/types/api";

interface GenAiPanelProps {
  genai: GenAiOutput;
  cached: boolean;
  regenerating: boolean;
  onRegenerate: () => void;
}

export function GenAiPanel({
  genai,
  cached,
  regenerating,
  onRegenerate,
}: GenAiPanelProps) {
  return (
    <Card className="flex h-full flex-col rounded-2xl border-[#c7dcfa] bg-[#eef5ff] shadow-sm">
      <CardContent className="flex flex-1 flex-col justify-between space-y-3 p-5">
        <div className="space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 shrink-0 text-[#1a73e8]" />
              <h3 className="text-base font-bold text-slate-900">
                AI Maintenance Recommendations
              </h3>
            </div>
            <button
              type="button"
              onClick={onRegenerate}
              disabled={regenerating}
              title="Regenerate AI explanation"
              className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-white/80 px-2 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:bg-white disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${regenerating ? "animate-spin" : ""}`} />
              <span>{regenerating ? "…" : "Regenerate"}</span>
            </button>
          </div>

          {regenerating ? (
            <div className="space-y-2 py-2" aria-busy="true">
              <div className="h-3.5 w-5/6 animate-pulse rounded bg-blue-200/70" />
              <div className="h-3.5 w-3/4 animate-pulse rounded bg-blue-200/70" />
              <div className="h-3.5 w-4/5 animate-pulse rounded bg-blue-200/70" />
            </div>
          ) : (
            <>
              <ul className="space-y-2 pt-0.5 text-sm text-slate-800">
                {genai.troubleshooting_steps.map((step, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    <span className="leading-snug">{step}</span>
                  </li>
                ))}
              </ul>

              <details className="rounded-lg border border-blue-200/70 bg-white/70 px-3 py-2 text-xs text-slate-700">
                <summary className="cursor-pointer font-medium text-slate-800">
                  Summary, Likely Cause & Preventive Actions
                </summary>
                <div className="mt-2 space-y-2 leading-relaxed">
                  <p>
                    <strong>Summary:</strong> {genai.summary}
                  </p>
                  <p>
                    <strong>Likely Cause:</strong> {genai.likely_cause}
                  </p>
                  {genai.preventive_actions.length > 0 && (
                    <div>
                      <strong>Preventive Actions:</strong>
                      <ul className="mt-1 list-disc pl-4">
                        {genai.preventive_actions.map((act, idx) => (
                          <li key={idx}>{act}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </details>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-500">
          <div className="flex items-center gap-1.5">
            <Badge variant={genai.source === "ai" ? "default" : "secondary"}>
              {genai.source === "ai" ? "GenAI" : "Template Fallback"}
            </Badge>
            {cached && <Badge variant="outline">Cached</Badge>}
          </div>
          {genai.notice && <span className="truncate max-w-[230px]" title={genai.notice}>{genai.notice}</span>}
        </div>
      </CardContent>
    </Card>
  );
}
