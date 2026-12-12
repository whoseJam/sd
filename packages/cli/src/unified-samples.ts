import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import type { AuthoringConfiguration } from "./authoring-defaults.js";

import {
  authoringScript,
  readAuthoringDefaults,
} from "./authoring-defaults.js";
import { compile, configuration, extractSnapshot } from "./legacy-build.js";
import {
  getSnapshot,
  readLegacyCatalog,
  sourcePath,
} from "./legacy-catalog.js";
import { copyVendorAssets } from "./utils.js";

function writePage(
  output: string,
  id: string,
  label: string,
  authoring?: AuthoringConfiguration,
): void {
  fs.writeFileSync(
    path.join(output, "animations", id + ".html"),
    `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${label}</title><script src="../vendor/dagre.js"></script><script src="../vendor/MathJax3/Tex-SVG.js"></script></head><body style="margin:0;overflow:hidden"><script src="../sd.js" data-base=".."></script>${authoring ? authoringScript(authoring) : ""}<script src="./${id}.js"></script></body></html>`,
  );
}

export const unifiedSamples = [
  {
    id: "queue",
    source: "example/队列/子文件夹1/普通队列.js",
    label: "普通队列",
    helpers: [],
  },
  {
    id: "kmp",
    source: "work/KMP/KMP概述/KMP匹配.js",
    label: "KMP 匹配",
    helpers: ["work/KMP/_/KMP.js", "work/KMP/_/BuildLenSync.js"],
  },
  {
    id: "polynomials",
    source: "work/FFT/FFT概述/多项式与函数.js",
    label: "多项式与函数",
    helpers: [],
  },
];

export async function buildUnifiedSamples(
  archiveRoot: string,
  output: string,
): Promise<void> {
  const catalog = readLegacyCatalog(archiveRoot);
  const snapshot = getSnapshot(catalog, "v2");
  const sources = path.join(output, "sources", snapshot.id);
  extractSnapshot(archiveRoot, snapshot, sources, catalog.supplements);
  const engine = path.resolve(archiveRoot, "../../dist/sd.js");
  if (!fs.existsSync(engine))
    throw new Error(
      "Build the current SD engine first: pnpm exec gulp sd -o dist",
    );
  fs.mkdirSync(path.join(output, "animations"), { recursive: true });
  for (const file of [
    "index.html",
    "provenance.json",
    ...unifiedSamples.map((sample) => "animations/" + sample.id + ".html"),
    "animations/native.html",
  ]) {
    fs.rmSync(path.join(output, file), { force: true });
  }
  fs.copyFileSync(engine, path.join(output, "sd.js"));
  copyVendorAssets(output);
  const results = [];
  for (const sample of unifiedSamples) {
    const inputs = [sample.source, ...sample.helpers].map((source) => {
      const original = snapshot.files.find((file) => file.path === source);
      if (!original) throw new Error(`No archived sample input: ${source}`);
      const bytes = fs.readFileSync(sourcePath(sources, source));
      const blob = createHash("sha1")
        .update(`blob ${bytes.length}\0`)
        .update(bytes)
        .digest("hex");
      if (blob !== original.blob)
        throw new Error(
          `Unified sample must retain its original source: ${source}`,
        );
      return { source, blob };
    });
    const authoring = readAuthoringDefaults(
      archiveRoot,
      snapshot.id,
      sample.source,
    );
    const config = configuration(sources);
    await compile({
      ...config,
      entry: sourcePath(sources, sample.source),
      resolve: { ...config.resolve, alias: {} },
      externals: { "@/sd": "sdHistoricalAuthoring" },
      output: {
        path: path.join(output, "animations"),
        filename: sample.id + ".js",
      },
    });
    writePage(output, sample.id, sample.label, authoring);
    results.push({
      ...sample,
      snapshot: snapshot.id,
      authoring,
      commit: snapshot.commit,
      inputs,
      runtime: "current SD",
      output: "animations/" + sample.id + ".html",
    });
  }
  const nativeSource = path.resolve(
    archiveRoot,
    "../../examples/animations/unified-native.ts",
  );
  const nativeConfig = configuration(sources);
  await compile({
    ...nativeConfig,
    entry: nativeSource,
    resolve: { ...nativeConfig.resolve, alias: {} },
    externals: { "@whosejam/sd": "sd" },
    output: { path: path.join(output, "animations"), filename: "native.js" },
  });
  writePage(output, "native", "共享组件的新写法");
  fs.writeFileSync(
    path.join(output, "provenance.json"),
    JSON.stringify(
      {
        engineSha256: createHash("sha256")
          .update(fs.readFileSync(engine))
          .digest("hex"),
        samples: results,
        native: {
          source: "examples/animations/unified-native.ts",
          sha256: createHash("sha256")
            .update(fs.readFileSync(nativeSource))
            .digest("hex"),
        },
      },
      null,
      2,
    ) + "\n",
  );
  fs.writeFileSync(
    path.join(output, "index.html"),
    `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>统一运行时样例</title></head><body><h1>统一运行时样例</h1><p>归档原文通过显式 pmake 创作入口调用当前 SD 的组件和时间线。N 前进，P 回退。</p><ul>${results.map((sample) => `<li><a href="${sample.output}">${sample.label}</a></li>`).join("")}<li><a href="animations/native.html">共享组件的新写法</a></li></ul><a href="./provenance.json">来源与内容校验</a></body></html>`,
  );
  console.log(path.join(output, "index.html"));
}
