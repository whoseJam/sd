#!/usr/bin/env bun

import fs from "node:fs";
import path from "node:path";

import type { LegacyBuildResult } from "./legacy-build.js";
import type { LegacySnapshot } from "./legacy-catalog.js";

import {
  buildAnimation,
  buildDeck,
  buildDecks,
  buildRuntime,
  extractSnapshot,
} from "./legacy-build.js";
import {
  escapeHtml,
  getSnapshot,
  isAnimation,
  playbackSnapshot,
  readLegacyCatalog,
  topLevelDecks,
} from "./legacy-catalog.js";
import { migrateLibrary } from "./migration-library.js";
import { buildUnifiedSamples } from "./unified-samples.js";
import { copyVendorAssets } from "./utils.js";

const repo = process.env.REPO ?? process.cwd();
const archiveRoot = path.join(repo, "__deprecated__", "pmake");
const outputRoot = path.join(
  process.env.REVEAL_ROOT ?? path.join(repo, "dist"),
  "legacy",
);

function readResults(snapshot: LegacySnapshot): LegacyBuildResult[] {
  const file = path.join(outputRoot, snapshot.id, "build-results.json");
  return fs.existsSync(file)
    ? (JSON.parse(fs.readFileSync(file, "utf8")) as LegacyBuildResult[])
    : [];
}

function writeIndex(): void {
  const catalog = readLegacyCatalog(archiveRoot);
  const sections = catalog.snapshots.map((preserved) => {
    const snapshot = playbackSnapshot(catalog, preserved);
    const results = new Map(
      readResults(snapshot).map((result) => [result.source, result]),
    );
    const entries = snapshot.files.filter(isAnimation).map((entry) => {
      const result = results.get(entry.path);
      const name = escapeHtml(entry.path);
      const label =
        result?.status === "built"
          ? `<a href="${encodeURI(snapshot.id + "/" + result.output)}" target="_blank" rel="noopener">${name}</a> <small>构建通过 · 播放待验收</small>`
          : `${name} <small>${result?.status === "failed" ? "存在构建或内容缺项" : "未构建"}</small>`;
      const command = `pnpm legacy build ${snapshot.id} --animation ${JSON.stringify(entry.path)}`;
      return `<li>${label}<details><summary>构建命令与诊断</summary><code>${escapeHtml(command)}</code>${result?.error ? `<pre>${escapeHtml(result.error)}</pre>` : ""}</details></li>`;
    });
    const roots = new Set(topLevelDecks(snapshot));
    const deckEntry = (source: string) => {
      const result = results.get(source);
      const directory = path.posix.dirname(source);
      const label = result?.output
        ? `<a href="${encodeURI(snapshot.id + "/" + result.output)}" target="_blank" rel="noopener">${escapeHtml(directory)}</a>`
        : escapeHtml(directory);
      return `<li>${label} <small>${result?.status === "built" ? "构建通过 · 播放待验收" : result?.status === "failed" ? "存在构建或内容缺项" : "未构建"}</small>${result?.error ? `<pre>${escapeHtml(result.error)}</pre>` : ""}</li>`;
    };
    const decks = [...roots].map((directory) =>
      deckEntry(directory + "/ppt.html"),
    );
    const chapters = snapshot.files
      .filter(
        (file) =>
          file.path.endsWith("/ppt.html") &&
          !roots.has(path.posix.dirname(file.path)),
      )
      .map((file) => deckEntry(file.path));
    return `<section><h2>${escapeHtml(snapshot.label)}</h2><p>${snapshot.commit} · ${snapshot.files.filter(isAnimation).length} 个脚本候选；包含辅助模块，不等于独立动画数。</p><p><a href="${snapshot.id}/deck-inventory.json">正文和资源依赖清单</a> · <code>pnpm legacy build ${snapshot.id} --decks</code></p><h3>课件入口（${decks.length}）</h3><ul>${decks.join("\n")}</ul><details><summary>独立章节（${chapters.length}）</summary><ul>${chapters.join("\n")}</ul></details><details><summary>动画脚本候选</summary><ul>${entries.join("\n")}</ul></details></section>`;
  });
  fs.mkdirSync(outputRoot, { recursive: true });
  fs.writeFileSync(
    path.join(outputRoot, "index.html"),
    `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PMake 历史动画</title>
<style>body{font:16px/1.6 system-ui;max-width:1000px;margin:40px auto;padding:0 24px;color:#20252b}small{color:#68717c}li{margin:12px 0}pre{white-space:pre-wrap}input{font:inherit;width:100%;padding:10px;box-sizing:border-box}details{font-size:13px}code{overflow-wrap:anywhere}section{margin-top:40px}</style></head>
<body><h1>PMake 历史动画</h1><p>原始归档经内容校验；历史运行时独立加载。N 前进，P 回退（以各版本原始按键实现为准）。构建通过与播放验收分开记录。</p><label>查找文件 <input type="search" id="search" placeholder="数组、Tree、网络流…"></label>${sections.join("\n")}
<script>document.querySelector('#search').addEventListener('input',event=>{const query=event.target.value.toLowerCase();document.querySelectorAll('li').forEach(item=>{item.hidden=!item.textContent.toLowerCase().includes(query)})})</script></body></html>`,
  );
}

async function main(): Promise<void> {
  const [command, snapshotId, ...flags] = process.argv.slice(2);
  const catalog = readLegacyCatalog(archiveRoot);
  if (command === "migrate") {
    if (
      (snapshotId !== "inventory" && snapshotId !== "build") ||
      flags.length > 1
    )
      throw new Error(
        "Usage: pnpm legacy migrate inventory | build [v1|v2|transition|v3]",
      );
    await migrateLibrary(
      archiveRoot,
      path.join(path.dirname(outputRoot), "unified", "library"),
      snapshotId,
      flags[0],
    );
    return;
  }
  if (command === "unified") {
    await buildUnifiedSamples(
      archiveRoot,
      path.join(path.dirname(outputRoot), "unified"),
    );
    return;
  }
  if (command === "list") {
    for (const snapshot of catalog.snapshots) {
      console.log(
        `${snapshot.id}\t${snapshot.commit}\t${snapshot.files.length} files\t${snapshot.label}`,
      );
    }
    return;
  }
  if (command === "catalog") {
    writeIndex();
    console.log(path.join(outputRoot, "index.html"));
    return;
  }
  if (command !== "build" || !snapshotId) {
    throw new Error(
      "Usage: pnpm legacy list | catalog | build <v1|v2|transition|v3> [--animation <path> | --deck <directory> | --decks | --all | --failed]",
    );
  }
  let animation: string | undefined;
  let deck: string | undefined;
  let allDecks = false;
  let all = false;
  let failedOnly = false;
  for (let index = 0; index < flags.length; index++) {
    if (flags[index] === "--decks") allDecks = true;
    else if (flags[index] === "--all") all = true;
    else if (flags[index] === "--failed") failedOnly = true;
    else if (flags[index] === "--animation" && flags[index + 1])
      animation = flags[++index];
    else if (flags[index] === "--deck" && flags[index + 1])
      deck = flags[++index];
    else throw new Error(`Unknown or incomplete flag: ${flags[index]}`);
  }
  if (
    [all, allDecks, failedOnly, Boolean(animation), Boolean(deck)].filter(
      Boolean,
    ).length > 1
  )
    throw new Error("Choose --animation, --deck, --decks, --all or --failed");
  const snapshot = getSnapshot(catalog, snapshotId);
  const output = path.join(outputRoot, snapshot.id);
  const sources = path.join(outputRoot, "sources", snapshot.id);
  const patches = extractSnapshot(
    archiveRoot,
    snapshot,
    sources,
    catalog.supplements,
  );
  fs.mkdirSync(output, { recursive: true });
  fs.writeFileSync(
    path.join(output, "provenance.json"),
    JSON.stringify(
      {
        snapshot: snapshot.id,
        commit: snapshot.commit,
        archiveSha256: snapshot.sha256,
        verifiedFiles: snapshot.files.length,
        patches,
      },
      null,
      2,
    ) + "\n",
  );
  copyVendorAssets(outputRoot);
  console.log(`Building ${snapshot.id} runtime from ${snapshot.commit}`);
  fs.rmSync(path.join(output, "runtime.js"), { force: true });
  await buildRuntime(sources, output);
  const previousResults = new Map(
    readResults(snapshot).map((result) => [result.source, result]),
  );
  const expanded = playbackSnapshot(catalog, snapshot);
  const selected = animation
    ? [animation]
    : expanded.files
        .filter(
          (file) =>
            isAnimation(file) &&
            (failedOnly
              ? previousResults.get(file.path)?.status === "failed"
              : all ||
                /^unit\/(array|tree|tinygraph|rect)\.(js|ts)$/i.test(
                  file.path,
                )),
        )
        .map((file) => file.path);
  const results = previousResults;
  let failures = 0;
  let attempted = 0;
  const record = (result: LegacyBuildResult) => {
    attempted++;
    results.set(result.source, result);
    if (result.status === "failed") failures++;
    fs.writeFileSync(
      path.join(output, "build-results.json"),
      JSON.stringify([...results.values()], null, 2) + "\n",
    );
    console.log(
      `${result.status}\t${result.source}${result.error ? "\n" + result.error : ""}`,
    );
  };
  if (allDecks) {
    await buildDecks(
      sources,
      output,
      expanded,
      topLevelDecks(expanded),
      record,
    );
  } else if (deck) {
    for (const result of await buildDeck(sources, output, expanded, deck))
      record(result);
  } else {
    for (const source of selected)
      record(await buildAnimation(sources, output, expanded, source));
  }
  writeIndex();
  console.log(
    `Built ${attempted - failures}/${attempted}. Preview: /legacy/index.html`,
  );
  if (failures) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
