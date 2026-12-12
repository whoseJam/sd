import { parseSync } from "@babel/core";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import type { AuthoringConfiguration } from "./authoring-defaults.js";
import type { LegacySnapshot } from "./legacy-catalog.js";

import { sourcePath } from "./legacy-catalog.js";

interface SyntaxNode {
  type: string;
  [key: string]: unknown;
}

function node(value: unknown): SyntaxNode | undefined {
  return value &&
    typeof value === "object" &&
    "type" in value &&
    typeof value.type === "string"
    ? (value as SyntaxNode)
    : undefined;
}

function child(value: SyntaxNode, key: string): SyntaxNode | undefined {
  return node(value[key]);
}

function name(value?: SyntaxNode): string | undefined {
  return typeof value?.name === "string"
    ? value.name
    : typeof value?.value === "string"
      ? value.value
      : undefined;
}

function walk(value: SyntaxNode, visit: (value: SyntaxNode) => void): void {
  visit(value);
  for (const item of Object.values(value)) {
    for (const candidate of Array.isArray(item) ? item : [item]) {
      const nested = node(candidate);
      if (nested) walk(nested, visit);
    }
  }
}

export interface ScriptAnalysis {
  roots: string[];
  methods: string[];
  imports: string[];
  hasMain: boolean;
  hasInit: boolean;
  exported: boolean;
  dynamicAccess: boolean;
  error?: string;
}

const sorted = (values: Iterable<string>) => [...new Set(values)].sort();
const engineImport = (source: string) =>
  source === "@/sd" || source === "@whosejam/sd";

export function analyzeScript(text: string, filename: string): ScriptAnalysis {
  const roots = new Set<string>();
  const methods = new Set<string>();
  const imports = new Set<string>();
  const namespaces = new Set<string>();
  const bindings = new Map<string, string>();
  let hasMain = false;
  let hasInit = false;
  let exported = false;
  let dynamicAccess = false;
  try {
    const ast = node(
      parseSync(text, {
        filename,
        babelrc: false,
        configFile: false,
        parserOpts: { sourceType: "unambiguous", plugins: ["typescript"] },
      }),
    );
    if (!ast) throw new Error("Parser returned no syntax tree");
    walk(ast, (value) => {
      if (value.type.startsWith("Export")) exported = true;
      if (
        value.type === "ImportDeclaration" ||
        value.type === "ExportNamedDeclaration" ||
        value.type === "ExportAllDeclaration"
      ) {
        const source = name(child(value, "source"));
        if (
          !source ||
          value.importKind === "type" ||
          value.exportKind === "type"
        )
          return;
        imports.add(source);
        if (!engineImport(source) || !Array.isArray(value.specifiers)) return;
        for (const specifier of value.specifiers) {
          const binding = node(specifier);
          if (!binding || binding.importKind === "type") continue;
          const local = name(child(binding, "local"));
          if (!local) continue;
          if (
            binding.type === "ImportNamespaceSpecifier" ||
            binding.type === "ImportDefaultSpecifier"
          )
            namespaces.add(local);
          else {
            const imported = name(child(binding, "imported"));
            if (imported) bindings.set(local, imported);
          }
        }
      }
    });
    const rootOf = (value?: SyntaxNode): string | undefined => {
      if (!value) return;
      if (value.type === "Identifier") return bindings.get(name(value) ?? "");
      if (
        value.type !== "MemberExpression" &&
        value.type !== "OptionalMemberExpression"
      )
        return;
      const object = child(value, "object");
      if (object?.type !== "Identifier" || !namespaces.has(name(object) ?? ""))
        return;
      const property = child(value, "property");
      if (value.computed && property?.type !== "StringLiteral") {
        dynamicAccess = true;
        return;
      }
      return name(property);
    };
    walk(ast, (value) => {
      const root = rootOf(value);
      if (root) roots.add(root);
      if (
        value.type === "CallExpression" ||
        value.type === "NewExpression" ||
        value.type === "OptionalCallExpression"
      ) {
        const callee = child(value, "callee");
        const called = rootOf(callee);
        if (called) {
          roots.add(called);
          if (called === "main") hasMain = true;
          if (called === "init") hasInit = true;
        } else if (
          callee?.type === "MemberExpression" ||
          callee?.type === "OptionalMemberExpression"
        ) {
          const method = name(child(callee, "property"));
          if (method) methods.add(method);
        }
        if (
          callee?.type === "Import" ||
          (callee?.type === "Identifier" && name(callee) === "require")
        )
          dynamicAccess = true;
      }
    });
    return {
      roots: sorted(roots),
      methods: sorted(methods),
      imports: sorted(imports),
      hasMain,
      hasInit,
      exported,
      dynamicAccess,
    };
  } catch (error) {
    return {
      roots: [],
      methods: [],
      imports: [],
      hasMain,
      hasInit,
      exported,
      dynamicAccess,
      error: String(error),
    };
  }
}

export function exportedNames(text: string): string[] {
  const result = new Set<string>();
  const ast = node(
    parseSync(text, {
      babelrc: false,
      configFile: false,
      parserOpts: { plugins: ["typescript"] },
    }),
  );
  if (!ast) throw new Error("Cannot inspect current authoring exports");
  walk(ast, (value) => {
    if (value.type !== "ExportNamedDeclaration" || value.exportKind === "type")
      return;
    const declaration = child(value, "declaration");
    const identifier = declaration && name(child(declaration, "id"));
    if (identifier) result.add(identifier);
    if (Array.isArray(declaration?.declarations))
      for (const item of declaration.declarations) {
        const variable = node(item);
        const identifier = variable && name(child(variable, "id"));
        if (identifier) result.add(identifier);
      }
    if (Array.isArray(value.specifiers))
      for (const item of value.specifiers) {
        const specifier = node(item);
        const identifier = specifier && name(child(specifier, "exported"));
        if (identifier) result.add(identifier);
      }
  });
  return sorted(result);
}

export interface MigrationEntry {
  snapshot: string;
  authoring?: AuthoringConfiguration;
  commit: string;
  source: string;
  blob: string;
  kind: "entry" | "module" | "candidate";
  roots: string[];
  methods: string[];
  inputs: Array<{ source: string; blob: string }>;
  blockers: string[];
  build: {
    status: "blocked" | "not-built" | "built" | "failed";
    output?: string;
    error?: string;
  };
  verification?: {
    engineSha256: string;
    sourceBlob: string;
    inputSha256: string;
    initialization: string;
    timeline: string;
    rewindReplay: string;
    midpointChecks: string;
    visualReview: string;
    [key: string]: unknown;
  };
}

export function inspectMigrationSnapshot(
  snapshot: LegacySnapshot,
  sources: string,
  supported: readonly string[],
): MigrationEntry[] {
  const files = new Map(snapshot.files.map((file) => [file.path, file]));
  const analyses = new Map<string, ScriptAnalysis>();
  const read = (source: string) => {
    let analysis = analyses.get(source);
    if (!analysis) {
      const bytes = fs.readFileSync(sourcePath(sources, source));
      const original = files.get(source);
      const blob = createHash("sha1")
        .update(`blob ${bytes.length}\0`)
        .update(bytes)
        .digest("hex");
      if (!original || blob !== original.blob)
        throw new Error(
          `Migration input must match original Git blob: ${snapshot.id}/${source}`,
        );
      analysis = analyzeScript(bytes.toString(), source);
      analyses.set(source, analysis);
    }
    return analysis;
  };
  const result: MigrationEntry[] = [];
  for (const original of snapshot.files.filter(
    (file) =>
      /^(unit|example|work|题库)\//.test(file.path) &&
      /\.(js|ts)$/.test(file.path) &&
      !file.path.endsWith(".d.ts"),
  )) {
    const visited = new Set<string>();
    const roots = new Set<string>();
    const methods = new Set<string>();
    const blockers = new Set<string>();
    const traverse = (source: string) => {
      if (visited.has(source)) return;
      visited.add(source);
      const analysis = read(source);
      analysis.roots.forEach((root) => roots.add(root));
      analysis.methods.forEach((method) => methods.add(method));
      if (analysis.error) blockers.add(`parse: ${source}: ${analysis.error}`);
      if (analysis.dynamicAccess)
        blockers.add(`dynamic access requires inspection: ${source}`);
      for (const imported of analysis.imports) {
        if (engineImport(imported)) continue;
        if (!imported.startsWith(".")) {
          blockers.add(`external import: ${source}: ${imported}`);
          continue;
        }
        const base = path.posix.normalize(
          path.posix.join(path.posix.dirname(source), imported),
        );
        const resolved = [
          base,
          base + ".js",
          base + ".ts",
          base + "/index.js",
          base + "/index.ts",
        ].find((candidate) => files.has(candidate));
        if (!resolved) {
          blockers.add(`missing import: ${source}: ${imported}`);
          continue;
        }
        if (/^(SD|src)\//.test(resolved)) {
          blockers.add(`archived engine import: ${source}: ${imported}`);
          continue;
        }
        if (/\.(js|ts)$/.test(resolved)) traverse(resolved);
        else
          blockers.add(
            `resource import requires inspection: ${source}: ${imported}`,
          );
      }
    };
    traverse(original.path);
    for (const root of roots)
      if (!supported.includes(root)) blockers.add(`unsupported root: ${root}`);
    const analysis = read(original.path);
    const kind = analysis.hasMain
      ? "entry"
      : analysis.exported
        ? "module"
        : "candidate";
    result.push({
      snapshot: snapshot.id,
      commit: snapshot.commit,
      source: original.path,
      blob: original.blob,
      kind,
      roots: sorted(roots),
      methods: sorted(methods),
      inputs: [...visited]
        .sort()
        .map((source) => ({ source, blob: files.get(source)!.blob })),
      blockers: sorted(blockers),
      build: {
        status: kind === "entry" && !blockers.size ? "not-built" : "blocked",
      },
    });
  }
  return result;
}
