import { Group, Rect, SDNode, Text, color, svg } from "@whosejam/sd-core";

export type CellValue = string | number | SDNode;
let cellIdentity = 0;
export interface ArrayCell {
  readonly id: number;
  readonly group: Group;
  readonly box: Rect;
  readonly label: Text;
  readonly content: SDNode;
}

interface Entry extends ArrayCell {
  value: CellValue;
  content: SDNode;
}

export class ArrayView {
  readonly group: Group;
  private entries: Entry[] = [];
  private startIndex: number;
  private layoutListeners = new Set<() => void>();
  private width: number;
  private height: number;
  private gap: number;
  private x: number;
  private y: number;

  constructor(
    options: {
      values?: readonly CellValue[];
      targetNode?: Group;
      x?: number;
      y?: number;
      cellWidth?: number;
      cellHeight?: number;
      gap?: number;
      startIndex?: number;
    } = {},
  ) {
    this.startIndex = options.startIndex ?? 0;
    if (!Number.isInteger(this.startIndex))
      throw new RangeError("Array start index must be an integer");
    this.width = options.cellWidth ?? 48;
    this.height = options.cellHeight ?? 40;
    this.gap = options.gap ?? 8;
    this.x = options.x ?? 0;
    this.y = options.y ?? 0;
    if (
      ![this.width, this.height].every(
        (value) => Number.isFinite(value) && value > 0,
      ) ||
      !Number.isFinite(this.gap) ||
      this.gap < 0 ||
      ![this.x, this.y].every(Number.isFinite)
    )
      throw new RangeError(
        "Array cell sizes must be positive and gap non-negative",
      );
    this.group = new Group({ targetNode: options.targetNode ?? svg() });
    this.group
      .getRootRenderNode()
      .element()
      .setAttribute("data-sd-component", "array");
    for (const value of options.values ?? [])
      this.insert(this.startIndex + this.entries.length, value);
  }

  get length(): number {
    return this.entries.length;
  }
  getStartIndex(): number {
    return this.startIndex;
  }
  setStartIndex(index: number): this {
    if (!Number.isInteger(index))
      throw new RangeError("Array start index must be an integer");
    this.startIndex = index;
    this.relayout();
    return this;
  }
  getBounds() {
    return {
      x: this.x,
      y: this.y,
      width: Math.max(0, this.length * (this.width + this.gap) - this.gap),
      height: this.height,
    };
  }
  getCellBounds(index: number) {
    return {
      x: this.x + (index - this.startIndex) * (this.width + this.gap),
      y: this.y,
      width: this.width,
      height: this.height,
    };
  }
  setPosition(x: number, y: number): this {
    if (![x, y].every(Number.isFinite))
      throw new RangeError("Array position must be finite");
    this.x = x;
    this.y = y;
    this.relayout();
    return this;
  }
  onLayout(listener: () => void): () => void {
    this.layoutListeners.add(listener);
    return () => {
      this.layoutListeners.delete(listener);
    };
  }
  push(value: CellValue): this {
    return this.insert(this.startIndex + this.length, value);
  }
  indexOf(cell: ArrayCell): number | undefined {
    const index = this.entries.indexOf(cell as Entry);
    return index < 0 ? undefined : this.startIndex + index;
  }
  transferTo(
    index: number,
    target: ArrayView,
    destination = target.getStartIndex() + target.length,
  ): this {
    const entry = this.entry(index);
    const position = destination - target.startIndex;
    if (target === this)
      throw new Error("Use swap for movement within the same array");
    if (!Number.isInteger(position) || position < 0 || position > target.length)
      throw new RangeError("Array transfer index out of range");
    this.entries.splice(index - this.startIndex, 1);
    target.entries.splice(position, 0, entry);
    target.group.appendChild(entry.group);
    this.relayout();
    target.relayout();
    return this;
  }
  getValues(): CellValue[] {
    return this.entries.map((entry) => entry.value);
  }
  getCell(index: number): ArrayCell {
    return this.entry(index);
  }

  private entry(index: number): Entry {
    const position = index - this.startIndex;
    if (!Number.isInteger(position) || position < 0 || position >= this.length)
      throw new RangeError(`Array index out of range: ${index}`);
    return this.entries[position];
  }

  private relayout(initialized?: Entry): void {
    this.entries.forEach((entry, index) => {
      if (entry === initialized) return;
      entry.group.setTranslate(this.x + index * (this.width + this.gap), 0);
      entry.box.setWidth(this.width).setHeight(this.height).setY(this.y);
      entry.label.setCenter(this.width / 2, this.y + this.height / 2);
      if (entry.content !== entry.label) {
        const box = entry.content.getLocalBox();
        entry.content.setTranslate(
          this.width / 2 - box.x - box.width / 2,
          this.y + this.height / 2 - box.y - box.height / 2,
        );
      }
    });
    for (const listener of this.layoutListeners) listener();
  }

  private validateContent(value: CellValue, entry?: Entry): void {
    if (!(value instanceof SDNode)) {
      if (typeof value !== "string" && typeof value !== "number")
        throw new TypeError(
          "Array content must be text, a number or an SDNode",
        );
      return;
    }
    for (
      let ancestor: SDNode | undefined = this.group;
      ancestor;
      ancestor = ancestor.getParent()
    ) {
      if (ancestor === value)
        throw new Error("An array cannot contain its ancestor");
    }
    if (value === entry?.group || value === entry?.box)
      throw new Error("An array cell cannot contain its own frame");
    const parent = value.getParent();
    if (parent && parent !== entry?.group) {
      throw new Error(
        "Graphical content must be unowned; use transferTo for existing array cells",
      );
    }
  }

  insert(index: number, value: CellValue): this {
    const position = index - this.startIndex;
    if (!Number.isInteger(position) || position < 0 || position > this.length)
      throw new RangeError(`Array insertion index out of range: ${index}`);
    this.validateContent(value);
    const palette = color();
    const group = new Group({ targetNode: this.group, opacity: 0 });
    group
      .getRootRenderNode()
      .element()
      .setAttribute("data-sd-cell", String(cellIdentity + 1));
    const box = new Rect({
      targetNode: group,
      width: this.width,
      height: this.height,
      y: this.y,
      fill: palette.white,
      stroke: palette.steelBlue,
      strokeWidth: 2,
    });
    const label = new Text({
      targetNode: group,
      text: value instanceof SDNode ? "" : String(value),
      fontSize: 20,
      fill: palette.black,
    });
    label
      .startAnimate({ duration: 0 })
      .setCenter(this.width / 2, this.y + this.height / 2)
      .endAnimate();
    const content = value instanceof SDNode ? value : label;
    if (content !== label) {
      group.appendChild(content);
      label.setOpacity(0);
    }
    const entry: Entry = {
      id: ++cellIdentity,
      value,
      group,
      box,
      label,
      content,
    };
    this.entries.splice(position, 0, entry);
    group
      .startAnimate({ duration: 0 })
      .setTranslate(this.x + position * (this.width + this.gap), 0)
      .endAnimate();
    if (content !== label) {
      const bounds = content.getLocalBox();
      content
        .startAnimate({ duration: 0 })
        .setTranslate(
          this.width / 2 - bounds.x - bounds.width / 2,
          this.y + this.height / 2 - bounds.y - bounds.height / 2,
        )
        .endAnimate();
    }
    this.relayout(entry);
    group.setOpacity(1);
    return this;
  }

  setValue(index: number, value: CellValue): this {
    const entry = this.entry(index);
    this.validateContent(value, entry);
    if (entry.value === value) return this;
    if (entry.content !== entry.label && entry.content !== value)
      entry.content.exit();
    entry.value = value;
    if (value instanceof SDNode) {
      entry.label.setOpacity(value === entry.label ? 1 : 0);
      entry.group.appendChild(value);
      entry.content = value;
    } else {
      entry.content = entry.label;
      entry.label.setOpacity(1).setText(String(value));
    }
    this.relayout();
    return this;
  }

  swap(first: number, second: number): this {
    const left = this.entry(first);
    const right = this.entry(second);
    [
      this.entries[first - this.startIndex],
      this.entries[second - this.startIndex],
    ] = [right, left];
    this.relayout();
    return this;
  }

  erase(index: number): this {
    const entry = this.entry(index);
    this.entries.splice(index - this.startIndex, 1);
    entry.group.exit();
    this.relayout();
    return this;
  }

  remove(): void {
    this.layoutListeners.clear();
    this.group.exit();
  }
}
