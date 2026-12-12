import { useEffect, useRef } from "react";
import { Badge } from "@/components/ui/badge";
import type { ProductType } from "@/types/api";

interface CncMachineCanvasProps {
  simState: "stopped" | "running" | "paused";
  machineType: ProductType;
  rpm: number;
  processTempK: number;
  airTempK: number;
  torqueNm: number;
  toolWearMin: number;
  bounds: {
    airMin: number;
    airMax: number;
    processMin: number;
    processMax: number;
    rpmMax: number;
    torqueMin: number;
    torqueMax: number;
    wearMin: number;
    wearMax: number;
  };
  predictionStatus: "stopped" | "normal" | "warning" | "failure";
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function norm(v: number, min: number, max: number): number {
  if (max <= min) return 0;
  return clamp01((v - min) / (max - min));
}

export function CncMachineCanvas({
  simState,
  machineType,
  rpm,
  processTempK,
  airTempK,
  torqueNm,
  toolWearMin,
  bounds,
  predictionStatus,
}: CncMachineCanvasProps) {
  const targetRef = useRef({
    simState,
    rpm,
    processTempK,
    airTempK,
    torqueNm,
    toolWearMin,
    bounds,
    predictionStatus,
  });

  targetRef.current = {
    simState,
    rpm,
    processTempK,
    airTempK,
    torqueNm,
    toolWearMin,
    bounds,
    predictionStatus,
  };

  const vibrationGroupRef = useRef<SVGGElement | null>(null);
  const spindleFlutesRef = useRef<SVGGElement | null>(null);
  const chuckStripeRef = useRef<SVGRectElement | null>(null);
  const heatGlowRef = useRef<SVGCircleElement | null>(null);
  const airTintRef = useRef<SVGRectElement | null>(null);
  const airMercuryRef = useRef<SVGRectElement | null>(null);
  const torqueBarRef = useRef<SVGRectElement | null>(null);
  const wearBarRef = useRef<SVGRectElement | null>(null);
  const toolTipRef = useRef<SVGPathElement | null>(null);
  const runLedRef = useRef<SVGCircleElement | null>(null);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reducedMotion = media.matches;
    const onMediaChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
    };
    media.addEventListener("change", onMediaChange);

    let angle = 0;
    let currentRpm = 0;
    let currentHeat = 0;
    let currentAir = 0;
    let currentTorque = 0;
    let currentWear = 0;
    let lastTime = performance.now();
    let rafId = 0;

    const frame = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      const t = targetRef.current;
      const isRunning = t.simState === "running";
      const targetRpm = isRunning ? t.rpm : 0;
      const targetHeat = norm(t.processTempK, t.bounds.processMin, t.bounds.processMax);
      const targetAir = norm(t.airTempK, t.bounds.airMin, t.bounds.airMax);
      const targetTorque = isRunning ? norm(t.torqueNm, t.bounds.torqueMin, t.bounds.torqueMax) : 0;
      const targetWear = norm(t.toolWearMin, t.bounds.wearMin, t.bounds.wearMax);

      // Smooth exponential easing
      const ease = 1 - Math.exp(-dt * 8);
      currentRpm += (targetRpm - currentRpm) * ease;
      currentHeat += (targetHeat - currentHeat) * ease;
      currentAir += (targetAir - currentAir) * ease;
      currentTorque += (targetTorque - currentTorque) * ease;
      currentWear += (targetWear - currentWear) * ease;

      // Spindle rotation: visual angular speed scaled from RPM (0 rpm stops cleanly)
      if (currentRpm > 0.5) {
        const degPerSec = (currentRpm / 60) * 180;
        angle = (angle + degPerSec * dt) % 360;
      }

      if (spindleFlutesRef.current) {
        const phase = Math.sin((angle * Math.PI) / 180);
        spindleFlutesRef.current.setAttribute(
          "transform",
          `translate(${(phase * 3.5).toFixed(2)}, 0)`
        );
      }
      if (chuckStripeRef.current) {
        const xOffset = ((angle / 360) * 28) % 28;
        chuckStripeRef.current.setAttribute("x", String(166 + xOffset));
      }

      // Cutting area warm glow driven by Process temperature
      if (heatGlowRef.current) {
        const glowOpacity = (isRunning ? 0.12 : 0.04) + currentHeat * 0.68;
        const glowRadius = 24 + currentHeat * 26;
        heatGlowRef.current.setAttribute("opacity", glowOpacity.toFixed(3));
        heatGlowRef.current.setAttribute("r", glowRadius.toFixed(1));
      }

      // Separate ambient air temperature tint & thermometer height
      if (airTintRef.current) {
        const r = Math.round(219 + currentAir * 30);
        const g = Math.round(234 - currentAir * 18);
        const b = Math.round(254 - currentAir * 46);
        airTintRef.current.setAttribute("fill", `rgb(${r},${g},${b})`);
      }
      if (airMercuryRef.current) {
        const h = 10 + currentAir * 44;
        airMercuryRef.current.setAttribute("height", h.toFixed(1));
        airMercuryRef.current.setAttribute("y", (134 - h).toFixed(1));
      }

      // Torque load bar & subtle vibration (disabled under reduced motion)
      if (torqueBarRef.current) {
        const w = Math.max(4, currentTorque * 92);
        torqueBarRef.current.setAttribute("width", w.toFixed(1));
        const color =
          currentTorque > 0.78 ? "#e11d48" : currentTorque > 0.55 ? "#f59e0b" : "#1a73e8";
        torqueBarRef.current.setAttribute("fill", color);
      }
      if (vibrationGroupRef.current) {
        if (!reducedMotion && isRunning && currentTorque > 0.05) {
          const amp = currentTorque * 2.2;
          const dx = Math.sin(now * 0.075) * amp;
          const dy = Math.cos(now * 0.095) * (amp * 0.55);
          vibrationGroupRef.current.setAttribute(
            "transform",
            `translate(${dx.toFixed(2)}, ${dy.toFixed(2)})`
          );
        } else {
          vibrationGroupRef.current.setAttribute("transform", "translate(0, 0)");
        }
      }

      // Tool wear condition meter & slight tool tint (no geometry deformation)
      if (wearBarRef.current) {
        const w = Math.max(4, currentWear * 92);
        wearBarRef.current.setAttribute("width", w.toFixed(1));
        const wearColor =
          currentWear > 0.78 ? "#e11d48" : currentWear > 0.5 ? "#f59e0b" : "#10b981";
        wearBarRef.current.setAttribute("fill", wearColor);
      }
      if (toolTipRef.current) {
        const r = Math.round(100 + currentWear * 120);
        const g = Math.round(116 - currentWear * 44);
        const b = Math.round(139 - currentWear * 85);
        toolTipRef.current.setAttribute("fill", `rgb(${r},${g},${b})`);
      }

      // Indicator LED
      if (runLedRef.current) {
        const ledColor =
          t.simState === "stopped"
            ? "#94a3b8"
            : t.simState === "paused"
              ? "#f59e0b"
              : t.predictionStatus === "failure"
                ? "#ef4444"
                : t.predictionStatus === "warning"
                  ? "#f59e0b"
                  : "#10b981";
        runLedRef.current.setAttribute("fill", ledColor);
      }

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);

    return () => {
      media.removeEventListener("change", onMediaChange);
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  const stateBadgeVariant =
    simState === "running" ? "success" : simState === "paused" ? "warning" : "secondary";
  const stateLabel =
    simState === "running" ? "Running" : simState === "paused" ? "Paused" : "Stopped";

  return (
    <div className="relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm backdrop-blur-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Badge variant={stateBadgeVariant} className="gap-1.5">
            <span
              className={`h-2 w-2 rounded-full ${
                simState === "running"
                  ? "animate-pulse bg-emerald-500"
                  : simState === "paused"
                    ? "bg-amber-500"
                    : "bg-slate-400"
              }`}
            />
            {stateLabel}
          </Badge>
          <span className="text-xs font-semibold text-[#0d2d62]">
            Type {machineType} configuration
          </span>
        </div>
        <span className="text-[11px] text-slate-500">
          Illustrative CNC telemetry visualization
        </span>
      </div>

      <svg
        viewBox="0 0 420 250"
        className="mx-auto h-auto w-full max-w-[440px]"
        role="img"
        aria-label={`CNC machine simulation in Type ${machineType} configuration`}
      >
        <defs>
          <radialGradient id="cuttingHeatGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#ef4444" stopOpacity="0.95" />
            <stop offset="55%" stopColor="#f97316" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#fbbf24" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="cncBodyGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0f3673" />
            <stop offset="100%" stopColor="#0a224d" />
          </linearGradient>
        </defs>

        {/* Ambient Air Temperature enclosure tint */}
        <rect
          ref={airTintRef}
          x="16"
          y="14"
          width="388"
          height="220"
          rx="16"
          fill="rgb(228,238,252)"
          stroke="#cbd5e1"
          strokeWidth="1.5"
        />

        {/* CNC Outer Frame */}
        <rect x="34" y="28" width="248" height="192" rx="12" fill="url(#cncBodyGrad)" />
        <rect x="48" y="46" width="220" height="148" rx="8" fill="#f8fafc" stroke="#93c5fd" strokeWidth="1.5" />

        {/* Status Indicator Lights on top header */}
        <circle ref={runLedRef} cx="60" cy="37" r="4.5" fill="#94a3b8" />
        <circle cx="76" cy="37" r="4.5" fill="#38bdf8" opacity="0.85" />
        <text x="90" y="40" fontSize="9" fontWeight="600" fill="#dbeafe">
          CNC-01 · TYPE {machineType}
        </text>

        {/* Process temperature heat glow at cutting zone */}
        <circle
          ref={heatGlowRef}
          cx="180"
          cy="146"
          r="30"
          fill="url(#cuttingHeatGlow)"
          opacity="0.15"
        />

        {/* Spindle & Cutting Tool Assembly (vibrates with torque) */}
        <g ref={vibrationGroupRef}>
          {/* Vertical rail */}
          <rect x="168" y="48" width="24" height="22" rx="3" fill="#475569" />
          {/* Spindle housing */}
          <rect x="156" y="66" width="48" height="28" rx="5" fill="#1e293b" />
          {/* Rotating chuck */}
          <rect x="164" y="94" width="32" height="14" rx="2" fill="#64748b" />
          <rect ref={chuckStripeRef} x="168" y="95" width="6" height="12" rx="1" fill="#e2e8f0" />

          {/* Tool shank + fixed-geometry cutter */}
          <path
            ref={toolTipRef}
            d="M174 108 L186 108 L184 146 L180 151 L176 146 Z"
            fill="rgb(100,116,139)"
          />
          <g ref={spindleFlutesRef}>
            <line x1="177" y1="114" x2="183" y2="124" stroke="#f8fafc" strokeWidth="1.5" strokeLinecap="round" />
            <line x1="177" y1="128" x2="183" y2="138" stroke="#f8fafc" strokeWidth="1.5" strokeLinecap="round" />
          </g>

          {/* Workpiece & Worktable */}
          <rect x="118" y="150" width="124" height="22" rx="4" fill="#94a3b8" stroke="#475569" strokeWidth="1.2" />
          <rect x="98" y="172" width="164" height="12" rx="3" fill="#334155" />
        </g>

        {/* Right Side Telemetry Gauges (Ambient Air, Torque Load, Tool Wear) */}
        <g>
          {/* Ambient Air Thermometer */}
          <rect x="296" y="34" width="94" height="180" rx="10" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.2" />
          <text x="306" y="52" fontSize="9.5" fontWeight="700" fill="#0d2d62">
            Ambient Air
          </text>
          <rect x="314" y="68" width="12" height="68" rx="6" fill="#e2e8f0" />
          <rect ref={airMercuryRef} x="316" y="100" width="8" height="34" rx="4" fill="#0ea5e9" />
          <circle cx="320" cy="140" r="9" fill="#0ea5e9" />
          <text x="334" y="92" fontSize="8.5" fill="#475569">
            {airTempK.toFixed(1)} K
          </text>
          <text x="334" y="106" fontSize="8" fill="#64748b">
            Separate from
          </text>
          <text x="334" y="116" fontSize="8" fill="#64748b">
            cutting glow
          </text>

          {/* Torque Load Bar */}
          <text x="306" y="164" fontSize="9" fontWeight="600" fill="#334155">
            Torque Load
          </text>
          <rect x="306" y="169" width="76" height="7" rx="3.5" fill="#e2e8f0" />
          <rect ref={torqueBarRef} x="306" y="169" width="24" height="7" rx="3.5" fill="#1a73e8" />

          {/* Tool Condition Bar */}
          <text x="306" y="191" fontSize="9" fontWeight="600" fill="#334155">
            Tool Wear ({Math.round(toolWearMin)}m)
          </text>
          <rect x="306" y="196" width="76" height="7" rx="3.5" fill="#e2e8f0" />
          <rect ref={wearBarRef} x="306" y="196" width="16" height="7" rx="3.5" fill="#10b981" />
        </g>
      </svg>
    </div>
  );
}
