import type * as Core from "@whosejam/sd-core";

import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { expect, it } from "vitest";

import type * as PMake from "../../components/src/pmake.js";
import type { MigrationReport } from "../src/migration-library.js";

type Runtime = {
  sd: typeof Core;
  sdHistoricalAuthoring: Omit<typeof PMake, "Coord"> & {
    Coord: ReturnType<typeof PMake.withDefaults>["Coord"];
  };
};

it.skipIf(process.env.SD_MIGRATION_PLAYBACK !== "1")(
  "loads explicit v1 defaults and draws a connected curve through intermediate lengths and replay",
  { timeout: 30_000 },
  async () => {
    const output =
      process.env.SD_MIGRATION_OUTPUT ??
      path.resolve(import.meta.dirname, "../../../dist/unified/library");
    const report = JSON.parse(
      fs.readFileSync(path.join(output, "migration.json"), "utf8"),
    ) as MigrationReport;
    const entry = report.entries.find(
      (entry) => entry.snapshot === "v1" && entry.source === "unit/coord.js",
    );
    if (!entry?.build.output)
      throw new Error("Build the historical coordinate entries first");
    const browser = await chromium.launch({
      channel: process.env.SD_MIGRATION_BROWSER ?? "chrome",
    });
    try {
      const page = await browser.newPage();
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(
        (process.env.SD_MIGRATION_BASE ??
          "http://127.0.0.1:18765/unified/library/") +
          entry.build.output.split("/").map(encodeURIComponent).join("/"),
      );
      await page.waitForFunction(() => {
        const { sd } = window as unknown as Runtime;
        return sd?.Animate.finished() && sd.Animate.currentActionList.enabled;
      });
      const result = await page.evaluate(async () => {
        const { sd, sdHistoricalAuthoring: facade } =
          window as unknown as Runtime;
        sd.Animate.stop();
        await new Promise(requestAnimationFrame);
        sd.Animate.forceToFinish();
        const coord = new facade.Coord(sd.svg());
        const defaults = {
          width: coord.width(),
          height: coord.height(),
          view: coord.plane.getViewBox(),
        };
        coord.width(200).height(100).viewBox(0, 0, 10, 10);
        sd.Animate.forceToFinish();
        const arrows = coord.node
          .getRootRenderNode()
          .element()
          .querySelectorAll("g path").length;
        sd.Animate.startNewFrame();
        sd.Animate.currentTimestamp = 1000;
        const curve = coord
          .startAnimate({ duration: 100, easing: (time) => time })
          .draw("line", (x) => x)
          .endAnimate();
        coord.endAnimate();
        const element = curve.node.getRootRenderNode().element();
        const list = sd.Animate.currentActionList;
        list.firstTick();
        const samples = [];
        for (const elapsed of [0, 25, 50, 75, 100]) {
          list.tick(1000 + elapsed);
          const dash = element
            .getAttribute("stroke-dasharray")
            ?.split(/[ ,]+/)
            .map(Number);
          samples.push({
            elapsed,
            opacity: Number(element.getAttribute("opacity") ?? 1),
            fraction: dash ? dash[0] / (dash[0] + dash[1]) : 1,
            data: element.getAttribute("d"),
          });
        }
        list.forceToFinish();
        const endpoint = element.getAttribute("d");
        list.rollback().forceToFinish();
        list.replay().forceToFinish();
        sd.Animate.startNewFrame();
        sd.Animate.currentTimestamp = 1000;
        coord.node.setScale(2).setRotate(30);
        const point = coord.drawCircle(2, 4, 5);
        sd.Animate.forceToFinish();
        const global = coord.global(2, 4),
          roundtrip = coord.local(global);
        const svg = document.querySelector("body > svg") as SVGSVGElement;
        const expected = new DOMPoint(...global).matrixTransform(
          svg.getScreenCTM()!,
        );
        const actual = point.body
          .getRootRenderNode()
          .element()
          .getBoundingClientRect();
        return {
          defaults,
          arrows,
          samples,
          endpoint,
          replay: element.getAttribute("d"),
          connected: element.isConnected,
          projectedExpected: [expected.x, expected.y],
          projectedActual: [
            actual.x + actual.width / 2,
            actual.y + actual.height / 2,
          ],
          roundtrip,
        };
      });
      expect(result.defaults).toEqual({
        width: 100,
        height: 100,
        view: [0, 0, 5, 5],
      });
      expect(result.arrows).toBe(2);
      for (const sample of result.samples) {
        expect(sample.opacity).toBe(1);
        expect(sample.fraction).toBeCloseTo(sample.elapsed / 100);
        expect(sample.data?.match(/M/g)).toHaveLength(1);
        expect(sample.data).toBe(result.endpoint);
      }
      expect(result.replay).toBe(result.endpoint);
      expect(result.connected).toBe(true);
      expect(result.projectedActual[0]).toBeCloseTo(
        result.projectedExpected[0],
        2,
      );
      expect(result.projectedActual[1]).toBeCloseTo(
        result.projectedExpected[1],
        2,
      );
      expect(result.roundtrip[0]).toBeCloseTo(2);
      expect(result.roundtrip[1]).toBeCloseTo(4);
      expect(errors).toEqual([]);
    } finally {
      await browser.close();
    }
  },
);
