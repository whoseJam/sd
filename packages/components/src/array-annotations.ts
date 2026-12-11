import { Group, Line, Path, Text, color } from "@whosejam/sd-core";

import type { ArrayCell } from "./array-view.js";
import type { ArrayView } from "./array-view.js";

import { ArrowHead } from "./arrow-head.js";
import { placeAndShow } from "./place-and-show.js";

export class ArrayPointer {
  readonly group: Group;
  readonly line: Line;
  readonly arrow: ArrowHead;
  readonly label: Text;
  private target: number | ArrayCell | null = null;
  private dispose: () => void;

  constructor(
    readonly array: ArrayView,
    readonly options: {
      label?: string;
      side?: "above" | "below";
      gap?: number;
      length?: number;
    } = {},
  ) {
    this.group = new Group({ targetNode: array.group, opacity: 0 });
    this.group
      .getRootRenderNode()
      .element()
      .setAttribute("data-sd-component", "array-pointer");
    this.line = new Line({
      targetNode: this.group,
      stroke: color().steelBlue,
      strokeWidth: 2,
    });
    this.arrow = new ArrowHead(this.line);
    this.label = new Text({
      targetNode: this.group,
      text: options.label ?? "",
      fontSize: 18,
    });
    this.dispose = array.onLayout(() => this.update());
  }
  setTarget(target: number | ArrayCell | null): this {
    if (typeof target === "number" && !Number.isInteger(target))
      throw new RangeError("Pointer index must be an integer");
    this.target = target;
    this.update();
    return this;
  }
  private update(): void {
    const index =
      typeof this.target === "number"
        ? this.target
        : this.target
          ? this.array.indexOf(this.target)
          : null;
    if (index === null || index === undefined) {
      this.group.setOpacity(0);
      return;
    }
    const box = this.array.getCellBounds(index);
    const sign = this.options.side === "below" ? -1 : 1;
    const tip =
      box.y + (sign > 0 ? box.height : 0) + sign * (this.options.gap ?? 4);
    const tail = tip + sign * (this.options.length ?? 24);
    const center = box.x + box.width / 2;
    placeAndShow(this.group, [this.line, this.arrow.path, this.label], () => {
      this.line.setSourcePoint(center, tail).setTargetPoint(center, tip);
      this.label.setCenter(center, tail + sign * 12);
    });
  }
  remove(): void {
    this.dispose();
    this.arrow.dispose();
    this.group.exit();
  }
}

export class ArrayBrace {
  readonly group: Group;
  readonly path: Path;
  readonly label: Text;
  private range: [number, number] | null = null;
  private dispose: () => void;

  constructor(
    readonly array: ArrayView,
    readonly options: {
      side?: "above" | "below";
      gap?: number;
      label?: string;
    } = {},
  ) {
    this.group = new Group({ targetNode: array.group, opacity: 0 });
    this.group
      .getRootRenderNode()
      .element()
      .setAttribute("data-sd-component", "array-brace");
    this.path = new Path({
      targetNode: this.group,
      stroke: color().steelBlue,
      strokeWidth: 2,
    });
    this.label = new Text({
      targetNode: this.group,
      text: options.label ?? "",
      fontSize: 18,
    });
    this.dispose = array.onLayout(() => this.update());
  }
  setRange(first: number, last: number): this {
    if (!Number.isInteger(first) || !Number.isInteger(last) || first > last)
      throw new RangeError("Brace requires an ordered integer range");
    this.range = [first, last];
    this.update();
    return this;
  }
  setLabel(text: string): this {
    this.label.setText(text);
    this.update();
    return this;
  }
  private update(): void {
    if (!this.range) return;
    const first = this.array.getCellBounds(this.range[0]);
    const last = this.array.getCellBounds(this.range[1]);
    const sign = this.options.side === "below" ? -1 : 1;
    const edge =
      first.y + (sign > 0 ? first.height : 0) + sign * (this.options.gap ?? 8);
    const middle = (first.x + last.x + last.width) / 2;
    const height = 8 * sign;
    placeAndShow(this.group, [this.path, this.label], () => {
      this.path.setD(
        `M ${first.x} ${edge} L ${first.x} ${edge + height} L ${middle - 5} ${edge + height} L ${middle} ${edge + height * 1.5} L ${middle + 5} ${edge + height} L ${last.x + last.width} ${edge + height} L ${last.x + last.width} ${edge}`,
      );
      this.label.setCenter(middle, edge + height + sign * 18);
    });
  }
  remove(): void {
    this.dispose();
    this.group.exit();
  }
}
