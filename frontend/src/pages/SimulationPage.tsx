import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Eye,
  Flame,
  Loader2,
  Minus,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Snowflake,
  Sparkles,
  Square,
  WifiOff,
} from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Select } from "@/components/ui/input";
import { CncMachine3D } from "@/components/CncMachine3D";
import { ShapChart } from "@/components/ShapChart";
import { fetchSimulationProfile, runPrediction } from "@/lib/api";
import {
  SENSOR_STEPS,
  stepAutomaticReadings,
  type NumericSensorKey,
  type SimulationScenario,
} from "@/lib/simulation";
import { useSimulationStore } from "@/store/simulationStore";
import type {
  AppMetadata,
  ProductType,
  SensorReadings,
  SimulationProfile,
} from "@/types/api";

interface SimulationPageProps {
  metadata: AppMetadata;
  useAi: boolean;
}

const NUMERIC_KEYS: NumericSensorKey[] = [
  "air_temp_k",
  "process_temp_k",
  "rotational_speed_rpm",
  "torque_nm",
  "tool_wear_min",
];

const SCENARIO_LABELS: Record<SimulationScenario, string> = {
  normal: "Normal operation",
  thermal_load: "Thermal load",
  mechanical_load: "Mechanical load",
  tool_wear: "Tool wear",
};

export function SimulationPage({ metadata, useAi }: SimulationPageProps) {
  const [profile, setProfile] = useState<SimulationProfile | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [fps, setFps] = useState<number | null>(null);

  const readings = useSimulationStore((s) => s.readings);
  const isRunning = useSimulationStore((s) => s.isRunning);
  const autoMode = useSimulationStore((s) => s.autoMode);
  const scenario = useSimulationStore((s) => s.scenario);
  const wearRate = useSimulationStore((s) => s.wearRate);
  const viewMode = useSimulationStore((s) => s.viewMode);
  const selectedPreset = useSimulationStore((s) => s.selectedPreset);
  const highlightedPart = useSimulationStore((s) => s.highlightedPart);
  const cameraResetNonce = useSimulationStore((s) => s.cameraResetNonce);

  const prediction = useSimulationStore((s) => s.prediction);
  const isPending = useSimulationStore((s) => s.isPending);
  const lastUpdated = useSimulationStore((s) => s.lastUpdated);
  const connectionProblem = useSimulationStore((s) => s.connectionProblem);
  const history = useSimulationStore((s) => s.history);
  const requestCount = useSimulationStore((s) => s.requestCount);

  const explanation = useSimulationStore((s) => s.explanation);
  const explanationAt = useSimulationStore((s) => s.explanationAt);
  const explanationOutdated = useSimulationStore((s) => s.explanationOutdated);
  const explaining = useSimulationStore((s) => s.explaining);
  const explainError = useSimulationStore((s) => s.explainError);

  const initNormal = useSimulationStore((s) => s.initNormal);
  const setMachineType = useSimulationStore((s) => s.setMachineType);
  const setSingleSensor = useSimulationStore((s) => s.setSingleSensor);
  const applyPreset = useSimulationStore((s) => s.applyPreset);
  const setAutoReadings = useSimulationStore((s) => s.setAutoReadings);
  const setIsRunning = useSimulationStore((s) => s.setIsRunning);
  const setAutoMode = useSimulationStore((s) => s.setAutoMode);
  const freezeHere = useSimulationStore((s) => s.freezeHere);
  const setScenario = useSimulationStore((s) => s.setScenario);
  const setWearRate = useSimulationStore((s) => s.setWearRate);
  const setViewMode = useSimulationStore((s) => s.setViewMode);
  const setHighlightedPart = useSimulationStore((s) => s.setHighlightedPart);
  const triggerCameraReset = useSimulationStore((s) => s.triggerCameraReset);
  const setPending = useSimulationStore((s) => s.setPending);
  const incrementRequestCount = useSimulationStore((s) => s.incrementRequestCount);
  const recordPrediction = useSimulationStore((s) => s.recordPrediction);
  const setConnectionProblem = useSimulationStore((s) => s.setConnectionProblem);
  const setExplaining = useSimulationStore((s) => s.setExplaining);
  const setExplanationResult = useSimulationStore((s) => s.setExplanationResult);
  const setExplainError = useSimulationStore((s) => s.setExplainError);
  const resetAll = useSimulationStore((s) => s.resetAll);

  const bounds = useMemo<Record<NumericSensorKey, { min: number; max: number }>>(
    () => ({
      air_temp_k: { min: metadata.sensors.air_temp_k.min, max: metadata.sensors.air_temp_k.max },
      process_temp_k: {
        min: metadata.sensors.process_temp_k.min,
        max: metadata.sensors.process_temp_k.max,
      },
      rotational_speed_rpm: {
        min: metadata.sensors.rotational_speed_rpm.min,
        max: metadata.sensors.rotational_speed_rpm.max,
      },
      torque_nm: { min: metadata.sensors.torque_nm.min, max: metadata.sensors.torque_nm.max },
      tool_wear_min: {
        min: metadata.sensors.tool_wear_min.min,
        max: metadata.sensors.tool_wear_min.max,
      },
    }),
    [metadata.sensors]
  );

  const normalInputs = useMemo<SensorReadings>(
    () => metadata.presets.Normal?.inputs ?? readings,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [metadata.presets]
  );

  const timerRef = useRef<number | null>(null);
  const debounceRef = useRef<number | null>(null);
  const inFlightRef = useRef<boolean>(false);
  const abortRef = useRef<AbortController | null>(null);
  const seqRef = useRef<number>(0);
  const initializedRef = useRef<boolean>(false);

  // Load simulation profile & initialize to fixed Normal preset once
  useEffect(() => {
    let active = true;
    fetchSimulationProfile()
      .then((prof) => {
        if (!active) return;
        setProfile(prof);
      })
      .catch((err) => {
        if (!active) return;
        setProfileError(err instanceof Error ? err.message : "Failed to load simulation profile");
      });

    if (!initializedRef.current && metadata.presets.Normal) {
      initializedRef.current = true;
      initNormal(metadata.presets.Normal.inputs);
    }

    return () => {
      active = false;
    };
  }, [initNormal, metadata.presets]);

  const sendPrediction = useCallback(
    async (snapshot: SensorReadings, cancelPrevious: boolean) => {
      if (cancelPrevious && abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
        inFlightRef.current = false;
      }
      if (inFlightRef.current) {
        return;
      }

      const controller = new AbortController();
      abortRef.current = controller;
      inFlightRef.current = true;
      setPending(true);
      incrementRequestCount();
      const seq = ++seqRef.current;

      try {
        const res = await runPrediction(snapshot, {
          useAi: false,
          signal: controller.signal,
        });
        if (seq !== seqRef.current) return;
        recordPrediction(res.prediction);
      } catch (err) {
        if (controller.signal.aborted) return;
        setConnectionProblem(
          err instanceof Error ? err.message : "Connection problem reaching prediction API."
        );
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
        inFlightRef.current = false;
      }
    },
    [incrementRequestCount, recordPrediction, setConnectionProblem, setPending]
  );

  // Manual mode: predict once on load and on input changes (300ms debounce). Never poll.
  const readingsSignature = useMemo(() => JSON.stringify(readings), [readings]);
  const initialSentRef = useRef(false);

  useEffect(() => {
    if (autoMode) return;

    if (!initialSentRef.current) {
      initialSentRef.current = true;
      void sendPrediction(useSimulationStore.getState().readings, true);
      return;
    }

    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
    }
    debounceRef.current = window.setTimeout(() => {
      debounceRef.current = null;
      void sendPrediction(useSimulationStore.getState().readings, true);
    }, 300);

    return () => {
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
    };
  }, [autoMode, readingsSignature, sendPrediction]);

  // Automatic mode: strictly one timer only, cleaned up on switch-off / Stop / unmount
  useEffect(() => {
    if (!autoMode || !isRunning || !profile) {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }

    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }

    timerRef.current = window.setInterval(() => {
      const state = useSimulationStore.getState();
      if (!state.autoMode || !state.isRunning) return;
      const next = stepAutomaticReadings(
        state.readings,
        state.scenario,
        profile,
        bounds,
        state.wearRate
      );
      setAutoReadings(next);
      void sendPrediction(next, false);
    }, 1000);

    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [autoMode, isRunning, profile, bounds, setAutoReadings, sendPrediction]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      if (debounceRef.current !== null) window.clearTimeout(debounceRef.current);
      if (abortRef.current) abortRef.current.abort();
    };
  }, []);

  const handleExplainCurrent = async (forceRegenerate = false) => {
    setExplaining(true);
    setExplainError(null);
    try {
      const res = await runPrediction(useSimulationStore.getState().readings, {
        useAi: true,
        forceRegenerate,
      });
      setExplanationResult(res);
    } catch (err) {
      setExplainError(err instanceof Error ? err.message : "Failed to explain current state");
    }
  };

  const statusMeta = useMemo(() => {
    if (!isRunning) {
      return {
        key: "stopped" as const,
        label: "Stopped",
        badgeClass: "border-slate-500/40 bg-slate-500/20 text-slate-200",
        ringColor: "#64748b",
      };
    }
    if (!prediction) {
      return {
        key: "normal" as const,
        label: "Normal",
        badgeClass: "border-emerald-400/40 bg-emerald-500/20 text-emerald-200",
        ringColor: "#10b981",
      };
    }
    if (prediction.status === "BORDERLINE") {
      return {
        key: "warning" as const,
        label: "Warning (borderline)",
        badgeClass: "border-amber-400/40 bg-amber-500/20 text-amber-200",
        ringColor: "#f59e0b",
      };
    }
    if (prediction.failure_predicted) {
      return {
        key: "failure" as const,
        label: "Predicted failure",
        badgeClass: "border-rose-400/40 bg-rose-500/20 text-rose-200",
        ringColor: "#f43f5e",
      };
    }
    return {
      key: "normal" as const,
      label: "Normal",
      badgeClass: "border-emerald-400/40 bg-emerald-500/20 text-emerald-200",
      ringColor: "#10b981",
    };
  }, [isRunning, prediction]);

  if (profileError) {
    return (
      <Alert variant="danger" className="rounded-2xl">
        <p className="font-semibold">Unable to load simulation profile</p>
        <p className="text-xs">{profileError}</p>
      </Alert>
    );
  }

  const threshold = prediction?.threshold ?? 0.5395;

  return (
    <div className="space-y-4">
      {connectionProblem && (
        <Alert variant="danger" className="flex items-center gap-2.5 rounded-2xl">
          <WifiOff className="h-4 w-4 shrink-0" />
          <div className="text-xs">
            <span className="font-semibold">Connection problem:</span> {connectionProblem} Retrying
            gracefully.
          </div>
        </Alert>
      )}

      {/* Main 3D Stage with Floating Glass Panels */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* LEFT GLASS PANEL: Type, Quick Conditions, Six Sensor Cards */}
        <motion.div
          initial={{ opacity: 0, x: -10 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.25 }}
          className="glass-panel space-y-3 rounded-2xl p-4 lg:col-span-4"
        >
          {/* Machine Type Chips */}
          <div>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#5ad1ff]">
              Machine Configuration
            </p>
            <div className="grid grid-cols-3 gap-1.5">
              {(["L", "M", "H"] as ProductType[]).map((t) => {
                const active = readings.type === t;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setMachineType(t)}
                    className={`rounded-xl border px-2 py-2 text-center text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5ad1ff] ${
                      active
                        ? "border-[#5ad1ff] bg-[#5ad1ff]/15 text-[#5ad1ff]"
                        : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
                    }`}
                  >
                    Type {t} configuration
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quick Conditions */}
          <div>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Quick conditions
            </p>
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(metadata.presets).map(([name, preset]) => {
                const active = selectedPreset === name;
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => applyPreset(name, preset.inputs)}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5ad1ff] ${
                      active
                        ? "border-[#5ad1ff] bg-[#5ad1ff]/20 text-white"
                        : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
                    }`}
                  >
                    <span>{name}</span>
                    {!preset.pipeline_correct && (
                      <span className="rounded bg-amber-500/25 px-1 py-0.5 text-[9px] font-semibold text-amber-300">
                        known miss
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            {selectedPreset &&
              metadata.presets[selectedPreset] &&
              !metadata.presets[selectedPreset].pipeline_correct && (
                <p className="mt-1.5 text-[11px] text-amber-300">
                  Known miss: the model does not flag this preset ({metadata.presets[selectedPreset].predicted_type}).
                </p>
              )}
          </div>

          {/* Six Sensor Cards */}
          <div className="space-y-2">
            {/* Type Card */}
            <div
              onClick={() => setHighlightedPart(highlightedPart === "type" ? null : "type")}
              className={`cursor-pointer rounded-xl border p-2.5 transition-all ${
                highlightedPart === "type"
                  ? "border-[#5ad1ff] bg-[#5ad1ff]/10"
                  : "border-white/10 bg-white/[0.04]"
              }`}
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-200">Machine Type</span>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-[#5ad1ff]">Type {readings.type}</span>
                  <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-slate-300">
                    {autoMode ? "auto" : "fixed"}
                  </span>
                </div>
              </div>
            </div>

            {NUMERIC_KEYS.map((key) => {
              const spec = metadata.sensors[key];
              const val = readings[key];
              const step = SENSOR_STEPS[key];
              const isHighlighted = highlightedPart === key;
              return (
                <div
                  key={key}
                  onClick={() => setHighlightedPart(isHighlighted ? null : key)}
                  className={`rounded-xl border p-2.5 transition-all ${
                    isHighlighted
                      ? "border-[#5ad1ff] bg-[#5ad1ff]/10"
                      : "border-white/10 bg-white/[0.04]"
                  }`}
                >
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-semibold text-slate-200">{spec.label}</span>
                      <p className="text-sm font-bold tabular-nums text-white">
                        {key === "rotational_speed_rpm" || key === "tool_wear_min"
                          ? Math.round(val)
                          : val.toFixed(1)}{" "}
                        <span className="text-xs font-normal text-slate-400">{spec.unit}</span>
                      </p>
                    </div>
                    <div
                      className="flex items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-slate-300">
                        {autoMode ? "auto" : "fixed"}
                      </span>
                      <button
                        type="button"
                        aria-label={`Decrease ${spec.label}`}
                        onClick={() => setSingleSensor(key, val - step, spec.min, spec.max)}
                        className="flex h-6 w-6 items-center justify-center rounded-md border border-white/15 bg-white/5 text-slate-200 hover:bg-white/15"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Increase ${spec.label}`}
                        onClick={() => setSingleSensor(key, val + step, spec.min, spec.max)}
                        className="flex h-6 w-6 items-center justify-center rounded-md border border-white/15 bg-white/5 text-slate-200 hover:bg-white/15"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    aria-label={spec.label}
                    min={spec.min}
                    max={spec.max}
                    step={spec.step}
                    value={val}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setSingleSensor(key, Number(e.target.value), spec.min, spec.max)}
                    className="h-1.5 w-full cursor-pointer rounded-lg bg-slate-700"
                  />
                  <div className="mt-0.5 flex justify-between text-[10px] tabular-nums text-slate-500">
                    <span>
                      {spec.min} {spec.unit}
                    </span>
                    <span>
                      {spec.max} {spec.unit}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </motion.div>

        {/* CENTER 3D STAGE */}
        <div className="relative flex min-h-[460px] flex-col gap-2 lg:col-span-4">
          <div className="glass-panel flex flex-wrap items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-white">3D CNC Milling Machine</span>
              {fps !== null && (
                <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] tabular-nums text-[#5ad1ff]">
                  {fps} fps
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setViewMode(viewMode === "shaded" ? "thermal" : "shaded")}
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-white/10"
              >
                {viewMode === "thermal" ? (
                  <>
                    <Flame className="h-3.5 w-3.5 text-amber-400" /> Thermal
                  </>
                ) : (
                  <>
                    <Eye className="h-3.5 w-3.5 text-[#5ad1ff]" /> Shaded
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={triggerCameraReset}
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-white/10"
              >
                <Camera className="h-3.5 w-3.5 text-[#5ad1ff]" /> Reset camera
              </button>
            </div>
          </div>

          <div className="flex-1">
            <CncMachine3D
              isRunning={isRunning}
              machineType={readings.type}
              rpm={readings.rotational_speed_rpm}
              processTempK={readings.process_temp_k}
              airTempK={readings.air_temp_k}
              torqueNm={readings.torque_nm}
              toolWearMin={readings.tool_wear_min}
              bounds={{
                airMin: bounds.air_temp_k.min,
                airMax: bounds.air_temp_k.max,
                processMin: bounds.process_temp_k.min,
                processMax: bounds.process_temp_k.max,
                rpmMax: bounds.rotational_speed_rpm.max,
                torqueMin: bounds.torque_nm.min,
                torqueMax: bounds.torque_nm.max,
                wearMin: bounds.tool_wear_min.min,
                wearMax: bounds.tool_wear_min.max,
              }}
              predictionStatus={statusMeta.key}
              viewMode={viewMode}
              highlightedPart={highlightedPart}
              cameraResetNonce={cameraResetNonce}
              onSelectPart={setHighlightedPart}
              onFpsSample={setFps}
            />
          </div>

          <p className="text-center text-[11px] text-slate-400">
            Drag to orbit · Scroll to zoom · Visual spindle speed is scaled down to avoid strobing
          </p>
        </div>

        {/* RIGHT GLASS PANEL: Status Card, History Chart, Explanation */}
        <motion.div
          initial={{ opacity: 0, x: 10 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.25 }}
          className="space-y-3 lg:col-span-4"
        >
          {/* Status Card */}
          <div className="glass-panel space-y-3 rounded-2xl p-4">
            <div className="flex items-center justify-between gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${statusMeta.badgeClass}`}
              >
                {statusMeta.key === "failure" || statusMeta.key === "warning" ? (
                  <AlertTriangle className="h-3.5 w-3.5" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                )}
                {statusMeta.label}
              </span>
              <div className="flex items-center gap-2 text-[11px] text-slate-400">
                {isPending && (
                  <span className="inline-flex items-center gap-1 text-[#5ad1ff]">
                    <Loader2 className="h-3 w-3 animate-spin" /> updating
                  </span>
                )}
                <span className="tabular-nums" title={`API requests: ${requestCount}`}>
                  {lastUpdated ? lastUpdated : "—"}
                </span>
              </div>
            </div>

            {/* Probability Gauge */}
            <div className="space-y-1.5">
              <div className="flex items-baseline justify-between">
                <span className="text-xs text-slate-400">Failure probability</span>
                <span className="text-2xl font-bold tabular-nums text-white">
                  {prediction ? `${(prediction.failure_probability * 100).toFixed(1)}%` : "—"}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.min(100, (prediction?.failure_probability ?? 0) * 100)}%`,
                    backgroundColor: statusMeta.ringColor,
                  }}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl border border-white/10 bg-white/[0.04] p-2.5">
                <p className="text-slate-400">Failure type</p>
                <p className="mt-0.5 font-semibold text-white">
                  {prediction ? prediction.failure_type ?? "No Failure" : "—"}
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.04] p-2.5">
                <p className="text-slate-400">Confidence</p>
                <div className="mt-0.5 flex items-center gap-1.5">
                  <span className="font-semibold tabular-nums text-white">
                    {prediction?.confidence !== null && prediction?.confidence !== undefined
                      ? `${(prediction.confidence * 100).toFixed(1)}%`
                      : "—"}
                  </span>
                  {prediction?.low_confidence && (
                    <Badge variant="warning">Low confidence</Badge>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Probability History Chart (Last 60) */}
          <div className="glass-panel space-y-2 rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-200">Probability History (last 60)</span>
              <span className="tabular-nums text-slate-400">
                Threshold {(threshold * 100).toFixed(0)}%
              </span>
            </div>
            <ProbabilitySparkline points={history} threshold={threshold} />
          </div>

          {/* Explain Current State Panel */}
          <div className="glass-panel space-y-3 rounded-2xl p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button
                type="button"
                onClick={() => void handleExplainCurrent(false)}
                disabled={explaining}
                className="rounded-xl bg-[#5ad1ff] text-xs font-bold text-[#0b1220] hover:bg-[#7ddcff]"
              >
                {explaining ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Explaining…
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" /> Explain current state
                  </>
                )}
              </Button>
              {explanation && (
                <button
                  type="button"
                  onClick={() => void handleExplainCurrent(true)}
                  disabled={explaining}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/10"
                >
                  <RefreshCw className={`h-3 w-3 ${explaining ? "animate-spin" : ""}`} />
                  Regenerate
                </button>
              )}
            </div>

            {explainError && <p className="text-xs text-rose-400">{explainError}</p>}

            {explanation && (
              <div className="space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="font-semibold text-slate-300">
                    Explanation for readings at {explanationAt}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {explanationOutdated && (
                      <button
                        type="button"
                        onClick={() => void handleExplainCurrent(false)}
                        className="rounded bg-amber-500/25 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300 hover:bg-amber-500/35"
                      >
                        outdated · refresh
                      </button>
                    )}
                    <Badge variant={explanation.genai.source === "ai" ? "default" : "secondary"}>
                      {explanation.genai.source}
                    </Badge>
                  </div>
                </div>

                <p className="text-slate-200">{explanation.genai.summary}</p>
                <p className="text-slate-300">
                  <strong className="text-white">Likely cause:</strong>{" "}
                  {explanation.genai.likely_cause}
                </p>
                <ul className="list-disc space-y-1 pl-4 text-slate-300">
                  {explanation.genai.troubleshooting_steps.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
                <ul className="list-disc space-y-1 pl-4 text-slate-400">
                  {explanation.genai.preventive_actions.map((a, i) => (
                    <li key={i}>{a}</li>
                  ))}
                </ul>
                <p className="rounded-lg border border-white/10 bg-white/5 p-2 text-[11px] text-slate-400">
                  {explanation.genai.verification_note}
                </p>
                <ShapChart
                  shap={explanation.shap}
                  failureType={explanation.prediction.failure_type}
                />
              </div>
            )}
          </div>
        </motion.div>
      </div>

      {/* BOTTOM CONTROL BAR: Run/Stop, Reset, Automatic Mode */}
      <div className="glass-panel space-y-3 rounded-2xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              onClick={() => setIsRunning(!isRunning)}
              className="rounded-xl bg-[#5ad1ff] text-xs font-bold text-[#0b1220] hover:bg-[#7ddcff]"
            >
              {isRunning ? (
                <>
                  <Square className="h-3.5 w-3.5" /> Stop
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" /> Run
                </>
              )}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => resetAll(normalInputs)}
              className="rounded-xl border-white/15 bg-white/5 text-xs text-slate-200 hover:bg-white/10"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset to normal
            </Button>
          </div>

          <div className="flex items-center gap-3">
            <label htmlFor="auto-mode-switch" className="text-xs font-semibold text-slate-200">
              Automatic mode
            </label>
            <Switch
              id="auto-mode-switch"
              checked={autoMode}
              onCheckedChange={(checked) => setAutoMode(checked)}
            />
          </div>
        </div>

        {autoMode && (
          <div className="grid gap-3 border-t border-white/10 pt-3 sm:grid-cols-3 sm:items-end">
            <div>
              <label
                htmlFor="auto-scenario"
                className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-400"
              >
                Scenario
              </label>
              <Select
                id="auto-scenario"
                value={scenario}
                onChange={(e) => setScenario(e.target.value as SimulationScenario)}
                className="h-9 border-white/15 bg-slate-900 text-xs text-white"
              >
                {Object.entries(SCENARIO_LABELS).map(([val, label]) => (
                  <option key={val} value={val}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between text-[11px] text-slate-300">
                <span className="font-semibold uppercase tracking-wider text-slate-400">
                  Tool wear rate
                </span>
                <span className="tabular-nums font-semibold text-[#5ad1ff]">
                  +{wearRate} min/s
                </span>
              </div>
              <input
                type="range"
                aria-label="Tool wear rate (minutes per second)"
                min={0.5}
                max={6}
                step={0.5}
                value={wearRate}
                onChange={(e) => setWearRate(Number(e.target.value))}
                className="h-2 w-full cursor-pointer rounded-lg bg-slate-700"
              />
            </div>

            <div className="flex justify-end">
              <Button
                type="button"
                variant="outline"
                onClick={freezeHere}
                className="rounded-xl border-amber-400/40 bg-amber-500/15 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
              >
                <Snowflake className="h-3.5 w-3.5" /> Freeze here
              </Button>
            </div>
          </div>
        )}

        <p className="border-t border-white/10 pt-2.5 text-[11px] text-slate-400">
          Visuals are illustrative; the model scores each reading on its own with no memory; the dataset
          is synthetic.
        </p>
      </div>
    </div>
  );
}

function ProbabilitySparkline({
  points,
  threshold,
}: {
  points: Array<{ prob: number; time: string }>;
  threshold: number;
}) {
  const w = 320;
  const h = 86;
  const threshY = h - threshold * (h - 12) - 6;

  if (points.length === 0) {
    return (
      <div className="flex h-[86px] items-center justify-center rounded-xl border border-dashed border-white/10 bg-white/[0.02] text-[11px] text-slate-500">
        No predictions recorded yet
      </div>
    );
  }

  const coords = points.map((pt, i) => {
    const x = points.length === 1 ? w / 2 : (i / (points.length - 1)) * (w - 12) + 6;
    const y = h - pt.prob * (h - 12) - 6;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-[86px] w-full rounded-xl bg-slate-950/60">
      <line
        x1="0"
        y1={threshY}
        x2={w}
        y2={threshY}
        stroke="#f59e0b"
        strokeWidth="1"
        strokeDasharray="4 3"
      />
      <polyline
        fill="none"
        stroke="#5ad1ff"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
        points={coords.join(" ")}
      />
    </svg>
  );
}
