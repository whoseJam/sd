import type { AnimationOptions, SDColor, SDNode } from "@whosejam/sd-core";

import * as core from "@whosejam/sd-core";

import { ArrayPointer, ArrayBrace } from "./array-annotations.js";
import { ArrayView } from "./array-view.js";
import { ArrowHead } from "./arrow-head.js";
import { CoordinatePlane } from "./coordinate-plane.js";
import { Focus as FocusView } from "./focus.js";

export {
  color,
  init,
  main,
  inter,
  pause,
  rand,
  make1d,
} from "@whosejam/sd-core";
export const svg = core.svg;
export const div = core.svg;

type Bounds = { x: number; y: number; width: number; height: number };

abstract class Authoring {
  protected timing?: AnimationOptions;
  private delay = 0;
  protected disposers: (() => void)[] = [];
  abstract readonly node: SDNode;
  mathBounds(): Bounds {
    return this.node.getWorldAABB();
  }
  private bounds(): Bounds {
    const box = this.mathBounds();
    return { ...box, y: -box.y - box.height };
  }
  protected change(action: () => void): void {
    if (this.timing)
      core.animate(
        { ...this.timing, delay: this.delay + (this.timing.delay ?? 0) },
        action,
      );
    else action();
  }
  protected move(x: number, y: number): void {
    const current = this.bounds();
    const [offsetX, offsetY] = this.node.getAttributes().translate;
    this.node.setTranslate(offsetX + x - current.x, offsetY - y + current.y);
  }
  startAnimate(options: AnimationOptions = {}): this {
    this.timing = { duration: 300, ...options };
    return this;
  }
  endAnimate(): this {
    this.timing = undefined;
    return this;
  }
  after(delay: number): this {
    if (!Number.isFinite(delay) || delay < 0)
      throw new RangeError("Animation delay must be non-negative");
    this.delay = delay;
    return this;
  }
  x(): number;
  x(value: number): this;
  x(value?: number): number | this {
    if (value === undefined) return this.bounds().x;
    this.change(() => this.move(value, this.bounds().y));
    return this;
  }
  y(): number;
  y(value: number): this;
  y(value?: number): number | this {
    if (value === undefined) return this.bounds().y;
    this.change(() => this.move(this.bounds().x, value));
    return this;
  }
  cx(): number;
  cx(value: number): this;
  cx(value?: number): number | this {
    const box = this.bounds();
    return value === undefined
      ? box.x + box.width / 2
      : this.x(value - box.width / 2);
  }
  cy(): number;
  cy(value: number): this;
  cy(value?: number): number | this {
    const box = this.bounds();
    return value === undefined
      ? box.y + box.height / 2
      : this.y(value - box.height / 2);
  }
  mx(): number;
  mx(value: number): this;
  mx(value?: number): number | this {
    const box = this.bounds();
    return value === undefined ? box.x + box.width : this.x(value - box.width);
  }
  my(): number;
  my(value: number): this;
  my(value?: number): number | this {
    const box = this.bounds();
    return value === undefined
      ? box.y + box.height
      : this.y(value - box.height);
  }
  dx(value: number): this {
    return this.x(this.x() + value);
  }
  opacity(): number;
  opacity(value: number): this;
  opacity(value?: number): number | this {
    if (value === undefined) return this.node.getOpacity();
    this.change(() => this.node.setOpacity(value));
    return this;
  }
  remove(): this {
    for (const dispose of this.disposers.splice(0)) dispose();
    this.change(() => this.node.exit());
    return this;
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
  }
  override mathBounds(): Bounds {
    return this.view.getBounds();
  }
  protected override move(x: number, y: number): void {
    this.view.setPosition(x, -y - this.view.getBounds().height);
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
  length(): number {
    return this.view.length;
  }
  push(value: string | number): this {
    this.change(() => this.view.push(value));
    return this;
  }
  pushArray(values: string | readonly (string | number)[]): this {
    for (const value of values) this.push(value);
    return this;
  }
  erase(index: number): this {
    this.change(() => this.view.erase(index));
    return this;
  }
  text(index: number): string {
    const value = this.view.getValues()[index - this.start()];
    if (value === undefined) throw new RangeError("Array index out of range");
    return String(value);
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
    return new Cell(this.view.getCell(index).box);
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

class Cell extends Authoring {
  constructor(readonly node: core.Rect) {
    super();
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
  ) {
    super();
    this.pointer = new ArrayPointer(array.view, {
      label,
      side: side === "t" ? "above" : "below",
      gap,
      length,
    });
    this.node = this.pointer.group;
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
  gap = 4,
  length = 24,
): PointerView {
  return new PointerView(array, label, side, gap, length);
}

class BraceView extends Authoring {
  readonly braceView: ArrayBrace;
  readonly node: core.Group;
  constructor(array: Array) {
    super();
    this.braceView = new ArrayBrace(array.view);
    this.node = this.braceView.group;
  }
  brace(first: number, last: number): this {
    this.change(() => this.braceView.setRange(first, last));
    return this;
  }
  value(text: string): this {
    this.change(() => this.braceView.setLabel(text));
    return this;
  }
  override remove(): this {
    this.change(() => this.braceView.remove());
    return this;
  }
}
export function Brace(array: Array): BraceView {
  return new BraceView(array);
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
  text(value: string): this {
    this.change(() => this.node.setText(value));
    return this;
  }
  onClick(listener: () => void): this {
    const guarded = () => {
      if (
        core.Window.CURRENT_FRAME < core.Window.MAXIMUM_FRAME ||
        core.Window.IS_INTERACTING
      )
        return;
      listener();
    };
    this.node.onClick(guarded);
    this.disposers.push(() => this.node.offClick(guarded));
    return this;
  }
}

export class Math extends Authoring {
  readonly node: core.Math;
  constructor(target: core.Group, text: string) {
    super();
    this.node = new core.Math({ targetNode: target, text });
  }
}

class Text extends Authoring {
  constructor(readonly node: core.Text) {
    super();
  }
}
export function Label(array: Array, text: string): Text {
  const node = new core.Text({
    targetNode: array.view.group,
    text,
    fontSize: 18,
  });
  const update = () => {
    const box = array.view.getBounds();
    node.setCenter(box.x - 16, box.y + box.height / 2);
  };
  update();
  array.view.onLayout(update);
  return new Text(node);
}

export class Line extends Authoring {
  readonly node: core.Line;
  private head?: ArrowHead;
  constructor(target: core.Group = core.svg()) {
    super();
    this.node = new core.Line({ targetNode: target });
  }
  source(x: number, y: number): this {
    this.change(() => this.node.setSourcePoint(x, -y));
    return this;
  }
  target(x: number, y: number): this {
    this.change(() => this.node.setTargetPoint(x, -y));
    return this;
  }
  pointStoT(): this {
    this.change(() => this.node.pointStoT());
    return this;
  }
  arrow(enabled: null | undefined = undefined): this {
    this.change(() => {
      this.head ??= new ArrowHead(this.node);
      this.head.setEnabled(enabled !== null);
    });
    return this;
  }
  override remove(): this {
    this.change(() => this.head?.remove());
    return super.remove();
  }
}

export class Coord extends Authoring {
  readonly plane: CoordinatePlane;
  readonly node: core.Group;
  constructor(target: core.Group = core.svg()) {
    super();
    this.plane = new CoordinatePlane({ targetNode: target, y: -250 });
    this.node = this.plane.group;
  }
  override mathBounds(): Bounds {
    return this.plane.getBounds();
  }
  protected override move(x: number, y: number): void {
    this.plane.setPosition(x, -y - this.plane.getBounds().height);
  }
  viewBox(x: number, y: number, width: number, height: number): this {
    this.change(() => this.plane.setViewBox(x, y, width, height));
    return this;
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
  draw(key: string | number, fn: (x: number) => number): core.Path {
    let node: core.Path | undefined;
    this.change(() => {
      node = this.plane.plot(key, fn);
    });
    return node!;
  }
}

class FocusAdapter extends Authoring {
  readonly focusView = new FocusView();
  readonly node = this.focusView.group;
  focus(target: Authoring): this {
    this.change(() =>
      this.focusView.setTarget({ getBounds: () => target.mathBounds() }),
    );
    return this;
  }
}
export function Focus(target: core.Group = core.svg()): FocusAdapter {
  const focus = new FocusAdapter();
  target.appendChild(focus.node);
  return focus;
}
