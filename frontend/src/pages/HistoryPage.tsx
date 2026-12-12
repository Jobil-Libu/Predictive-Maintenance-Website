import { Clock, RotateCcw, Trash2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { HistoryEntry, SensorReadings } from "@/types/api";

interface HistoryPageProps {
  entries: HistoryEntry[];
  onClear: () => void;
  onReplay: (inputs: SensorReadings) => void;
}

export function HistoryPage({ entries, onClear, onReplay }: HistoryPageProps) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Session History</h1>
          <p className="text-sm text-slate-300">
            Diagnostic runs executed during this browser session.
          </p>
        </div>
        {entries.length > 0 && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClear}
            className="border-slate-500 bg-slate-800 text-slate-100 hover:bg-slate-700 hover:text-white"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear History
          </Button>
        )}
      </div>

      {entries.length === 0 ? (
        <Card className="border-dashed bg-slate-50/60">
          <CardContent className="flex min-h-[260px] flex-col items-center justify-center p-8 text-center">
            <Clock className="h-8 w-8 text-slate-900" />
            <h3 className="mt-3 text-base font-semibold text-slate-900">No predictions yet</h3>
            <p className="mt-1 max-w-sm text-sm text-slate-900">
              Run diagnostics on the Predict page and each check will appear here with its inputs and verdict.
            </p>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Prediction Log ({entries.length})</CardTitle>
            <CardDescription>Most recent predictions appear first.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-600">
                  <tr>
                    <th className="border-b px-3 py-2 text-left">Time</th>
                    <th className="border-b px-3 py-2 text-left">Type / Preset</th>
                    <th className="border-b px-3 py-2 text-left">Readings</th>
                    <th className="border-b px-3 py-2 text-left">Result</th>
                    <th className="border-b px-3 py-2 text-right">Prob.</th>
                    <th className="border-b px-3 py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((item) => {
                    const pred = item.response.prediction;
                    const variant =
                      pred.status === "OK"
                        ? "success"
                        : pred.status === "BORDERLINE"
                          ? "warning"
                          : "danger";
                    return (
                      <tr key={item.id} className="border-b last:border-b-0">
                        <td className="whitespace-nowrap px-3 py-2.5 text-xs text-muted-foreground">
                          {item.timestamp}
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="font-medium">Type {item.inputs.type}</span>
                          {item.presetName && (
                            <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">
                              {item.presetName}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-xs text-slate-600">
                          Air {item.inputs.air_temp_k}K · Proc {item.inputs.process_temp_k}K ·{" "}
                          {item.inputs.rotational_speed_rpm} rpm · {item.inputs.torque_nm} Nm ·{" "}
                          {item.inputs.tool_wear_min} min
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant={variant}>{pred.status}</Badge>
                            {pred.failure_type && (
                              <span className="text-xs text-slate-700">{pred.failure_type}</span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {(pred.failure_probability * 100).toFixed(1)}%
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => onReplay(item.inputs)}
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Load
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}