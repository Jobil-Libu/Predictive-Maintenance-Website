import { create } from "zustand";
import {
  clampValue,
  roundSensorValue,
  type NumericSensorKey,
  type SimulationScenario,
} from "@/lib/simulation";
import type { PredictResponse, ProductType, SensorReadings } from "@/types/api";

export type ViewMode = "shaded" | "thermal";
export type HighlightTarget = NumericSensorKey | "type" | null;

export interface ProbHistoryPoint {
  prob: number;
  time: string;
}

const MAX_HISTORY = 60;

interface SimulationStore {
  readings: SensorReadings;
  isRunning: boolean;
  autoMode: boolean;
  scenario: SimulationScenario;
  wearRate: number;
  viewMode: ViewMode;
  selectedPreset: string | null;
  highlightedPart: HighlightTarget;
  cameraResetNonce: number;

  prediction: PredictResponse["prediction"] | null;
  isPending: boolean;
  lastUpdated: string | null;
  connectionProblem: string | null;
  history: ProbHistoryPoint[];
  requestCount: number;

  explanation: PredictResponse | null;
  explanationAt: string | null;
  explanationOutdated: boolean;
  explaining: boolean;
  explainError: string | null;

  initNormal: (normalInputs: SensorReadings) => void;
  setMachineType: (t: ProductType) => void;
  setSingleSensor: (key: NumericSensorKey, value: number, min: number, max: number) => void;
  applyPreset: (name: string, inputs: SensorReadings) => void;
  setAutoReadings: (next: SensorReadings) => void;
  setIsRunning: (running: boolean) => void;
  setAutoMode: (auto: boolean) => void;
  freezeHere: () => void;
  setScenario: (scenario: SimulationScenario) => void;
  setWearRate: (rate: number) => void;
  setViewMode: (mode: ViewMode) => void;
  setHighlightedPart: (part: HighlightTarget) => void;
  triggerCameraReset: () => void;

  setPending: (pending: boolean) => void;
  incrementRequestCount: () => void;
  recordPrediction: (pred: PredictResponse["prediction"]) => void;
  setConnectionProblem: (msg: string | null) => void;

  setExplaining: (loading: boolean) => void;
  setExplanationResult: (res: PredictResponse) => void;
  setExplainError: (msg: string | null) => void;
  resetAll: (normalInputs: SensorReadings) => void;
}

const FALLBACK_READINGS: SensorReadings = {
  type: "L",
  air_temp_k: 301.6,
  process_temp_k: 310.1,
  rotational_speed_rpm: 1694,
  torque_nm: 26.3,
  tool_wear_min: 14,
};

export const useSimulationStore = create<SimulationStore>((set) => ({
  readings: FALLBACK_READINGS,
  isRunning: true,
  autoMode: false,
  scenario: "normal",
  wearRate: 1,
  viewMode: "shaded",
  selectedPreset: "Normal",
  highlightedPart: null,
  cameraResetNonce: 0,

  prediction: null,
  isPending: false,
  lastUpdated: null,
  connectionProblem: null,
  history: [],
  requestCount: 0,

  explanation: null,
  explanationAt: null,
  explanationOutdated: false,
  explaining: false,
  explainError: null,

  initNormal: (normalInputs) =>
    set({
      readings: { ...normalInputs },
      selectedPreset: "Normal",
    }),

  setMachineType: (t) =>
    set((s) => ({
      readings: { ...s.readings, type: t },
      selectedPreset: null,
      explanationOutdated: s.explanation !== null,
    })),

  setSingleSensor: (key, value, min, max) =>
    set((s) => {
      const clamped = clampValue(roundSensorValue(key, value), min, max);
      return {
        readings: { ...s.readings, [key]: clamped },
        selectedPreset: null,
        explanationOutdated: s.explanation !== null,
      };
    }),

  applyPreset: (name, inputs) =>
    set((s) => ({
      readings: { ...inputs },
      selectedPreset: name,
      autoMode: false,
      explanationOutdated: s.explanation !== null,
    })),

  setAutoReadings: (next) =>
    set((s) => ({
      readings: next,
      selectedPreset: null,
      explanationOutdated: s.explanation !== null,
    })),

  setIsRunning: (running) => set({ isRunning: running }),
  setAutoMode: (auto) => set({ autoMode: auto }),
  freezeHere: () => set({ autoMode: false }),
  setScenario: (scenario) => set({ scenario }),
  setWearRate: (wearRate) => set({ wearRate }),
  setViewMode: (viewMode) => set({ viewMode }),
  setHighlightedPart: (highlightedPart) => set({ highlightedPart }),
  triggerCameraReset: () => set((s) => ({ cameraResetNonce: s.cameraResetNonce + 1 })),

  setPending: (isPending) => set({ isPending }),
  incrementRequestCount: () => set((s) => ({ requestCount: s.requestCount + 1 })),

  recordPrediction: (pred) =>
    set((s) => {
      const now = new Date().toLocaleTimeString();
      return {
        prediction: pred,
        isPending: false,
        lastUpdated: now,
        connectionProblem: null,
        history: [...s.history.slice(-(MAX_HISTORY - 1)), { prob: pred.failure_probability, time: now }],
      };
    }),

  setConnectionProblem: (connectionProblem) => set({ connectionProblem, isPending: false }),

  setExplaining: (explaining) => set({ explaining }),
  setExplanationResult: (res) =>
    set((s) => {
      const now = new Date().toLocaleTimeString();
      return {
        explanation: res,
        explanationAt: now,
        explanationOutdated: false,
        explaining: false,
        explainError: null,
        prediction: res.prediction,
        lastUpdated: now,
        history: [
          ...s.history.slice(-(MAX_HISTORY - 1)),
          { prob: res.prediction.failure_probability, time: now },
        ],
      };
    }),
  setExplainError: (explainError) => set({ explainError, explaining: false }),

  resetAll: (normalInputs) =>
    set({
      readings: { ...normalInputs },
      autoMode: false,
      scenario: "normal",
      selectedPreset: "Normal",
      highlightedPart: null,
      explanation: null,
      explanationAt: null,
      explanationOutdated: false,
      explainError: null,
      connectionProblem: null,
    }),
}));
