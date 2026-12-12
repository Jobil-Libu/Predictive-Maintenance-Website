import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(__dirname, "..");
const rootDir = path.resolve(frontendDir, "..");
const modelInfo = JSON.parse(
  fs.readFileSync(path.join(rootDir, "data", "model_info.json"), "utf8")
);

const server = await createServer({
  root: frontendDir,
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "silent",
});

try {
  const { ModelInfoPage } = await server.ssrLoadModule("/src/pages/ModelInfoPage.tsx");
  const html = renderToStaticMarkup(React.createElement(ModelInfoPage, { initialData: modelInfo }));

  const lowerHtml = html.toLowerCase();
  if (lowerHtml.includes("placeholder") || lowerHtml.includes("todo")) {
    throw new Error("Rendered ModelInfoPage HTML contains 'placeholder' or 'todo'.");
  }

  for (const row of modelInfo.stage1.comparison) {
    if (!html.includes(row.Model)) {
      throw new Error(`Missing Stage 1 model in rendered HTML: ${row.Model}`);
    }
  }
  for (const row of modelInfo.stage2.comparison) {
    if (!html.includes(row.Model)) {
      throw new Error(`Missing Stage 2 model in rendered HTML: ${row.Model}`);
    }
  }
  for (const label of modelInfo.end_to_end.labels) {
    if (!html.includes(label)) {
      throw new Error(`Missing end-to-end label in rendered HTML: ${label}`);
    }
  }

  const requiredSnippets = [
    modelInfo.settings.threshold.toFixed(4),
    "chosen on training data to favour finding failures: maximises the F2 score",
    `/plots/stage1_comparison.png`,
    `/plots/stage2_comparison.png`,
    `/plots/stage1_confusion_matrix.png`,
    `/plots/stage2_confusion_matrix.png`,
    `/plots/end_to_end_confusion_matrix.png`,
    String(modelInfo.end_to_end.missed_by_stage1),
    String(modelInfo.end_to_end.real_failures),
    String(modelInfo.end_to_end.false_alarms),
    `${(modelInfo.end_to_end.correct_type_end_to_end * 100).toFixed(1)}%`,
  ];

  for (const snippet of requiredSnippets) {
    if (!html.includes(snippet)) {
      throw new Error(`Missing expected snippet in rendered HTML: ${snippet}`);
    }
  }

  console.log("ModelInfoPage SSR verification passed.");
} finally {
  await server.close();
}
