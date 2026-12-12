import type { SDNode, Line, Group } from "@whosejam/sd-core";

import { Circle, Path, Rect, color, svg } from "@whosejam/sd-core";

import type { AxisTicks } from "./axis-view.js";

import { AxisView, tickRange } from "./axis-view.js";
import { CompositeView } from "./composite-view.js";
import { contentOwners } from "./content-ownership.js";

type Point = [number, number];
type ViewBox = [number, number, number, number];
type AxisRanges = { x: [number, number, number]; y: [number, number, number] };
type Curve = { node: Path; fn: (x: number) => number; samples: number };
type Straight = { node: Path; position: Point; direction: Point; ray: boolean };
type Projection = { point: Point; place: (point: Point) => void };
export type AxisCrossing = "zero" | "edges" | "center";

function finitePoint(point: Point): void {
  if (!point.every(Number.isFinite))
    throw new RangeError("Coordinates must be finite");
}
function clippedLine(
  position: Point,
  direction: Point,
  view: ViewBox,
  ray: boolean,
): [Point, Point] | undefined {
  finitePoint(position);
  finitePoint(direction);
  if (!direction.some((value) => value !== 0))
    throw new RangeError("Line direction must be nonzero");
  let first = ray ? 0 : -Infinity,
    last = Infinity;
  for (const axis of [0, 1] as const) {
    const low = view[axis],
      high = low + view[axis + 2];
    if (direction[axis] === 0) {
      if (position[axis] < low || position[axis] > high) return;
      continue;
    }
    const start = (low - position[axis]) / direction[axis],
      end = (high - position[axis]) / direction[axis];
    first = Math.max(first, Math.min(start, end));
    last = Math.min(last, Math.max(start, end));
    if (first > last) return;
  }
  return [
    [position[0] + direction[0] * first, position[1] + direction[1] * first],
    [position[0] + direction[0] * last, position[1] + direction[1] * last],
  ];
}

export class CoordinatePlane {
  readonly group: Group;
  readonly horizontal: Line;
  readonly vertical: Line;
  readonly xAxis: AxisView;
  readonly yAxis: AxisView;
  private curves = new Map<string | number, Curve>();
  private straights = new Map<Path, Straight>();
  private projections = new Map<SDNode, Projection>();
  private listeners = new Set<() => void>();
  private x: number;
  private y: number;
  private width: number;
  private height: number;
  private view: ViewBox = [-5, -5, 10, 10];
  private crossing: AxisCrossing = "zero";
  private readonly body: Rect;
  private readonly frame: CompositeView;
  constructor(
    options: {
      targetNode?: Group;
      x?: number;
      y?: number;
      width?: number;
      height?: number;
    } = {},
  ) {
    this.x = options.x ?? 0;
    this.y = options.y ?? 0;
    this.width = options.width ?? 300;
    this.height = options.height ?? 250;
    if (
      ![this.x, this.y, this.width, this.height].every(Number.isFinite) ||
      this.width <= 0 ||
      this.height <= 0
    )
      throw new RangeError(
        "Coordinate plane requires finite position and positive size",
      );
    this.body = new Rect({
      x: this.x,
      y: this.y,
      width: this.width,
      height: this.height,
      opacity: 0,
    });
    this.frame = new CompositeView(this.body, options.targetNode ?? svg());
    this.group = this.frame.group;
    this.group
      .getRootRenderNode()
      .element()
      .setAttribute("data-sd-component", "coordinate-plane");
    this.xAxis = new AxisView(this.group, (ticks) => this.setTicks("x", ticks));
    this.yAxis = new AxisView(this.group, (ticks) => this.setTicks("y", ticks));
    this.horizontal = this.xAxis.line;
    this.vertical = this.yAxis.line;
    this.yAxis.setLabelSide(1);
    this.update();
  }
  getBounds() {
    return { x: this.x, y: this.y, width: this.width, height: this.height };
  }
  getViewBox(): ViewBox {
    return [...this.view];
  }
  setPosition(x: number, y: number): this {
    finitePoint([x, y]);
    return this.configure(x, y, this.width, this.height, this.view);
  }
  setSize(width: number, height: number): this {
    return this.configure(this.x, this.y, width, height, this.view);
  }
  setViewBox(x: number, y: number, width: number, height: number): this {
    return this.configure(this.x, this.y, this.width, this.height, [
      x,
      y,
      width,
      height,
    ]);
  }
  private configure(
    x: number,
    y: number,
    width: number,
    height: number,
    view: ViewBox,
    overrides: Partial<Record<"x" | "y", AxisTicks>> = {},
  ): this {
    if (
      ![x, y, width, height, ...view].every(Number.isFinite) ||
      width <= 0 ||
      height <= 0 ||
      view[2] <= 0 ||
      view[3] <= 0
    )
      throw new RangeError(
        "Coordinate bounds and view interval must be finite and positive",
      );
    const ranges = this.axisRanges(view, overrides);
    this.xAxis.validateTicks(ranges.x);
    this.yAxis.validateTicks(ranges.y);
    const project = (point: Point): Point => [
      x + ((point[0] - view[0]) / view[2]) * width,
      y + ((point[1] - view[1]) / view[3]) * height,
    ];
    const curves = [...this.curves.values()].map((curve) =>
      this.curvePath(curve.fn, curve.samples, view, project),
    );
    const lines = [...this.straights.values()].map((line) =>
      this.linePath(line.position, line.direction, view, project, line.ray),
    );
    this.x = x;
    this.y = y;
    this.width = width;
    this.height = height;
    this.view = [...view];
    this.update(curves, lines, ranges);
    return this;
  }
  setAxisCrossing(crossing: AxisCrossing): this {
    if (!["zero", "edges", "center"].includes(crossing))
      throw new RangeError("Unknown axis crossing");
    this.crossing = crossing;
    this.update();
    return this;
  }
  setTicks(axis: "x" | "y", ticks: AxisTicks): this {
    if (axis !== "x" && axis !== "y")
      throw new RangeError("Unknown coordinate axis");
    const [start, end] = tickRange(ticks);
    const view = this.getViewBox();
    const index = axis === "x" ? 0 : 1;
    view[index] = start;
    view[index + 2] = end - start;
    this.configure(this.x, this.y, this.width, this.height, view, {
      [axis]: ticks,
    });
    return this;
  }
  project(x: number, y: number): Point {
    finitePoint([x, y]);
    return [
      this.x + ((x - this.view[0]) / this.view[2]) * this.width,
      this.y + ((y - this.view[1]) / this.view[3]) * this.height,
    ];
  }
  unproject(x: number, y: number): Point {
    finitePoint([x, y]);
    return [
      this.view[0] + ((x - this.x) / this.width) * this.view[2],
      this.view[1] + ((y - this.y) / this.height) * this.view[3],
    ];
  }
  onLayout(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  bindPoint(node: SDNode, point: Point, place: (point: Point) => void): this {
    finitePoint(point);
    if (contentOwners.has(node))
      throw new Error("Projected content already has an owner");
    for (
      let ancestor: SDNode | undefined = this.group;
      ancestor;
      ancestor = ancestor.getParent()
    )
      if (ancestor === node)
        throw new Error("A coordinate plane cannot project its ancestor");
    const projection = { point: [...point] as Point, place };
    const opacity = node.getOpacity();
    this.projections.set(node, projection);
    contentOwners.set(node, this);
    node.atStart(() => {
      this.group.appendChild(node);
      place(this.project(...point));
      node.setOpacity(0);
    });
    node.setOpacity(opacity);
    return this;
  }
  addPoint(x: number, y: number, radius = 4): Circle {
    if (!Number.isFinite(radius) || radius < 0)
      throw new RangeError("Point radius must be finite and non-negative");
    const node = new Circle({ r: radius, fill: color().steelBlue });
    this.bindPoint(node, [x, y], (point) => node.setCenter(point));
    return node;
  }
  getPointPosition(node: SDNode): Point {
    return [...this.projection(node).point];
  }
  setPointPosition(node: SDNode, point: Point): this {
    finitePoint(point);
    const entry = this.projection(node);
    entry.point = [...point];
    entry.place(this.project(...point));
    return this;
  }
  private projection(node: SDNode): Projection {
    const entry = this.projections.get(node);
    if (!entry) throw new Error("Unknown projected content");
    return entry;
  }
  releasePoint(node: SDNode): void {
    if (this.projections.delete(node)) contentOwners.delete(node);
  }
  plot(
    key: string | number,
    fn: (x: number) => number,
    entrance: "fade" | "draw" = "fade",
  ): Path {
    if (this.curves.has(key)) throw new Error(`Curve already exists: ${key}`);
    const data = this.curvePath(fn, 128, this.view, (point) =>
      this.project(...point),
    );
    const palette = [color().steelBlue, color().red, color().green];
    const node = new Path({
      d: data,
      opacity: entrance === "draw" ? 1 : 0,
      targetNode: this.group,
      stroke: palette[this.curves.size % palette.length],
      strokeWidth: 2,
    });
    this.curves.set(key, { node, fn, samples: 128 });
    contentOwners.set(node, this);
    if (entrance === "draw") node.pointStoT();
    else node.setOpacity(1);
    return node;
  }
  releaseCurve(key: string | number): void {
    const entry = this.curves.get(key);
    if (entry) {
      this.curves.delete(key);
      contentOwners.delete(entry.node);
    }
  }
  getCurveFunction(key: string | number): (x: number) => number {
    return this.curve(key).fn;
  }
  refreshCurve(key: string | number): this {
    return this.setCurveFunction(key, this.curve(key).fn);
  }
  setCurveFunction(key: string | number, fn: (x: number) => number): this {
    const entry = this.curve(key),
      data = this.curvePath(fn, entry.samples, this.view, (point) =>
        this.project(...point),
      );
    entry.fn = fn;
    entry.node.setD(data);
    return this;
  }
  setCurveSamples(key: string | number, samples: number): this {
    if (!Number.isInteger(samples) || samples < 2 || samples > 10000)
      throw new RangeError("Curve samples must be an integer from 2 to 10000");
    const entry = this.curve(key),
      data = this.curvePath(entry.fn, samples, this.view, (point) =>
        this.project(...point),
      );
    entry.samples = samples;
    entry.node.setD(data);
    return this;
  }
  getCurveSamples(key: string | number): number {
    return this.curve(key).samples;
  }
  private curve(key: string | number): Curve {
    const entry = this.curves.get(key);
    if (!entry) throw new Error(`Unknown curve: ${key}`);
    return entry;
  }
  addLine(
    position: Point,
    direction: Point,
    ray = false,
    entrance: "fade" | "draw" = "fade",
  ): Path {
    const data = this.linePath(
      position,
      direction,
      this.view,
      (point) => this.project(...point),
      ray,
    );
    const node = new Path({
      d: data,
      opacity: entrance === "draw" ? 1 : 0,
      targetNode: this.group,
      stroke: color().steelBlue,
      strokeWidth: 2,
    });
    this.straights.set(node, {
      node,
      position: [...position],
      direction: [...direction],
      ray,
    });
    contentOwners.set(node, this);
    if (entrance === "draw") node.pointStoT();
    else node.setOpacity(1);
    return node;
  }
  releaseLine(node: Path): void {
    if (this.straights.delete(node)) contentOwners.delete(node);
  }
  setLine(node: Path, changes: { position?: Point; direction?: Point }): this {
    const entry = this.straights.get(node);
    if (!entry) throw new Error("Unknown coordinate line");
    const position = changes.position ?? entry.position,
      direction = changes.direction ?? entry.direction;
    const data = this.linePath(
      position,
      direction,
      this.view,
      (point) => this.project(...point),
      entry.ray,
    );
    entry.position = [...position];
    entry.direction = [...direction];
    node.setD(data);
    return this;
  }
  getLine(node: Path): { position: Point; direction: Point } {
    const entry = this.straights.get(node);
    if (!entry) throw new Error("Unknown coordinate line");
    return { position: [...entry.position], direction: [...entry.direction] };
  }
  private linePath(
    position: Point,
    direction: Point,
    view: ViewBox,
    project: (point: Point) => Point,
    ray: boolean,
  ): string {
    const segment = clippedLine(position, direction, view, ray);
    if (!segment) return "";
    const start = project(segment[0]),
      end = project(segment[1]);
    return `M ${start[0]} ${start[1]} L ${end[0]} ${end[1]}`;
  }
  private curvePath(
    fn: (x: number) => number,
    samples: number,
    view: ViewBox,
    project: (point: Point) => Point,
  ): string {
    const points: Point[] = [];
    for (let index = 0; index <= samples; index++) {
      const x = view[0] + (index / samples) * view[2];
      points.push([x, fn(x)]);
    }
    if (!points.some((point) => Number.isFinite(point[1])))
      throw new RangeError("Curve has no finite samples");
    const segments: string[] = [];
    let previous: Point | undefined;
    for (let index = 1; index < points.length; index++) {
      const left = points[index - 1],
        right = points[index];
      if (!Number.isFinite(left[1]) || !Number.isFinite(right[1])) {
        previous = undefined;
        continue;
      }
      let first = 0,
        last = 1;
      const deltaY = right[1] - left[1];
      if (deltaY === 0) {
        if (left[1] < view[1] || left[1] > view[1] + view[3]) {
          previous = undefined;
          continue;
        }
      } else {
        const start = (view[1] - left[1]) / deltaY,
          end = (view[1] + view[3] - left[1]) / deltaY;
        first = Math.max(0, Math.min(start, end));
        last = Math.min(1, Math.max(start, end));
        if (first > last) {
          previous = undefined;
          continue;
        }
      }
      const start = project([
        left[0] + (right[0] - left[0]) * first,
        left[1] + deltaY * first,
      ]);
      const end = project([
        left[0] + (right[0] - left[0]) * last,
        left[1] + deltaY * last,
      ]);
      if (
        !previous ||
        Math.hypot(previous[0] - start[0], previous[1] - start[1]) > 1e-9
      )
        segments.push(`M ${start[0]} ${start[1]}`);
      segments.push(`L ${end[0]} ${end[1]}`);
      previous = end;
    }
    return segments.join(" ");
  }
  private axisRanges(
    view: ViewBox,
    overrides: Partial<Record<"x" | "y", AxisTicks>> = {},
  ): AxisRanges {
    return {
      x: tickRange(
        overrides.x ?? [view[0], view[0] + view[2], this.xAxis.getTicks()[2]],
      ),
      y: tickRange(
        overrides.y ?? [view[1], view[1] + view[3], this.yAxis.getTicks()[2]],
      ),
    };
  }
  private update(
    curvePaths?: string[],
    linePaths?: string[],
    ranges = this.axisRanges(this.view),
  ): void {
    this.body
      .setX(this.x)
      .setY(this.y)
      .setWidth(this.width)
      .setHeight(this.height);
    const [zeroX, zeroY] = this.project(0, 0);
    const axisX =
      this.crossing === "edges"
        ? this.x
        : this.crossing === "center"
          ? this.x + this.width / 2
          : Math.max(this.x, Math.min(this.x + this.width, zeroX));
    const axisY =
      this.crossing === "edges"
        ? this.y
        : this.crossing === "center"
          ? this.y + this.height / 2
          : Math.max(this.y, Math.min(this.y + this.height, zeroY));
    this.xAxis.setLayout(
      [this.x, axisY],
      [this.x + this.width, axisY],
      ranges.x,
    );
    this.yAxis.setLayout(
      [axisX, this.y],
      [axisX, this.y + this.height],
      ranges.y,
    );
    [...this.curves.values()].forEach((entry, index) =>
      entry.node.setD(
        curvePaths?.[index] ??
          this.curvePath(entry.fn, entry.samples, this.view, (point) =>
            this.project(...point),
          ),
      ),
    );
    [...this.straights.values()].forEach((entry, index) =>
      entry.node.setD(
        linePaths?.[index] ??
          this.linePath(
            entry.position,
            entry.direction,
            this.view,
            (point) => this.project(...point),
            entry.ray,
          ),
      ),
    );
    for (const entry of this.projections.values())
      entry.place(this.project(...entry.point));
    for (const listener of this.listeners) listener();
  }
  remove(): void {
    for (const node of this.projections.keys()) contentOwners.delete(node);
    this.projections.clear();
    for (const { node } of this.curves.values()) contentOwners.delete(node);
    for (const node of this.straights.keys()) contentOwners.delete(node);
    this.curves.clear();
    this.straights.clear();
    this.listeners.clear();
    this.xAxis.dispose();
    this.yAxis.dispose();
    this.frame.remove();
  }
}
