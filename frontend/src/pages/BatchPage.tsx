import { useState } from "react";
import { Download, FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { StatusBanner } from "@/components/StatusBanner";
import { ShapChart } from "@/components/ShapChart";
import { GenAiPanel } from "@/components/GenAiPanel";
import { runBatchPrediction, runPrediction } from "@/lib/api";
import type { BatchResponse, BatchRowResult } from "@/types/api";

interface BatchPageProps {
  useAi: boolean;
}

export function BatchPage({ useAi }: BatchPageProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [batchResult, setBatchResult] = useState<BatchResponse | null>(null);
  const [selectedRow, setSelectedRow] = useState<BatchRowResult | null>(null);
  const [regeneratingRow, setRegeneratingRow] = useState(false);

  const handleUpload = async () => {
    if (!selectedFile) return;
    setLoading(true);
    setError(null);
    setSelectedRow(null);
    try {
      const data = await runBatchPrediction(selectedFile, useAi);
      setBatchResult(data);
      if (data.rows.length > 0) {
        setSelectedRow(data.rows[0]);
      }
    } catch (err) {
      setBatchResult(null);
      setError(err instanceof Error ? err.message : "Batch prediction failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadResults = () => {
    if (!batchResult) return;
    const headers = [
      "row_index",
      "type",
      "air_temp_k",
      "process_temp_k",
      "rotational_speed_rpm",
      "torque_nm",
      "tool_wear_min",
      "status",
      "failure_probability",
      "failure_type",
      "confidence",
    ];
    const lines = [headers.join(",")];
    for (const r of batchResult.rows) {
      lines.push(
        [
          r.row_index,
          r.inputs.type,
          r.inputs.air_temp_k,
          r.inputs.process_temp_k,
          r.inputs.rotational_speed_rpm,
          r.inputs.torque_nm,
          r.inputs.tool_wear_min,
          r.prediction.status,
          r.prediction.failure_probability,
          r.prediction.failure_type ?? "",
          r.prediction.confidence ?? "",
        ].join(",")
      );
    }
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "batch_predictions.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRegenerateSelected = async () => {
    if (!selectedRow) return;
    setRegeneratingRow(true);
    try {
      const refreshed = await runPrediction(selectedRow.inputs, {
        useAi,
        forceRegenerate: true,
      });
      const updated: BatchRowResult = {
        ...selectedRow,
        prediction: refreshed.prediction,
        shap: refreshed.shap,
        genai: refreshed.genai,
      };
      setSelectedRow(updated);
      setBatchResult((prev) =>
        prev
          ? {
              ...prev,
              rows: prev.rows.map((r) => (r.row_index === updated.row_index ? updated : r)),
            }
          : prev
      );
    } finally {
      setRegeneratingRow(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Batch Prediction</h1>
          <p className="text-sm text-slate-300">
            Upload a CSV of telemetry rows, review failure flags in bulk, and click any row to inspect its SHAP and GenAI explanation.
          </p>
        </div>
        <a
          href="/api/batch/template"
          className="inline-flex h-9 items-center gap-2 rounded-lg border bg-white px-3 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50"
        >
          <Download className="h-3.5 w-3.5" />
          Download CSV Template
        </a>
      </div>

      {/* Upload Box */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <FileSpreadsheet className="h-4 w-4 text-primary" />
            Upload Telemetry CSV
          </CardTitle>
          <CardDescription>
            Required columns:{" "}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">
              type, air_temp_k, process_temp_k, rotational_speed_rpm, torque_nm, tool_wear_min
            </code>
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
            className="block w-full text-sm text-slate-600 file:mr-4 file:rounded-lg file:border-0 file:bg-primary/10 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-primary hover:file:bg-primary/20"
          />
          <Button onClick={handleUpload} disabled={!selectedFile || loading} className="shrink-0">
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Processing…
              </>
            ) : (
              <>
                <Upload className="h-4 w-4" />
                Run Batch
              </>
            )}
          </Button>
        </CardContent>
      </Card>

      {error && (
        <Alert variant="danger">
          <p className="font-semibold">CSV Validation / Batch Error</p>
          <p className="text-xs">{error}</p>
        </Alert>
      )}

      {batchResult && (
        <div className="space-y-6">
          {/* Summary counts */}
          <div className="grid gap-4 sm:grid-cols-4">
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground">Total Rows</p>
                <p className="mt-1 text-2xl font-bold tabular-nums">{batchResult.summary.total}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-emerald-700">OK</p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-700">
                  {batchResult.summary.ok}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-amber-700">Borderline</p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-amber-700">
                  {batchResult.summary.borderline}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-rose-700">Failure Predicted</p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-rose-700">
                  {batchResult.summary.failure}
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Results table */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <div>
                <CardTitle>Results Table</CardTitle>
                <CardDescription>Click any row below to view its explanation.</CardDescription>
              </div>
              <Button variant="outline" size="sm" onClick={handleDownloadResults}>
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </Button>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-600">
                    <tr>
                      <th className="border-b px-3 py-2 text-left">Row</th>
                      <th className="border-b px-3 py-2 text-left">Type</th>
                      <th className="border-b px-3 py-2 text-right">Prob.</th>
                      <th className="border-b px-3 py-2 text-left">Status</th>
                      <th className="border-b px-3 py-2 text-left">Failure Type</th>
                      <th className="border-b px-3 py-2 text-right">Confidence</th>
                    </tr>
                  </thead>
                  <tbody>
                    {batchResult.rows.map((row) => {
                      const active = selectedRow?.row_index === row.row_index;
                      const variant =
                        row.prediction.status === "OK"
                          ? "success"
                          : row.prediction.status === "BORDERLINE"
                            ? "warning"
                            : "danger";
                      return (
                        <tr
                          key={row.row_index}
                          onClick={() => setSelectedRow(row)}
                          className={`cursor-pointer border-b last:border-b-0 transition-colors ${
                            active ? "bg-primary/5" : "hover:bg-slate-50"
                          }`}
                        >
                          <td className="px-3 py-2 font-mono text-xs">#{row.row_index}</td>
                          <td className="px-3 py-2">{row.inputs.type}</td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {(row.prediction.failure_probability * 100).toFixed(1)}%
                          </td>
                          <td className="px-3 py-2">
                            <Badge variant={variant}>{row.prediction.status}</Badge>
                          </td>
                          <td className="px-3 py-2 text-slate-700">
                            {row.prediction.failure_type ?? "—"}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {row.prediction.confidence !== null
                              ? `${(row.prediction.confidence * 100).toFixed(1)}%`
                              : "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          {/* Selected row detail */}
          {selectedRow && (
            <div className="space-y-4">
              <h3 className="text-base font-semibold text-slate-900">
                Row #{selectedRow.row_index} Inspection
              </h3>
              <StatusBanner prediction={selectedRow.prediction} />
              <ShapChart
                shap={selectedRow.shap}
                failureType={selectedRow.prediction.failure_type}
              />
              <GenAiPanel
                genai={selectedRow.genai}
                cached={false}
                regenerating={regeneratingRow}
                onRegenerate={handleRegenerateSelected}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
