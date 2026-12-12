import React, { Component, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Html, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import type { HighlightTarget, ViewMode } from "@/store/simulationStore";
import type { NumericSensorKey } from "@/lib/simulation";
import type { ProductType } from "@/types/api";

interface CncBounds {
  airMin: number;
  airMax: number;
  processMin: number;
  processMax: number;
  rpmMax: number;
  torqueMin: number;
  torqueMax: number;
  wearMin: number;
  wearMax: number;
}

interface CncMachine3DProps {
  isRunning: boolean;
  machineType: ProductType;
  rpm: number;
  processTempK: number;
  airTempK: number;
  torqueNm: number;
  toolWearMin: number;
  bounds: CncBounds;
  predictionStatus: "stopped" | "normal" | "warning" | "failure";
  viewMode: ViewMode;
  highlightedPart: HighlightTarget;
  cameraResetNonce: number;
  onSelectPart: (part: HighlightTarget) => void;
  onFpsSample?: (fps: number) => void;
  forceWebglFallback?: boolean;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function norm(v: number, min: number, max: number): number {
  if (max <= min) return 0;
  return clamp01((v - min) / (max - min));
}

function isWebGLAvailable(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext("webgl2") || canvas.getContext("webgl"))
    );
  } catch {
    return false;
  }
}

class CanvasErrorBoundary extends Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

function thermalColor(t: number, out: THREE.Color): THREE.Color {
  // 0 = cool navy/cyan (#1d4ed8), 0.5 = amber (#f59e0b), 1 = hot red (#ef4444)
  const k = clamp01(t);
  if (k < 0.5) {
    return out.setRGB(
      0.11 + k * 2 * 0.85,
      0.31 + k * 2 * 0.31,
      0.85 - k * 2 * 0.78
    );
  }
  const u = (k - 0.5) * 2;
  return out.setRGB(0.96 - u * 0.02, 0.62 - u * 0.44, 0.07 + u * 0.14);
}

const DEFAULT_CAMERA_POS = new THREE.Vector3(4.2, 2.75, 4.7);
const INTRO_START_POS = new THREE.Vector3(5.6, 3.6, 6.2);
const DEFAULT_TARGET = new THREE.Vector3(0, 0.65, 0);

interface SceneProps extends CncMachine3DProps {
  reducedMotion: boolean;
}

function CncScene({
  isRunning,
  machineType,
  rpm,
  processTempK,
  airTempK,
  torqueNm,
  toolWearMin,
  bounds,
  predictionStatus,
  viewMode,
  highlightedPart,
  cameraResetNonce,
  onSelectPart,
  onFpsSample,
  reducedMotion,
}: SceneProps) {
  const targetRef = useRef({
    isRunning,
    rpm,
    processTempK,
    airTempK,
    torqueNm,
    toolWearMin,
    bounds,
    predictionStatus,
    viewMode,
  });
  targetRef.current = {
    isRunning,
    rpm,
    processTempK,
    airTempK,
    torqueNm,
    toolWearMin,
    bounds,
    predictionStatus,
    viewMode,
  };

  const { camera, scene, gl } = useThree();
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const draggingRef = useRef(false);
  const pointerRef = useRef({ x: 0, y: 0 });
  const introDoneRef = useRef(reducedMotion);
  const introTimeRef = useRef(0);

  const vibrationRef = useRef<THREE.Group | null>(null);
  const spindleGroupRef = useRef<THREE.Group | null>(null);
  const heatGlowLightRef = useRef<THREE.PointLight | null>(null);
  const heatRingMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const toolMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const workpieceMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const spindleMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const bodyMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const driveMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const torqueBarRef = useRef<THREE.Mesh | null>(null);
  const torqueBarMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const wearBarRef = useRef<THREE.Mesh | null>(null);
  const wearBarMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const airColumnRef = useRef<THREE.Mesh | null>(null);
  const airTintMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const stackLightMatRef = useRef<THREE.MeshStandardMaterial | null>(null);

  const easedRef = useRef({
    rpm: 0,
    heat: 0,
    air: 0,
    torque: 0,
    wear: 0,
    fpsFrames: 0,
    fpsElapsed: 0,
  });

  const tmpColor = useMemo(() => new THREE.Color(), []);

  // Pointer parallax tracking (no React state)
  useEffect(() => {
    if (reducedMotion) return;
    const onMove = (e: PointerEvent) => {
      pointerRef.current.x = (e.clientX / Math.max(window.innerWidth, 1) - 0.5) * 2;
      pointerRef.current.y = (e.clientY / Math.max(window.innerHeight, 1) - 0.5) * 2;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, [reducedMotion]);

  // Intro camera start position
  useEffect(() => {
    if (!reducedMotion) {
      camera.position.copy(INTRO_START_POS);
    } else {
      camera.position.copy(DEFAULT_CAMERA_POS);
    }
    if (controlsRef.current) {
      controlsRef.current.target.copy(DEFAULT_TARGET);
      controlsRef.current.update();
    }
  }, [camera, reducedMotion]);

  // Reset camera on nonce increment
  useEffect(() => {
    if (cameraResetNonce === 0) return;
    camera.position.copy(DEFAULT_CAMERA_POS);
    if (controlsRef.current) {
      controlsRef.current.target.copy(DEFAULT_TARGET);
      controlsRef.current.update();
    }
  }, [camera, cameraResetNonce]);

  // Dispose Three.js geometries & materials on unmount
  useEffect(() => {
    return () => {
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (mesh.material) {
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mats.forEach((m) => m.dispose());
        }
      });
      gl.renderLists.dispose();
    };
  }, [gl, scene]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = targetRef.current;
    const e = easedRef.current;

    // FPS measurement (emits once per second)
    e.fpsFrames += 1;
    e.fpsElapsed += delta;
    if (e.fpsElapsed >= 1.0) {
      onFpsSample?.(Math.round(e.fpsFrames / e.fpsElapsed));
      e.fpsFrames = 0;
      e.fpsElapsed = 0;
    }

    // Gentle intro camera move on load
    if (!introDoneRef.current && !draggingRef.current) {
      introTimeRef.current += dt;
      const alpha = clamp01(introTimeRef.current / 1.4);
      const smooth = alpha * alpha * (3 - 2 * alpha);
      camera.position.lerpVectors(INTRO_START_POS, DEFAULT_CAMERA_POS, smooth);
      if (alpha >= 1) introDoneRef.current = true;
    } else if (!reducedMotion && !draggingRef.current && controlsRef.current) {
      // Subtle camera target parallax when user is not dragging
      const tx = pointerRef.current.x * 0.14;
      const ty = 0.65 - pointerRef.current.y * 0.08;
      controlsRef.current.target.x += (tx - controlsRef.current.target.x) * 0.05;
      controlsRef.current.target.y += (ty - controlsRef.current.target.y) * 0.05;
    }

    const active = t.isRunning;
    const targetRpm = active ? t.rpm : 0;
    const targetHeat = norm(t.processTempK, t.bounds.processMin, t.bounds.processMax);
    const targetAir = norm(t.airTempK, t.bounds.airMin, t.bounds.airMax);
    const targetTorque = active ? norm(t.torqueNm, t.bounds.torqueMin, t.bounds.torqueMax) : 0;
    const targetWear = norm(t.toolWearMin, t.bounds.wearMin, t.bounds.wearMax);

    const ease = 1 - Math.exp(-dt * 7);
    e.rpm += (targetRpm - e.rpm) * ease;
    e.heat += (targetHeat - e.heat) * ease;
    e.air += (targetAir - e.air) * ease;
    e.torque += (targetTorque - e.torque) * ease;
    e.wear += (targetWear - e.wear) * ease;

    // Scaled visual rotation speed to prevent strobing; 0 rpm stops it
    if (spindleGroupRef.current && e.rpm > 0.5) {
      const visualRadPerSec = (e.rpm / 60) * Math.PI * 0.35;
      spindleGroupRef.current.rotation.y += visualRadPerSec * dt;
    }

    // Torque vibration (disabled under prefers-reduced-motion)
    if (vibrationRef.current) {
      if (!reducedMotion && active && e.torque > 0.05) {
        const amp = e.torque * 0.022;
        const now = performance.now() * 0.06;
        vibrationRef.current.position.set(
          Math.sin(now) * amp,
          Math.cos(now * 1.3) * amp * 0.5,
          Math.sin(now * 0.9) * amp * 0.4
        );
      } else {
        vibrationRef.current.position.set(0, 0, 0);
      }
    }

    // Cutting-zone warm glow driven by Process temperature
    if (heatGlowLightRef.current) {
      heatGlowLightRef.current.intensity = (active ? 0.5 : 0.15) + e.heat * 4.5;
    }
    if (heatRingMatRef.current) {
      heatRingMatRef.current.emissiveIntensity = (active ? 0.25 : 0.05) + e.heat * 2.2;
      heatRingMatRef.current.opacity = 0.25 + e.heat * 0.65;
    }

    // Separate ambient air gauge & environment tint
    if (airColumnRef.current) {
      const sy = Math.max(0.15, 0.15 + e.air * 0.85);
      airColumnRef.current.scale.y = sy;
      airColumnRef.current.position.y = -0.35 + sy * 0.35;
    }
    if (airTintMatRef.current) {
      airTintMatRef.current.color.setRGB(
        0.16 + e.air * 0.22,
        0.38 + e.air * 0.12,
        0.78 - e.air * 0.24
      );
    }

    // Torque load bar
    if (torqueBarRef.current && torqueBarMatRef.current) {
      const sx = Math.max(0.08, e.torque);
      torqueBarRef.current.scale.x = sx;
      torqueBarRef.current.position.x = -0.35 + sx * 0.35;
      torqueBarMatRef.current.color.set(
        e.torque > 0.78 ? "#fb7185" : e.torque > 0.55 ? "#fbbf24" : "#5ad1ff"
      );
    }

    // Tool wear meter & slight tool tint (fixed geometry)
    if (wearBarRef.current && wearBarMatRef.current) {
      const sx = Math.max(0.08, e.wear);
      wearBarRef.current.scale.x = sx;
      wearBarRef.current.position.x = -0.35 + sx * 0.35;
      wearBarMatRef.current.color.set(
        e.wear > 0.78 ? "#fb7185" : e.wear > 0.5 ? "#fbbf24" : "#34d399"
      );
    }

    // Shaded vs Thermal mode colors
    const isThermal = t.viewMode === "thermal";
    if (bodyMatRef.current) {
      if (isThermal) {
        bodyMatRef.current.color.copy(thermalColor(e.air * 0.45, tmpColor));
      } else {
        bodyMatRef.current.color.set("#16233b");
      }
    }
    if (driveMatRef.current) {
      if (isThermal) {
        driveMatRef.current.color.copy(thermalColor(0.2 + e.torque * 0.55, tmpColor));
      } else {
        driveMatRef.current.color.set("#1e293b");
      }
    }
    if (spindleMatRef.current) {
      if (isThermal) {
        spindleMatRef.current.color.copy(thermalColor(0.25 + e.heat * 0.75, tmpColor));
      } else {
        spindleMatRef.current.color.set("#64748b");
      }
    }
    if (workpieceMatRef.current) {
      if (isThermal) {
        workpieceMatRef.current.color.copy(thermalColor(0.3 + e.heat * 0.7, tmpColor));
      } else {
        workpieceMatRef.current.color.set("#94a3b8");
      }
    }
    if (toolMatRef.current) {
      if (isThermal) {
        toolMatRef.current.color.copy(thermalColor(0.35 + e.heat * 0.65, tmpColor));
      } else {
        toolMatRef.current.color.setRGB(
          0.62 + e.wear * 0.3,
          0.67 - e.wear * 0.25,
          0.74 - e.wear * 0.42
        );
      }
    }

    // Stack light color
    if (stackLightMatRef.current) {
      const hex =
        !active || t.predictionStatus === "stopped"
          ? "#64748b"
          : t.predictionStatus === "failure"
            ? "#ef4444"
            : t.predictionStatus === "warning"
              ? "#f59e0b"
              : "#10b981";
      stackLightMatRef.current.color.set(hex);
      stackLightMatRef.current.emissive.set(hex);
      stackLightMatRef.current.emissiveIntensity = active ? 1.8 : 0.25;
    }
  });

  const labelBtnClass = (key: NumericSensorKey | "type") =>
    `cursor-pointer select-none rounded-lg border px-2 py-1 text-[10px] font-medium backdrop-blur-md transition-all whitespace-nowrap ${
      highlightedPart === key
        ? "border-[#5ad1ff] bg-[#0b1220]/95 text-[#5ad1ff] shadow-[0_0_14px_rgba(90,209,255,0.45)]"
        : "border-white/15 bg-[#0b1220]/80 text-slate-100 hover:border-[#5ad1ff]/60"
    }`;

  return (
    <>
      <color attach="background" args={["#09101d"]} />
      <fog attach="fog" args={["#09101d", 10, 22]} />

      <ambientLight intensity={0.65} />
      <directionalLight
        position={[5, 8, 6]}
        intensity={1.35}
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
      />
      <directionalLight position={[-4, 3, -4]} intensity={0.45} color="#5ad1ff" />

      {/* Floor & Grid */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
        <planeGeometry args={[26, 26]} />
        <meshStandardMaterial color="#0b1324" roughness={0.9} metalness={0.1} />
      </mesh>
      <gridHelper args={[18, 24, "#1e3a5f", "#13223b"]} position={[0, -0.01, 0]} />

      {/* CNC Machine Assembly */}
      <group position={[0, 0, 0]}>
        {/* Base Pedestal */}
        <mesh position={[0, 0.2, 0]} castShadow receiveShadow>
          <boxGeometry args={[2.8, 0.4, 2.1]} />
          <meshStandardMaterial ref={bodyMatRef} color="#16233b" metalness={0.45} roughness={0.5} />
        </mesh>

        {/* Ambient Air Indicator Strip on Base */}
        <mesh position={[0, 0.41, 0.98]}>
          <boxGeometry args={[2.5, 0.04, 0.08]} />
          <meshStandardMaterial ref={airTintMatRef} color="#38bdf8" roughness={0.3} />
        </mesh>

        {/* Back Column */}
        <mesh position={[0, 1.25, -0.68]} castShadow receiveShadow>
          <boxGeometry args={[2.5, 1.7, 0.65]} />
          <meshStandardMaterial color="#132038" metalness={0.5} roughness={0.45} />
        </mesh>

        {/* Side Enclosure Walls */}
        <mesh position={[-1.28, 1.15, 0.1]} castShadow>
          <boxGeometry args={[0.14, 1.5, 1.65]} />
          <meshStandardMaterial color="#16233b" metalness={0.4} roughness={0.5} />
        </mesh>
        <mesh position={[1.28, 1.15, 0.1]} castShadow>
          <boxGeometry args={[0.14, 1.5, 1.65]} />
          <meshStandardMaterial color="#16233b" metalness={0.4} roughness={0.5} />
        </mesh>

        {/* Motor / Drive Box on right side */}
        <group position={[1.58, 0.95, -0.25]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.48, 0.72, 0.75]} />
            <meshStandardMaterial ref={driveMatRef} color="#1e293b" metalness={0.55} roughness={0.4} />
          </mesh>
          {/* Torque Load Bar */}
          <mesh position={[0, 0.16, 0.39]}>
            <boxGeometry args={[0.7, 0.09, 0.03]} />
            <meshStandardMaterial color="#0f172a" />
          </mesh>
          <mesh ref={torqueBarRef} position={[0, 0.16, 0.41]}>
            <boxGeometry args={[0.7, 0.07, 0.03]} />
            <meshStandardMaterial ref={torqueBarMatRef} color="#5ad1ff" emissive="#5ad1ff" emissiveIntensity={0.35} />
          </mesh>
          {/* Tool Wear Condition Meter */}
          <mesh position={[0, -0.06, 0.39]}>
            <boxGeometry args={[0.7, 0.09, 0.03]} />
            <meshStandardMaterial color="#0f172a" />
          </mesh>
          <mesh ref={wearBarRef} position={[0, -0.06, 0.41]}>
            <boxGeometry args={[0.7, 0.07, 0.03]} />
            <meshStandardMaterial ref={wearBarMatRef} color="#34d399" />
          </mesh>

          <Html position={[0.35, 0.35, 0]} center distanceFactor={6}>
            <button
              type="button"
              onClick={() => onSelectPart(highlightedPart === "torque_nm" ? null : "torque_nm")}
              className={labelBtnClass("torque_nm")}
            >
              Drive · {torqueNm.toFixed(1)} Nm
            </button>
          </Html>
        </group>

        {/* Ambient Thermometer Gauge on left side */}
        <group position={[-1.52, 0.95, 0.25]}>
          <mesh castShadow>
            <boxGeometry args={[0.26, 0.95, 0.22]} />
            <meshStandardMaterial color="#1e293b" metalness={0.4} roughness={0.5} />
          </mesh>
          <mesh ref={airColumnRef} position={[0, 0, 0.12]}>
            <boxGeometry args={[0.09, 0.7, 0.04]} />
            <meshStandardMaterial color="#38bdf8" emissive="#38bdf8" emissiveIntensity={0.4} />
          </mesh>
        </group>

        {/* Stack Light on top of column */}
        <group position={[-0.95, 2.25, -0.68]}>
          <mesh>
            <cylinderGeometry args={[0.04, 0.04, 0.3, 16]} />
            <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.3} />
          </mesh>
          <mesh position={[0, 0.22, 0]}>
            <cylinderGeometry args={[0.09, 0.09, 0.22, 20]} />
            <meshStandardMaterial
              ref={stackLightMatRef}
              color="#10b981"
              emissive="#10b981"
              emissiveIntensity={1.5}
              roughness={0.2}
            />
          </mesh>
        </group>

        {/* Vibrating Worktable + Spindle Assembly */}
        <group ref={vibrationRef}>
          {/* Worktable */}
          <mesh position={[0, 0.47, 0.12]} castShadow receiveShadow>
            <boxGeometry args={[1.65, 0.14, 1.1]} />
            <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.35} />
          </mesh>

          {/* Workpiece */}
          <mesh position={[0, 0.65, 0.12]} castShadow receiveShadow>
            <boxGeometry args={[0.95, 0.22, 0.65]} />
            <meshStandardMaterial ref={workpieceMatRef} color="#94a3b8" metalness={0.75} roughness={0.3} />
          </mesh>

          {/* Cutting Zone Warm Glow */}
          <pointLight
            ref={heatGlowLightRef}
            position={[0, 0.85, 0.15]}
            color="#ff6b2b"
            distance={2.6}
            intensity={0.8}
          />
          <mesh position={[0, 0.77, 0.12]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.08, 0.28, 28]} />
            <meshStandardMaterial
              ref={heatRingMatRef}
              color="#fb923c"
              emissive="#ef4444"
              emissiveIntensity={0.6}
              transparent
              opacity={0.45}
              side={THREE.DoubleSide}
            />
          </mesh>

          {/* Spindle Head */}
          <mesh position={[0, 1.56, 0.12]} castShadow>
            <boxGeometry args={[0.62, 0.56, 0.62]} />
            <meshStandardMaterial ref={spindleMatRef} color="#64748b" metalness={0.65} roughness={0.32} />
          </mesh>

          {/* Rotating Chuck + End-Mill Tool (fixed geometry) */}
          <group ref={spindleGroupRef} position={[0, 1.16, 0.12]}>
            <mesh castShadow>
              <cylinderGeometry args={[0.16, 0.16, 0.24, 24]} />
              <meshStandardMaterial color="#475569" metalness={0.85} roughness={0.22} />
            </mesh>
            {/* Visual indicator fin on chuck so rotation is clearly visible */}
            <mesh position={[0.15, 0, 0]}>
              <boxGeometry args={[0.04, 0.18, 0.04]} />
              <meshStandardMaterial color="#5ad1ff" emissive="#5ad1ff" emissiveIntensity={0.4} />
            </mesh>
            {/* Fluted Cutter Tool */}
            <mesh position={[0, -0.26, 0]} castShadow>
              <cylinderGeometry args={[0.055, 0.042, 0.34, 16]} />
              <meshStandardMaterial ref={toolMatRef} color="#94a3b8" metalness={0.85} roughness={0.25} />
            </mesh>
          </group>

          {/* Floating Labels on Parts */}
          <Html position={[-0.55, 1.68, 0.4]} center distanceFactor={6}>
            <button
              type="button"
              onClick={() =>
                onSelectPart(
                  highlightedPart === "rotational_speed_rpm" ? null : "rotational_speed_rpm"
                )
              }
              className={labelBtnClass("rotational_speed_rpm")}
            >
              Spindle · {Math.round(rpm)} rpm
            </button>
          </Html>

          <Html position={[0.58, 0.85, 0.48]} center distanceFactor={6}>
            <button
              type="button"
              onClick={() =>
                onSelectPart(highlightedPart === "process_temp_k" ? null : "process_temp_k")
              }
              className={labelBtnClass("process_temp_k")}
            >
              Cutting Zone · {processTempK.toFixed(1)} K
            </button>
          </Html>

          <Html position={[-0.58, 0.98, 0.35]} center distanceFactor={6}>
            <button
              type="button"
              onClick={() =>
                onSelectPart(highlightedPart === "tool_wear_min" ? null : "tool_wear_min")
              }
              className={labelBtnClass("tool_wear_min")}
            >
              Tool · {Math.round(toolWearMin)} min
            </button>
          </Html>
        </group>

        {/* Base Label (Air temperature + Machine type) */}
        <Html position={[-0.95, 0.22, 1.15]} center distanceFactor={6}>
          <button
            type="button"
            onClick={() =>
              onSelectPart(highlightedPart === "air_temp_k" ? null : "air_temp_k")
            }
            className={labelBtnClass("air_temp_k")}
          >
            Base · {airTempK.toFixed(1)} K · Type {machineType}
          </button>
        </Html>
      </group>

      <OrbitControls
        ref={controlsRef}
        enableDamping
        dampingFactor={0.07}
        minDistance={3.2}
        maxDistance={9.5}
        maxPolarAngle={Math.PI / 2 - 0.04}
        minPolarAngle={0.25}
        onStart={() => {
          draggingRef.current = true;
        }}
        onEnd={() => {
          draggingRef.current = false;
        }}
      />
    </>
  );
}

export function CncMachine3D(props: CncMachine3DProps) {
  const [webglOk, setWebglOk] = useState(true);
  const [tabHidden, setTabHidden] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    setWebglOk(!props.forceWebglFallback && isWebGLAvailable());
  }, [props.forceWebglFallback]);

  useEffect(() => {
    const onVisibility = () => setTabHidden(document.hidden);
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(media.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  const fallbackView = (
    <div className="flex h-full min-h-[380px] flex-col items-center justify-center gap-3 rounded-2xl border border-white/10 bg-[#0b1220]/90 p-6 text-center text-slate-200">
      <p className="text-base font-semibold text-[#5ad1ff]">3D Preview Unavailable (WebGL Disabled)</p>
      <p className="max-w-md text-xs text-slate-400">
        WebGL is not available in this browser context. All sensor controls, presets, live predictions,
        and AI explanations continue to work normally.
      </p>
      <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
        <div className="rounded-lg border border-white/10 bg-white/5 px-3 py-2">
          Type {props.machineType}
        </div>
        <div className="rounded-lg border border-white/10 bg-white/5 px-3 py-2">
          {Math.round(props.rpm)} rpm
        </div>
        <div className="rounded-lg border border-white/10 bg-white/5 px-3 py-2">
          {props.processTempK.toFixed(1)} K
        </div>
      </div>
    </div>
  );

  if (!webglOk) {
    return fallbackView;
  }

  return (
    <CanvasErrorBoundary fallback={fallbackView}>
      <div className="relative h-full min-h-[420px] w-full overflow-hidden rounded-2xl border border-white/10 bg-[#09101d]">
        <Canvas
          shadows
          dpr={[1, 2]}
          frameloop={tabHidden ? "never" : "always"}
          camera={{ fov: 42, near: 0.1, far: 50, position: [4.2, 2.75, 4.7] }}
        >
          <CncScene {...props} reducedMotion={reducedMotion} />
        </Canvas>
      </div>
    </CanvasErrorBoundary>
  );
}
