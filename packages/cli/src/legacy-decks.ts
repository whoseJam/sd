import fs from "node:fs";
import path from "node:path";

import type { LegacySnapshot } from "./legacy-catalog.js";

import { sourcePath, topLevelDecks } from "./legacy-catalog.js";

export interface DeckReference {
  source: string;
  attribute: string;
  value: string;
  target: string;
}

export interface LegacyDeck {
  source: string;
  topLevel: boolean;
  html: string[];
  animations: string[];
  resources: string[];
  missing: DeckReference[];
  empty: string[];
  external: DeckReference[];
}

export function inspectDecks(
  sources: string,
  snapshot: LegacySnapshot,
): LegacyDeck[] {
  const roots = new Set(topLevelDecks(snapshot));
  return snapshot.files
    .filter((file) => file.path.endsWith("/ppt.html"))
    .map((file) => {
      const directory = path.posix.dirname(file.path);
      const documentDirectory = [...roots].find(
        (root) => directory === root || directory.startsWith(root + "/"),
      )!;
      const deck: LegacyDeck = {
        source: file.path,
        topLevel: roots.has(directory),
        html: [],
        animations: [],
        resources: [],
        missing: [],
        empty: [],
        external: [],
      };
      const visited = new Set<string>();
      const visit = (source: string) => {
        if (visited.has(source)) return;
        visited.add(source);
        deck.html.push(source);
        const html = fs
          .readFileSync(sourcePath(sources, source), "utf8")
          .replace(/<!--[\s\S]*?-->/g, "");
        if (!html.trim()) deck.empty.push(source);
        for (const match of html.matchAll(
          /\b(include-html|w3-include-html|data-animation|src)\s*=\s*["']([^"']+)["']/gi,
        )) {
          const attribute = match[1].toLowerCase();
          const value = match[2].replace(/&amp;/g, "&");
          if (/^(data:|#|javascript:)/i.test(value)) continue;
          const reference: DeckReference = {
            source,
            attribute,
            value,
            target: value,
          };
          if (/^(https?:)?\/\//.test(value)) {
            deck.external.push(reference);
            continue;
          }
          const base =
            attribute === "src" ||
            (attribute === "data-animation" &&
              /^(\.\/)?animation\//.test(value))
              ? documentDirectory
              : path.posix.dirname(source);
          const target = path.posix.normalize(
            path.posix.join(base, decodeURI(value.split(/[?#]/)[0])),
          );
          reference.target = target;
          const animation =
            attribute === "data-animation" ||
            (attribute === "src" &&
              /\.html$/.test(target) &&
              /(^|\/)animation\//.test(value));
          const candidates =
            animation && /\.html$/.test(target)
              ? [
                  target.replace(/\.html$/, ".js"),
                  target.replace(/\.html$/, ".ts"),
                ]
              : [target];
          const resolved = candidates.find(
            (candidate) =>
              fs.existsSync(sourcePath(sources, candidate)) &&
              fs.statSync(sourcePath(sources, candidate)).isFile(),
          );
          if (!resolved) {
            deck.missing.push(reference);
            continue;
          }
          if (attribute.endsWith("include-html")) visit(resolved);
          else if (animation) deck.animations.push(resolved);
          else deck.resources.push(resolved);
        }
      };
      visit(file.path);
      deck.animations = [...new Set(deck.animations)];
      return deck;
    });
}
