import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Image as ImageIcon, Layers } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { fetchModelInfo } from "@/lib/api";
import type { ModelInfoResponse, PerClassMetrics } from "@/types/api";

const PLOT_ITEMS = [
  { file: "stage1_comparison.png", title: "Stage 1 Model Comparison" },
  { file: "stage2_comparison.png", title: "Stage 2 Model Comparison" },
  { file: "stage1_confusion_matrix.png", title: "Stage 1 Confusion Matrix" },
  { file: "stage2_confusion_matrix.png", title: "Stage 2 Confusion Matrix" },
  { file: "end_to_end_confusion_matrix.png", title: "End-to-End Confusion Matrix" },
] as const;

function ConfusionTable({ title, labels, matrix }: { title: string; labels: string[]; matrix: number[][] }) {
  return (
    <div className="space-y-2">
      <h4 className="text-sm font-semibold text-slate-900">{title}</h4>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="border-b px-3 py-2 text-left font-medium">Actual \ Predicted</th>
              {labels.map((lbl) => (
                <th key={lbl} className="border-b px-3 py-2 text-right font-medium">
                  {lbl}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {matrix.map((row, rIdx) => (
              <tr key={labels[rIdx]} className="border-b last:border-b-0">
                <td className="bg-slate-50/50 px-3 py-2 font-medium text-slate-800">
                  {labels[rIdx]}
                </td>
                {row.map((val, cIdx) => {
                  const isDiag = rIdx === cIdx;
                  return (
                    <td
                      key={cIdx}
                      className={`px-3 py-2 text-right tabular-nums ${
                        isDiag ? "bg-emerald-50/70 font-semibold text-emerald-800" : "text-slate-600"
                      }`}
                    >
                      {val}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function PlotCard({ file, title }: { file: string; title: string }) {
  const [missing, setMissing] = useState(false);

  return (
    <div className="overflow-hidden rounded-xl border bg-slate-50/60">
      <div className="border-b bg-white px-3.5 py-2">
        <p className="text-xs font-semibold text-slate-800">{title}</p>
      </div>
      {missing ? (
        <div className="flex h-48 flex-col items-center justify-center gap-1.5 p-4 text-center text-xs text-slate-500">
          <ImageIcon className="h-5 w-5 text-slate-400" />
          <span>{file} not found in public/plots/</span>
        </div>
      ) : (
        <img
          src={`/plots/${file}`}
          alt={title}
          onError={() => setMissing(true)}
          className="h-auto w-full bg-white object-contain"
        />
      )}
    </div>
  );
}

export function ModelInfoPage({ initialData = null }: { initialData?: ModelInfoResponse | null } = {}) {
  const [info, setInfo] = useState<ModelInfoResponse | null>(initialData);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialData) return;
    fetchModelInfo()
      .then(setInfo)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load model info"));
  }, [initialData]);

  if (error) {
    return (
      <Alert variant="danger">
        <p className="font-semibold">Could not load Model Information</p>
        <p className="text-xs">{error}</p>
      </Alert>
    );
  }

  if (!info) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-64 animate-pulse rounded bg-slate-200" />
        <div className="h-48 w-full animate-pulse rounded-xl bg-slate-100" />
      </div>
    );
  }

  const threshold = info.settings.threshold;
  const perClassEntries = info.end_to_end.labels
    .map((label) => {
      const entry = info.end_to_end.per_class[label];
      if (!entry || typeof entry === "number") return null;
      return { label, metrics: entry as PerClassMetrics };
    })
    .filter((item): item is { label: string; metrics: PerClassMetrics } => item !== null);

  const weakestClass = perClassEntries.reduce<{ label: string; metrics: PerClassMetrics } | null>(
    (lowest, current) => {
      if (!lowest || current.metrics.recall < lowest.metrics.recall) {
        return current;
      }
      return lowest;
    },
    null
  );

  const weightedAvg = info.end_to_end.per_class["weighted avg"];
  const totalTestRows =
    weightedAvg && typeof weightedAvg !== "number"
      ? Math.round(weightedAvg.support)
      : perClassEntries.reduce((sum, item) => sum + Math.round(item.metrics.support), 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">Model Information</h1>
        <p className="text-sm text-slate-300">
          Two-stage architecture, candidate comparisons, decision threshold rationale, and known limitations.
        </p>
      </div>

      {/* Selected Models & Threshold */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Stage 1 (Binary Failure)</CardDescription>
            <CardTitle className="text-sm">{info.stage1.selected_model}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Test PR-AUC {info.stage1.tuned_threshold_test.pr_auc.toFixed(4)} · ROC-AUC{" "}
            {info.stage1.tuned_threshold_test.roc_auc.toFixed(4)} · F1{" "}
            {info.stage1.tuned_threshold_test.f1.toFixed(4)}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Stage 2 (Failure Mode)</CardDescription>
            <CardTitle className="text-sm">{info.stage2.selected_model}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Stage 2 standalone accuracy {(info.end_to_end.stage2_alone_accuracy * 100).toFixed(1)}% ·
            On caught failures {(info.end_to_end.stage2_accuracy_on_caught * 100).toFixed(1)}%
          </CardContent>
        </Card>
        <Card className="border-primary/20 bg-primary/[0.03]">
          <CardHeader className="pb-2">
            <CardDescription>Decision Threshold</CardDescription>
            <CardTitle className="text-xl tabular-nums text-primary">
              {(threshold * 100).toFixed(1)}% ({threshold.toFixed(4)})
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-slate-700">
            chosen on training data to favour finding failures: maximises the F2 score
          </CardContent>
        </Card>
      </div>

      {/* Method Diagram */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-primary" />
            Two-Stage Method Summary
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col items-stretch gap-3 text-xs sm:flex-row sm:items-center">
            <div className="flex-1 rounded-lg border bg-slate-50 p-3 font-medium text-slate-800">
              Raw Sensor Row (6 features)
            </div>
            <span className="text-center font-bold text-slate-400">→</span>
            <div className="flex-1 rounded-lg border bg-slate-50 p-3">
              <p className="font-semibold text-slate-900">Stage 1: Failure Detector</p>
              <p className="text-muted-foreground">Outputs P(failure) vs {threshold.toFixed(4)} cut-off</p>
            </div>
            <span className="text-center font-bold text-slate-400">→</span>
            <div className="flex-1 rounded-lg border bg-slate-50 p-3">
              <p className="font-semibold text-slate-900">Stage 2: Type Classifier</p>
              <p className="text-muted-foreground">Runs only if Stage 1 ≥ {threshold.toFixed(4)}</p>
            </div>
            <span className="text-center font-bold text-slate-400">→</span>
            <div className="flex-1 rounded-lg border bg-slate-50 p-3">
              <p className="font-semibold text-slate-900">SHAP + GenAI</p>
              <p className="text-muted-foreground">Top 3 drivers & maintenance plan</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Comparison Tables */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Stage 1 Model Comparison</CardTitle>
            <CardDescription>Binary failure detection metrics on validation and test splits.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="border-b px-3 py-2 text-left font-medium">Model</th>
                    <th className="border-b px-2.5 py-2 text-right font-medium">CV PR-AUC</th>
                    <th className="border-b px-2.5 py-2 text-right font-medium">Precision</th>
                    <th className="border-b px-2.5 py-2 text-right font-medium">Recall</th>
                    <th className="border-b px-2.5 py-2 text-right font-medium">F1</th>
                    <th className="border-b px-2.5 py-2 text-right font-medium">ROC-AUC</th>
                    <th className="border-b px-2.5 py-2 text-right font-medium">Test PR-AUC</th>
                  </tr>
                </thead>
                <tbody>
                  {info.stage1.comparison.map((row) => {
                    const selected = row.Model === info.stage1.selected_model;
                    return (
                      <tr
                        key={row.Model}
                        className={`border-b last:border-b-0 ${selected ? "bg-primary/[0.05]" : ""}`}
                      >
                        <td className="px-3 py-2 font-medium text-slate-900">
                          <span className="flex items-center gap-1.5">
                            {selected && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-primary" />}
                            <span>{row.Model}</span>
                            {selected && <Badge variant="default">Selected</Badge>}
                          </span>
                        </td>
                        <td className="px-2.5 py-2 text-right tabular-nums">{row["CV PR-AUC"].toFixed(4)}</td>
                        <td className="px-2.5 py-2 text-right tabular-nums">{row.Precision.toFixed(4)}</td>
                        <td className="px-2.5 py-2 text-right tabular-nums">{row.Recall.toFixed(4)}</td>
                        <td className="px-2.5 py-2 text-right tabular-nums">{row["F1 Score"].toFixed(4)}</td>
                        <td className="px-2.5 py-2 text-right tabular-nums">{row["ROC-AUC"].toFixed(4)}</td>
                        <td className="px-2.5 py-2 text-right tabular-nums">{row["Test PR-AUC"].toFixed(4)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Stage 2 Model Comparison</CardTitle>
            <CardDescription>Multi-class failure mode metrics across candidate classifiers.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="border-b px-3 py-2 text-left font-medium">Model</th>
                    <th className="border-b px-2 py-2 text-right font-medium">CV Macro-F1</th>
                    <th className="border-b px-2 py-2 text-right font-medium">Test Acc</th>
                    <th className="border-b px-2 py-2 text-right font-medium">Test Macro-F1</th>
                    <th className="border-b px-2 py-2 text-right font-medium">Heat Rec.</th>
                    <th className="border-b px-2 py-2 text-right font-medium">Overstrain Rec.</th>
                    <th className="border-b px-2 py-2 text-right font-medium">Power Rec.</th>
                    <th className="border-b px-2 py-2 text-right font-medium">Tool Wear Rec.</th>
                  </tr>
                </thead>
                <tbody>
                  {info.stage2.comparison.map((row) => {
                    const selected = row.Model === info.stage2.selected_model;
                    return (
                      <tr
                        key={row.Model}
                        className={`border-b last:border-b-0 ${selected ? "bg-primary/[0.05]" : ""}`}
                      >
                        <td className="px-3 py-2 font-medium text-slate-900">
                          <span className="flex items-center gap-1.5">
                            {selected && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-primary" />}
                            <span>{row.Model}</span>
                            {selected && <Badge variant="default">Selected</Badge>}
                          </span>
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums">
                          {row["CV Macro-F1"].toFixed(4)} ± {row["CV Std"].toFixed(4)}
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums">{row["Test Accuracy"].toFixed(4)}</td>
                        <td className="px-2 py-2 text-right tabular-nums">{row["Test Macro-F1"].toFixed(4)}</td>
                        <td className="px-2 py-2 text-right tabular-nums">
                          {row["Recall - Heat Dissipation"].toFixed(4)}
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums">
                          {row["Recall - Overstrain"].toFixed(4)}
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums">{row["Recall - Power"].toFixed(4)}</td>
                        <td className="px-2 py-2 text-right tabular-nums">
                          {row["Recall - Tool Wear"].toFixed(4)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* End-to-End Results, Confusion Matrices & Per-Class Metrics */}
      <Card>
        <CardHeader>
          <CardTitle>Confusion Matrices & End-to-End Per-Class Results</CardTitle>
          <CardDescription>
            Evaluated on {totalTestRows} held-out test rows ({info.end_to_end.real_failures} real failures).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <ConfusionTable
              title="Stage 1 Confusion Matrix"
              labels={info.stage1.confusion_matrix.labels}
              matrix={info.stage1.confusion_matrix.matrix}
            />
            <ConfusionTable
              title="End-to-End 5-Class Confusion Matrix"
              labels={info.end_to_end.labels}
              matrix={info.end_to_end.confusion_matrix}
            />
          </div>

          <div className="space-y-2">
            <h4 className="text-sm font-semibold text-slate-900">End-to-End Per-Class Metrics</h4>
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="border-b px-3 py-2 text-left font-medium">Class</th>
                    <th className="border-b px-3 py-2 text-right font-medium">Precision</th>
                    <th className="border-b px-3 py-2 text-right font-medium">Recall</th>
                    <th className="border-b px-3 py-2 text-right font-medium">Support</th>
                  </tr>
                </thead>
                <tbody>
                  {perClassEntries.map(({ label, metrics }) => (
                    <tr key={label} className="border-b last:border-b-0">
                      <td className="px-3 py-2 font-medium text-slate-900">{label}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{(metrics.precision * 100).toFixed(1)}%</td>
                      <td className="px-3 py-2 text-right tabular-nums">{(metrics.recall * 100).toFixed(1)}%</td>
                      <td className="px-3 py-2 text-right tabular-nums">{Math.round(metrics.support)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Plots Section */}
      <Card>
        <CardHeader>
          <CardTitle>Plots</CardTitle>
          <CardDescription>Evaluation plots exported from the training notebook.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {PLOT_ITEMS.map((plot) => (
              <PlotCard key={plot.file} file={plot.file} title={plot.title} />
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Limitations Box */}
      <Alert variant="warning" className="space-y-3 p-5">
        <div className="flex items-center gap-2 text-base font-semibold">
          <AlertTriangle className="h-5 w-5 text-amber-700" />
          Known Limitations & Scope
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-amber-200/80 bg-white/70 p-3">
            <p className="text-xs font-semibold text-amber-950">Synthetic Benchmark Dataset</p>
            <p className="mt-1 text-xs leading-relaxed text-amber-900/90">
              Models are trained on a synthetic predictive maintenance dataset rather than live factory telemetry.
            </p>
          </div>
          <div className="rounded-lg border border-amber-200/80 bg-white/70 p-3">
            <p className="text-xs font-semibold text-amber-950">Missed Failures & False Alarms</p>
            <p className="mt-1 text-xs leading-relaxed text-amber-900/90">
              Stage 1 missed {info.end_to_end.missed_by_stage1} of {info.end_to_end.real_failures} real failures
              and raised {info.end_to_end.false_alarms} false alarms on the test split.
            </p>
          </div>
          <div className="rounded-lg border border-amber-200/80 bg-white/70 p-3">
            <p className="text-xs font-semibold text-amber-950">End-to-End Type Identification Share</p>
            <p className="mt-1 text-xs leading-relaxed text-amber-900/90">
              {(info.end_to_end.correct_type_end_to_end * 100).toFixed(1)}% of real failures were assigned the
              correct failure type end to end.
            </p>
          </div>
          {weakestClass && (
            <div className="rounded-lg border border-amber-200/80 bg-white/70 p-3">
              <p className="text-xs font-semibold text-amber-950">
                Weakest Class: {weakestClass.label}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-amber-900/90">
                Lowest per-class recall at {(weakestClass.metrics.recall * 100).toFixed(1)}% with a small test
                support of {Math.round(weakestClass.metrics.support)} rows (out of {totalTestRows} test rows and{" "}
                {info.end_to_end.real_failures} real failures).
              </p>
            </div>
          )}
        </div>
      </Alert>
    </div>
  );
}
