import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import type { MigrationEntry } from "./migration-inventory.js";

import {
  authoringScript,
  readAuthoringDefaults,
} from "./authoring-defaults.js";
import {
  compile,
  configuration,
  extractOriginalSnapshot,
} from "./legacy-build.js";
import {
  escapeHtml,
  playbackSnapshot,
  readLegacyCatalog,
  sourcePath,
} from "./legacy-catalog.js";
import {
  exportedNames,
  inspectMigrationSnapshot,
} from "./migration-inventory.js";
import { copyVendorAssets } from "./utils.js";

export interface MigrationReport {
  schema: 1;
  engineSha256: string;
  supportedRoots: string[];
  entries: MigrationEntry[];
}

export function migrationAnimationOutput(source: string): string {
  return "animations/" + source + ".html";
}

export function migrationInputHash(entry: MigrationEntry): string {
  return createHash("sha256")
    .update(
      JSON.stringify({
        inputs: entry.inputs,
        authoring: entry.authoring ?? null,
      }),
    )
    .digest("hex");
}
export function migrationSourceHash(entry: MigrationEntry): string {
  return createHash("sha256")
    .update(JSON.stringify(entry.inputs))
    .digest("hex");
}

export function migrationSummary(report: MigrationReport) {
  const entries = report.entries.filter((entry) => entry.kind === "entry");
  const count = (values: string[]) =>
    Object.fromEntries(
      [...new Set(values)]
        .sort()
        .map((value) => [
          value,
          values.filter((item) => item === value).length,
        ]),
    );
  return {
    scripts: report.entries.length,
    mainCandidates: entries.length,
    uniqueBuiltInputs: new Set(
      entries
        .filter((entry) => entry.build.status === "built")
        .map(migrationSourceHash),
    ).size,
    uniqueSuccessfulInputs: new Set(
      entries
        .filter(
          (entry) =>
            entry.verification?.timeline === "completed" &&
            Array.isArray(entry.verification.errors) &&
            !entry.verification.errors.length,
        )
        .map(migrationSourceHash),
    ).size,
    uniqueBuiltConfigurations: new Set(
      entries
        .filter((entry) => entry.build.status === "built")
        .map(migrationInputHash),
    ).size,
    uniqueSuccessfulConfigurations: new Set(
      entries
        .filter(
          (entry) =>
            entry.verification?.timeline === "completed" &&
            Array.isArray(entry.verification.errors) &&
            !entry.verification.errors.length,
        )
        .map(migrationInputHash),
    ).size,
    modules: report.entries.filter((entry) => entry.kind === "module").length,
    candidates: report.entries.filter((entry) => entry.kind === "candidate")
      .length,
    builds: count(entries.map((entry) => entry.build.status)),
    roots: count(entries.flatMap((entry) => entry.roots)),
    unsupportedRoots: count(
      entries.flatMap((entry) =>
        entry.blockers.filter((blocker) =>
          blocker.startsWith("unsupported root: "),
        ),
      ),
    ),
    initialization: count(
      entries.map((entry) => entry.verification?.initialization ?? "not-run"),
    ),
    interactions: count(
      entries.map((entry) =>
        String(entry.verification?.interactions ?? "not-run"),
      ),
    ),
    timeline: count(
      entries.map((entry) => entry.verification?.timeline ?? "not-run"),
    ),
    visualReview: count(
      entries.map(
        (entry) => entry.verification?.visualReview ?? "not-reviewed",
      ),
    ),
    snapshots: Object.fromEntries(
      [...new Set(report.entries.map((entry) => entry.snapshot))].map(
        (snapshot) => [
          snapshot,
          {
            scripts: report.entries.filter(
              (entry) => entry.snapshot === snapshot,
            ).length,
            entries: entries.filter((entry) => entry.snapshot === snapshot)
              .length,
            builds: count(
              entries
                .filter((entry) => entry.snapshot === snapshot)
                .map((entry) => entry.build.status),
            ),
          },
        ],
      ),
    ),
  };
}

export function writeMigrationReport(
  output: string,
  report: MigrationReport,
): void {
  for (const entry of report.entries) {
    const evidence = entry.verification;
    if (
      evidence &&
      (entry.build.status !== "built" ||
        evidence.engineSha256 !== report.engineSha256 ||
        evidence.sourceBlob !== entry.blob ||
        evidence.inputSha256 !== migrationInputHash(entry))
    )
      delete entry.verification;
  }
  const summary = migrationSummary(report);
  fs.writeFileSync(
    path.join(output, "migration.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
  fs.writeFileSync(
    path.join(output, "summary.json"),
    JSON.stringify(summary, null, 2) + "\n",
  );
  fs.writeFileSync(
    path.join(output, "view.html"),
    `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>历史动画</title><script type="module" src="./element.js"></script><style>body{font:15px/1.6 system-ui;margin:0;color:#20252b}header{padding:12px 24px;border-bottom:1px solid #ddd}h1{font-size:18px;margin:4px 0}p{margin:4px 0}pre{white-space:pre-wrap}sd-animation{display:block;width:100%;height:78vh}#status{color:#576574}</style></head><body><header><a href="index.html">迁移目录</a><h1 id="title">正在加载来源…</h1><p id="status"></p><p>点击画布后按 N 前进，P 回退。这里复用 SD 的正式内嵌播放器；自动检查与完整视觉验收分开记录。</p><details><summary>诊断</summary><pre id="diagnostics"></pre></details></header><main></main><script type="module">
try {
  const requested = new URL(location.href).searchParams.get('entry');
  const response = await fetch('./migration.json');
  if (!response.ok) throw new Error('迁移清单加载失败');
  const report = await response.json();
  const entry = report.entries.find(entry => entry.build.status === 'built' && entry.build.output === requested);
  if (!entry) throw new Error('没有找到已构建的本地动画入口');
  document.querySelector('#title').textContent = entry.snapshot + ' / ' + entry.source;
  const evidence = entry.verification;
  document.querySelector('#status').textContent = '初始化：' + (evidence?.initialization ?? 'not-run') + ' · 主流程：' + (evidence?.timeline ?? 'not-run') + ' · 交互抽查：' + (evidence?.interactions ?? 'not-run') + ' · 视觉验收：' + (evidence?.visualReview ?? 'not-reviewed');
  document.querySelector('#diagnostics').textContent = JSON.stringify({authoring:entry.authoring,blockers:entry.blockers,verification:evidence}, null, 2);
  const host = document.createElement('sd-animation');
  const source = entry.build.output.split('/').map(encodeURIComponent).join('/');
  host.setAttribute('src', source);
  const bounds = evidence?.bounds;
  if (bounds && ['x','y','width','height'].every(key => Number.isFinite(bounds[key])))
    host.setAttribute('viewbox', [bounds.x - 12,bounds.y - 12,Math.max(bounds.width + 24,40),Math.max(bounds.height + 24,40)].join(' '));
  document.querySelector('main').appendChild(host);
} catch(error) { document.querySelector('#title').textContent = String(error); }
</script></body></html>`,
  );
  const cell = (text: string) => `<td>${escapeHtml(text)}</td>`;
  const rows = report.entries.map(
    (entry) =>
      `<tr><td>${escapeHtml(entry.snapshot)}</td><td>${entry.build.output ? `<a href="view.html?entry=${encodeURIComponent(entry.build.output)}" target="_blank" rel="noopener">${escapeHtml(entry.source)}</a>` : escapeHtml(entry.source)}</td>${cell(entry.kind)}${cell(entry.build.status)}${cell(entry.verification?.initialization ?? "not-run")}${cell(entry.verification?.timeline ?? "not-run")}${cell(String(entry.verification?.interactions ?? "not-run"))}${cell(entry.verification?.rewindReplay ?? "not-run")}${cell(entry.verification?.midpointChecks ?? "not-run")}${cell(entry.verification?.visualReview ?? "not-reviewed")}<td><details><summary>${entry.blockers.length ? entry.blockers.length + " 个阻塞" : "API 与来源"}</summary><p>${escapeHtml(entry.blockers.join("; "))}</p><p>${escapeHtml(entry.build.error ?? "")}</p><p>API: ${escapeHtml(entry.roots.join(", "))}</p><p>Methods (untyped): ${escapeHtml(entry.methods.join(", "))}</p><p>Authoring profile: ${escapeHtml(entry.authoring?.profile ?? "unspecified")}</p><p>Git blob: ${entry.blob} · 导入闭包 ${entry.inputs.length} 文件</p><pre>${escapeHtml(JSON.stringify(entry.verification ?? {}, null, 2))}</pre></details></td></tr>`,
  );
  fs.writeFileSync(
    path.join(output, "index.html"),
    `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>历史动画迁移进度</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font:15px/1.6 system-ui;margin:32px;color:#20252b}table{border-collapse:collapse;width:100%}th,td{text-align:left;vertical-align:top;padding:8px;border-bottom:1px solid #ddd}th{position:sticky;top:0;background:white}input{font:inherit;padding:8px;width:min(90%,700px)}details{max-width:400px}pre{white-space:pre-wrap;overflow-wrap:anywhere}td:nth-child(2){overflow-wrap:anywhere;max-width:400px}</style></head><body><h1>历史动画迁移进度</h1><p>${summary.scripts} 个脚本候选；${summary.mainCandidates} 个检测到 main 调用的入口候选，${summary.modules} 个模块，${summary.candidates} 个待识别脚本。不同快照分别计数，未按课程去重。</p><p>统一使用当前 SD。静态分析只筛选候选；构建、初始化、播放结束、中间态和视觉验收分别记录。完成主流程不等于交互已验收；空画面不算成功。没有 main 的脚本暂不自动当作可播放入口。</p><p><a href="summary.json">汇总</a> · <a href="migration.json">完整状态与来源</a> · <a href="../index.html">已深度验证的样例</a></p><label>筛选 <input id="filter" type="search" placeholder="KMP、v1、failed、unsupported root: Tree…"></label><table><thead><tr><th>版本</th><th>脚本</th><th>类型</th><th>编译</th><th>初始化</th><th>主流程</th><th>交互抽查</th><th>回退重播</th><th>中间态</th><th>视觉验收</th><th>证据 / 阻塞</th></tr></thead><tbody>${rows.join("\n")}</tbody></table><script>document.querySelector('#filter').addEventListener('input',event=>{const query=event.target.value.toLowerCase();document.querySelectorAll('tbody tr').forEach(row=>{row.hidden=!row.textContent.toLowerCase().includes(query)})})</script></body></html>`,
  );
}

export async function migrateLibrary(
  archiveRoot: string,
  output: string,
  operation: "inventory" | "build",
  snapshotId?: string,
): Promise<void> {
  const catalog = readLegacyCatalog(archiveRoot);
  if (
    snapshotId &&
    !catalog.snapshots.some((snapshot) => snapshot.id === snapshotId)
  )
    throw new Error(`Unknown snapshot: ${snapshotId}`);
  const engine = path.resolve(archiveRoot, "../../dist/sd.js");
  if (!fs.existsSync(engine))
    throw new Error(
      "Build the current SD engine first: pnpm exec gulp sd -o dist",
    );
  const engineSha256 = createHash("sha256")
    .update(fs.readFileSync(engine))
    .digest("hex");
  const supportedRoots = exportedNames(
    fs.readFileSync(
      path.resolve(archiveRoot, "../../packages/components/src/pmake.ts"),
      "utf8",
    ),
  );
  const reportFile = path.join(output, "migration.json");
  const previous: MigrationReport | undefined = fs.existsSync(reportFile)
    ? (JSON.parse(fs.readFileSync(reportFile, "utf8")) as MigrationReport)
    : undefined;
  const report: MigrationReport = {
    schema: 1,
    engineSha256,
    supportedRoots,
    entries: [],
  };
  fs.mkdirSync(output, { recursive: true });
  fs.copyFileSync(engine, path.join(output, "sd.js"));
  const element = path.resolve(
    archiveRoot,
    "../../packages/element/dist/element.js",
  );
  if (!fs.existsSync(element))
    throw new Error("Build the SD element package first: pnpm -r build");
  fs.copyFileSync(element, path.join(output, "element.js"));
  copyVendorAssets(output);
  for (const snapshot of catalog.snapshots) {
    const sources = path.join(output, "sources", snapshot.id);
    extractOriginalSnapshot(
      archiveRoot,
      snapshot,
      sources,
      catalog.supplements,
    );
    const entries = inspectMigrationSnapshot(
      playbackSnapshot(catalog, snapshot),
      sources,
      supportedRoots,
    );
    for (const entry of entries) {
      entry.authoring = readAuthoringDefaults(
        archiveRoot,
        snapshot.id,
        entry.source,
      );
      const old = previous?.entries.find(
        (candidate) =>
          candidate.snapshot === entry.snapshot &&
          candidate.source === entry.source,
      );
      if (
        previous?.schema === report.schema &&
        old &&
        old.kind === entry.kind &&
        JSON.stringify(old.authoring) === JSON.stringify(entry.authoring) &&
        JSON.stringify(old.inputs) === JSON.stringify(entry.inputs) &&
        JSON.stringify(old.blockers) === JSON.stringify(entry.blockers)
      ) {
        if (
          old.build.output ===
            snapshot.id + "/" + migrationAnimationOutput(entry.source) &&
          fs.existsSync(path.join(output, old.build.output)) &&
          fs.existsSync(
            path.join(output, old.build.output.replace(/\.html$/, ".js")),
          )
        )
          entry.build = old.build;
        if (
          entry.build.status === "built" &&
          old.verification?.engineSha256 === engineSha256 &&
          old.verification.sourceBlob === entry.blob
        )
          entry.verification = old.verification;
      } else {
        fs.rmSync(
          path.join(
            output,
            snapshot.id,
            migrationAnimationOutput(entry.source),
          ),
          { force: true },
        );
      }
      report.entries.push(entry);
    }
    writeMigrationReport(output, report);
    if (operation !== "build" || (snapshotId && snapshot.id !== snapshotId))
      continue;
    const pending = entries.filter(
      (entry) =>
        entry.kind === "entry" &&
        !entry.blockers.length &&
        entry.build.status !== "built",
    );
    console.log(
      `${snapshot.id}: ${entries.length} script candidates, ${pending.length} entries to compile`,
    );
    for (const [index, entry] of pending.entries()) {
      const relative =
        snapshot.id + "/" + migrationAnimationOutput(entry.source);
      const html = path.join(output, relative);
      fs.rmSync(html, { force: true });
      try {
        const config = configuration(sources);
        fs.mkdirSync(path.dirname(html), { recursive: true });
        await compile({
          ...config,
          entry: sourcePath(sources, entry.source),
          resolve: { ...config.resolve, alias: {} },
          externals: {
            "@/sd": "sdHistoricalAuthoring",
            "@whosejam/sd": "sdHistoricalAuthoring",
          },
          output: {
            path: path.dirname(html),
            filename: path.basename(html, ".html") + ".js",
          },
        });
        const base = path
          .relative(path.dirname(html), output)
          .split(path.sep)
          .join("/");
        fs.writeFileSync(
          html,
          `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${escapeHtml(entry.source)}</title><script src="${base}/vendor/dagre.js"></script><script src="${base}/vendor/MathJax3/Tex-SVG.js"></script></head><body style="margin:0;overflow:hidden"><script src="${base}/sd.js" data-base="${base}"></script>${authoringScript(entry.authoring!)}<script src="${encodeURIComponent(path.basename(html, ".html") + ".js")}"></script></body></html>`,
        );
        entry.build = { status: "built", output: relative };
      } catch (error) {
        entry.build = { status: "failed", error: String(error) };
      }
      writeMigrationReport(output, report);
      if (index % 10 === 0 || index === pending.length - 1)
        console.log(
          `${snapshot.id}: compiled ${index + 1}/${pending.length}, latest ${entry.build.status}: ${entry.source}`,
        );
    }
  }
  writeMigrationReport(output, report);
  console.log(JSON.stringify(migrationSummary(report)));
  console.log(path.join(output, "index.html"));
}
