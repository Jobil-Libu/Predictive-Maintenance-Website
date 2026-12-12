import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, Wrench, Zap } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Select } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";
import { StatusBanner } from "@/components/StatusBanner";
import { ShapChart } from "@/components/ShapChart";
import { GenAiPanel } from "@/components/GenAiPanel";
import { runPrediction } from "@/lib/api";
import type {
  AppMetadata,
  PredictResponse,
  ProductType,
  SensorReadings,
} from "@/types/api";

interface PredictPageProps {
  metadata: AppMetadata;
  useAi: boolean;
  initialInputs?: SensorReadings | null;
  onRecordHistory: (inputs: SensorReadings, response: PredictResponse, presetName?: string) => void;
}

const DEFAULT_READINGS: SensorReadings = {
  type: "M",
  air_temp_k: 300,
  process_temp_k: 310,
  rotational_speed_rpm: 1500,
  torque_nm: 40,
  tool_wear_min: 100,
};

type NumericKey = keyof Omit<SensorReadings, "type">;

const NUMERIC_ORDER: NumericKey[] = [
  "air_temp_k",
  "process_temp_k",
  "rotational_speed_rpm",
  "torque_nm",
  "tool_wear_min",
];

function shortFailureLabel(failureType: string | null): string {
  if (!failureType) return "No Failure";
  return failureType.replace(/\s+Failure$/i, "");
}

export function PredictPage({
  metadata,
  useAi,
  initialInputs,
  onRecordHistory,
}: PredictPageProps) {
  const [readings, setReadings] = useState<SensorReadings>(initialInputs ?? DEFAULT_READINGS);
  const [selectedPreset, setSelectedPreset] = useState<string>("");
  const [status, setStatus] = useState<"empty" | "loading" | "success" | "error">("empty");
  const [result, setResult] = useState<PredictResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [regenerating, setRegenerating] = useState(false);

  useEffect(() => {
    if (initialInputs) {
      setReadings(initialInputs);
      setSelectedPreset("");
    }
  }, [initialInputs]);

  const liveWarnings = useMemo(() => {
    const warnings: string[] = [];
    for (const key of NUMERIC_ORDER) {
      const spec = metadata.sensors[key];
      const val = readings[key];
      if (Number.isNaN(val)) {
        warnings.push(`${spec.label} must be a valid number.`);
      } else if (val < spec.min || val > spec.max) {
        warnings.push(
          `${spec.label} (${val} ${spec.unit}) is outside training range [${spec.min}–${spec.max} ${spec.unit}]; model may be unreliable.`
        );
      }
    }
    if (
      !Number.isNaN(readings.process_temp_k) &&
      !Number.isNaN(readings.air_temp_k) &&
      readings.process_temp_k < readings.air_temp_k
    ) {
      warnings.push("Process temperature is below air temperature.");
    }
    return warnings;
  }, [readings, metadata.sensors]);

  const handlePresetChange = (presetKey: string) => {
    setSelectedPreset(presetKey);
    const preset = metadata.presets[presetKey];
    if (preset) {
      setReadings({ ...preset.inputs });
    }
  };

  const handleNumberChange = (key: NumericKey, raw: string) => {
    const num = raw === "" ? Number.NaN : Number(raw);
    setSelectedPreset("");
    setReadings((prev) => ({ ...prev, [key]: num }));
  };

  const handlePredict = async (e?: React.FormEvent) => {
    e?.preventDefault();
    for (const key of NUMERIC_ORDER) {
      if (Number.isNaN(readings[key])) {
        setStatus("error");
        setErrorMsg(`Please enter a valid number for ${metadata.sensors[key].label}.`);
        return;
      }
    }

    setStatus("loading");
    setErrorMsg(null);
    try {
      const data = await runPrediction(readings, { useAi });
      setResult(data);
      setStatus("success");
      onRecordHistory(readings, data, selectedPreset || undefined);
    } catch (err) {
      setStatus("error");
      setErrorMsg(err instanceof Error ? err.message : "Prediction request failed.");
    }
  };

  const handleRegenerate = async () => {
    if (!result) return;
    setRegenerating(true);
    try {
      const data = await runPrediction(readings, { useAi, forceRegenerate: true });
      setResult(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to regenerate explanation.");
    } finally {
      setRegenerating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Input Card matching top-right panel of mockup */}
      <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
        <CardContent className="p-6 sm:p-8">
          <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#1a73e8]">
                <Zap className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight text-[#0d2d62] sm:text-2xl">
                  Machine Prediction
                </h1>
                <p className="text-sm text-slate-500">
                  Enter machine sensor values to predict failure.
                </p>
              </div>
            </div>

            <div className="w-full sm:w-64 space-y-1.5">
              <Select
                id="preset-select"
                aria-label="Load example preset"
                value={selectedPreset}
                onChange={(e) => handlePresetChange(e.target.value)}
                className="h-9 bg-slate-50 text-xs font-medium text-slate-700"
              >
                <option value="">Load example preset…</option>
                {Object.entries(metadata.presets).map(([key, preset]) => (
                  <option key={key} value={key}>
                    {key} — {preset.label}
                    {!preset.pipeline_correct ? " (Known miss)" : ""}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          {selectedPreset &&
            metadata.presets[selectedPreset] &&
            !metadata.presets[selectedPreset].pipeline_correct && (
              <Alert variant="warning" className="mb-5 flex flex-wrap items-center gap-2 text-xs">
                <Badge variant="warning">Known miss: the model does not detect this case</Badge>
                <span>
                  This example is shown with the real model output ({metadata.presets[selectedPreset].predicted_type || "not flagged"}) rather than a hidden or faked result.
                </span>
              </Alert>
            )}

          <form onSubmit={handlePredict} className="space-y-5">
            {/* 2-column sensor grid matching mockup */}
            <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="type-select" className="text-sm font-semibold text-slate-800">
                  Type
                </label>
                <Select
                  id="type-select"
                  value={readings.type}
                  onChange={(e) => {
                    setSelectedPreset("");
                    setReadings((prev) => ({
                      ...prev,
                      type: e.target.value as ProductType,
                    }));
                  }}
                >
                  {metadata.product_types.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </Select>
              </div>

              {NUMERIC_ORDER.map((key) => {
                const spec = metadata.sensors[key];
                const val = readings[key];
                const outOfRange = !Number.isNaN(val) && (val < spec.min || val > spec.max);
                return (
                  <div key={key} className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label htmlFor={key} className="text-sm font-semibold text-slate-800">
                        {spec.label} ({spec.unit})
                      </label>
                      <span className="text-[11px] tabular-nums text-slate-400">
                        {spec.min}–{spec.max}
                      </span>
                    </div>
                    <Input
                      id={key}
                      type="number"
                      step={spec.step}
                      value={Number.isNaN(val) ? "" : val}
                      onChange={(e) => handleNumberChange(key, e.target.value)}
                      className={outOfRange ? "border-amber-400 focus-visible:ring-amber-400" : ""}
                    />
                  </div>
                );
              })}
            </div>

            {liveWarnings.length > 0 && (
              <Alert variant="warning" className="space-y-1 text-xs">
                <div className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  Input Range Notice
                </div>
                <ul className="list-disc space-y-0.5 pl-4">
                  {liveWarnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </Alert>
            )}

            <Button
              type="submit"
              size="lg"
              disabled={status === "loading"}
              className="w-full rounded-xl bg-[#1a73e8] text-sm font-semibold shadow-md shadow-blue-500/20 hover:bg-[#1562c8]"
            >
              {status === "loading" ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Running Prediction…
                </>
              ) : (
                "Predict Machine Failure"
              )}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Error State */}
      {status === "error" && (
        <Alert variant="danger" className="rounded-2xl space-y-1">
          <p className="font-semibold">Unable to complete prediction</p>
          <p className="text-xs">{errorMsg}</p>
        </Alert>
      )}

      {/* Results Layout matching bottom panel of mockup */}
      {status === "success" && result && (
        <div className="space-y-5">
          {errorMsg && (
            <Alert variant="danger" className="text-xs">
              {errorMsg}
            </Alert>
          )}

          {/* Full-width Status Banner */}
          <StatusBanner prediction={result.prediction} />

          {/* 3-Column Results Row */}
          <div className="grid gap-5 lg:grid-cols-3">
            {/* Card 1: Failure Type */}
            <Card className="flex h-full flex-col justify-center rounded-2xl border-slate-200 bg-white shadow-sm">
              <CardContent className="flex items-center gap-4 p-6">
                {result.prediction.failure_predicted ? (
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-rose-50 text-[#e11d48]">
                    <Wrench className="h-8 w-8" />
                  </div>
                ) : (
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
                    <CheckCircle2 className="h-8 w-8" />
                  </div>
                )}

                <div className="space-y-1">
                  <p className="text-sm font-medium text-slate-500">Failure Type</p>
                  <p className="text-2xl font-bold tracking-tight text-slate-900">
                    {shortFailureLabel(result.prediction.failure_type)}
                  </p>
                  {result.prediction.confidence !== null ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-medium text-slate-700">
                        Confidence:{" "}
                        <span className="tabular-nums font-semibold">
                          {(result.prediction.confidence * 100).toFixed(1)}%
                        </span>
                      </p>
                      {result.prediction.low_confidence && (
                        <Badge variant="warning">Low confidence</Badge>
                      )}
                    </div>
                  ) : (
                    <p className="text-sm text-emerald-700">Healthy operating margin</p>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* Card 2: Why this Prediction? */}
            <ShapChart
              shap={result.shap}
              failureType={result.prediction.failure_type}
            />

            {/* Card 3: AI Maintenance Recommendations */}
            <GenAiPanel
              genai={result.genai}
              cached={result.cached}
              regenerating={regenerating}
              onRegenerate={handleRegenerate}
            />
          </div>
        </div>
      )}
    </div>
  );
}
