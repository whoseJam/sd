import type { AnimationOptions, SDColor, SDNode } from "@whosejam/sd-core";

import * as core from "@whosejam/sd-core";

import type { ArrayCell } from "./array-view.js";

import { ArrayPointer, ArrayBrace } from "./array-annotations.js";
import { ArrayView } from "./array-view.js";
import { ArrowHead } from "./arrow-head.js";
import { CoordinatePlane } from "./coordinate-plane.js";
import { Focus as FocusView } from "./focus.js";
import { LabelView } from "./label-view.js";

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
type HistoricalValue =
  | string
  | number
  | core.SDNode
  | Authoring
  | null
  | undefined;
const contentViews = new WeakMap<core.SDNode, Authoring>();
const clickDisposers = new WeakMap<core.SDNode, () => void>();

abstract class Authoring {
  protected timing?: AnimationOptions;
  private delay = 0;
  private lastEnd = 0;
  protected disposers: (() => void)[] = [];
  constructor() {
    this.disposers.push(() => clickDisposers.get(this.interactionNode())?.());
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
    if (this.timing) {
      this.lastEnd =
        this.delay + (this.timing.delay ?? 0) + (this.timing.duration ?? 300);
      core.animate(
        { ...this.timing, delay: this.delay + (this.timing.delay ?? 0) },
        action,
      );
    } else action();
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
  after(value: number | Authoring): this {
    const delay = typeof value === "number" ? value : value.lastEnd;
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
  dy(value: number): this {
    return this.y(this.y() + value);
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
  scale(value: number): this {
    this.change(() => this.node.setScale(value));
    return this;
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
    if (value === undefined) return bounds.width;
    this.change(() => this.view.setCellSize(value, bounds.height));
    return this;
  }
  elementHeight(): number;
  elementHeight(value: number): this;
  elementHeight(value?: number): number | this {
    if (value === undefined) return this.view.getBounds().height;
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
      ? this.view.getBounds().width
      : this.elementWidth(value / globalThis.Math.max(this.length(), 1));
  }
  height(): number;
  height(value: number): this;
  height(value?: number): number | this {
    return value === undefined
      ? this.elementHeight()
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
    return new Cell(this, this.view.getCell(index));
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
  readonly node: core.Rect;
  constructor(
    private owner: Array,
    readonly cell: ArrayCell,
  ) {
    super();
    this.node = cell.box;
  }
  protected override interactionNode(): SDNode {
    return this.cell.group;
  }
  value(): Authoring | undefined;
  value(value: HistoricalValue): this;
  value(value?: HistoricalValue): Authoring | undefined | this {
    const index = this.owner.view.indexOf(this.cell);
    if (index === undefined)
      throw new Error("Array cell is no longer owned by this array");
    if (!arguments.length) return this.owner.value(index);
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
    const index = this.owner.view.indexOf(this.cell);
    if (index === undefined)
      throw new Error("Array cell is no longer owned by this array");
    return this.owner.text(index);
  }
  intValue(): number {
    return integerValue(this.text());
  }
  color(): SDColor;
  color(value: SDColor): this;
  color(value?: SDColor): SDColor | this {
    if (value === undefined) return this.node.getFill();
    this.change(() => this.node.setFill(value));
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

export class Math extends Authoring {
  readonly node: core.Math;
  constructor(target: core.Group | Array | Cell | core.Math, text = "") {
    super();
    this.node =
      target instanceof core.Math
        ? target
        : new core.Math({
            targetNode: contentParent(target),
            text: latexText(text),
          });
    contentViews.set(this.node, this);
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

export class Text extends Authoring {
  readonly node: core.Text;
  constructor(
    target: core.Group | Array | Cell | core.Text,
    text: string | number = "",
  ) {
    super();
    this.node =
      target instanceof core.Text
        ? target
        : new core.Text({
            targetNode: contentParent(target),
            text: String(text),
            fontSize: 20,
          });
    contentViews.set(this.node, this);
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
  fontSize(value: number): this {
    this.change(() => this.node.setFontSize(value));
    return this;
  }
  color(value: SDColor): this {
    this.change(() => this.node.setFill(value));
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
function contentParent(target: core.Group | Array | Cell): core.Group {
  return target instanceof Array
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
export function Label(
  target: Array | Cell | Authoring | core.Group,
  text: string | number,
  location: Parameters<LabelView["setLocation"]>[0] = "lc",
  fontSize = 20,
  gap = 10,
): LabelAdapter {
  const parent =
    target instanceof core.Group
      ? target
      : target instanceof Array || target instanceof Cell
        ? contentParent(target)
        : target.node.getParent();
  if (!(parent instanceof core.Group))
    throw new TypeError("Label requires a group-backed parent");
  const getBounds =
    target instanceof Array
      ? () => target.view.getBounds()
      : target instanceof Cell
        ? () => target.node.getLocalBox()
        : () => {
            const box =
              target instanceof core.Group
                ? target.getWorldAABB()
                : target.mathBounds();
            const first = parent.worldToLocal([box.x, box.y]);
            const last = parent.worldToLocal([
              box.x + box.width,
              box.y + box.height,
            ]);
            return {
              x: first[0],
              y: first[1],
              width: last[0] - first[0],
              height: last[1] - first[1],
            };
          };
  const latex = String(text).trim();
  const math =
    latex.startsWith("$") && latex.endsWith("$") && latex.length >= 2;
  return new LabelAdapter(
    new LabelView({
      targetNode: parent,
      getBounds,
      text: math ? latex.slice(1, -1) : String(text),
      math,
      location,
      fontSize,
      gap,
      onLayout:
        target instanceof Array
          ? (listener) => target.view.onLayout(listener)
          : (listener) => {
              const source =
                target instanceof core.Group ? target : target.node;
              const keys = [
                "x",
                "y",
                "width",
                "height",
                "translate",
                "rotate",
                "scale",
                "text",
                "fontSize",
              ];
              for (const key of keys) source.onAttributeChanged(key, listener);
              return () => {
                for (const key of keys)
                  source.offAttributeChanged(key, listener);
              };
            },
    }),
  );
}

export class Line extends Authoring {
  readonly node: core.Line;
  private head?: ArrowHead;
  constructor(target: core.Group = core.svg()) {
    super();
    this.node = new core.Line({ targetNode: target });
  }
  stroke(value: SDColor): this {
    this.change(() => this.node.setStroke(value));
    return this;
  }
  strokeWidth(value: number): this {
    this.change(() => this.node.setStrokeWidth(value));
    return this;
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
  constructor(private array?: Array) {
    super();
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
