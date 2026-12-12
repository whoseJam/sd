import type { AnimationOptions, SDColor, SDNode } from "@whosejam/sd-core";

import * as core from "@whosejam/sd-core";

import type { ArrayCell } from "./array-view.js";
import type { AxisTicks } from "./axis-view.js";
import type { AxisView } from "./axis-view.js";

import { ArrayPointer, ArrayBrace } from "./array-annotations.js";
import { ArrayView } from "./array-view.js";
import { ArrowHead } from "./arrow-head.js";
import { CompositeView, LayoutGroup } from "./composite-view.js";
import { CoordinatePlane } from "./coordinate-plane.js";
import { Focus as FocusView } from "./focus.js";
import {
  GeometryReads,
  geometryEffect,
  untrackedGeometry,
} from "./geometry-effect.js";
import { LabelView } from "./label-view.js";
import { PresentationDrag } from "./presentation-drag.js";

export {
  color,
  init,
  main,
  inter,
  pause,
  rand,
  make1d,
} from "@whosejam/sd-core";
type GroupChild = Parameters<core.Group["appendChild"]>[0] | Authoring;
type GroupOptions = ConstructorParameters<typeof core.Group>[0] & {
  layoutBox?: Bounds | null;
};
export class Group extends LayoutGroup {
  private authoring: GroupAuthoring;

  constructor(
    options?: GroupOptions | core.Group | GroupChild[],
    defaults?: { layoutBox: Bounds | null },
  ) {
    super(
      globalThis.Array.isArray(options) || options instanceof core.Group
        ? undefined
        : options,
    );
    if (options instanceof core.Group) options.appendChild(this);
    const box =
      options &&
      !(options instanceof core.Group) &&
      !globalThis.Array.isArray(options) &&
      options.layoutBox !== undefined
        ? options.layoutBox
        : defaults?.layoutBox;
    if (box) this.setLayoutBox(box);
    this.authoring = new GroupAuthoring(this);
    if (globalThis.Array.isArray(options))
      for (const child of options) this.appendChild(child);
  }
  add(child: GroupChild): this {
    return this.appendChild(child);
  }
  effect(name: string, callback: () => void): this {
    this.authoring.effect(name, callback);
    return this;
  }
  x(): number;
  x(value: number): this;
  x(value?: number): number | this {
    if (value === undefined) return this.authoring.x();
    this.authoring.x(value);
    return this;
  }
  y(): number;
  y(value: number): this;
  y(value?: number): number | this {
    if (value === undefined) return this.authoring.y();
    this.authoring.y(value);
    return this;
  }
  width(): number;
  width(value: number): this;
  width(value?: number): number | this {
    if (value === undefined) return this.authoring.width();
    this.authoring.width(value);
    return this;
  }
  height(): number;
  height(value: number): this;
  height(value?: number): number | this {
    if (value === undefined) return this.authoring.height();
    this.authoring.height(value);
    return this;
  }
  center(): [number, number];
  center(value: readonly [number, number]): this;
  center(value?: readonly [number, number]): [number, number] | this {
    if (!value) return this.authoring.center();
    this.authoring.center(value);
    return this;
  }
  box(): Bounds;
  box(value: Bounds): this;
  box(value?: Bounds): Bounds | this {
    if (!value) return this.authoring.box();
    this.authoring.box(value);
    return this;
  }
  override remove(): this {
    this.authoring.disposeEffects();
    return super.remove();
  }
  override append(child: GroupChild): this {
    super.append(child instanceof Authoring ? child.node : child);
    return this;
  }
  override appendChild(child: GroupChild): this {
    super.appendChild(child instanceof Authoring ? child.node : child);
    return this;
  }
  override insertBefore(child: GroupChild, referenced: GroupChild): this {
    super.insertBefore(
      child instanceof Authoring ? child.node : child,
      referenced instanceof Authoring ? referenced.node : referenced,
    );
    return this;
  }
}
const canvases = new WeakMap<core.Group, Group>();
export function svg(): Group {
  const root = core.svg();
  let canvas = canvases.get(root);
  if (!canvas) {
    canvas = new Group({ targetNode: root });
    canvases.set(root, canvas);
  }
  return canvas;
}
export const div = svg;

function readableColor(color: SDColor): SDColor {
  return core.color().toRGBA(color).a === 1 ? core.color().toHEX(color) : color;
}
type Bounds = { x: number; y: number; width: number; height: number };
type HistoricalValue =
  | string
  | number
  | core.SDNode
  | Authoring
  | null
  | undefined;
const arrayFacades = new WeakMap<ArrayView, Array>();
const cellFacades = new WeakMap<ArrayCell, Cell>();
const contentViews = new WeakMap<core.SDNode, Authoring>();
const clickDisposers = new WeakMap<core.SDNode, () => void>();
const dragControllers = new WeakMap<core.SDNode, PresentationDrag>();

abstract class Authoring {
  protected timing?: AnimationOptions;
  private delay = 0;
  private lastEnd = 0;
  protected composite?: CompositeView;
  private timingFrame = core.Window.CURRENT_FRAME;
  protected disposers: (() => void)[] = [];
  private geometry = new GeometryReads();
  private effects = new Map<string, () => void>();
  protected readGeometry(key: string, read: () => number): number {
    return this.geometry.read(key, read);
  }
  effect(name: string, callback: () => void): this {
    this.effects.get(name)?.();
    this.effects.delete(name);
    this.effects.set(name, geometryEffect(callback));
    return this;
  }
  disposeEffects(): void {
    for (const stop of this.effects.values()) stop();
    this.effects.clear();
  }

  constructor() {
    this.disposers.push(() => this.disposeEffects());
    this.disposers.push(() => clickDisposers.get(this.interactionNode())?.());
    this.disposers.push(() => this.clearDrag());
  }
  abstract readonly node: SDNode;
  mathBounds(): Bounds {
    return this.node.getWorldAABB();
  }
  private bounds(): Bounds {
    const box = this.mathBounds();
    return { ...box, y: -box.y - box.height };
  }
  protected change(action: () => void): void {
    untrackedGeometry(() => {
      if (this.timing) {
        this.lastEnd =
          this.delay + (this.timing.delay ?? 0) + (this.timing.duration ?? 300);
        core.animateDerived(
          { ...this.timing, delay: this.delay + (this.timing.delay ?? 0) },
          action,
        );
      } else action();
    });
  }
  protected inheritTiming(target: Authoring): void {
    if (this.timing) {
      target.timing = { ...this.timing };
      target.delay = this.delay;
    }
  }
  protected attachCleanup(target: Authoring, cleanup: () => void): void {
    target.disposers.push(cleanup);
  }
  private checkFrame(): void {
    if (this.timingFrame === core.Window.CURRENT_FRAME) return;
    this.timingFrame = core.Window.CURRENT_FRAME;
    this.delay = 0;
    this.lastEnd = 0;
    this.timing = undefined;
  }
  protected move(x: number, y: number): void {
    const current = this.bounds();
    const [offsetX, offsetY] = this.node.getAttributes().translate;
    const parent = this.node.getParent();
    const delta: [number, number] = [x - current.x, current.y - y];
    const origin = parent?.worldToLocal([0, 0]) ?? [0, 0];
    const destination = parent?.worldToLocal(delta) ?? delta;
    this.node.setTranslate(
      offsetX + destination[0] - origin[0],
      offsetY + destination[1] - origin[1],
    );
  }
  width(): number;
  width(value: number): this;
  width(value?: number): number | this {
    const width = this.mathBounds().width;
    if (value === undefined)
      return this.readGeometry("width", () => this.mathBounds().width);
    if (!width) throw new RangeError("Cannot resize zero-width content");
    const scale = this.node.getAttributes().scale;
    this.change(() => this.node.setScale((scale[0] * value) / width, scale[1]));
    return this;
  }
  height(): number;
  height(value: number): this;
  height(value?: number): number | this {
    const height = this.mathBounds().height;
    if (value === undefined)
      return this.readGeometry("height", () => this.mathBounds().height);
    if (!height) throw new RangeError("Cannot resize zero-height content");
    const scale = this.node.getAttributes().scale;
    this.change(() =>
      this.node.setScale(scale[0], (scale[1] * value) / height),
    );
    return this;
  }
  startAnimate(options?: AnimationOptions | number, end?: number): this {
    this.checkFrame();
    const timing =
      typeof options === "number"
        ? end === undefined
          ? { duration: options }
          : { delay: options, duration: end - options }
        : { ...options, duration: options?.duration ?? 300 };
    if (
      !Number.isFinite(timing.duration) ||
      timing.duration! < 0 ||
      (timing.delay !== undefined &&
        (!Number.isFinite(timing.delay) || timing.delay < 0))
    )
      throw new RangeError(
        "Animation interval must be finite and non-negative",
      );
    this.timing = timing;
    if (typeof options === "number" && end !== undefined) this.delay = 0;
    return this;
  }
  endAnimate(): this {
    this.checkFrame();
    if (this.timing) {
      this.delay += (this.timing.delay ?? 0) + (this.timing.duration ?? 300);
      this.lastEnd = this.delay;
    }
    this.timing = undefined;
    return this;
  }
  after(value: number | Authoring): this {
    this.checkFrame();
    if (typeof value !== "number") value.checkFrame();
    const delay = typeof value === "number" ? value : value.lastEnd;
    if (!Number.isFinite(delay) || delay < 0)
      throw new RangeError("Animation delay must be non-negative");
    this.delay = delay;
    return this;
  }
  x(): number;
  x(value: number): this;
  x(value?: number): number | this {
    if (value === undefined)
      return this.readGeometry("x", () => this.bounds().x);
    this.change(() => this.move(value, this.bounds().y));
    return this;
  }
  y(): number;
  y(value: number): this;
  y(value?: number): number | this {
    if (value === undefined)
      return this.readGeometry("y", () => this.bounds().y);
    this.change(() => this.move(this.bounds().x, value));
    return this;
  }
  cx(): number;
  cx(value: number): this;
  cx(value?: number): number | this {
    return value === undefined
      ? this.x() +
          this.readGeometry("worldWidth", () => this.mathBounds().width) / 2
      : this.x(
          value -
            this.readGeometry("worldWidth", () => this.mathBounds().width) / 2,
        );
  }
  cy(): number;
  cy(value: number): this;
  cy(value?: number): number | this {
    return value === undefined
      ? this.y() +
          this.readGeometry("worldHeight", () => this.mathBounds().height) / 2
      : this.y(
          value -
            this.readGeometry("worldHeight", () => this.mathBounds().height) /
              2,
        );
  }
  mx(): number;
  mx(value: number): this;
  mx(value?: number): number | this {
    return value === undefined
      ? this.x() +
          this.readGeometry("worldWidth", () => this.mathBounds().width)
      : this.x(
          value -
            this.readGeometry("worldWidth", () => this.mathBounds().width),
        );
  }
  my(): number;
  my(value: number): this;
  my(value?: number): number | this {
    return value === undefined
      ? this.y() +
          this.readGeometry("worldHeight", () => this.mathBounds().height)
      : this.y(
          value -
            this.readGeometry("worldHeight", () => this.mathBounds().height),
        );
  }
  box(): Bounds;
  box(value: Bounds): this;
  box(value?: Bounds): Bounds | this {
    if (!value)
      return {
        x: this.x(),
        y: this.y(),
        width: this.width(),
        height: this.height(),
      };
    this.width(value.width).height(value.height).x(value.x).y(value.y);
    return this;
  }
  dx(value: number): this {
    return this.x(this.x() + value);
  }
  dy(value: number): this {
    return this.y(this.y() + value);
  }
  pos(
    horizontal: "x" | "cx" | "mx",
    vertical: "y" | "cy" | "my",
  ): [number, number] {
    return [this[horizontal](), this[vertical]()];
  }
  center(): [number, number];
  center(point: readonly [number, number]): this;
  center(x: number, y: number): this;
  center(
    x?: number | readonly [number, number],
    y?: number,
  ): [number, number] | this {
    if (x === undefined) return [this.cx(), this.cy()];
    if (typeof x !== "number") return this.cx(x[0]).cy(x[1]);
    if (y === undefined)
      throw new TypeError("center requires both coordinates");
    return this.cx(x).cy(y);
  }
  kx(fraction: number): number {
    return this.x() + fraction * this.width();
  }
  ky(fraction: number): number {
    return this.y() + fraction * this.height();
  }
  setOpacity(value: number): this {
    return this.opacity(value);
  }
  scale(value: number): this {
    this.change(() => this.node.setScale(value));
    return this;
  }
  setScale(value: number): this {
    return this.scale(value);
  }
  rotate(value: number): this {
    this.change(() => this.node.setRotate(value));
    return this;
  }
  setRotate(value: number): this {
    return this.rotate(value);
  }
  fadeIn(): this {
    return this.opacity(1);
  }
  fadeOut(): this {
    return this.opacity(0);
  }
  opacity(): number;
  opacity(value: number): this;
  opacity(value?: number): number | this {
    if (value === undefined) return this.node.getOpacity();
    this.change(() => this.node.setOpacity(value));
    return this;
  }
  protected interactionNode(): SDNode {
    return this.node;
  }
  private clearDrag(): void {
    const owner = this.interactionNode();
    dragControllers.get(owner)?.dispose();
    dragControllers.delete(owner);
  }
  drag(
    enabled:
      | boolean
      | null
      | ((dx: number, dy: number) => [number, number]) = true,
  ): this {
    this.clearDrag();
    if (!enabled) return this;
    const controller = new PresentationDrag(this.interactionNode(), {
      canStart: () =>
        core.Window.CURRENT_FRAME === core.Window.MAXIMUM_FRAME &&
        !core.Window.IS_INTERACTING &&
        core.Animate.finished(),
      constrain:
        typeof enabled === "function"
          ? (dx, dy) => {
              const delta = enabled(dx, -dy);
              return [delta[0], -delta[1]];
            }
          : undefined,
    });
    dragControllers.set(this.interactionNode(), controller);
    return this;
  }
  onClick(listener: (() => void) | null): this {
    const owner = this.interactionNode();
    clickDisposers.get(owner)?.();
    if (listener === null) return this;
    const element = owner.getRootRenderNode().element();
    const control = element.querySelector("button") ?? element;
    const guarded = () => {
      if (
        core.Window.CURRENT_FRAME < core.Window.MAXIMUM_FRAME ||
        core.Window.IS_INTERACTING
      )
        return;
      listener();
    };
    element.addEventListener("click", guarded);
    control.setAttribute("data-sd-interactive", "click");
    clickDisposers.set(owner, () => {
      element.removeEventListener("click", guarded);
      control.removeAttribute("data-sd-interactive");
      clickDisposers.delete(owner);
    });
    return this;
  }
  remove(): this {
    for (const dispose of this.disposers.splice(0)) dispose();
    CompositeView.release(this.node);
    this.change(() =>
      this.composite ? this.composite.remove() : this.node.exit(),
    );
    return this;
  }
}

class GroupAuthoring extends Authoring {
  constructor(readonly node: Group) {
    super();
  }
  protected override change(action: () => void): void {
    untrackedGeometry(() =>
      core.animateDerived(
        {
          delay: this.node.delay(),
          duration: this.node.duration(),
          easing: this.node.getTimingFunction(),
        },
        action,
      ),
    );
  }
  override width(): number;
  override width(value: number): this;
  override width(value?: number): number | this {
    if (value === undefined)
      return this.readGeometry("width", () => this.node.getLocalBox().width);
    this.change(() =>
      this.node.setLayoutBox({ ...this.node.getLocalBox(), width: value }),
    );
    return this;
  }
  override height(): number;
  override height(value: number): this;
  override height(value?: number): number | this {
    if (value === undefined)
      return this.readGeometry("height", () => this.node.getLocalBox().height);
    this.change(() =>
      this.node.setLayoutBox({ ...this.node.getLocalBox(), height: value }),
    );
    return this;
  }
}

abstract class CompositeAuthoring extends Authoring {
  private children = new Map<string | Authoring, Authoring>();
  childAs<Child extends Authoring>(
    child: Child,
    rule?: (parent: this, child: Child) => void,
  ): this;
  childAs<Child extends Authoring>(
    name: string,
    child: Child,
    rule?: (parent: this, child: Child) => void,
  ): this;
  childAs<Child extends Authoring>(
    name: string | Child,
    content?: Child | ((parent: this, child: Child) => void),
    rule?: (parent: this, child: Child) => void,
  ): this {
    if (!this.composite)
      throw new TypeError("childAs requires a composite component");
    const child = typeof name === "string" ? (content as Child) : name;
    const layout = typeof content === "function" ? content : rule;
    const key = typeof name === "string" ? name : child;
    this.change(() =>
      this.composite!.addContent(
        typeof key === "string" ? key : child.node,
        child.node,
        layout ? () => layout(this, child) : undefined,
      ),
    );
    for (const [existingKey, existing] of this.children)
      if (existing === child) this.children.delete(existingKey);
    this.children.set(key, child);
    return this;
  }
  child(name: string): Authoring | undefined {
    const child = this.children.get(name);
    return child && this.composite?.getContent(name) === child.node
      ? child
      : undefined;
  }
  eraseChild(name: string | Authoring): Authoring | undefined {
    const child = this.children.get(name);
    if (!child) return;
    this.change(() =>
      this.composite!.removeContent(
        typeof name === "string" ? name : child.node,
      ),
    );
    this.children.delete(name);
    return child;
  }
  onLayout(listener: () => void): () => void {
    return this.composite!.onLayout(listener);
  }
}

abstract class Shape extends CompositeAuthoring {
  abstract readonly body: core.Rect | core.Circle;
  abstract readonly node: core.Group;
  override rotate(value: number): this {
    this.change(() => this.node.setRotate(-value));
    return this;
  }
  override setRotate(value: number): this {
    this.change(() => this.node.setRotate(value));
    return this;
  }
  getX(): number {
    return this.body.getLocalX();
  }
  getY(): number {
    return this.body.getLocalY();
  }
  getWidth(): number {
    return this.body.getLocalWidth();
  }
  getHeight(): number {
    return this.body.getLocalHeight();
  }
  getCx(): number {
    return this.body.getLocalCenterX();
  }
  getCy(): number {
    return this.body.getLocalCenterY();
  }
  setCx(value: number): this {
    this.change(() => this.body.setCx(value));
    return this;
  }
  setCy(value: number): this {
    this.change(() => this.body.setCy(value));
    return this;
  }
  transformOrigin(): [number, number];
  transformOrigin(origin: ReturnType<core.SDNode["getTransformOrigin"]>): this;
  transformOrigin(
    x: ReturnType<core.SDNode["getTransformOrigin"]>[0],
    y: ReturnType<core.SDNode["getTransformOrigin"]>[1],
  ): this;
  transformOrigin(
    x?:
      | ReturnType<core.SDNode["getTransformOrigin"]>[0]
      | ReturnType<core.SDNode["getTransformOrigin"]>,
    y?: ReturnType<core.SDNode["getTransformOrigin"]>[1],
  ): this | [number, number] {
    if (x === undefined) {
      const point = this.node.localToWorld(this.node.getTransformOriginPoint());
      return [point[0], -point[1]];
    }
    if (globalThis.Array.isArray(x)) return this.transformOrigin(x[0], x[1]);
    if (y === undefined)
      throw new TypeError("Both transform origin coordinates are required");
    const box = this.body.getParentAABB();
    const [offsetX, offsetY] = this.node.getAttributes().translate;
    const numeric = this.node
      .getParent()
      ?.worldToLocal([
        typeof x === "number" ? x : 0,
        typeof y === "number" ? -y : 0,
      ]) ?? [typeof x === "number" ? x : 0, typeof y === "number" ? -y : 0];
    const resolve = (value: string | number, axis: "x" | "y") => {
      if (typeof value === "number")
        return axis === "x" ? numeric[0] - offsetX : numeric[1] - offsetY;
      const fraction =
        value === "center"
          ? 0.5
          : value === "left" || value === "bottom"
            ? 0
            : value === "right" || value === "top"
              ? 1
              : value.endsWith("%")
                ? Number.parseFloat(value) / 100
                : NaN;
      if (!Number.isFinite(fraction))
        throw new RangeError("Invalid transform origin");
      return axis === "x"
        ? box.x + fraction * box.width
        : box.y + (value.endsWith("%") ? 1 - fraction : fraction) * box.height;
    };
    const point: [number, number] = [resolve(x, "x"), resolve(y, "y")];
    this.change(() => this.node.setTransformOrigin(point));
    return this;
  }
  width(): number;
  width(value: number): this;
  width(value?: number): number | this {
    if (value === undefined)
      return this.readGeometry("width", () => this.body.getLocalWidth());
    this.change(() => this.body.setWidth(value));
    return this;
  }
  height(): number;
  height(value: number): this;
  height(value?: number): number | this {
    if (value === undefined)
      return this.readGeometry("height", () => this.body.getLocalHeight());
    const top = this.y();
    this.change(() => {
      this.body.setHeight(value);
      if (this.body instanceof core.Rect) this.move(this.x(), top);
    });
    return this;
  }
  fill(): SDColor;
  fill(value: SDColor): this;
  fill(value?: SDColor): SDColor | this {
    if (value === undefined) return readableColor(this.body.getFill());
    this.change(() => this.body.setFill(value));
    return this;
  }
  stroke(): SDColor;
  stroke(value: SDColor): this;
  stroke(value?: SDColor): SDColor | this {
    if (value === undefined) return readableColor(this.body.getStroke());
    this.change(() => this.body.setStroke(value));
    return this;
  }
  fillOpacity(): number;
  fillOpacity(value: number): this;
  fillOpacity(value?: number): number | this {
    if (value === undefined) return this.body.getFillOpacity();
    this.change(() => this.body.setFillOpacity(value));
    return this;
  }
  strokeOpacity(): number;
  strokeOpacity(value: number): this;
  strokeOpacity(value?: number): number | this {
    if (value === undefined) return this.body.getStrokeOpacity();
    this.change(() => this.body.setStrokeOpacity(value));
    return this;
  }
  setFillOpacity(value: number): this {
    return this.fillOpacity(value);
  }
  setStrokeOpacity(value: number): this {
    return this.strokeOpacity(value);
  }
  strokeWidth(): number;
  strokeWidth(value: number): this;
  strokeWidth(value?: number): number | this {
    if (value === undefined) return this.body.getStrokeWidth();
    this.change(() => this.body.setStrokeWidth(value));
    return this;
  }
  strokeDashOffset(): number;
  strokeDashOffset(value: number): this;
  strokeDashOffset(value?: number): number | this {
    if (value === undefined) return this.body.getStrokeDashOffset();
    this.change(() => this.body.setStrokeDashOffset(value));
    return this;
  }
  color(): { fill: SDColor; stroke: SDColor };
  color(value: core.SDAllColor): this;
  color(value?: core.SDAllColor): { fill: SDColor; stroke: SDColor } | this {
    if (value === undefined)
      return { fill: this.fill(), stroke: this.stroke() };
    this.change(() => {
      this.body.setFill(value);
      if (typeof value === "object" && "fill" in value)
        this.body.setStroke(value.stroke);
    });
    return this;
  }
  strokeDashArray(): number[];
  strokeDashArray(value: string | number | number[]): this;
  strokeDashArray(value?: string | number | number[]): number[] | this {
    if (value === undefined) return this.body.getStrokeDashArray();
    this.change(() => this.body.setStrokeDashArray(value));
    return this;
  }
  setX(value: number): this {
    this.change(() => this.body.setX(value));
    return this;
  }
  setY(value: number): this {
    this.change(() => this.body.setY(value));
    return this;
  }
  setCenterX(value: number): this {
    this.change(() => this.body.setCenterX(value));
    return this;
  }
  setCenterY(value: number): this {
    this.change(() => this.body.setCenterY(value));
    return this;
  }
  setWidth(value: number): this {
    this.change(() => this.body.setWidth(value));
    return this;
  }
  setHeight(value: number): this {
    this.change(() => this.body.setHeight(value));
    return this;
  }
  setFill(value: SDColor): this {
    this.change(() => this.body.setFill(value));
    return this;
  }
  setStroke(value: SDColor): this {
    this.change(() => this.body.setStroke(value));
    return this;
  }
  setStrokeWidth(value: number): this {
    this.change(() => this.body.setStrokeWidth(value));
    return this;
  }
  setStrokeDashOffset(value: number): this {
    this.change(() => this.body.setStrokeDashOffset(value));
    return this;
  }
  setStrokeDashArray(value: string | number | number[]): this {
    this.change(() => this.body.setStrokeDashArray(value));
    return this;
  }
  setOpacity(value: number): this {
    this.change(() => this.node.setOpacity(value));
    return this;
  }
}

type RectOptions = Omit<
  NonNullable<ConstructorParameters<typeof core.Rect>[0]>,
  "targetNode"
> & { targetNode?: core.Group | Shape };
type CircleOptions = Omit<
  NonNullable<ConstructorParameters<typeof core.Circle>[0]>,
  "targetNode"
> & { targetNode?: core.Group | Shape };

export class Rect extends Shape {
  readonly body: core.Rect;
  readonly node: core.Group;
  constructor(target: core.Group | Shape | RectOptions = core.svg()) {
    super();
    const options =
      target instanceof core.Group || target instanceof Shape
        ? {
            targetNode: target instanceof Shape ? target.node : target,
            y: -40,
            fill: core.color().white,
            stroke: core.color().black,
          }
        : target;
    const targetNode =
      options?.targetNode instanceof Shape
        ? options.targetNode.node
        : (options?.targetNode ?? core.svg());
    this.body = new core.Rect({ ...options, targetNode, opacity: 1 });
    this.composite = new CompositeView(this.body, targetNode);
    this.node = this.composite.group;
    this.node.setTransformOrigin([
      this.body.getLocalCenterX(),
      this.body.getLocalCenterY(),
    ]);
    this.node.setOpacity(options?.opacity ?? 1);
    shapeTarget(target)?.childAs(this);
  }
  setBorderRadius(value: number): this {
    this.change(() => this.body.setBorderRadius(value));
    return this;
  }
}

export class Circle extends Shape {
  readonly body: core.Circle;
  readonly node: core.Group;
  constructor(target: core.Group | Shape | CircleOptions = core.svg()) {
    super();
    const options =
      target instanceof core.Group || target instanceof Shape
        ? {
            targetNode: target instanceof Shape ? target.node : target,
            cx: 20,
            cy: -20,
            r: 20,
            fill: core.color().white,
            stroke: core.color().black,
          }
        : target;
    const {
      opacity = 1,
      translate,
      rotate,
      scale,
      transformOrigin,
      ...geometry
    } = options ?? {};
    const targetNode =
      geometry.targetNode instanceof Shape
        ? geometry.targetNode.node
        : (geometry.targetNode ?? core.svg());
    this.body = new core.Circle({ ...geometry, targetNode, opacity: 1 });
    this.composite = new CompositeView(this.body, targetNode);
    this.node = this.composite.group;
    this.node.setTransformOrigin([
      this.body.getLocalCenterX(),
      this.body.getLocalCenterY(),
    ]);
    this.node.setOpacity(opacity);
    if (translate) this.node.setTranslate(translate);
    if (rotate !== undefined) this.node.setRotate(rotate);
    if (scale) this.node.setScale(scale);
    if (transformOrigin) this.node.setTransformOrigin(transformOrigin);
    shapeTarget(target)?.childAs(this);
  }
  r(): number;
  r(value: number): this;
  r(value?: number): number | this {
    if (value === undefined) return this.body.getR();
    this.change(() => this.body.setR(value));
    return this;
  }
  setR(value: number): this {
    return this.r(value);
  }
}

export class Array extends Authoring {
  readonly view: ArrayView;
  readonly node: core.Group;
  get id(): number {
    return this.node.nodeId;
  }
  constructor(target: core.Group = core.svg()) {
    super();
    this.view = new ArrayView({
      targetNode: target,
      cellWidth: 40,
      cellHeight: 40,
      y: -40,
      gap: 0,
    });
    this.node = this.view.group;
    arrayFacades.set(this.view, this);
  }
  override mathBounds(): Bounds {
    return this.view.getBounds();
  }
  protected override move(x: number, y: number): void {
    this.view.setPosition(x, -y - this.view.getBounds().height);
  }
  freeze(): this {
    this.view.beginLayout();
    return this;
  }
  unfreeze(): this {
    this.change(() => this.view.endLayout());
    return this;
  }
  start(): number;
  start(index: number): this;
  start(index?: number): number | this {
    if (index === undefined) return this.view.getStartIndex();
    this.change(() => this.view.setStartIndex(index));
    return this;
  }
  end(): number {
    return this.start() + this.length() - 1;
  }
  length(): number;
  length(size: number): this;
  length(size?: number): number | this {
    return size === undefined ? this.view.length : this.resize(size);
  }
  resize(size: number): this {
    if (!Number.isInteger(size) || size < 0)
      throw new RangeError("Array size must be a non-negative integer");
    this.change(() => {
      while (this.view.length < size) {
        this.view.push(null);
      }
      while (this.view.length > size) this.view.erase(this.end());
    });
    return this;
  }
  insert(index: number, value?: HistoricalValue): this {
    this.change(() => {
      const raw = historicalValue(value);
      if (raw instanceof core.SDNode && raw.getParent()) {
        this.view.insert(index, null);
        this.view.adoptContent(index, raw, { transition: "appear" });
      } else this.view.insert(index, raw ?? null);
    });
    return this;
  }
  pop(): this {
    return this.erase(this.end());
  }
  value(index: number): Authoring | undefined;
  value(index: number, value: HistoricalValue): this;
  value(index: number, value?: HistoricalValue): Authoring | undefined | this {
    const cell = this.view.getCell(index);
    if (arguments.length > 1) {
      this.change(() => this.assignValue(cell, value));
      return this;
    }
    return cell.content ? contentView(cell.content) : undefined;
  }
  assignValue(cell: ArrayCell, value: HistoricalValue, move = false): void {
    const index = this.view.indexOf(cell);
    if (index === undefined)
      throw new Error("Array cell is no longer owned by this array");
    const raw = historicalValue(value);
    if (raw instanceof core.SDNode && (move || raw.getParent()))
      this.view.adoptContent(index, raw, {
        transition: move ? "move" : "appear",
      });
    else this.view.setValue(index, raw ?? null);
  }
  setText(cell: ArrayCell, value: string | number): void {
    const content = cell.content;
    if (!content) {
      this.assignValue(cell, value);
      return;
    }
    if (!(content instanceof core.Text) && !(content instanceof core.Math))
      throw new TypeError("Array content does not support text");
    content.setText(value);
  }
  intValue(index: number): number {
    return integerValue(this.text(index));
  }
  forEachElement(callback: (element: Cell, index: number) => void): this {
    for (let index = this.start(); index <= this.end(); index++)
      callback(this.element(index), index);
    return this;
  }
  firstElement(): Cell | undefined {
    return this.length() ? this.element(this.start()) : undefined;
  }
  lastElement(): Cell | undefined {
    return this.length() ? this.element(this.end()) : undefined;
  }
  fontSize(value: number): this {
    this.change(() => {
      for (let index = this.start(); index <= this.end(); index++)
        this.view.setCellFontSize(index, value);
    });
    return this;
  }
  elementWidth(): number;
  elementWidth(value: number): this;
  elementWidth(value?: number): number | this {
    const bounds = this.view.getCellBounds(this.start());
    if (value === undefined)
      return this.readGeometry(
        "elementWidth",
        () => this.view.getCellBounds(this.start()).width,
      );
    this.change(() => this.view.setCellSize(value, bounds.height));
    return this;
  }
  elementHeight(): number;
  elementHeight(value: number): this;
  elementHeight(value?: number): number | this {
    if (value === undefined)
      return this.readGeometry(
        "elementHeight",
        () => this.view.getBounds().height,
      );
    const top = this.y();
    this.change(() => {
      this.view.setCellSize(this.elementWidth(), value);
      this.move(this.x(), top);
    });
    return this;
  }
  width(): number;
  width(value: number): this;
  width(value?: number): number | this {
    return value === undefined
      ? this.readGeometry("width", () => this.view.getBounds().width)
      : this.elementWidth(value / globalThis.Math.max(this.length(), 1));
  }
  height(): number;
  height(value: number): this;
  height(value?: number): number | this {
    return value === undefined
      ? this.readGeometry("height", () => this.view.getBounds().height)
      : this.elementHeight(value);
  }
  push(value?: HistoricalValue): this {
    return this.insert(this.end() + 1, value);
  }
  pushArray(values: string | readonly (string | number)[]): this {
    for (const value of values) this.push(value);
    return this;
  }
  erase(index: number): this {
    this.change(() => this.view.erase(index));
    return this;
  }
  text(index: number): string;
  text(index: number, value: string | number): this;
  text(index: number, value?: string | number): string | this {
    const cell = this.view.getCell(index);
    if (value !== undefined) {
      this.change(() => this.setText(cell, value));
      return this;
    }
    const content = cell.content;
    if (!content) return "";
    if (!(content instanceof core.Text) && !(content instanceof core.Math))
      throw new TypeError("Array content does not support text");
    return content.getText();
  }
  color(fill: SDColor): this;
  color(index: number, fill: SDColor): this;
  color(first: number, last: number, fill: SDColor): this;
  color(
    first: number | SDColor,
    second?: number | SDColor,
    fill?: SDColor,
  ): this {
    const start = typeof first === "number" ? first : this.start();
    const end =
      typeof first !== "number"
        ? this.end()
        : typeof second === "number"
          ? second
          : first;
    const value = (
      typeof first !== "number"
        ? first
        : typeof second !== "number"
          ? second
          : fill
    ) as SDColor;
    this.change(() => {
      for (let index = start; index <= end; index++)
        this.view.getCell(index).box.setFill(value);
    });
    return this;
  }
  element(index: number): Cell {
    return this.wrapCell(this.view.getCell(index));
  }
  private wrapCell(cell: ArrayCell): Cell {
    let facade = cellFacades.get(cell);
    if (!facade) {
      facade = new Cell(this, cell);
      cellFacades.set(cell, facade);
    }
    return facade;
  }
  sort(compare: (left: Cell, right: Cell) => number): this {
    this.change(() =>
      this.view.sort((left, right) =>
        compare(this.wrapCell(left), this.wrapCell(right)),
      ),
    );
    return this;
  }
  dropElement(index: number): Cell {
    const cell = this.element(index);
    this.change(() => this.view.takeCell(index));
    return cell;
  }
  pushFromExistElement(element: Cell): this {
    this.change(() => this.view.insertCell(this.end() + 1, element.cell));
    return this;
  }
  indexOf(element: Cell): number {
    return this.view.indexOf(element.cell) ?? -1;
  }
  childAs(child: Array, layout: (parent: Array, child: Array) => void): this {
    const update = () => layout(this, child);
    update();
    child.disposers.push(this.view.onLayout(update));
    return this;
  }
  override remove(): this {
    for (const dispose of this.disposers.splice(0)) dispose();
    this.change(() => this.view.remove());
    return this;
  }
}

class Cell extends CompositeAuthoring {
  readonly node: core.Group;
  readonly body: core.Rect;
  constructor(
    private originalOwner: Array,
    readonly cell: ArrayCell,
  ) {
    super();
    this.body = cell.box;
    this.node = cell.group;
    this.composite = cell.frame;
  }
  private get owner(): Array {
    const view = ArrayView.ownerOf(this.cell);
    if (!view) return this.originalOwner;
    const owner = arrayFacades.get(view);
    if (!owner) throw new Error("Cell owner has no authoring facade");
    return owner;
  }
  protected override interactionNode(): SDNode {
    return this.cell.group;
  }
  value(): Authoring | undefined;
  value(value: HistoricalValue): this;
  value(value?: HistoricalValue): Authoring | undefined | this {
    if (!arguments.length)
      return this.cell.content ? contentView(this.cell.content) : undefined;
    const index = this.owner.view.indexOf(this.cell);
    if (index === undefined)
      throw new Error("Array cell is no longer owned by this array");
    this.change(() => this.owner.assignValue(this.cell, value));
    return this;
  }
  valueFromExist(value: HistoricalValue): this {
    this.change(() => this.owner.assignValue(this.cell, value, true));
    return this;
  }
  drop(): Authoring | undefined {
    const index = this.owner.view.indexOf(this.cell);
    if (index === undefined)
      throw new Error("Array cell is no longer owned by this array");
    const content = this.owner.view.takeContent(index);
    return content ? contentView(content) : undefined;
  }
  text(): string;
  text(value: string | number): this;
  text(value?: string | number): string | this {
    if (value !== undefined) {
      this.change(() => this.owner.setText(this.cell, value));
      return this;
    }
    const content = this.cell.content;
    if (!content) return "";
    if (!(content instanceof core.Text) && !(content instanceof core.Math))
      throw new TypeError("Array content does not support text");
    return content.getText();
  }
  intValue(): number {
    return integerValue(this.text());
  }
  color(): SDColor;
  color(value: SDColor): this;
  color(value?: SDColor): SDColor | this {
    if (value === undefined) return readableColor(this.body.getFill());
    this.change(() => this.body.setFill(value));
    return this;
  }
  fontSize(value: number): this {
    this.change(() => {
      const index = this.owner.view.indexOf(this.cell);
      if (index === undefined)
        throw new Error("Array cell is no longer owned by this array");
      this.owner.view.setCellFontSize(index, value);
    });
    return this;
  }
}

class PointerView extends Authoring {
  readonly pointer: ArrayPointer;
  readonly node: core.Group;
  constructor(
    array: Array,
    label: string,
    side: "t" | "b",
    gap: number,
    length: number,
    valueGap: number,
  ) {
    super();
    this.pointer = new ArrayPointer(array.view, {
      label,
      side: side === "t" ? "below" : "above",
      gap,
      length,
      labelGap: valueGap,
      fontSize: 20,
    });
    this.node = this.pointer.group;
  }
  length(value: number): this {
    this.change(() => this.pointer.setLength(value));
    return this;
  }
  value(): Authoring;
  value(text: string | number): this;
  value(text?: string | number): Authoring | this {
    if (text === undefined) return contentView(this.pointer.label);
    this.change(() => this.pointer.setLabel(String(text)));
    return this;
  }
  moveTo(index: number | null): this {
    this.change(() => {
      this.node.setTranslate(0, 0);
      this.pointer.setTarget(index);
    });
    return this;
  }
  override remove(): this {
    this.change(() => this.pointer.remove());
    return this;
  }
}
export function Pointer(
  array: Array,
  label = "",
  side: "t" | "b" = "b",
  gap = 3,
  length = 20,
  valueGap = 3,
): PointerView {
  return new PointerView(array, label, side, gap, length, valueGap);
}

class BraceView extends Authoring {
  readonly braceView: ArrayBrace;
  readonly node: core.Group;
  constructor(array: Array, side: "t" | "b") {
    super();
    this.braceView = new ArrayBrace(array.view, {
      side: side === "t" ? "above" : "below",
      gap: 5,
      fontSize: 20,
    });
    this.node = this.braceView.group;
  }
  brace(first: number, last: number, side?: "t" | "b", gap?: number): this {
    this.change(() => {
      if (side) this.braceView.options.side = side === "t" ? "above" : "below";
      if (gap !== undefined) this.braceView.options.gap = gap;
      this.braceView.setRange(first, last);
    });
    return this;
  }
  pointStoT(): this {
    this.change(() => this.braceView.path.pointStoT());
    return this;
  }
  pointTtoS(): this {
    this.change(() => this.braceView.path.pointTtoS());
    return this;
  }
  stroke(value: SDColor): this {
    this.change(() => this.braceView.path.setStroke(value));
    return this;
  }
  strokeWidth(value: number): this {
    this.change(() => this.braceView.path.setStrokeWidth(value));
    return this;
  }
  braceGap(value: number): this {
    this.change(() => this.braceView.setGap(value));
    return this;
  }
  location(side: "t" | "b"): this {
    if (side !== "t" && side !== "b")
      throw new RangeError(
        "Array braces currently support top and bottom locations",
      );
    this.change(() => this.braceView.setSide(side === "t" ? "above" : "below"));
    return this;
  }
  value(): Authoring;
  value(text: string | number): this;
  value(text?: string | number): Authoring | this {
    if (text === undefined) return contentView(this.braceView.label);
    const latex = String(text).trim();
    const math =
      latex.startsWith("$") && latex.endsWith("$") && latex.length >= 2;
    this.change(() =>
      this.braceView.setLabel(math ? latex.slice(1, -1) : String(text), {
        math,
      }),
    );
    return this;
  }
  text(text: string | number): this {
    return this.value(text);
  }
  override remove(): this {
    this.change(() => this.braceView.remove());
    return this;
  }
}
export function Brace(array: Array, side: "t" | "b" = "t"): BraceView {
  return new BraceView(array, side);
}

export class Button extends Authoring {
  readonly node: core.Button;
  constructor(target: core.Group = core.svg()) {
    super();
    this.node = new core.Button({ targetNode: target, y: -25 });
    this.disposers.push(
      core.Window.onPlaybackChange(() => {
        this.node.setDisabled(
          core.Window.CURRENT_FRAME < core.Window.MAXIMUM_FRAME ||
            core.Window.IS_INTERACTING,
        );
      }),
    );
  }
  width(): number;
  width(value: number): this;
  width(value?: number): number | this {
    if (value === undefined) return this.node.getLocalWidth();
    this.change(() => this.node.setWidth(value));
    return this;
  }
  height(): number;
  height(value: number): this;
  height(value?: number): number | this {
    if (value === undefined) return this.node.getLocalHeight();
    this.change(() => this.node.setHeight(value));
    return this;
  }
  text(value: string): this {
    this.change(() => this.node.setText(value));
    return this;
  }
}

type MathOptions = Omit<
  NonNullable<ConstructorParameters<typeof core.Math>[0]>,
  "targetNode"
> & { targetNode?: core.Group | Array | Cell | Shape };
type TextOptions = Omit<
  NonNullable<ConstructorParameters<typeof core.Text>[0]>,
  "targetNode" | "scale"
> & {
  targetNode?: core.Group | Array | Cell | Shape;
  scale?: number | [number, number];
};

abstract class TextAuthoring extends Authoring {
  abstract readonly node: core.Text | core.Math;
  getX(): number {
    return this.node.getLocalX();
  }
  getY(): number {
    return this.node.getLocalY();
  }
  getWidth(): number {
    return this.node.getLocalWidth();
  }
  getHeight(): number {
    return this.node.getLocalHeight();
  }
  getCx(): number {
    return this.node.getLocalCenterX();
  }
  getCy(): number {
    return this.node.getLocalCenterY();
  }
  setX(value: number): this {
    this.change(() => this.node.setX(value));
    return this;
  }
  setY(value: number): this {
    this.change(() => this.node.setY(value));
    return this;
  }
  setCx(value: number): this {
    this.change(() => this.node.setCx(value));
    return this;
  }
  setCy(value: number): this {
    this.change(() => this.node.setCy(value));
    return this;
  }
  setCenterX(value: number): this {
    return this.setCx(value);
  }
  setCenterY(value: number): this {
    return this.setCy(value);
  }
  setText(value: string | number): this {
    this.change(() => this.node.setText(value));
    return this;
  }
  setFill(value: core.SDAllColor): this {
    this.change(() => this.node.setFill(value));
    return this;
  }
  strokeOpacity(value: number): this {
    this.change(() => this.node.setStrokeOpacity(value));
    return this;
  }
  strokeWidth(value: number): this {
    this.change(() => this.node.setStrokeWidth(value));
    return this;
  }
  strokeDashArray(value: number | number[]): this {
    this.change(() => this.node.setStrokeDashArray(value));
    return this;
  }
}

export class Math extends TextAuthoring {
  readonly node: core.Math;
  constructor(
    target: core.Group | Array | Cell | Shape | core.Math | MathOptions,
    text = "",
  ) {
    super();
    this.node =
      target instanceof core.Math
        ? target
        : target instanceof core.Group ||
            target instanceof Array ||
            target instanceof Cell ||
            target instanceof Shape
          ? new core.Math({
              targetNode: contentParent(target),
              text: latexText(text),
            })
          : new core.Math({
              ...target,
              targetNode: contentParent(target.targetNode ?? core.svg()),
            });
    contentViews.set(this.node, this);
    shapeTarget(target)?.childAs(this);
  }
  text(): string;
  text(
    value: string | number,
    mapping?: Parameters<core.Math["setText"]>[1],
  ): this;
  text(
    value?: string | number,
    mapping?: Parameters<core.Math["setText"]>[1],
  ): string | this {
    if (value === undefined) return this.node.getText();
    this.change(() => this.node.setText(latexText(value), mapping));
    return this;
  }
  subtextColor(text: string | number, color: SDColor, occurrence = 0): this {
    this.change(() => this.node.setSubtextFill(text, color, occurrence));
    return this;
  }
  subtextColorAll(text: string | number, color: SDColor): this {
    this.change(() => this.node.setSubtextFill(text, color, "all"));
    return this;
  }
  subtextColorFirst(text: string | number, color: SDColor): this {
    this.change(() => this.node.setSubtextFill(text, color, "first"));
    return this;
  }
  subtextColorLast(text: string | number, color: SDColor): this {
    this.change(() => this.node.setSubtextFill(text, color, "last"));
    return this;
  }
  color(value: core.SDAllColor): this {
    this.change(() => {
      this.node.setFill(value);
      this.node.setStroke(value);
    });
    return this;
  }
  fontSize(value: number): this {
    this.change(() => this.node.setFontSize(value));
    return this;
  }
}

function integerValue(text: string): number {
  const value = globalThis.Math.floor(Number(text));
  if (Number.isNaN(value))
    throw new TypeError(`Cannot read integer value: ${text}`);
  return value;
}

export class Text extends TextAuthoring {
  readonly node: core.Text;
  constructor(
    target: core.Group | Array | Cell | Shape | core.Text | TextOptions,
    text: string | number = "",
  ) {
    super();
    this.node =
      target instanceof core.Text
        ? target
        : target instanceof core.Group ||
            target instanceof Array ||
            target instanceof Cell ||
            target instanceof Shape
          ? new core.Text({
              targetNode: contentParent(target),
              text: String(text),
              fontSize: 20,
            })
          : new core.Text({
              ...target,
              scale:
                typeof target.scale === "number"
                  ? [target.scale, target.scale]
                  : target.scale,
              targetNode: contentParent(target.targetNode ?? core.svg()),
            });
    contentViews.set(this.node, this);
    shapeTarget(target)?.childAs(this);
  }
  text(): string;
  text(
    value: string | number,
    mapping?: Parameters<core.Text["setText"]>[1],
  ): this;
  text(
    value?: string | number,
    mapping?: Parameters<core.Text["setText"]>[1],
  ): string | this {
    if (value === undefined) return this.node.getText();
    this.change(() => this.node.setText(String(value), mapping));
    return this;
  }
  intValue(): number {
    return integerValue(this.text());
  }
  subtextColor(text: string | number, color: SDColor, occurrence = 0): this {
    this.change(() => this.node.setSubtextFill(text, color, occurrence));
    return this;
  }
  subtextColorAll(text: string | number, color: SDColor): this {
    this.change(() => this.node.setSubtextFill(text, color, "all"));
    return this;
  }
  subtextColorFirst(text: string | number, color: SDColor): this {
    this.change(() => this.node.setSubtextFill(text, color, "first"));
    return this;
  }
  subtextColorLast(text: string | number, color: SDColor): this {
    this.change(() => this.node.setSubtextFill(text, color, "last"));
    return this;
  }
  fontSize(value: number): this {
    this.change(() => this.node.setFontSize(value));
    return this;
  }
  color(value: core.SDAllColor): this {
    this.change(() => {
      this.node.setFill(value);
      this.node.setStroke(value);
    });
    return this;
  }
}

function latexText(value: string | number): string {
  const text = String(value);
  return text.startsWith("$") && text.endsWith("$") && text.length >= 2
    ? text.slice(1, -1)
    : text;
}
function historicalValue(
  value: HistoricalValue,
): string | number | core.SDNode | null | undefined {
  if (value instanceof Authoring) return value.node;
  if (
    typeof value === "string" &&
    value.startsWith("$") &&
    value.endsWith("$") &&
    value.length >= 2
  )
    return new core.Math({ text: latexText(value), fontSize: 20 });
  return value;
}
function shapeTarget(target: unknown): Shape | undefined {
  if (target instanceof Shape) return target;
  if (
    target &&
    typeof target === "object" &&
    "targetNode" in target &&
    target.targetNode instanceof Shape
  )
    return target.targetNode;
  return undefined;
}
function contentParent(target: core.Group | Array | Cell | Shape): core.Group {
  return target instanceof Array || target instanceof Shape
    ? target.node
    : target instanceof Cell
      ? target.cell.group
      : target;
}
class Content extends Authoring {
  constructor(readonly node: core.SDNode) {
    super();
    contentViews.set(node, this);
  }
}
function contentView(node: core.SDNode): Authoring {
  const existing = contentViews.get(node);
  if (existing) return existing;
  return node instanceof core.Text
    ? new Text(node)
    : node instanceof core.Math
      ? new Math(node)
      : new Content(node);
}

class LabelAdapter extends Authoring {
  readonly node: core.Text | core.Math;
  constructor(readonly view: LabelView) {
    super();
    this.node = view.node;
    contentViews.set(this.node, this);
  }
  target(target: LabelTarget): this {
    this.change(() =>
      this.view.setSource(labelSource(target, this.view.options.targetNode)),
    );
    return this;
  }
  text(): string;
  text(value: string | number): this;
  text(value?: string | number): string | this {
    if (value === undefined) return this.node.getText();
    this.change(() =>
      this.node.setText(
        this.node instanceof core.Math ? latexText(value) : value,
      ),
    );
    return this;
  }
  fontSize(value: number): this {
    this.change(() => this.node.setFontSize(value));
    return this;
  }
  location(value: Parameters<LabelView["setLocation"]>[0]): this {
    this.change(() => this.view.setLocation(value));
    return this;
  }
  gap(value: number): this {
    this.change(() => this.view.setGap(value));
    return this;
  }
  override remove(): this {
    this.change(() => this.view.remove());
    return this;
  }
}
type LabelTarget = Array | Cell | Authoring | core.Group;
function labelSource(target: LabelTarget, parent: core.Group) {
  return {
    getBounds: () => {
      const box =
        target instanceof core.Group
          ? target.getWorldAABB()
          : target.mathBounds();
      const first = parent.worldToLocal([box.x, box.y]);
      const last = parent.worldToLocal([box.x + box.width, box.y + box.height]);
      return {
        x: first[0],
        y: first[1],
        width: last[0] - first[0],
        height: last[1] - first[1],
      };
    },
    getOpacity: () => {
      let opacity = 1;
      for (
        let source: core.SDNode | undefined =
          target instanceof core.Group ? target : target.node;
        source;
        source = source.getParent()
      )
        opacity *= source.getOpacity();
      return opacity;
    },
    onLayout: (listener: () => void) => {
      const disposers: (() => void)[] = [];
      if (target instanceof Array)
        disposers.push(target.view.onLayout(listener));
      if (target instanceof Coord)
        disposers.push(target.plane.onLayout(listener));
      if (
        target instanceof Shape ||
        target instanceof Line ||
        target instanceof Cell
      )
        disposers.push(target.onLayout(listener));
      for (
        let source: core.SDNode | undefined =
          target instanceof core.Group ? target : target.node;
        source;
        source = source.getParent()
      ) {
        const node = source;
        const keys = Object.keys(node.getAttributes());
        for (const key of keys) node.onAttributeChanged(key, listener);
        disposers.push(() => {
          for (const key of keys) node.offAttributeChanged(key, listener);
        });
      }
      return () => {
        for (const dispose of disposers) dispose();
      };
    },
  };
}
export function Label(
  target: LabelTarget,
  text: string | number,
  location: Parameters<LabelView["setLocation"]>[0] = "lc",
  fontSize = 20,
  gap = 10,
): LabelAdapter {
  const parent = core.svg();
  const latex = String(text).trim();
  const math =
    latex.startsWith("$") && latex.endsWith("$") && latex.length >= 2;
  return new LabelAdapter(
    new LabelView({
      targetNode: parent,
      ...labelSource(target, parent),
      text: math ? latex.slice(1, -1) : String(text),
      math,
      location,
      fontSize,
      gap,
    }),
  );
}

abstract class PathAuthoring extends CompositeAuthoring {
  protected abstract readonly drawingNode: core.Line | core.Path;
  stroke(value: SDColor): this {
    this.change(() => this.drawingNode.setStroke(value));
    return this;
  }
  strokeWidth(value: number): this {
    this.change(() => this.drawingNode.setStrokeWidth(value));
    return this;
  }
  pointStoT(): this {
    this.change(() => this.drawingNode.pointStoT());
    return this;
  }
  pointTtoS(): this {
    this.change(() => this.drawingNode.pointTtoS());
    return this;
  }
  fadeStoT(): this {
    this.change(() => this.drawingNode.fadeStoT());
    return this;
  }
  fadeTtoS(): this {
    this.change(() => this.drawingNode.fadeTtoS());
    return this;
  }
}

export class Line extends PathAuthoring {
  readonly node: core.Group;
  readonly body: core.Line;
  protected get drawingNode(): core.Line {
    return this.body;
  }
  private head?: ArrowHead;
  constructor(
    target:
      | core.Group
      | NonNullable<ConstructorParameters<typeof core.Line>[0]> = core.svg(),
  ) {
    super();
    const options =
      target instanceof core.Group ? { targetNode: target } : target;
    const { opacity = 1, ...geometry } = options;
    this.body = new core.Line({
      ...geometry,
      targetNode: geometry.targetNode ?? core.svg(),
      opacity: 1,
    });
    this.composite = new CompositeView(
      this.body,
      geometry.targetNode ?? core.svg(),
    );
    this.node = this.composite.group;
    this.node.setOpacity(opacity);
  }
  source(): [number, number];
  source(point: readonly [number, number]): this;
  source(x: number, y: number): this;
  source(
    x?: number | readonly [number, number],
    y?: number,
  ): this | [number, number] {
    if (x === undefined) {
      const point = this.body.localToWorld(this.body.getSourcePoint());
      return [point[0], -point[1]];
    }
    const point = screenPoint(x, y);
    this.change(() =>
      this.body.setSourcePoint(this.body.worldToLocal([point[0], -point[1]])),
    );
    return this;
  }
  target(): [number, number];
  target(point: readonly [number, number]): this;
  target(x: number, y: number): this;
  target(
    x?: number | readonly [number, number],
    y?: number,
  ): this | [number, number] {
    if (x === undefined) {
      const point = this.body.localToWorld(this.body.getTargetPoint());
      return [point[0], -point[1]];
    }
    const point = screenPoint(x, y);
    this.change(() =>
      this.body.setTargetPoint(this.body.worldToLocal([point[0], -point[1]])),
    );
    return this;
  }
  arrow(enabled: null | undefined = undefined): this {
    this.change(() => {
      this.head ??= new ArrowHead(this.body);
      this.head.setEnabled(enabled !== null);
    });
    return this;
  }
  override remove(): this {
    this.change(() => this.head?.remove());
    return super.remove();
  }
}

export interface AuthoringDefaults {
  group?: { layoutBox: Bounds | null };
  coordinate: {
    width: number;
    height: number;
    viewBox: [number, number, number, number];
    axisCrossing: "zero" | "edges" | "center";
    ticks: boolean;
    labels: boolean;
    arrows?: boolean;
  };
}
const bridgeDefaults: AuthoringDefaults = {
  coordinate: {
    width: 300,
    height: 250,
    viewBox: [-5, -5, 10, 10],
    axisCrossing: "zero",
    ticks: false,
    labels: false,
  },
};
function screenPoint(
  x: number | readonly [number, number],
  y?: number,
): [number, number] {
  if (typeof x !== "number") return [x[0], x[1]];
  if (y === undefined) throw new TypeError("Both coordinates are required");
  return [x, y];
}
class CoordinateAxis extends Authoring {
  readonly node: core.Group;
  constructor(
    readonly view: AxisView,
    private owner: Coord,
  ) {
    super();
    this.node = view.group;
    view.setStroke(core.color().black);
  }
  protected override change(action: () => void): void {
    if (this.timing) super.change(action);
    else this.owner.axisChange(action);
  }
  ticks(): [number, number, number];
  ticks(value: AxisTicks): this;
  ticks(value?: AxisTicks): [number, number, number] | this {
    if (value === undefined) return this.view.getTicks();
    this.change(() => this.view.setTicks(value));
    return this;
  }
  withTick(value: boolean): this {
    this.change(() => this.view.setTicksVisible(value));
    return this;
  }
  withTickLabel(value: boolean): this {
    this.change(() => this.view.setLabelsVisible(value));
    return this;
  }
  tickLabelFormat(format: (value: number) => string | number): this {
    this.change(() =>
      this.view.setLabelFormat((value) => String(format(value))),
    );
    return this;
  }
  fontSize(value: number): this {
    this.change(() => this.view.setFontSize(value));
    return this;
  }
  global(value: number): [number, number] {
    const point = this.node.localToWorld(this.view.project(value));
    return [point[0], -point[1]];
  }
  globalX(value: number): number {
    return this.global(value)[0];
  }
  globalY(value: number): number {
    return this.global(value)[1];
  }
}
class CoordinatePath extends PathAuthoring {
  protected get drawingNode(): core.Path {
    return this.node;
  }
  constructor(
    readonly node: core.Path,
    private owner: Coord,
    readonly key?: string | number,
  ) {
    super();
  }
  triggerRule(): this {
    if (this.key === undefined)
      throw new TypeError("Only function curves have a refresh rule");
    this.change(() => this.owner.plane.refreshCurve(this.key!));
    return this;
  }
  function(): (x: number) => number;
  function(fn: (x: number) => number): this;
  function(fn?: (x: number) => number): this | ((x: number) => number) {
    if (this.key === undefined)
      throw new TypeError("Only function curves have a function");
    if (fn === undefined) return this.owner.plane.getCurveFunction(this.key);
    this.change(() => this.owner.plane.setCurveFunction(this.key!, fn));
    return this;
  }
  globalY(x: number): number {
    return this.owner.globalY(this.function()(x));
  }
  globalX(y: number): number {
    return this.owner.globalX(this.function()(y));
  }
  coordY(x: number): number {
    return this.function()(x);
  }
}
export class Coord extends Authoring {
  readonly plane: CoordinatePlane;
  readonly node: core.Group;
  private axes: { x: CoordinateAxis; y: CoordinateAxis };
  private curveId = 0;
  constructor(
    target: core.Group = core.svg(),
    defaults: AuthoringDefaults = bridgeDefaults,
  ) {
    super();
    const options = defaults.coordinate;
    this.plane = new CoordinatePlane({
      targetNode: target,
      y: -options.height,
      width: options.width,
      height: options.height,
    });
    this.node = this.plane.group;
    this.plane
      .setViewBox(...options.viewBox)
      .setAxisCrossing(options.axisCrossing);
    this.axes = {
      x: new CoordinateAxis(this.plane.xAxis, this),
      y: new CoordinateAxis(this.plane.yAxis, this),
    };
    for (const axis of Object.values(this.axes)) {
      axis.withTick(options.ticks).withTickLabel(options.labels);
      axis.view.setArrowVisible(options.arrows ?? false);
    }
  }
  override mathBounds(): Bounds {
    return this.node.getWorldAABB();
  }
  protected override move(x: number, y: number): void {
    const bounds = this.mathBounds(),
      local = this.plane.getBounds();
    const delta: [number, number] = [
      x - bounds.x,
      -y - bounds.y - bounds.height,
    ];
    const origin = this.node.worldToLocal([0, 0]),
      destination = this.node.worldToLocal(delta);
    this.plane.setPosition(
      local.x + destination[0] - origin[0],
      local.y + destination[1] - origin[1],
    );
  }
  axisChange(action: () => void): void {
    this.change(action);
  }
  axis(by: "x" | "y"): CoordinateAxis {
    if (by !== "x" && by !== "y")
      throw new RangeError("Unknown coordinate axis");
    return this.axes[by];
  }
  xAxis(): CoordinateAxis {
    return this.axes.x;
  }
  yAxis(): CoordinateAxis {
    return this.axes.y;
  }
  origin(value: "bl" | "c"): this {
    this.change(() =>
      this.plane.setAxisCrossing(value === "bl" ? "edges" : "center"),
    );
    return this;
  }
  viewBox(x: number, y: number, width: number, height: number): this {
    this.change(() => this.plane.setViewBox(x, y, width, height));
    return this;
  }
  viewX(): number;
  viewX(value: number): this;
  viewX(value?: number): number | this {
    const box = this.plane.getViewBox();
    return value === undefined
      ? box[0]
      : this.viewBox(value, box[1], box[2], box[3]);
  }
  viewY(): number;
  viewY(value: number): this;
  viewY(value?: number): number | this {
    const box = this.plane.getViewBox();
    return value === undefined
      ? box[1]
      : this.viewBox(box[0], value, box[2], box[3]);
  }
  viewWidth(): number;
  viewWidth(value: number): this;
  viewWidth(value?: number): number | this {
    const box = this.plane.getViewBox();
    return value === undefined
      ? box[2]
      : this.viewBox(box[0], box[1], value, box[3]);
  }
  viewHeight(): number;
  viewHeight(value: number): this;
  viewHeight(value?: number): number | this {
    const box = this.plane.getViewBox();
    return value === undefined
      ? box[3]
      : this.viewBox(box[0], box[1], box[2], value);
  }
  width(): number;
  width(value: number): this;
  width(value?: number): number | this {
    if (value === undefined) return this.plane.getBounds().width;
    this.change(() => this.plane.setSize(value, this.plane.getBounds().height));
    return this;
  }
  height(): number;
  height(value: number): this;
  height(value?: number): number | this {
    if (value === undefined) return this.plane.getBounds().height;
    const top = this.y();
    this.change(() => {
      this.plane.setSize(this.width(), value);
      this.move(this.x(), top);
    });
    return this;
  }
  global(point: readonly [number, number]): [number, number];
  global(x: number, y: number): [number, number];
  global(x: number | readonly [number, number], y?: number): [number, number] {
    const point = screenPoint(x, y),
      result = this.node.localToWorld(this.plane.project(...point));
    return [result[0], -result[1]];
  }
  globalAt(point: readonly [number, number]): [number, number];
  globalAt(x: number, y: number): [number, number];
  globalAt(
    x: number | readonly [number, number],
    y?: number,
  ): [number, number] {
    return this.global(screenPoint(x, y));
  }
  globalX(x: number): number {
    return this.global(x, 0)[0];
  }
  globalY(y: number): number {
    return this.global(0, y)[1];
  }
  local(point: readonly [number, number]): [number, number];
  local(x: number, y: number): [number, number];
  local(x: number | readonly [number, number], y?: number): [number, number] {
    const point = screenPoint(x, y);
    return this.plane.unproject(
      ...this.node.worldToLocal([point[0], -point[1]]),
    );
  }
  coordAt(point: readonly [number, number]): [number, number] {
    return this.local(point);
  }
  coordX(x: number): number {
    return this.local(x, 0)[0];
  }
  coordY(y: number): number {
    return this.local(0, y)[1];
  }
  draw(key: string | number, fn: (x: number) => number): CoordinatePath {
    let curve: CoordinatePath | undefined;
    this.change(() => {
      const node = this.plane.plot(key, fn, "draw");
      node.atStart((node) => node.setStroke(core.color().black));
      curve = new CoordinatePath(node, this, key);
    });
    this.inheritTiming(curve!);
    this.attachCleanup(curve!, () => this.plane.releaseCurve(key));
    return curve!;
  }
  drawFunction(fn: (x: number) => number): CoordinatePath {
    return this.draw("function-" + ++this.curveId, fn);
  }
  function(curve: CoordinatePath, fn: (x: number) => number): this {
    if (curve.key === undefined)
      throw new TypeError("Expected a function curve");
    this.change(() => this.plane.setCurveFunction(curve.key!, fn));
    return this;
  }
  functionSampleCount(curve: CoordinatePath, samples: number): this {
    if (curve.key === undefined)
      throw new TypeError("Expected a function curve");
    this.change(() => this.plane.setCurveSamples(curve.key!, samples));
    return this;
  }
  drawCircle(x: number, y: number, radius = 20): Circle {
    let circle: Circle | undefined;
    this.change(() => {
      circle = new Circle(this.node).r(radius);
      this.plane.bindPoint(circle.node, [x, y], (point) => {
        const world = this.node.localToWorld(point);
        circle!.center(world[0], -world[1]);
      });
    });
    this.attachCleanup(circle!, () => this.plane.releasePoint(circle!.node));
    return circle!;
  }
  drawRect(x: number, y: number, width?: number, height?: number): Rect {
    if (
      (width === undefined) !== (height === undefined) ||
      (width !== undefined &&
        (!Number.isFinite(width) ||
          width <= 0 ||
          !Number.isFinite(height) ||
          height! <= 0))
    )
      throw new RangeError(
        "Logical rectangle dimensions must be finite and positive",
      );
    let rectangle: Rect | undefined;
    this.change(() => {
      rectangle = new Rect(this.node);
      this.plane.bindPoint(rectangle.node, [x, y], (point) => {
        if (width === undefined && height === undefined) {
          const world = this.node.localToWorld(point);
          rectangle!.center(world[0], -world[1]);
        } else {
          if (width === undefined || height === undefined)
            throw new TypeError(
              "Both logical rectangle dimensions are required",
            );
          const logical = this.plane.unproject(...point);
          const end = this.plane.project(
            logical[0] + width,
            logical[1] + height,
          );
          const center = this.node.localToWorld([
            (point[0] + end[0]) / 2,
            (point[1] + end[1]) / 2,
          ]);
          rectangle!
            .width(end[0] - point[0])
            .height(end[1] - point[1])
            .center(center[0], -center[1]);
        }
      });
    });
    this.attachCleanup(rectangle!, () =>
      this.plane.releasePoint(rectangle!.node),
    );
    return rectangle!;
  }
  circleX(circle: Circle, value: number): this {
    return this.pointAxis(circle.node, 0, value);
  }
  circleY(circle: Circle, value: number): this {
    return this.pointAxis(circle.node, 1, value);
  }
  rectX(rectangle: Rect, value: number): this {
    return this.pointAxis(rectangle.node, 0, value);
  }
  rectY(rectangle: Rect, value: number): this {
    return this.pointAxis(rectangle.node, 1, value);
  }
  private pointAxis(node: core.SDNode, axis: 0 | 1, value: number): this {
    const point = this.plane.getPointPosition(node);
    point[axis] = value;
    this.change(() => this.plane.setPointPosition(node, point));
    return this;
  }
  drawLine(
    position: [number, number],
    direction: [number, number],
  ): CoordinatePath {
    let node: core.Path | undefined;
    this.change(() => {
      node = this.plane.addLine(position, direction, false, "draw");
      node.atStart((node) => node.setStroke(core.color().black));
    });
    const path = new CoordinatePath(node!, this);
    this.attachCleanup(path, () => this.plane.releaseLine(node!));
    return path;
  }
  drawRay(
    position: [number, number],
    direction: [number, number],
  ): CoordinatePath {
    let node: core.Path | undefined;
    this.change(() => {
      node = this.plane.addLine(position, direction, true, "draw");
      node.atStart((node) => node.setStroke(core.color().black));
    });
    const path = new CoordinatePath(node!, this);
    this.attachCleanup(path, () => this.plane.releaseLine(node!));
    return path;
  }
  linePosition(line: CoordinatePath, position: [number, number]): this {
    this.change(() => this.plane.setLine(line.node, { position }));
    return this;
  }
  lineDirection(line: CoordinatePath, direction: [number, number]): this {
    this.change(() => this.plane.setLine(line.node, { direction }));
    return this;
  }
  rayPosition(ray: CoordinatePath, position: [number, number]): this {
    return this.linePosition(ray, position);
  }
  rayDirection(ray: CoordinatePath, direction: [number, number]): this {
    return this.lineDirection(ray, direction);
  }
  override remove(): this {
    for (const dispose of this.disposers.splice(0)) dispose();
    this.change(() => this.plane.remove());
    return this;
  }
}
export function withDefaults(defaults: AuthoringDefaults): {
  Coord: new (target?: core.Group) => Coord;
  Group: new (options?: GroupOptions | core.Group | GroupChild[]) => Group;
} {
  const configured: AuthoringDefaults = {
    group: defaults.group
      ? {
          layoutBox: defaults.group.layoutBox
            ? { ...defaults.group.layoutBox }
            : null,
        }
      : undefined,
    coordinate: {
      ...defaults.coordinate,
      viewBox: [...defaults.coordinate.viewBox],
    },
  };
  return {
    Group: class extends Group {
      constructor(options?: GroupOptions | core.Group | GroupChild[]) {
        super(options, configured.group);
      }
    },
    Coord: class extends Coord {
      constructor(target: core.Group = core.svg()) {
        super(target, configured);
      }
    },
  };
}

class FocusAdapter extends Authoring {
  readonly focusView = new FocusView();
  readonly node = this.focusView.group;
  constructor(private array?: Array) {
    super();
  }
  stroke(value: SDColor): this {
    this.change(() => this.focusView.box.setStroke(value));
    return this;
  }
  strokeWidth(value: number): this {
    this.change(() => this.focusView.box.setStrokeWidth(value));
    return this;
  }
  focus(target?: Authoring | number | null, last?: number): this {
    this.change(() => {
      if (target === null || target === undefined) {
        this.node.setOpacity(0);
        return;
      }
      if (typeof target !== "number") {
        this.focusView.setTarget({ getBounds: () => target.mathBounds() });
        return;
      }
      if (!this.array)
        throw new TypeError("Numeric focus requires an array parent");
      const first = this.array.view.getCellBounds(target);
      const end = this.array.view.getCellBounds(last ?? target);
      this.focusView.setTarget({
        getBounds: () => ({ ...first, width: end.x + end.width - first.x }),
      });
    });
    return this;
  }
}
export function Focus(target: core.Group | Array = core.svg()): FocusAdapter {
  const focus = new FocusAdapter(target instanceof Array ? target : undefined);
  (target instanceof Array ? target.node : target).appendChild(focus.node);
  return focus;
}
