import type * as Core from "@whosejam/sd-core";

import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { expect, it } from "vitest";

import type { MigrationEntry } from "../src/migration-inventory.js";
import type { MigrationReport } from "../src/migration-library.js";

import { writeMigrationReport } from "../src/migration-library.js";

type Timeline = typeof Core.Animate.currentActionList;
declare global {
  interface Window {
    sd: typeof Core;
    migrationForward?: Timeline;
    migrationReverse?: Timeline;
    migrationReplay?: Timeline;
  }
}

it.skipIf(process.env.SD_MIGRATION_PLAYBACK !== "1")(
  "plays built original scripts on the current SD engine and records separate verification stages",
  { timeout: 600_000 },
  async () => {
    const root =
      process.env.SD_MIGRATION_OUTPUT ??
      path.resolve(import.meta.dirname, "../../../dist/unified/library");
    const report = JSON.parse(
      fs.readFileSync(path.join(root, "migration.json"), "utf8"),
    ) as MigrationReport;
    const engine = report.engineSha256;
    const selected = process.env.SD_MIGRATION_FILTER
      ? new RegExp(process.env.SD_MIGRATION_FILTER)
      : undefined;
    const entries = report.entries.filter(
      (entry: MigrationEntry) =>
        entry.kind === "entry" &&
        entry.build.status === "built" &&
        (!selected || selected.test(entry.snapshot + "/" + entry.source)),
    );
    const captureRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), "sd-migration-captures-"),
    );
    fs.mkdirSync(captureRoot, { recursive: true });
    const browser = await chromium.launch({
      channel: process.env.SD_MIGRATION_BROWSER ?? "chrome",
    });
    let cursor = 0,
      done = 0;
    async function inspect(entry: MigrationEntry) {
      const context = await browser.newContext({
        viewport: { width: 1100, height: 700 },
      });
      const page = await context.newPage();
      const watchdog = setTimeout(() => context.close().catch(() => {}), 30000);
      const errors: string[] = [],
        external: string[] = [],
        missing: string[] = [];
      let steps = 0,
        points = 0,
        maxShapes = 0;
      let interactions = "not-run",
        interactionActions = 0;
      let initialization = "not-run",
        timeline = "not-run",
        rewindReplay = "not-run",
        midpointChecks = "not-run";
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("response", (response) => {
        if (response.status() >= 400) missing.push(response.url());
      });
      await page.route("**/*", (route) => {
        const url = route.request().url();
        if (
          url.startsWith("http://127.0.0.1:18765/") ||
          url.startsWith("data:") ||
          url.startsWith("blob:")
        )
          return route.continue();
        external.push(url);
        return route.abort();
      });
      const guard = () => {
        if (errors.length || missing.length || external.length)
          throw Error(JSON.stringify({ errors, missing, external }));
      };
      const settle = async (predicate: () => boolean) => {
        for (let attempt = 0; attempt < 300; attempt++) {
          guard();
          if (await page.evaluate(predicate)) return;
          await page.waitForTimeout(40);
        }
        throw Error(
          "Playback did not reach a pause or finish within 12 seconds",
        );
      };
      const tick = async (
        which: "migrationForward" | "migrationReverse" | "migrationReplay",
        base: number,
      ) =>
        page.evaluate(
          ({ which, base }) => {
            const list = window[which] ?? window.sd.Animate.currentActionList;
            list.firstTick();
            const actions = [...list.actionsMap.values()].flatMap((keys) =>
              Object.values(keys).flat(),
            );
            const end = Math.max(0, ...actions.map((action) => action.r));
            const times = [
              ...new Set([
                0,
                end * 0.25,
                end * 0.5,
                end * 0.75,
                end,
                ...actions.map((action) => action.l),
              ]),
            ].sort((left, right) => left - right);
            const root = window.sd.svg().getRootRenderNode().element();
            let shapes = 0;
            for (const elapsed of times) {
              list.tick(base + elapsed);
              const all = [root, ...root.querySelectorAll("*")];
              shapes = Math.max(
                shapes,
                root.querySelectorAll(
                  "rect,circle,line,path,text,foreignObject,ellipse,polygon,polyline,image",
                ).length,
              );
              for (const node of all)
                for (const key of [
                  "x",
                  "y",
                  "x1",
                  "y1",
                  "x2",
                  "y2",
                  "cx",
                  "cy",
                  "r",
                  "width",
                  "height",
                  "d",
                  "transform",
                  "stroke-dasharray",
                ]) {
                  const value = node.getAttribute(key);
                  if (value && /NaN|Infinity|undefined/.test(value))
                    throw Error(
                      "Invalid " + node.tagName + "." + key + ": " + value,
                    );
                }
            }
            list.forceToFinish();
            list.updateWindowSize();
            return { points: times.length, shapes };
          },
          { which, base },
        );
      const state = () =>
        page.evaluate(() => {
          const root = window.sd.svg().getRootRenderNode().element();
          return JSON.stringify(
            [root, ...root.querySelectorAll("*")].map((node) => ({
              tag: node.tagName,
              attrs: [...node.attributes]
                .map((attribute) => [attribute.name, attribute.value])
                .sort((left, right) => left[0].localeCompare(right[0])),
              text: node.children.length ? "" : node.textContent,
            })),
          );
        });
      try {
        await page.goto(
          (process.env.SD_MIGRATION_BASE ??
            "http://127.0.0.1:18765/unified/library/") + entry.build.output,
          { waitUntil: "domcontentloaded", timeout: 10000 },
        );
        await settle(
          () =>
            window.sd?.Animate.finished() &&
            (window.sd.Window.MAIN_FINISHED ||
              window.sd.Animate.currentActionList.enabled),
        );
        guard();
        initialization = "passed";
        await page.evaluate(async () => {
          window.sd.Animate.stop();
          await new Promise(requestAnimationFrame);
          window.sd.Animate.forceToFinish();
          window.sd.Animate.currentTimestamp = 1000;
        });
        await page.evaluate(() =>
          window.sd.Animate.currentActionList.updateWindowSize(),
        );
        maxShapes = await page.evaluate(
          () =>
            window.sd
              .svg()
              .getRootRenderNode()
              .element()
              .querySelectorAll(
                "rect,circle,line,path,text,foreignObject,ellipse,polygon,polyline,image",
              ).length,
        );
        for (; steps < 180; ) {
          if (await page.evaluate(() => window.sd.Window.MAIN_FINISHED)) break;
          const before = await page.evaluate(() => ({
            frame: window.sd.Window.CURRENT_FRAME,
            count: window.sd.Animate.count,
          }));
          await page.evaluate(() => window.sd.device().keyDown("N"));
          await settle(
            () =>
              window.sd.Window.MAIN_FINISHED ||
              window.sd.Animate.currentActionList.totalCount > 0 ||
              window.sd.Animate.currentActionList.enabled,
          );
          for (let attempt = 0; attempt < 50; attempt++) {
            guard();
            const ready = await page.evaluate(
              (before) =>
                window.sd.Window.CURRENT_FRAME > before.frame &&
                (window.sd.Animate.count > before.count ||
                  window.sd.Window.MAIN_FINISHED),
              before,
            );
            if (ready) break;
            if (attempt === 49)
              throw Error(
                "No next main step; interaction or an unresolved callback may be required",
              );
            await page.waitForTimeout(20);
          }
          const forward = await tick("migrationForward", 1000);
          points += forward.points;
          maxShapes = Math.max(maxShapes, forward.shapes);
          steps++;
          const expected = await state();
          await page.evaluate(() => {
            window.migrationForward = window.sd.Animate.currentActionList;
            window.migrationReverse = window.migrationForward.rollback();
          });
          const reverse = await tick("migrationReverse", 2000);
          points += reverse.points;
          await page.evaluate(() => {
            window.migrationReplay = window.migrationForward.replay();
          });
          const replay = await tick("migrationReplay", 3000);
          points += replay.points;
          if ((await state()) !== expected)
            throw Error("Replay rendered state differs from forward endpoint");
          await page.evaluate(() => {
            delete window.migrationForward;
            delete window.migrationReverse;
            delete window.migrationReplay;
          });
        }
        guard();
        const finished = await page.evaluate(
          () => window.sd.Window.MAIN_FINISHED,
        );
        if (!maxShapes) {
          timeline = "empty-content";
          throw Error("No scene primitives were rendered");
        }
        timeline = finished ? "completed" : "step-limit";
        rewindReplay = steps ? "passed" : "not-applicable";
        midpointChecks = steps ? "finite-geometry" : "not-applicable";
        const controls = await page
          .locator('[data-sd-interactive="click"],button')
          .count();
        if (controls) {
          await page.evaluate(() => window.sd.Animate.start());
          const pushes = await page
            .getByRole("button", { name: "push", exact: true })
            .count();
          const actions = pushes
            ? ["push", "push", "push", "pop"]
            : Array.from(
                { length: Math.min(controls, 3) },
                (_, index) => index,
              );
          interactions = "incomplete";
          for (const action of actions) {
            if (typeof action === "string")
              await page
                .getByRole("button", { name: action, exact: true })
                .dispatchEvent("click");
            else {
              const count = await page
                .locator('[data-sd-interactive="click"],button')
                .count();
              if (!count) break;
              await page
                .locator('[data-sd-interactive="click"],button')
                .nth(Math.min(action, count - 1))
                .dispatchEvent("click");
            }
            await page.waitForTimeout(40);
            for (let attempt = 0; attempt < 100; attempt++) {
              guard();
              const state = await page.evaluate(() => ({
                interacting: window.sd.Window.IS_INTERACTING,
                finished: window.sd.Animate.finished(),
              }));
              if (!state.interacting && state.finished) break;
              if (state.interacting && state.finished)
                await page.evaluate(() => window.sd.device().keyDown("N"));
              if (attempt === 99) throw Error("Interaction did not settle");
              await page.waitForTimeout(30);
            }
            await page.evaluate(() =>
              window.sd.Animate.currentActionList.updateWindowSize(),
            );
            interactionActions++;
            guard();
          }
          interactions = "sampled";
        } else
          interactions =
            entry.roots.some((root) => ["inter", "input"].includes(root)) ||
            entry.methods.includes("onClick")
              ? "not-run"
              : "not-applicable";
      } catch (error) {
        if (initialization !== "passed") initialization = "failed";
        else if (timeline === "not-run") timeline = "failed";
        if (steps) midpointChecks = "incomplete";
        errors.push(String(error));
      }
      const screenshot =
        entry.snapshot +
        "-" +
        createHash("sha1").update(entry.source).digest("hex").slice(0, 12) +
        ".png";
      try {
        await page.screenshot({ path: path.join(captureRoot, screenshot) });
      } catch {}
      const bounds = await page
        .evaluate(() =>
          Number.isFinite(window.sd.Window.MATH_MINX)
            ? {
                x: window.sd.Window.MATH_MINX,
                y: window.sd.Window.MATH_MINY,
                width: window.sd.Window.MATH_MAXX - window.sd.Window.MATH_MINX,
                height: window.sd.Window.MATH_MAXY - window.sd.Window.MATH_MINY,
              }
            : undefined,
        )
        .catch(() => undefined);
      await context.close();
      clearTimeout(watchdog);
      entry.verification = {
        validationProfile: "mechanical-v1",
        interactionMethod: "dom-dispatch",
        bounds,
        engineSha256: engine,
        sourceBlob: entry.blob,
        inputSha256: createHash("sha256")
          .update(JSON.stringify(entry.inputs))
          .digest("hex"),
        initialization,
        timeline,
        interactions,
        interactionActions,
        rewindReplay,
        midpointChecks,
        visualReview: "not-reviewed",
        steps,
        sampledPoints: points,
        maxPrimitives: maxShapes,
        errors,
        missing,
        external,
        screenshot,
      };
      done++;
      console.log(
        JSON.stringify({
          done,
          total: entries.length,
          snapshot: entry.snapshot,
          source: entry.source,
          initialization,
          timeline,
          steps,
          error: errors[0],
        }),
      );
    }
    try {
      await Promise.all(
        Array.from({ length: 3 }, async () => {
          while (cursor < entries.length) {
            const entry = entries[cursor++];
            await inspect(entry);
          }
        }),
      );
    } finally {
      await browser.close();
    }
    const current = JSON.parse(
      fs.readFileSync(path.join(root, "migration.json"), "utf8"),
    );
    if (current.engineSha256 !== engine)
      throw Error("Engine changed during batch verification");
    fs.mkdirSync(path.join(root, "captures"), { recursive: true });
    fs.cpSync(captureRoot, path.join(root, "captures"), { recursive: true });
    fs.rmSync(captureRoot, { recursive: true });
    writeMigrationReport(root, report);
    console.log(
      JSON.stringify({
        checked: done,
        initializations: entries.filter(
          (entry) => entry.verification.initialization === "passed",
        ).length,
        completed: entries.filter(
          (entry) => entry.verification.timeline === "completed",
        ).length,
      }),
    );

    const failures = entries.filter(
      (entry: MigrationEntry) =>
        entry.verification?.initialization !== "passed" ||
        entry.verification.timeline !== "completed" ||
        (Array.isArray(entry.verification.errors) &&
          entry.verification.errors.length),
    );
    expect(
      failures.map((entry: MigrationEntry) => ({
        snapshot: entry.snapshot,
        source: entry.source,
        evidence: entry.verification,
      })),
    ).toEqual([]);
  },
);
