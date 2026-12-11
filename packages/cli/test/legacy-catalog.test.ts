import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  animationOutput,
  escapeHtml,
  getSnapshot,
  isAnimation,
  readLegacyCatalog,
  sourcePath,
  topLevelDecks,
  verifyArchive,
  verifySources,
} from "../src/legacy-catalog.js";
import { unifiedSamples } from "../src/unified-samples.js";

const archiveRoot = path.resolve(
  import.meta.dirname,
  "../../../__deprecated__/pmake",
);
const temporaryDirectories: string[] = [];

function temporaryDirectory(): string {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "sd-legacy-test-"));
  temporaryDirectories.push(directory);
  return directory;
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

describe("PMake preservation", () => {
  const catalog = readLegacyCatalog(archiveRoot);

  it("records the complete original import closure for unified samples without importing an archived engine", () => {
    const snapshot = getSnapshot(catalog, "v2");
    const sources = temporaryDirectory();
    execFileSync("tar", [
      "-xf",
      verifyArchive(archiveRoot, snapshot),
      "-C",
      sources,
    ]);
    for (const sample of unifiedSamples) {
      const inputs = new Set([sample.source, ...sample.helpers]);
      for (const source of inputs) {
        expect(snapshot.files.some((file) => file.path === source)).toBe(true);
        const text = fs.readFileSync(sourcePath(sources, source), "utf8");
        for (const match of text.matchAll(/from\s+["']([^"']+)["']/g)) {
          if (match[1] === "@/sd") continue;
          expect(match[1].startsWith(".")).toBe(true);
          const target = path.posix.normalize(
            path.posix.join(path.posix.dirname(source), match[1]),
          );
          expect(
            inputs.has(target.endsWith(".js") ? target : target + ".js"),
          ).toBe(true);
        }
      }
    }
  });

  for (const snapshot of [
    ...catalog.snapshots,
    ...(catalog.supplements ?? []),
  ]) {
    it(`verifies every original Git blob in ${snapshot.id}`, () => {
      const archive = verifyArchive(archiveRoot, snapshot);
      const sources = temporaryDirectory();
      execFileSync("tar", ["-xf", archive, "-C", sources]);
      expect(() => verifySources(sources, snapshot)).not.toThrow();
      const entry = snapshot.files[0];
      fs.appendFileSync(sourcePath(sources, entry.path), "changed");
      expect(() => verifySources(sources, snapshot)).toThrow(
        "Source checksum mismatch",
      );
    });
  }

  it("rejects a corrupt archive before extraction", () => {
    const root = temporaryDirectory();
    const snapshot = catalog.snapshots[0];
    fs.writeFileSync(path.join(root, snapshot.archive), "not the archive");
    expect(() => verifyArchive(root, snapshot)).toThrow(
      "Archive checksum mismatch",
    );
  });

  it("retains the recovered November corpus and all three major designs", () => {
    expect(catalog.snapshots.map((snapshot) => snapshot.id)).toEqual([
      "v1",
      "v2",
      "transition",
      "v3",
    ]);
    const recovered = getSnapshot(catalog, "v2").files.filter((file) =>
      /^(work|题库)\//.test(file.path),
    );
    expect(recovered).toHaveLength(2181);
    expect(
      recovered.filter((file) => file.path.endsWith(".html")),
    ).toHaveLength(794);
    expect(recovered.filter((file) => file.path.endsWith(".js"))).toHaveLength(
      1089,
    );
  });

  it("lists every top-level deck without treating included chapters as extra courses", () => {
    expect(
      catalog.snapshots.map((snapshot) => topLevelDecks(snapshot).length),
    ).toEqual([117, 197, 2, 2]);
    const snapshot = getSnapshot(catalog, "v2");
    expect(topLevelDecks(snapshot)).toContain("work/扫描线");
    expect(topLevelDecks(snapshot)).not.toContain("work/扫描线/矩形周长");
    expect(
      snapshot.files.filter((file) => file.path.endsWith("/ppt.html")),
    ).toHaveLength(783);
  });

  it("rejects unknown versions and escaping source paths", () => {
    expect(() => getSnapshot(catalog, "unknown")).toThrow("Unknown snapshot");
    expect(() => sourcePath("/archive", "../other/file.js")).toThrow(
      "Path escapes",
    );
    expect(() => sourcePath("/archive", "/archive-other/file.js")).toThrow(
      "Path escapes",
    );
  });

  it("ships the font files referenced by the local Font Awesome stylesheet", () => {
    const assets = path.resolve(archiveRoot, "../../packages/assets");
    const css = fs.readFileSync(path.join(assets, "font-awesome.css"), "utf8");
    const fonts = new Set(
      [...css.matchAll(/url\(([^)]+\.(?:ttf|woff2))\)/g)].map(
        (match) => match[1],
      ),
    );
    expect(fonts.size).toBe(8);
    for (const font of fonts)
      expect(fs.existsSync(path.resolve(assets, font))).toBe(true);
  });

  it("distinguishes script candidates from runtime and declarations", () => {
    const file = { blob: createHash("sha1").digest("hex"), bytes: 0 };
    expect(isAnimation({ ...file, path: "work/网络流/增广.js" })).toBe(true);
    expect(isAnimation({ ...file, path: "SD/sd.js" })).toBe(false);
    expect(isAnimation({ ...file, path: "unit/graph.d.ts" })).toBe(false);
    expect(animationOutput("work/网络流/增广.js")).toBe(
      "animations/work/网络流/增广.html",
    );
    expect(escapeHtml('<script>"&')).toBe("&lt;script&gt;&quot;&amp;");
  });
});
