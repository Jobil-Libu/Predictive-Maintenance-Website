export type ProductType = "L" | "M" | "H";

export type PageId = "simulation" | "predict" | "model-info" | "batch" | "history" | "about";

export interface SensorReadings {
  type: ProductType;
  air_temp_k: number;
  process_temp_k: number;
  rotational_speed_rpm: number;
  torque_nm: number;
  tool_wear_min: number;
}

export interface SensorSpec {
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  default: number;
}

export interface PresetItem {
  label: string;
  description: string;
  pipeline_correct: boolean;
  predicted_type: string;
  inputs: SensorReadings;
}

export interface AppMetadata {
  product_types: ProductType[];
  sensors: Record<keyof Omit<SensorReadings, "type">, SensorSpec>;
  presets: Record<string, PresetItem>;
  api_key_found: boolean;
  models_loaded: boolean;
  model_error: string | null;
  is_stub: boolean;
}

export interface PredictionResult {
  failure_probability: number;
  threshold: number;
  status: "OK" | "BORDERLINE" | "FAILURE";
  failure_predicted: boolean;
  failure_type: string | null;
  confidence: number | null;
  second_type?: string | null;
  second_confidence?: number | null;
  low_confidence: boolean;
  is_stub: boolean;
}

export interface ShapFeature {
  feature: string;
  value: string | number;
  unit: string;
  impact: number;
  direction: "increases" | "decreases";
}

export interface ShapStage {
  target: string;
  top_features: ShapFeature[];
}

export interface ShapOutput {
  stage1: ShapStage;
  stage2: ShapStage | null;
  is_stub: boolean;
}

export interface GenAiOutput {
  summary: string;
  likely_cause: string;
  troubleshooting_steps: string[];
  preventive_actions: string[];
  verification_note: string;
  source: "ai" | "template";
  notice: string | null;
  case?: string;
  problem?: string | null;
}

export interface PredictResponse {
  inputs: SensorReadings;
  warnings: string[];
  prediction: PredictionResult;
  shap: ShapOutput;
  genai: GenAiOutput;
  cached: boolean;
}

export interface BatchRowResult {
  row_index: number;
  inputs: SensorReadings;
  warnings: string[];
  prediction: PredictionResult;
  shap: ShapOutput;
  genai: GenAiOutput;
}

export interface BatchResponse {
  summary: {
    total: number;
    ok: number;
    borderline: number;
    failure: number;
    by_type: Record<string, number>;
  };
  rows: BatchRowResult[];
}

export interface Stage1ComparisonRow {
  Model: string;
  "CV PR-AUC": number;
  Precision: number;
  Recall: number;
  "F1 Score": number;
  "ROC-AUC": number;
  "Test PR-AUC": number;
}

export interface Stage2ComparisonRow {
  Model: string;
  "CV Macro-F1": number;
  "CV Std": number;
  "Test Accuracy": number;
  "Test Macro-F1": number;
  "Recall - Heat Dissipation": number;
  "Recall - Overstrain": number;
  "Recall - Power": number;
  "Recall - Tool Wear": number;
}

export interface PerClassMetrics {
  precision: number;
  recall: number;
  "f1-score": number;
  support: number;
}

export interface ModelInfoResponse {
  settings: {
    threshold: number;
    borderline_margin: number;
    low_confidence_cutoff: number;
  };
  stage1: {
    selected_model: string;
    comparison: Stage1ComparisonRow[];
    tuned_threshold_test: {
      precision: number;
      recall: number;
      f1: number;
      roc_auc: number;
      pr_auc: number;
    };
    confusion_matrix: {
      labels: string[];
      matrix: number[][];
    };
  };
  stage2: {
    selected_model: string;
    comparison: Stage2ComparisonRow[];
  };
  end_to_end: {
    labels: string[];
    confusion_matrix: number[][];
    per_class: Record<string, PerClassMetrics | number>;
    real_failures: number;
    missed_by_stage1: number;
    false_alarms: number;
    stage2_alone_accuracy: number;
    stage2_accuracy_on_caught: number;
    correct_type_end_to_end: number;
  };
}

export interface FeatureProfileStats {
  min: number;
  max: number;
  mean: number;
  std: number;
  p05: number;
  p95: number;
}

export interface SimulationProfile {
  all_rows: Record<string, FeatureProfileStats>;
  normal_rows: Record<string, FeatureProfileStats>;
  failure_rows: Record<string, FeatureProfileStats>;
  type_share: Record<ProductType, number>;
  temperature_gap_normal: {
    mean: number;
    std: number;
  };
  correlation_normal_rows: Record<string, Record<string, number>>;
}

export interface HistoryEntry {
  id: string;
  timestamp: string;
  presetName?: string;
  inputs: SensorReadings;
  response: PredictResponse;
}
