import type { ProductType, SensorReadings, SimulationProfile } from "@/types/api";

export type SimulationScenario =
  | "normal"
  | "thermal_load"
  | "mechanical_load"
  | "tool_wear";

export type NumericSensorKey = keyof Omit<SensorReadings, "type">;

export const SENSOR_COLUMN_MAP: Record<NumericSensorKey, string> = {
  air_temp_k: "Air temperature K",
  process_temp_k: "Process temperature K",
  rotational_speed_rpm: "Rotational speed rpm",
  torque_nm: "Torque Nm",
  tool_wear_min: "Tool wear min",
};

export const SENSOR_STEPS: Record<NumericSensorKey, number> = {
  air_temp_k: 0.5,
  process_temp_k: 0.5,
  rotational_speed_rpm: 25,
  torque_nm: 1,
  tool_wear_min: 5,
};

export function clampValue(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function roundSensorValue(key: NumericSensorKey, val: number): number {
  if (key === "rotational_speed_rpm" || key === "tool_wear_min") {
    return Math.round(val);
  }
  return Math.round(val * 10) / 10;
}

function randn(): number {
  const u1 = Math.max(1e-7, Math.random());
  const u2 = Math.random();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

export function stepAutomaticReadings(
  prev: SensorReadings,
  scenario: SimulationScenario,
  profile: SimulationProfile,
  bounds: Record<NumericSensorKey, { min: number; max: number }>,
  wearRatePerTick: number
): SensorReadings {
  const n = profile.normal_rows;
  const f = profile.failure_rows;

  // Targets derived from failure_rows percentiles (p05 / p95) in simulation_profile.json
  const thermalAirTarget = f["Air temperature K"].p95; // 303.5 K
  const thermalProcessTarget = f["Process temperature K"].p05; // 307.9 K (low process-air gap)
  const thermalRpmTarget = f["Rotational speed rpm"].p05; // 1262.45 rpm
  const mechTorqueTarget = f["Torque Nm"].p95; // 69.4 Nm
  const wearHighTarget = f["Tool wear min"].p95; // 228.0 min

  const airTarget =
    scenario === "thermal_load" ? thermalAirTarget : n["Air temperature K"].mean;
  const airNoise = randn() * (n["Air temperature K"].std * 0.08);
  const nextAir = clampValue(
    roundSensorValue("air_temp_k", prev.air_temp_k + (airTarget - prev.air_temp_k) * 0.16 + airNoise),
    bounds.air_temp_k.min,
    bounds.air_temp_k.max
  );

  // Process temperature follows air temp + normal gap; under Thermal load ramps toward failure_rows p05
  const gapNoise = randn() * (profile.temperature_gap_normal.std * 0.1);
  const processTarget =
    scenario === "thermal_load"
      ? thermalProcessTarget
      : nextAir + profile.temperature_gap_normal.mean;
  const nextProcess = clampValue(
    roundSensorValue(
      "process_temp_k",
      prev.process_temp_k + (processTarget - prev.process_temp_k) * 0.2 + gapNoise
    ),
    bounds.process_temp_k.min,
    bounds.process_temp_k.max
  );

  const rpmTarget =
    scenario === "thermal_load" ? thermalRpmTarget : n["Rotational speed rpm"].mean;
  const rpmNoise = randn() * (n["Rotational speed rpm"].std * 0.08);
  const nextRpm = clampValue(
    roundSensorValue(
      "rotational_speed_rpm",
      prev.rotational_speed_rpm + (rpmTarget - prev.rotational_speed_rpm) * 0.18 + rpmNoise
    ),
    bounds.rotational_speed_rpm.min,
    bounds.rotational_speed_rpm.max
  );

  const torqueTarget =
    scenario === "mechanical_load" ? mechTorqueTarget : n["Torque Nm"].mean;
  const torqueNoise = randn() * (n["Torque Nm"].std * 0.08);
  const nextTorque = clampValue(
    roundSensorValue(
      "torque_nm",
      prev.torque_nm + (torqueTarget - prev.torque_nm) * 0.22 + torqueNoise
    ),
    bounds.torque_nm.min,
    bounds.torque_nm.max
  );

  // Tool wear only increases while running, moving toward failure_rows high end under Tool wear
  const effectiveRate =
    scenario === "tool_wear" && prev.tool_wear_min < wearHighTarget
      ? Math.max(wearRatePerTick, 4)
      : wearRatePerTick;
  const nextWear = clampValue(
    roundSensorValue("tool_wear_min", prev.tool_wear_min + effectiveRate),
    bounds.tool_wear_min.min,
    bounds.tool_wear_min.max
  );

  return {
    type: prev.type as ProductType,
    air_temp_k: nextAir,
    process_temp_k: nextProcess,
    rotational_speed_rpm: nextRpm,
    torque_nm: nextTorque,
    tool_wear_min: nextWear,
  };
}
