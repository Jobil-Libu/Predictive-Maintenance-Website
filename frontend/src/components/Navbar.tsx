import {
  Activity,
  Clock,
  FileSpreadsheet,
  HelpCircle,
  Info,
  Settings,
  Sparkles,
  Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { PageId } from "@/types/api";

interface NavbarProps {
  activePage: PageId;
  onNavigate: (page: PageId) => void;
  useAi: boolean;
  onToggleAi: (val: boolean) => void;
  apiKeyFound: boolean;
  modelsLoaded: boolean;
  isStub: boolean;
  historyCount: number;
}

const NAV_ITEMS: Array<{ id: PageId; label: string; icon: typeof Activity }> = [
  { id: "simulation", label: "Simulation", icon: Activity },
  { id: "predict", label: "Predict", icon: Zap },
  { id: "model-info", label: "Model Info", icon: Info },
  { id: "batch", label: "Batch", icon: FileSpreadsheet },
  { id: "history", label: "History", icon: Clock },
  { id: "about", label: "About", icon: HelpCircle },
];

export function Navbar({
  activePage,
  onNavigate,
  useAi,
  onToggleAi,
  apiKeyFound,
  modelsLoaded,
  isStub,
  historyCount,
}: NavbarProps) {
  const statusDotClass = !modelsLoaded
    ? "bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.8)]"
    : apiKeyFound
      ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]"
      : "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.8)]";

  const statusLabel = !modelsLoaded
    ? "Model Error"
    : apiKeyFound
      ? "API Ready"
      : "Models Ready";

  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0b1220]/80 text-white shadow-lg backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        {/* Left: Gear Brand */}
        <button
          type="button"
          onClick={() => onNavigate("simulation")}
          className="flex items-center gap-2.5 text-left transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300 rounded-lg"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15 ring-1 ring-white/20">
            <Settings className="h-4.5 w-4.5 text-white" />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-base font-semibold tracking-tight">
              AI Predictive Maintenance
            </span>
            {isStub && (
              <span className="hidden rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-medium text-amber-200 ring-1 ring-amber-300/30 sm:inline-block">
                Stub
              </span>
            )}
          </div>
        </button>

        {/* Center: Nav Pills */}
        <nav className="flex items-center gap-1 overflow-x-auto" aria-label="Primary Navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={cn(
                  "flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-medium transition-all sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5ad1ff]",
                  active
                    ? "bg-[#5ad1ff] font-semibold text-[#0b1220] shadow-[0_0_16px_rgba(90,209,255,0.45)]"
                    : "text-slate-300 hover:bg-white/10 hover:text-white"
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
                {item.id === "history" && historyCount > 0 && (
                  <span className="rounded-full bg-white/20 px-1.5 py-0.2 text-[10px] tabular-nums">
                    {historyCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Right: AI Toggle + API Ready Pill */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onToggleAi(!useAi)}
            title="Toggle GenAI explanations vs fallback template"
            className={cn(
              "flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
              useAi
                ? "border-blue-300/35 bg-blue-500/25 text-blue-100 hover:bg-blue-500/35"
                : "border-white/15 bg-white/10 text-slate-300 hover:bg-white/15"
            )}
          >
            <Sparkles className="h-3 w-3" />
            <span>{useAi ? "AI On" : "AI Off"}</span>
          </button>

          <div
            title={
              !modelsLoaded
                ? "Model artifacts failed to load"
                : apiKeyFound
                  ? "Models loaded & GENAI_API_KEY detected"
                  : "Models loaded (No GENAI_API_KEY found — using fallback templates)"
            }
            className="flex items-center gap-2 rounded-full border border-white/15 bg-[#081d40]/80 px-3 py-1 text-xs font-medium text-blue-50"
          >
            <span className={cn("h-2 w-2 rounded-full", statusDotClass)} />
            <span>{statusLabel}</span>
          </div>
        </div>
      </div>
    </header>
  );
}
