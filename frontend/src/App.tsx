import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { ParallaxBackground } from "@/components/ParallaxBackground";
import { Alert } from "@/components/ui/alert";
import { HomePage } from "@/pages/HomePage";
import { PredictPage } from "@/pages/PredictPage";
import { ModelInfoPage } from "@/pages/ModelInfoPage";
import { BatchPage } from "@/pages/BatchPage";
import { HistoryPage } from "@/pages/HistoryPage";
import { fetchMetadata } from "@/lib/api";
import type {
  AppMetadata,
  HistoryEntry,
  PageId,
  PredictResponse,
  SensorReadings,
} from "@/types/api";

const SimulationPage = lazy(() =>
  import("@/pages/SimulationPage").then((m) => ({ default: m.SimulationPage }))
);

const HISTORY_STORAGE_KEY = "maintai_session_history";

const PAGE_TO_PATH: Record<PageId, string> = {
  simulation: "/",
  predict: "/predict",
  "model-info": "/model-info",
  batch: "/batch",
  history: "/history",
  about: "/about",
};

function pageFromPathname(pathname: string): PageId {
  const normalized = pathname.replace(/\/+$/, "") || "/";
  const match = (Object.entries(PAGE_TO_PATH) as Array<[PageId, string]>).find(
    ([, path]) => path === normalized
  );
  return match ? match[0] : "simulation";
}

function loadSessionHistory(): HistoryEntry[] {
  try {
    const raw = sessionStorage.getItem(HISTORY_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as HistoryEntry[]) : [];
  } catch {
    return [];
  }
}

function SimulationSkeleton() {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="glass-panel h-[460px] animate-pulse rounded-2xl lg:col-span-4" />
        <div className="glass-panel h-[460px] animate-pulse rounded-2xl lg:col-span-4" />
        <div className="glass-panel h-[460px] animate-pulse rounded-2xl lg:col-span-4" />
      </div>
      <div className="glass-panel h-20 animate-pulse rounded-2xl" />
    </div>
  );
}

export function App() {
  const [activePage, setActivePage] = useState<PageId>(() =>
    pageFromPathname(window.location.pathname)
  );
  const [useAi, setUseAi] = useState(true);
  const [metadata, setMetadata] = useState<AppMetadata | null>(null);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>(loadSessionHistory);
  const [replayInputs, setReplayInputs] = useState<SensorReadings | null>(null);

  const navigate = useCallback((page: PageId) => {
    setActivePage(page);
    const targetPath = PAGE_TO_PATH[page];
    if (window.location.pathname !== targetPath) {
      window.history.pushState({ page }, "", targetPath);
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setActivePage(pageFromPathname(window.location.pathname));
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    fetchMetadata()
      .then(setMetadata)
      .catch((err) =>
        setMetaError(
          err instanceof Error
            ? err.message
            : "Cannot reach FastAPI backend. Ensure uvicorn is running on port 8000."
        )
      );
  }, []);

  useEffect(() => {
    try {
      sessionStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history));
    } catch {
      // Ignore storage quota errors
    }
  }, [history]);

  const handleRecordHistory = (
    inputs: SensorReadings,
    response: PredictResponse,
    presetName?: string
  ) => {
    const entry: HistoryEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toLocaleTimeString(),
      presetName,
      inputs: { ...inputs },
      response,
    };
    setHistory((prev) => [entry, ...prev].slice(0, 50));
  };

  const handleReplay = (inputs: SensorReadings) => {
    setReplayInputs({ ...inputs });
    navigate("predict");
  };

  return (
    <div className="relative flex min-h-screen flex-col bg-[#0b1220] text-slate-100">
      <ParallaxBackground />

      <div className="relative z-10 flex min-h-screen flex-col">
        <Navbar
          activePage={activePage}
          onNavigate={navigate}
          useAi={useAi}
          onToggleAi={setUseAi}
          apiKeyFound={metadata?.api_key_found ?? false}
          modelsLoaded={metadata?.models_loaded ?? false}
          isStub={metadata?.is_stub ?? false}
          historyCount={history.length}
        />

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto flex max-w-7xl flex-col justify-between space-y-6">
            {metaError && (
              <Alert variant="danger" className="flex items-start gap-2.5 rounded-2xl">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p className="font-semibold">Backend Connection Error</p>
                  <p className="text-xs">{metaError}</p>
                </div>
              </Alert>
            )}

            {metadata && !metadata.models_loaded && metadata.model_error && (
              <Alert variant="danger" className="flex items-start gap-2.5 rounded-2xl">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p className="font-semibold">Model Files Missing or Failed to Load</p>
                  <p className="text-xs">{metadata.model_error}</p>
                </div>
              </Alert>
            )}

            {!metadata && !metaError ? (
              <SimulationSkeleton />
            ) : (
              <AnimatePresence mode="wait">
                <motion.div
                  key={activePage}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18 }}
                >
                  {activePage === "simulation" && metadata && (
                    <Suspense fallback={<SimulationSkeleton />}>
                      <SimulationPage metadata={metadata} useAi={useAi} />
                    </Suspense>
                  )}
                  {activePage === "predict" && metadata && (
                    <PredictPage
                      metadata={metadata}
                      useAi={useAi}
                      initialInputs={replayInputs}
                      onRecordHistory={handleRecordHistory}
                    />
                  )}
                  {activePage === "model-info" && <ModelInfoPage />}
                  {activePage === "batch" && <BatchPage useAi={useAi} />}
                  {activePage === "history" && (
                    <HistoryPage
                      entries={history}
                      onClear={() => setHistory([])}
                      onReplay={handleReplay}
                    />
                  )}
                  {activePage === "about" && <HomePage onNavigate={navigate} />}
                </motion.div>
              </AnimatePresence>
            )}

            <Footer />
          </div>
        </main>
      </div>
    </div>
  );
}

export default App;
