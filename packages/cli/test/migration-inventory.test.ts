import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import type { LegacySnapshot } from "../src/legacy-catalog.js";

import {
  authoringScript,
  readAuthoringDefaults,
} from "../src/authoring-defaults.js";
import { extractOriginalSnapshot } from "../src/legacy-build.js";
import {
  getSnapshot,
  readLegacyCatalog,
  sourcePath,
  verifySources,
} from "../src/legacy-catalog.js";
import {
  analyzeScript,
  exportedNames,
  inspectMigrationSnapshot,
} from "../src/migration-inventory.js";
import {
  migrationAnimationOutput,
  migrationInputHash,
  migrationSummary,
  writeMigrationReport,
} from "../src/migration-library.js";

const directories: string[] = [];
function temporary() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "sd-migration-"));
  directories.push(directory);
  return directory;
}
afterEach(() => {
  for (const directory of directories.splice(0))
    fs.rmSync(directory, { recursive: true, force: true });
});

function fixture(scripts: Record<string, string>) {
  const sources = temporary();
  const snapshot: LegacySnapshot = {
    id: "v2",
    label: "fixture",
    commit: "fixture",
    archive: "",
    sha256: "",
    files: [],
  };
  for (const [source, text] of Object.entries(scripts)) {
    const file = path.join(sources, source);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
    const bytes = Buffer.from(text);
    snapshot.files.push({
      path: source,
      bytes: bytes.length,
      blob: createHash("sha1")
        .update(`blob ${bytes.length}\0`)
        .update(bytes)
        .digest("hex"),
    });
  }
  return { sources, snapshot };
}

describe("historical migration inventory", () => {
  it("declares source defaults and reviewed mixed-generation exceptions without choosing another engine", () => {
    const archive = path.resolve(
      import.meta.dirname,
      "../../../__deprecated__/pmake",
    );
    const first = readAuthoringDefaults(archive, "v1", "unit/coord.js");
    const second = readAuthoringDefaults(archive, "v2", "unit/Coord.js");
    const mixed = readAuthoringDefaults(
      archive,
      "v2",
      "work/FFT/FFT概述/多项式与函数.js",
    );
    expect(first.defaults.coordinate.viewBox).toEqual([0, 0, 5, 5]);
    expect(first.defaults.group.layoutBox).toEqual({
      x: 0,
      y: -40,
      width: 40,
      height: 40,
    });
    expect(
      readAuthoringDefaults(archive, "transition", "unit/Group.ts").defaults
        .group.layoutBox,
    ).toEqual(first.defaults.group.layoutBox);
    expect(
      readAuthoringDefaults(archive, "v3", "unit/Group.ts").defaults.group
        .layoutBox,
    ).toBeNull();
    expect(second.defaults.coordinate.viewBox).toEqual([0, 0, 10, 10]);
    expect(mixed.profile).toBe(first.profile);
    expect(authoringScript(first)).toContain("sd.pmake.withDefaults");
    expect(authoringScript(first)).not.toContain("sd.js");
    expect(() => readAuthoringDefaults(archive, "unknown", "entry.js")).toThrow(
      "Invalid authoring defaults",
    );
  });
  it("ignores comments and strings and follows imported namespace and function aliases", () => {
    const analysis = analyzeScript(
      `import * as scene from '@/sd'; import { pause as next } from '@/sd';
      // sd.Tree(); scene.Graph();
      const text = "scene.Grid()"; scene.main(async () => { await next(); new scene.Array(scene.svg()).resize(3); });`,
      "work/example.js",
    );
    expect(analysis.roots).toEqual(["Array", "main", "pause", "svg"]);
    expect(analysis.methods).toContain("resize");
    expect(analysis.hasMain).toBe(true);
    expect(analysis.error).toBeUndefined();
  });

  it("distinguishes static bracket access from unresolved dynamic engine access", () => {
    expect(
      analyzeScript(
        `import * as sd from '@/sd'; sd['main'](()=>{});`,
        "entry.js",
      ).hasMain,
    ).toBe(true);
    expect(
      analyzeScript(`import * as sd from '@/sd'; sd[name]();`, "entry.js")
        .dynamicAccess,
    ).toBe(true);
  });

  it("includes transitive helper requirements, handles cycles, and keeps helpers out of entry counts", () => {
    const { sources, snapshot } = fixture({
      "work/main.js": `import * as sd from '@/sd'; import { run } from './helper'; sd.main(run);`,
      "work/helper.js": `import * as sd from '@/sd'; import './main'; export function run(){ new sd.Tree(sd.svg()); }`,
    });
    const entries = inspectMigrationSnapshot(snapshot, sources, [
      "svg",
      "main",
    ]);
    const entry = entries.find((entry) => entry.source === "work/main.js")!;
    expect(entry.inputs).toHaveLength(2);
    expect(entry.blockers).toContain("unsupported root: Tree");
    expect(
      entries.find((entry) => entry.source.endsWith("helper.js"))!.kind,
    ).toBe("module");
    expect(
      migrationSummary({
        schema: 1,
        engineSha256: "engine",
        supportedRoots: [],
        entries,
      }).mainCandidates,
    ).toBe(1);
  });

  it("records missing imports and refuses archived engine imports", () => {
    const { sources, snapshot } = fixture({
      "work/main.js": `import * as sd from '@/sd'; import '../SD/engine'; import './missing'; sd.main(()=>{});`,
      "SD/engine.js": `export const runtime = 1;`,
    });
    const [entry] = inspectMigrationSnapshot(snapshot, sources, ["main"]);
    expect(entry.blockers).toContain(
      "archived engine import: work/main.js: ../SD/engine",
    );
    expect(entry.blockers).toContain("missing import: work/main.js: ./missing");
    expect(entry.inputs.map((input) => input.source)).toEqual(["work/main.js"]);
  });

  it("rejects changed source blobs and derives supported exports without including private classes", () => {
    const { sources, snapshot } = fixture({
      "work/main.js": `import * as sd from '@/sd'; sd.main(()=>{});`,
    });
    fs.appendFileSync(path.join(sources, "work/main.js"), "// changed");
    expect(() => inspectMigrationSnapshot(snapshot, sources, ["main"])).toThrow(
      "original Git blob",
    );
    expect(
      exportedNames(
        `class Internal {} export class Array {} export const svg=()=>{}; export { pause } from 'core'; export type Config = {};`,
      ),
    ).toEqual(["Array", "pause", "svg"]);
  });

  it("discards verification after engine or dependency changes", () => {
    const { sources, snapshot } = fixture({
      "work/main.js": `import * as sd from '@/sd'; sd.main(()=>{});`,
    });
    const entries = inspectMigrationSnapshot(snapshot, sources, ["main"]);
    const entry = entries[0];
    entry.build = { status: "built", output: "main.html" };
    const evidence = {
      engineSha256: "old",
      sourceBlob: entry.blob,
      inputSha256: migrationInputHash(entry),
      initialization: "passed",
      timeline: "completed",
      rewindReplay: "passed",
      midpointChecks: "finite-geometry",
      visualReview: "not-reviewed",
    };
    const report = {
      schema: 1 as const,
      engineSha256: "current",
      supportedRoots: ["main"],
      entries,
    };
    const output = temporary();
    entry.verification = evidence;
    writeMigrationReport(output, report);
    expect(entry.verification).toBeUndefined();
    entry.verification = { ...evidence, engineSha256: "current" };
    writeMigrationReport(output, report);
    expect(entry.verification?.initialization).toBe("passed");
    entry.inputs.push({ source: "work/helper.js", blob: "changed" });
    writeMigrationReport(output, report);
    expect(entry.verification).toBeUndefined();
    entry.authoring = readAuthoringDefaults(
      path.resolve(import.meta.dirname, "../../../__deprecated__/pmake"),
      "v2",
      entry.source,
    );
    entry.verification = {
      ...evidence,
      engineSha256: "current",
      inputSha256: migrationInputHash(entry),
    };
    writeMigrationReport(output, report);
    expect(entry.verification?.initialization).toBe("passed");
    entry.authoring.defaults.coordinate.width += 1;
    writeMigrationReport(output, report);
    expect(entry.verification).toBeUndefined();
  });

  it("extracts untouched original scripts for migration, without applying historical playback repairs", () => {
    const archiveRoot = path.resolve(
      import.meta.dirname,
      "../../../__deprecated__/pmake",
    );
    const catalog = readLegacyCatalog(archiveRoot);
    const snapshot = getSnapshot(catalog, "v1");
    const sources = temporary();
    extractOriginalSnapshot(archiveRoot, snapshot, sources);
    expect(() => verifySources(sources, snapshot)).not.toThrow();
    expect(
      fs.readFileSync(
        sourcePath(sources, "work/二分/animation/二分1.js"),
        "utf8",
      ),
    ).toContain("sd.WithBrace(new sd.Array(svg))");
  });
});

it("keeps JavaScript and TypeScript entries with the same basename in separate playback outputs", () => {
  const sources = ["unit/Math.js", "unit/Math.ts", "unit/Math.js.ts"];
  const output = temporary();
  for (const source of sources) {
    const file = path.join(output, migrationAnimationOutput(source));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, source);
  }
  for (const source of sources)
    expect(
      fs.readFileSync(
        path.join(output, migrationAnimationOutput(source)),
        "utf8",
      ),
    ).toBe(source);
});
