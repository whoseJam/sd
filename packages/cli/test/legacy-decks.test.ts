import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import type { LegacySnapshot } from "../src/legacy-catalog.js";

import { writeDeckEntries } from "../src/legacy-build.js";
import { inspectDecks } from "../src/legacy-decks.js";

const directories: string[] = [];
function fixture(files: Record<string, string>): {
  sources: string;
  snapshot: LegacySnapshot;
} {
  const sources = fs.mkdtempSync(path.join(os.tmpdir(), "sd-deck-test-"));
  directories.push(sources);
  for (const [name, text] of Object.entries(files)) {
    const target = path.join(sources, name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, text);
  }
  return {
    sources,
    snapshot: {
      id: "test",
      label: "test",
      commit: "test",
      archive: "test",
      sha256: "test",
      files: Object.keys(files).map((name) => ({
        path: name,
        bytes: 0,
        blob: "test",
      })),
    },
  };
}

afterEach(() => {
  for (const directory of directories.splice(0))
    fs.rmSync(directory, { recursive: true, force: true });
});

describe("historical deck dependencies", () => {
  it("follows nested includes from each source chapter and converts generated animation URLs", () => {
    const { sources, snapshot } = fixture({
      "work/course/ppt.html": '<div include-html="./chapter/ppt.html"></div>',
      "work/course/chapter/ppt.html":
        '<iframe data-animation="./scene.js"></iframe><iframe data-animation="./animation/old.html"></iframe>',
      "work/course/chapter/scene.js": "",
      "work/course/animation/old.js": "",
    });
    const [deck, chapter] = inspectDecks(sources, snapshot);
    expect(deck.topLevel).toBe(true);
    expect(chapter.topLevel).toBe(false);
    expect(deck.html).toEqual([
      "work/course/ppt.html",
      "work/course/chapter/ppt.html",
    ]);
    expect(deck.animations).toEqual([
      "work/course/chapter/scene.js",
      "work/course/animation/old.js",
    ]);
    expect(deck.missing).toEqual([]);
  });

  it("reports a missing chapter instead of treating its title slide as a complete deck", () => {
    const { sources, snapshot } = fixture({
      "work/course/ppt.html":
        '<section>Title</section><div include-html="./missing/ppt.html"></div>',
    });
    expect(inspectDecks(sources, snapshot)[0].missing).toEqual([
      {
        source: "work/course/ppt.html",
        attribute: "include-html",
        value: "./missing/ppt.html",
        target: "work/course/missing/ppt.html",
      },
    ]);
  });

  it("distinguishes empty historical placeholders from playable content", () => {
    const { sources, snapshot } = fixture({ "work/course/ppt.html": "  \n" });
    expect(inspectDecks(sources, snapshot)[0].empty).toEqual([
      "work/course/ppt.html",
    ]);
  });

  it("preserves the parent deck base for independent chapters and refuses unbuilt dependencies", () => {
    const { sources, snapshot } = fixture({
      "work/course/ppt.html": '<div include-html="./chapter/ppt.html"></div>',
      "work/course/chapter/ppt.html":
        '<iframe data-animation="./scene.js"></iframe>',
      "work/course/chapter/scene.js": "",
    });
    const output = path.join(sources, "output");
    fs.mkdirSync(path.join(output, "decks/work/course/chapter"), {
      recursive: true,
    });
    const results = writeDeckEntries(sources, output, snapshot, []);
    expect(results.every((result) => result.status === "failed")).toBe(true);
    const chapter = fs.readFileSync(
      path.join(output, "decks/work/course/chapter/index.html"),
      "utf8",
    );
    expect(chapter).toContain('<base href="../">');
    expect(chapter).toContain('include-html="./chapter/ppt.html"');
    expect(results[0].error).toContain("animation was not built successfully");
  });

  it("keeps external problem pages separate and ignores commented references", () => {
    const { sources, snapshot } = fixture({
      "work/course/ppt.html":
        '<!-- <div include-html="./absent.html"></div> --><iframe src="https://example.com/problem/1"></iframe>',
    });
    const [deck] = inspectDecks(sources, snapshot);
    expect(deck.missing).toEqual([]);
    expect(deck.external).toHaveLength(1);
  });

  it("resolves legacy image URLs against the deck document and rejects directory-only includes", () => {
    const { sources, snapshot } = fixture({
      "work/course/ppt.html": '<div include-html="./chapter/ppt.html"></div>',
      "work/course/chapter/ppt.html":
        '<img src="./image/diagram.svg"><div include-html="./child"></div>',
      "work/course/chapter/child/ppt.html": "<section>Child</section>",
      "work/course/image/diagram.svg": "<svg/>",
    });
    const [deck] = inspectDecks(sources, snapshot);
    expect(deck.missing.map((reference) => reference.value)).toEqual([
      "./child",
    ]);
  });
});
