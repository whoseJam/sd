import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export interface LegacyFile {
  path: string;
  blob: string;
  bytes: number;
}

export interface LegacySnapshot {
  id: string;
  label: string;
  commit: string;
  archive: string;
  sha256: string;
  files: LegacyFile[];
}

export interface LegacyCatalog {
  repository: string;
  snapshots: LegacySnapshot[];
  supplements?: Array<LegacySnapshot & { snapshots: string[] }>;
}

export function readLegacyCatalog(root: string): LegacyCatalog {
  return JSON.parse(
    fs.readFileSync(path.join(root, "catalog.json"), "utf8"),
  ) as LegacyCatalog;
}

export function getSnapshot(
  catalog: LegacyCatalog,
  snapshotId: string,
): LegacySnapshot {
  const snapshot = catalog.snapshots.find((entry) => entry.id === snapshotId);
  if (!snapshot) throw new Error(`Unknown snapshot: ${snapshotId}`);
  return snapshot;
}

export function verifyArchive(root: string, snapshot: LegacySnapshot): string {
  const archive = path.join(root, snapshot.archive);
  const actual = createHash("sha256")
    .update(fs.readFileSync(archive))
    .digest("hex");
  if (actual !== snapshot.sha256) {
    throw new Error(`Archive checksum mismatch: ${snapshot.id}`);
  }
  return archive;
}

export function verifySources(root: string, snapshot: LegacySnapshot): void {
  for (const entry of snapshot.files) {
    const source = sourcePath(root, entry.path);
    const bytes = fs.readFileSync(source);
    const actual = createHash("sha1")
      .update(`blob ${bytes.length}\0`)
      .update(bytes)
      .digest("hex");
    if (actual !== entry.blob || bytes.length !== entry.bytes) {
      throw new Error(`Source checksum mismatch: ${snapshot.id}/${entry.path}`);
    }
  }
}

export function sourcePath(root: string, relative: string): string {
  const resolved = path.resolve(root, relative);
  if (!resolved.startsWith(path.resolve(root) + path.sep)) {
    throw new Error(`Path escapes snapshot: ${relative}`);
  }
  return resolved;
}

export function isAnimation(file: LegacyFile): boolean {
  return (
    /^(unit|example|work|题库)\//.test(file.path) &&
    /\.(js|ts)$/.test(file.path) &&
    !file.path.endsWith(".d.ts")
  );
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });
}

export function animationOutput(relative: string): string {
  return `animations/${relative.replace(/\.(js|ts)$/, ".html")}`;
}

export function topLevelDecks(snapshot: LegacySnapshot): string[] {
  const directories = snapshot.files
    .filter((file) => file.path.endsWith("/ppt.html"))
    .map((file) => path.posix.dirname(file.path))
    .sort();
  return directories.filter(
    (directory) =>
      !directories.some(
        (parent) => parent !== directory && directory.startsWith(parent + "/"),
      ),
  );
}

export function playbackSnapshot(
  catalog: LegacyCatalog,
  snapshot: LegacySnapshot,
): LegacySnapshot {
  return {
    ...snapshot,
    files: [
      ...snapshot.files,
      ...(catalog.supplements ?? [])
        .filter((entry) => entry.snapshots.includes(snapshot.id))
        .flatMap((entry) => entry.files),
    ],
  };
}
