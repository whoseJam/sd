import type * as Webpack from "webpack";

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import * as sass from "sass";

import type { LegacyCatalog, LegacySnapshot } from "./legacy-catalog.js";

import {
  animationOutput,
  escapeHtml,
  isAnimation,
  sourcePath,
  topLevelDecks,
  verifyArchive,
  verifySources,
} from "./legacy-catalog.js";
import { inspectDecks } from "./legacy-decks.js";
import { cssRule, tsLoaderRule } from "./webpack-base.js";

const require = createRequire(import.meta.url);
const webpack = require("webpack") as (
  configuration: Webpack.Configuration,
) => Webpack.Compiler;

export interface LegacyBuildResult {
  source: string;
  status: "built" | "failed";
  output?: string;
  error?: string;
}

export function extractOriginalSnapshot(
  archiveRoot: string,
  snapshot: LegacySnapshot,
  sources: string,
  supplements: LegacyCatalog["supplements"] = [],
): string[] {
  const archive = verifyArchive(archiveRoot, snapshot);
  fs.rmSync(sources, { recursive: true, force: true });
  fs.mkdirSync(sources, { recursive: true });
  execFileSync("tar", ["-xf", archive, "-C", sources]);
  verifySources(sources, snapshot);
  const patches: string[] = [];
  for (const supplement of supplements.filter((entry) =>
    entry.snapshots.includes(snapshot.id),
  )) {
    const directory = path.join(sources, "historical-support", supplement.id);
    fs.mkdirSync(directory, { recursive: true });
    execFileSync("tar", [
      "-xf",
      verifyArchive(archiveRoot, supplement),
      "-C",
      directory,
    ]);
    verifySources(directory, supplement);
    for (const file of supplement.files) {
      const target = sourcePath(sources, file.path);
      if (fs.existsSync(target))
        throw new Error(`Historical supplement would overwrite ${file.path}`);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(sourcePath(directory, file.path), target);
      patches.push(
        `${file.path}: restore missing helper from ${supplement.commit} (${file.blob})`,
      );
    }
  }
  fs.writeFileSync(
    path.join(sources, "legacy-tsconfig.json"),
    JSON.stringify({
      compilerOptions: { allowJs: true, target: "ES2020", module: "ESNext" },
    }),
  );
  return patches;
}

export function extractSnapshot(
  archiveRoot: string,
  snapshot: LegacySnapshot,
  sources: string,
  supplements: LegacyCatalog["supplements"] = [],
): string[] {
  const patches = extractOriginalSnapshot(
    archiveRoot,
    snapshot,
    sources,
    supplements,
  );
  for (const file of snapshot.files) {
    if (
      !/^(SD|Reveal|MyReveal|build)\//.test(file.path) ||
      !/\.(js|ts)$/.test(file.path)
    ) {
      continue;
    }
    const source = sourcePath(sources, file.path);
    const original = fs.readFileSync(source, "utf8");
    let patched = original.replace(
      /(["'`])https:\/\/whosejam\.site\/public\/([^"'`]*?)\1/g,
      (match, quote: string, resource: string) =>
        resource.startsWith("themes/")
          ? `new URL(${quote}${resource.slice(7)}${quote}, globalThis.pmakeArchive.themeBase).href`
          : `new URL(${quote}${resource}${quote}, globalThis.pmakeArchive.assetBase).href`,
    );
    if (
      patched.includes('"https://cdn.jsdelivr.net/npm/mathjax@2/MathJax.js"')
    ) {
      patched = patched.replaceAll(
        '"https://cdn.jsdelivr.net/npm/mathjax@2/MathJax.js"',
        'new URL("MathJax2/MathJax.js", globalThis.pmakeArchive.assetBase).href',
      );
      patches.push(
        `${file.path}: load the vendored MathJax 2 instead of the CDN`,
      );
    }
    const chalkboardPrefix =
      "https://cdn.jsdelivr.net/npm/reveal.js-plugins@latest/chalkboard/img/";
    if (patched.includes(chalkboardPrefix)) {
      patched = patched
        .replace(
          /(["'])url\(https:\/\/cdn\.jsdelivr\.net\/npm\/reveal\.js-plugins@latest\/chalkboard\/img\/([\w-]+\.png)\), auto\1/g,
          (match, quote: string, image: string) =>
            `"url(" + new URL("chalkboard/img/${image}", globalThis.pmakeArchive.assetBase).href + "), auto"`,
        )
        .replace(
          /(["'])https:\/\/cdn\.jsdelivr\.net\/npm\/reveal\.js-plugins@latest\/chalkboard\/img\/([\w-]+\.png)\1/g,
          (match, quote: string, image: string) =>
            `new URL("chalkboard/img/${image}", globalThis.pmakeArchive.assetBase).href`,
        );
      patches.push(
        `${file.path}: use locally vendored chalkboard cursor images`,
      );
    }
    if (file.path.endsWith("/plugin/Chalkboard.js")) {
      patched = patched.replace(
        "var path = scriptPath();",
        'var path = new URL("chalkboard/", globalThis.pmakeArchive.assetBase).href;',
      );
    }
    if (snapshot.id === "v1" && file.path === "SD/Interact/RootSvg.js") {
      const expiredGate = "if (currentDate > targetDate) return;";
      if (!patched.includes(expiredGate))
        throw new Error("Version 1 expiry gate changed unexpectedly");
      patched = patched.replace(expiredGate, "");
      patches.push(
        `${file.path}: remove the expired 2025-03-01 canvas gate from the playback copy`,
      );
    }
    if (/\/(?:Inject)\.js$/.test(file.path)) {
      const upper = file.path.startsWith("MyReveal/");
      const load = upper ? "LoadFromURL" : "loadFromURL";
      const ancestor = upper
        ? "GetLocationFromAncestor"
        : "getLocationFromAncestor";
      patched = patched.replace(
        `${load}(element, file);`,
        `const location = element.getAttribute("location") || ${ancestor}(element);
        ${load}(element, location ? location + "/" + file : file, false);`,
      );
      patched = patched.replace(
        "const parent = element.parentNode;\n        parent.removeChild(element);",
        'const parent = element.parentNode;\n        const missing = document.createElement("section");\n        missing.setAttribute("data-legacy-missing", url);\n        missing.textContent = "历史课件缺少正文：" + url;\n        parent.insertBefore(missing, element);\n        parent.removeChild(element);',
      );
      patched = patched.replace(
        "const body = doc.documentElement.children[1];",
        'const body = doc.documentElement.children[1];\n            if (!htmlString.trim()) {\n                const empty = document.createElement("section");\n                empty.setAttribute("data-legacy-empty", url);\n                empty.textContent = "历史归档中的章节没有正文：" + url;\n                body.appendChild(empty);\n            }',
      );
      patches.push(
        `${file.path}: resolve includes from their source chapter and show missing content explicitly`,
      );
    }
    if (original !== patched) {
      fs.writeFileSync(source, patched);
      if (original.includes("https://whosejam.site/public/"))
        patches.push(
          `${file.path}: load archived public resource references from SD assets`,
        );
    }
  }
  const repairs =
    snapshot.id === "v2"
      ? [
          [
            "work/Trie/01Trie/01Trie概述/01trie.js",
            '"../_/Build01TrieTreeSync"',
            '"../../_/Build01TrieTreeSync"',
          ],
          [
            "题库/洛谷/P11362/结论.js",
            ".bending(-1)..arrow()",
            ".bending(-1).arrow()",
          ],
        ]
      : [];
  for (const [relative, before, after] of repairs) {
    const source = sourcePath(sources, relative);
    const original = fs.readFileSync(source, "utf8");
    if (!original.includes(before))
      throw new Error(`Historical repair changed unexpectedly: ${relative}`);
    fs.writeFileSync(source, original.replace(before, after));
    patches.push(`${relative}: ${before} -> ${after}`);
  }
  const deckRepairs = JSON.parse(
    fs.readFileSync(path.join(archiveRoot, "playback-repairs.json"), "utf8"),
  ) as Array<{
    snapshot: string;
    source: string;
    before: string;
    after: string;
  }>;
  for (const repair of deckRepairs.filter(
    (entry) => entry.snapshot === snapshot.id,
  )) {
    const source = sourcePath(sources, repair.source);
    const original = fs.readFileSync(source, "utf8");
    if (!original.includes(repair.before))
      throw new Error(
        `Historical deck repair changed unexpectedly: ${repair.source}`,
      );
    fs.writeFileSync(source, original.replaceAll(repair.before, repair.after));
    patches.push(`${repair.source}: ${repair.before} -> ${repair.after}`);
  }
  return patches;
}

export function configuration(sources: string): Webpack.Configuration {
  const scriptRule = tsLoaderRule(true);
  return {
    mode: "development",
    devtool: "source-map",
    context: sources,
    resolve: {
      extensions: [".ts", ".js", ".tsx", ".jsx"],
      alias: {
        "@": path.join(sources, "SD"),
        "three/examples/jsm/controls/OrbitControls$":
          require.resolve("three/examples/jsm/controls/OrbitControls.js"),
      },
      modules: [
        path.join(
          path.dirname(require.resolve("@whosejam/sd-cli/package.json")),
          "node_modules",
        ),
        "node_modules",
      ],
    },
    module: {
      rules: [
        {
          test: /\.scss$/,
          use: [
            require.resolve("style-loader"),
            require.resolve("css-loader"),
            {
              loader: require.resolve("sass-loader"),
              options: { sassOptions: { logger: sass.Logger.silent } },
            },
          ],
        },
        {
          ...scriptRule,
          use: {
            loader: require.resolve("ts-loader"),
            options: {
              ...scriptRule.use.options,
              configFile: path.join(sources, "legacy-tsconfig.json"),
            },
          },
        },
        {
          ...cssRule,
          use: [require.resolve("style-loader"), require.resolve("css-loader")],
        },
      ],
    },
    performance: { hints: false },
    optimization: { minimize: false },
    externals: { dagre: "dagre" },
    stats: "errors-warnings",
  };
}

export async function compile(config: Webpack.Configuration): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const compiler = webpack(config);
    compiler.run((error, stats) => {
      const failure =
        error ??
        (stats?.hasErrors()
          ? new Error(stats.toString({ all: false, errors: true }))
          : undefined);
      compiler.close((closeError) => {
        if (failure || closeError) reject(failure ?? closeError);
        else resolve();
      });
    });
  });
}

export async function buildRuntime(
  sources: string,
  output: string,
): Promise<void> {
  const entry = ["SD/sd.ts", "SD/sd.js"].find((candidate) =>
    fs.existsSync(path.join(sources, candidate)),
  );
  if (!entry) throw new Error(`No runtime entry in ${sources}`);
  await compile({
    ...configuration(sources),
    entry: path.join(sources, entry),
    output: {
      path: output,
      filename: "runtime.js",
      library: { name: "sd", type: "window" },
    },
  });
}

function animationPage(title: string, base: string): string {
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<script src="${base}/../vendor/snap.svg.js"></script>
<script src="${base}/../vendor/dagre.js"></script>
<script src="${base}/../vendor/MathJax3/Tex-SVG.js"></script>
</head><body style="margin:0;background:white">
<script>window.pmakeArchive={assetBase:new URL(${JSON.stringify(base + "/../vendor/")},location.href).href};</script>
<script src="${base}/runtime.js"></script><script src="${escapeHtml(path.posix.basename(title).replace(/\.(js|ts)$/, ".js"))}"></script>
</body></html>`;
}

export async function buildAnimation(
  sources: string,
  output: string,
  snapshot: LegacySnapshot,
  relative: string,
  prefix = "animations",
): Promise<LegacyBuildResult> {
  const entry = snapshot.files.find(
    (file) => file.path === relative && isAnimation(file),
  );
  if (!entry)
    throw new Error(`Not an archived animation: ${snapshot.id}/${relative}`);
  const html = animationOutput(relative).replace(/^animations\//, `${prefix}/`);
  const target = sourcePath(output, html);
  const javascript = target.replace(/\.html$/, ".js");
  fs.rmSync(target, { force: true });
  fs.rmSync(javascript, { force: true });
  try {
    await compile({
      ...configuration(sources),
      entry: sourcePath(sources, relative),
      externals: { "@/sd": "sd", "@whosejam/sd": "sd" },
      output: {
        path: path.dirname(javascript),
        filename: path.basename(javascript),
      },
    });
    const base = path
      .relative(path.dirname(target), output)
      .split(path.sep)
      .join("/");
    fs.writeFileSync(target, animationPage(relative, base || "."));
    return { source: relative, status: "built", output: html };
  } catch (error) {
    fs.rmSync(javascript, { force: true });
    return {
      source: relative,
      status: "failed",
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

export async function buildDeck(
  sources: string,
  output: string,
  snapshot: LegacySnapshot,
  relative: string,
): Promise<LegacyBuildResult[]> {
  return buildDecks(sources, output, snapshot, [relative]);
}

export async function buildDecks(
  sources: string,
  output: string,
  snapshot: LegacySnapshot,
  directories: string[],
  record: (result: LegacyBuildResult) => void = () => {},
): Promise<LegacyBuildResult[]> {
  for (const directory of directories) {
    sourcePath(sources, directory);
    if (!snapshot.files.some((file) => file.path === `${directory}/ppt.html`))
      throw new Error(`No archived ppt.html in ${directory}`);
  }
  await buildDeckHost(sources, output, snapshot);
  const results: LegacyBuildResult[] = [];
  const dependencies = new Set(
    inspectDecks(sources, snapshot)
      .filter((deck) =>
        directories.some(
          (directory) => deck.source === directory + "/ppt.html",
        ),
      )
      .flatMap((deck) => [...deck.html, ...deck.animations, ...deck.resources]),
  );
  const selected = snapshot.files.filter(
    (entry) =>
      dependencies.has(entry.path) ||
      directories.some((directory) => entry.path.startsWith(directory + "/")),
  );
  for (const file of selected) {
    if (isAnimation(file)) {
      const result = await buildAnimation(
        sources,
        output,
        snapshot,
        file.path,
        "decks",
      );
      results.push(result);
      record(result);
    } else {
      const target = sourcePath(output, `decks/${file.path}`);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(sourcePath(sources, file.path), target);
    }
  }
  const decks = writeDeckEntries(
    sources,
    output,
    snapshot,
    results,
    directories,
  );
  for (const result of decks) {
    results.push(result);
    record(result);
  }
  return results;
}

export function writeDeckEntries(
  sources: string,
  output: string,
  snapshot: LegacySnapshot,
  animationResults: LegacyBuildResult[],
  directories = topLevelDecks(snapshot),
): LegacyBuildResult[] {
  const results = [...animationResults];
  const deckResults: LegacyBuildResult[] = [];
  const selected = snapshot.files.filter((entry) =>
    directories.some((directory) => entry.path.startsWith(directory + "/")),
  );
  const inventory = inspectDecks(sources, snapshot);
  fs.writeFileSync(
    path.join(output, "deck-inventory.json"),
    JSON.stringify(inventory, null, 2) + "\n",
  );
  for (const file of selected.filter((entry) =>
    entry.path.endsWith("/ppt.html"),
  )) {
    const relative = path.posix.dirname(file.path);
    const target = sourcePath(output, `decks/${relative}/index.html`);
    const directory = topLevelDecks(snapshot).find(
      (root) => relative === root || relative.startsWith(root + "/"),
    )!;
    const rootBase = path.posix.relative(relative, directory) || ".";
    const include = path.posix.relative(directory, file.path);
    const base = path
      .relative(path.join(output, "decks", directory), output)
      .split(path.sep)
      .join("/");
    fs.writeFileSync(
      target,
      `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${escapeHtml(relative)}</title><base href="${escapeHtml(rootBase)}/">
<script>window.pmakeArchive={assetBase:new URL(${JSON.stringify(base + "/../vendor/")},document.baseURI).href,themeBase:new URL(${JSON.stringify(base + "/themes/")},document.baseURI).href};</script>
<link rel="stylesheet" href="${base}/../vendor/font-awesome.css">
<script src="${base}/../vendor/font-awesome.js"></script>
</head><body><div class="reveal"><div class="slides" id="slide-host"><div include-html="./${escapeHtml(include)}"></div></div></div><script src="${base}/legacy-host.js"></script></body></html>`,
    );
    const deck = inventory.find((entry) => entry.source === file.path)!;
    const failures = deck.animations.filter(
      (source) =>
        !results.some(
          (result) =>
            result.source === source &&
            result.status === "built" &&
            result.output ===
              animationOutput(source).replace(/^animations\//, "decks/"),
        ),
    );
    const problems = [
      ...deck.empty.map(
        (source) => `${source}: archived chapter has no content`,
      ),
      ...deck.missing.map(
        (reference) =>
          `${reference.source}: ${reference.attribute}="${reference.value}" -> missing ${reference.target}`,
      ),
      ...failures.map(
        (source) =>
          `${source}: animation was not built successfully for this deck`,
      ),
    ];
    const result: LegacyBuildResult = {
      source: file.path,
      status: problems.length ? "failed" : "built",
      output: `decks/${relative}/index.html`,
      error: problems.length ? problems.join("\n") : undefined,
    };
    results.push(result);
    deckResults.push(result);
  }
  return deckResults;
}

export async function buildDeckHost(
  sources: string,
  output: string,
  snapshot: LegacySnapshot,
): Promise<void> {
  const host = ["Reveal/MyReveal.js", "MyReveal/MyReveal.js"].find(
    (candidate) => fs.existsSync(sourcePath(sources, candidate)),
  );
  if (!host) throw new Error(`No historical Reveal host in ${snapshot.id}`);
  const themes = path.join(sources, path.dirname(host), "css/theme/source");
  const themeOutput = path.join(output, "themes");
  fs.mkdirSync(themeOutput, { recursive: true });
  for (const file of fs
    .readdirSync(themes)
    .filter((name) => name.endsWith(".scss"))) {
    const compiled = sass.compile(path.join(themes, file), {
      logger: sass.Logger.silent,
    });
    fs.writeFileSync(
      path.join(themeOutput, file.replace(/\.scss$/, ".css")),
      compiled.css,
    );
  }
  const config = configuration(sources);
  const bridge = path.join(sources, "legacy-reveal.js");
  fs.writeFileSync(
    bridge,
    'import Reveal from "reveal.js"; globalThis.pmakeArchive.reveal = Reveal;',
  );
  await compile({
    ...config,
    entry: [
      bridge,
      sourcePath(sources, host),
      sourcePath(sources, "build/pptMain.js"),
    ],
    plugins: [
      new webpack.DefinePlugin({
        DOMAIN: "globalThis.pmakeArchive.assetBase",
        __VERSION__: JSON.stringify(snapshot.commit),
      }),
    ],
    output: { path: output, filename: "legacy-host.js" },
  });
}
