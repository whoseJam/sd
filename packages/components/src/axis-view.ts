import type { SDColor } from "@whosejam/sd-core";

import { Group, Line, Text, color } from "@whosejam/sd-core";

import { ArrowHead } from "./arrow-head.js";

export type AxisTicks = number | readonly [number, number, number];
export function tickRange(ticks: AxisTicks): [number, number, number] {
  const range: [number, number, number] =
    typeof ticks === "number" ? [0, ticks, 1] : [...ticks];
  if (
    !range.every(Number.isFinite) ||
    range[1] <= range[0] ||
    range[2] <= 0 ||
    !Number.isFinite(range[1] - range[0])
  )
    throw new RangeError(
      "Ticks require a finite increasing interval and positive step",
    );
  return range;
}

export class AxisView {
  readonly group: Group;
  readonly line: Line;
  private head?: ArrowHead;
  private stroke: SDColor = color().grey;
  private range: [number, number, number] = [0, 10, 1];
  private ticks = new Map<number, { line: Line; label: Text }>();
  private showTicks = false;
  private showLabels = false;
  private fontSize = 20;
  private labelSide: 1 | -1 = -1;
  private labelFormat: (value: number) => string = String;
  constructor(
    target: Group,
    private onTicks?: (ticks: AxisTicks) => void,
  ) {
    this.group = new Group({ targetNode: target });
    this.line = new Line({ targetNode: this.group, stroke: color().grey });
  }
  getTicks(): [number, number, number] {
    return [...this.range];
  }
  setArrowVisible(visible: boolean): this {
    if (visible && (!this.head || this.head.path.getOpacity() === 0))
      this.line.atStart(() => {
        this.head ??= new ArrowHead(this.line);
        this.head.setEnabled(true);
        this.head.path.setOpacity(0);
      });
    this.head?.setEnabled(visible);
    return this;
  }
  setStroke(stroke: SDColor): this {
    this.stroke = stroke;
    this.line.setStroke(stroke);
    for (const tick of this.ticks.values()) tick.line.setStroke(stroke);
    return this;
  }
  dispose(): void {
    this.head?.dispose();
  }
  setTicks(ticks: AxisTicks): this {
    tickRange(ticks);
    if (this.onTicks) this.onTicks(ticks);
    else this.configureTicks(ticks);
    return this;
  }
  configureTicks(ticks: AxisTicks): this {
    return this.setLayout(
      this.line.getSourcePoint(),
      this.line.getTargetPoint(),
      ticks,
    );
  }
  validateTicks(
    ticks: AxisTicks,
    visible = this.showTicks || this.showLabels,
  ): [number, number, number] {
    const range = tickRange(ticks);
    if (visible && (range[1] - range[0]) / range[2] > 1000)
      throw new RangeError(
        "Visible axes support at most 1001 ticks; choose a coarser step",
      );
    return range;
  }
  setLayout(
    start: [number, number],
    end: [number, number],
    ticks: AxisTicks = this.range,
  ): this {
    const range = this.validateTicks(ticks);
    if (![...start, ...end].every(Number.isFinite))
      throw new RangeError("Axis endpoints must be finite");
    this.range = range;
    this.line.setSourcePoint(start).setTargetPoint(end);
    this.update();
    return this;
  }
  setEndpoints(start: [number, number], end: [number, number]): this {
    return this.setLayout(start, end);
  }
  project(value: number): [number, number] {
    const ratio = (value - this.range[0]) / (this.range[1] - this.range[0]);
    const [startX, startY] = this.line.getSourcePoint(),
      [endX, endY] = this.line.getTargetPoint();
    return [startX + ratio * (endX - startX), startY + ratio * (endY - startY)];
  }
  setTicksVisible(visible: boolean): this {
    if (visible) this.validateTicks(this.range, true);
    this.showTicks = visible;
    this.update();
    return this;
  }
  setLabelsVisible(visible: boolean): this {
    if (visible) this.validateTicks(this.range, true);
    this.showLabels = visible;
    this.update();
    return this;
  }
  setLabelSide(side: 1 | -1): this {
    this.labelSide = side;
    this.update();
    return this;
  }
  setFontSize(size: number): this {
    if (!Number.isFinite(size) || size <= 0)
      throw new RangeError("Axis font size must be positive");
    this.fontSize = size;
    this.update();
    return this;
  }
  setLabelFormat(format: (value: number) => string): this {
    this.labelFormat = format;
    this.update();
    return this;
  }
  getTick(value: number): Line | undefined {
    return this.ticks.get(value)?.line;
  }
  private update(): void {
    if (!this.showTicks && !this.showLabels) {
      for (const tick of this.ticks.values()) {
        tick.line.setOpacity(0);
        tick.label.setOpacity(0);
      }
      return;
    }
    const used = new Set<number>();
    const [startX, startY] = this.line.getSourcePoint(),
      [endX, endY] = this.line.getTargetPoint();
    const length = Math.hypot(endX - startX, endY - startY);
    if (!length) return;
    const normalX = -(endY - startY) / length,
      normalY = (endX - startX) / length;
    const count = Math.floor(
      (this.range[1] - this.range[0]) / this.range[2] + 1e-9,
    );
    for (let index = 0; index <= count; index++) {
      const value = Number(
        (this.range[0] + index * this.range[2]).toPrecision(14),
      );
      used.add(value);
      let tick = this.ticks.get(value);
      const fresh = !tick;
      if (!tick) {
        tick = {
          line: new Line({
            targetNode: this.group,
            opacity: 0,
            stroke: this.stroke,
          }),
          label: new Text({
            targetNode: this.group,
            text: this.labelFormat(value),
            fontSize: this.fontSize,
            opacity: 0,
          }),
        };
        this.ticks.set(value, tick);
      }
      const [x, y] = this.project(value);
      const place = () => {
        tick!.line
          .setSourcePoint(x - normalX * 2.5, y - normalY * 2.5)
          .setTargetPoint(x + normalX * 2.5, y + normalY * 2.5);
        tick!.label
          .setText(this.labelFormat(value))
          .setFontSize(this.fontSize)
          .setCenter(
            x + normalX * this.labelSide * 12.5,
            y + normalY * this.labelSide * 12.5,
          );
      };
      if (
        fresh ||
        (tick.line.getOpacity() === 0 && tick.label.getOpacity() === 0)
      )
        tick.line.atStart(place);
      else place();
      tick.line.setOpacity(this.showTicks ? 1 : 0);
      tick.label.setOpacity(this.showLabels ? 1 : 0);
    }
    for (const [value, tick] of this.ticks)
      if (!used.has(value)) {
        tick.line.setOpacity(0);
        tick.label.setOpacity(0);
      }
  }
}
