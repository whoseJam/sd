import { Group, Rect, Text, color, svg } from "@whosejam/sd-core";

export type CellValue = string | number;
export interface ArrayCell {
  readonly id: number;
  readonly group: Group;
  readonly box: Rect;
  readonly label: Text;
}

interface Entry extends ArrayCell {
  value: CellValue;
}

export class ArrayView {
  readonly group: Group;
  private entries: Entry[] = [];
  private nextId = 0;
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
    } = {},
  ) {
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
      this.insert(this.entries.length, value);
  }

  get length(): number {
    return this.entries.length;
  }
  getValues(): CellValue[] {
    return this.entries.map((entry) => entry.value);
  }
  getCell(index: number): ArrayCell {
    return this.entry(index);
  }

  private entry(index: number): Entry {
    if (!Number.isInteger(index) || index < 0 || index >= this.length)
      throw new RangeError(`Array index out of range: ${index}`);
    return this.entries[index];
  }

  private relayout(): void {
    this.entries.forEach((entry, index) => {
      entry.group.setTranslate(this.x + index * (this.width + this.gap), 0);
    });
  }

  insert(index: number, value: CellValue): this {
    if (!Number.isInteger(index) || index < 0 || index > this.length)
      throw new RangeError(`Array insertion index out of range: ${index}`);
    const palette = color();
    const group = new Group({ targetNode: this.group });
    group
      .getRootRenderNode()
      .element()
      .setAttribute("data-sd-cell", String(this.nextId + 1));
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
      text: String(value),
      fontSize: 20,
      fill: palette.black,
    });
    label.setCenter(this.width / 2, this.y + this.height / 2);
    this.entries.splice(index, 0, {
      id: ++this.nextId,
      value,
      group,
      box,
      label,
    });
    this.relayout();
    return this;
  }

  setValue(index: number, value: CellValue): this {
    const entry = this.entry(index);
    entry.value = value;
    entry.label
      .setText(String(value))
      .setCenter(this.width / 2, this.y + this.height / 2);
    return this;
  }

  swap(first: number, second: number): this {
    const left = this.entry(first);
    const right = this.entry(second);
    [this.entries[first], this.entries[second]] = [right, left];
    this.relayout();
    return this;
  }

  erase(index: number): this {
    const entry = this.entry(index);
    this.entries.splice(index, 1);
    entry.group.remove();
    this.relayout();
    return this;
  }

  remove(): void {
    this.group.remove();
  }
}
