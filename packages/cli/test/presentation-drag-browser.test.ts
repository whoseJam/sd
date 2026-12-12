import type * as Core from "@whosejam/sd-core";

import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { expect, it } from "vitest";

import type * as PMake from "../../components/src/pmake.js";
import type { MigrationReport } from "../src/migration-library.js";

type BrowserState = {
  sd: typeof Core & { pmake: typeof PMake };
  dragSpec: InstanceType<typeof PMake.Rect>;
};

it.skipIf(process.env.SD_MIGRATION_PLAYBACK !== "1")(
  "drags with real pointer coordinates without changing authored geometry or timeline transforms",
  { timeout: 60_000 },
  async () => {
    const root =
      process.env.SD_MIGRATION_OUTPUT ??
      path.resolve(import.meta.dirname, "../../../dist/unified/library");
    const report = JSON.parse(
      fs.readFileSync(path.join(root, "migration.json"), "utf8"),
    ) as MigrationReport;
    const entry = report.entries.find(
      (entry) =>
        entry.snapshot === "v2" &&
        entry.source === "work/简介/基础元素/边框与填充.js",
    );
    if (!entry?.build.output)
      throw new Error("Build the historical primitive entries first");
    const browser = await chromium.launch({
      channel: process.env.SD_MIGRATION_BROWSER ?? "chrome",
    });
    try {
      const page = await browser.newPage({
        viewport: { width: 1000, height: 700 },
      });
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      const base =
        process.env.SD_MIGRATION_BASE ??
        "http://127.0.0.1:18765/unified/library/";
      await page.goto(
        base + entry.build.output.split("/").map(encodeURIComponent).join("/"),
      );
      await page.waitForFunction(() => {
        const { sd } = window as unknown as BrowserState;
        return sd?.Animate.finished() && sd.Animate.currentActionList.enabled;
      });
      await page.evaluate(() => {
        const state = window as unknown as BrowserState;
        state.sd.Animate.stop();
        const shape = new state.sd.pmake.Rect(state.sd.svg())
          .x(60)
          .y(80)
          .width(100)
          .height(70)
          .drag();
        shape.node
          .getRootRenderNode()
          .element()
          .setAttribute("data-drag-spec", "true");
        state.sd.Animate.forceToFinish();
        document
          .querySelector("body > svg")!
          .setAttribute("viewBox", "0 0 600 400");
        state.dragSpec = shape;
      });
      const shape = page.locator("[data-drag-spec]");
      const initial = await shape.boundingBox();
      if (!initial) throw new Error("Drag target was not visible");
      const authored = await page.evaluate(() => {
        const { dragSpec, sd } = window as unknown as BrowserState;
        return {
          x: dragSpec.x(),
          y: dragSpec.y(),
          actions: sd.Animate.currentActionList.totalCount,
          transform: dragSpec.node
            .getRootRenderNode()
            .element()
            .getAttribute("transform"),
        };
      });
      const move = async (dx: number, dy: number) => {
        const bounds = await shape.boundingBox();
        if (!bounds) throw new Error("Drag target disappeared");
        const x = bounds.x + bounds.width / 2,
          y = bounds.y + bounds.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + dx, y + dy, { steps: 5 });
        await page.mouse.up();
      };
      await move(90, 45);
      const moved = await shape.boundingBox();
      expect(moved!.x - initial.x).toBeCloseTo(90, 0);
      expect(moved!.y - initial.y).toBeCloseTo(45, 0);
      expect(
        await page.evaluate(() => {
          const { dragSpec, sd } = window as unknown as BrowserState;
          return {
            x: dragSpec.x(),
            y: dragSpec.y(),
            actions: sd.Animate.currentActionList.totalCount,
            transform: dragSpec.node
              .getRootRenderNode()
              .element()
              .getAttribute("transform"),
          };
        }),
      ).toEqual(authored);
      await page.evaluate(() => {
        const { dragSpec } = window as unknown as BrowserState;
        dragSpec.drag((dx) => [dx, 0]);
      });
      const constrained = await shape.boundingBox();
      await move(60, 50);
      const constrainedEnd = await shape.boundingBox();
      expect(constrainedEnd!.x - constrained!.x).toBeCloseTo(60, 0);
      expect(constrainedEnd!.y - constrained!.y).toBeCloseTo(0, 0);
      await page.evaluate(() => {
        const { sd } = window as unknown as BrowserState;
        sd.Window.MAXIMUM_FRAME = sd.Window.CURRENT_FRAME + 1;
      });
      await move(30, 30);
      expect(await shape.boundingBox()).toEqual(constrainedEnd);
      await page.evaluate(() =>
        (window as unknown as BrowserState).dragSpec.drag(false),
      );
      expect(await shape.getAttribute("data-sd-interactive-drag")).toBeNull();
      const composite = await page.evaluate(() => {
        const { sd } = window as unknown as BrowserState;
        sd.Window.MAXIMUM_FRAME = sd.Window.CURRENT_FRAME;
        const parent = new sd.pmake.Rect(sd.svg())
          .x(120)
          .y(80)
          .width(90)
          .height(50);
        const child = new sd.pmake.Rect(sd.svg())
          .x(-100)
          .y(-100)
          .width(600)
          .height(300);
        parent.childAs(child);
        parent.node.setTransformOrigin([0, 0]).setScale(2).setRotate(30);
        sd.Animate.forceToFinish();
        const screen = () => {
          const bounds = parent.body
            .getRootRenderNode()
            .element()
            .getBoundingClientRect();
          return {
            x: bounds.x,
            y: bounds.y,
            width: bounds.width,
            height: bounds.height,
          };
        };
        const start = screen();
        const bounds = parent.body.getWorldAABB();
        const svg = document.querySelector("body > svg") as SVGSVGElement;
        const matrix = svg.getScreenCTM()!;
        const points = [
          [bounds.x, bounds.y],
          [bounds.x + bounds.width, bounds.y],
          [bounds.x, bounds.y + bounds.height],
          [bounds.x + bounds.width, bounds.y + bounds.height],
        ].map(([x, y]) => new DOMPoint(x, -y).matrixTransform(matrix));
        const expected = {
          x: Math.min(...points.map((point) => point.x)),
          y: Math.min(...points.map((point) => point.y)),
          width:
            Math.max(...points.map((point) => point.x)) -
            Math.min(...points.map((point) => point.x)),
          height:
            Math.max(...points.map((point) => point.y)) -
            Math.min(...points.map((point) => point.y)),
        };
        child.width(1000).height(600);
        sd.Animate.forceToFinish();
        const afterOverflow = screen();
        sd.Animate.startNewFrame();
        sd.Animate.currentTimestamp = 1000;
        parent.node
          .startAnimate({ duration: 100, easing: (time) => time })
          .setScale(3)
          .endAnimate();
        const list = sd.Animate.currentActionList;
        list.firstTick();
        list.tick(1000);
        list.tick(1050);
        const midpoint = screen();
        list.forceToFinish();
        const end = screen();
        list.rollback().forceToFinish();
        const reverse = screen();
        list.replay().forceToFinish();
        return {
          start,
          expected,
          afterOverflow,
          midpoint,
          end,
          reverse,
          replay: screen(),
        };
      });
      for (const key of ["x", "y", "width", "height"] as const) {
        expect(composite.start[key]).toBeCloseTo(composite.expected[key], 2);
        expect(composite.afterOverflow[key]).toBeCloseTo(
          composite.start[key],
          2,
        );
        expect(composite.midpoint[key]).toBeCloseTo(
          (composite.start[key] + composite.end[key]) / 2,
          2,
        );
        expect(composite.reverse[key]).toBeCloseTo(composite.start[key], 2);
        expect(composite.replay[key]).toBeCloseTo(composite.end[key], 2);
      }
      expect(errors).toEqual([]);
    } finally {
      await browser.close();
    }
  },
);
