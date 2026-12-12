import type {
  AppMetadata,
  BatchResponse,
  ModelInfoResponse,
  PredictResponse,
  SensorReadings,
  SimulationProfile,
} from "@/types/api";

async function parseError(res: Response): Promise<string> {
  try {
    const data = await res.json();
    if (typeof data?.detail === "string") return data.detail;
    return JSON.stringify(data);
  } catch {
    return `HTTP ${res.status} ${res.statusText}`;
  }
}

export async function fetchMetadata(): Promise<AppMetadata> {
  const res = await fetch("/api/metadata");
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function fetchModelInfo(): Promise<ModelInfoResponse> {
  const res = await fetch("/api/model-info");
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function fetchSimulationProfile(): Promise<SimulationProfile> {
  const res = await fetch("/api/simulation-profile");
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function runPrediction(
  readings: SensorReadings,
  options: { useAi: boolean; forceRegenerate?: boolean; signal?: AbortSignal }
): Promise<PredictResponse> {
  const res = await fetch("/api/predict", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: options.signal,
    body: JSON.stringify({
      ...readings,
      use_ai: options.useAi,
      force_regenerate: Boolean(options.forceRegenerate),
    }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function runBatchPrediction(
  file: File,
  useAi: boolean
): Promise<BatchResponse> {
  const form = new FormData();
  form.append("file", file);
  form.append("use_ai", String(useAi));

  const res = await fetch("/api/batch", {
    method: "POST",
    body: form,
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}
