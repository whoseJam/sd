import {
  Group,
  Math as MathText,
  Rect,
  SDNode,
  Text,
  color,
  svg,
} from "@whosejam/sd-core";

import { CompositeView } from "./composite-view.js";
import { contentOwners as ownedContents } from "./content-ownership.js";

export type CellValue = string | number | SDNode | null;
let cellIdentity = 0;
const cellOwners = new WeakMap<ArrayCell, ArrayView>();
const detachedCells = new WeakMap<ArrayCell, Entry>();
const releasedContents = new WeakMap<SDNode, CellValue>();
export interface ArrayCell {
  readonly id: number;
  readonly group: Group;
  readonly box: Rect;
  readonly frame: CompositeView;
  readonly label: Text | undefined;
  readonly content: SDNode | undefined;
}

interface Entry extends ArrayCell {
  value: CellValue;
  content: SDNode | undefined;
  disposeContent?: () => void;
  fontSize: number;
}

export class ArrayView {
  readonly group: Group;
  private entries: Entry[] = [];
  private layoutDepth = 0;
  private newEntries = new Set<Entry>();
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
  setCellFontSize(index: number, size: number): this {
    if (!Number.isFinite(size) || size <= 0)
      throw new RangeError("Font size must be finite and positive");
    const entry = this.entry(index);
    if (
      entry.content &&
      !(entry.content instanceof Text) &&
      !(entry.content instanceof MathText)
    )
      throw new TypeError("Array content does not support font size");
    entry.fontSize = size;
    if (entry.content instanceof Text || entry.content instanceof MathText)
      entry.content.setFontSize(size);
    return this;
  }
  setCellSize(width: number, height: number): this {
    if (![width, height].every((value) => Number.isFinite(value) && value > 0))
      throw new RangeError("Array cell sizes must be finite and positive");
    this.width = width;
    this.height = height;
    this.relayout();
    return this;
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
  static ownerOf(cell: ArrayCell): ArrayView | undefined {
    return cellOwners.get(cell);
  }
  takeCell(index: number): ArrayCell {
    const entry = this.entry(index);
    const source = this.translationOffset(entry.group.getParent());
    const root = svg();
    const target = this.translationOffset(root);
    const [x, y] = entry.group.getAttributes().translate;
    entry.group.atStart((node) => {
      root.appendChild(node);
      node.setTranslate(x + source[0] - target[0], y + source[1] - target[1]);
    });
    this.entries.splice(index - this.startIndex, 1);
    entry.disposeContent?.();
    entry.disposeContent = undefined;
    cellOwners.delete(entry);
    detachedCells.set(entry, entry);
    this.relayout();
    return entry;
  }
  insertCell(index: number, cell: ArrayCell): this {
    const position = index - this.startIndex;
    if (!Number.isInteger(position) || position < 0 || position > this.length)
      throw new RangeError("Array transfer index out of range");
    const entry = detachedCells.get(cell);
    if (!entry || cellOwners.has(cell))
      throw new Error("Only a released whole cell can be adopted");
    const source = this.translationOffset(entry.group.getParent());
    const target = this.translationOffset(this.group);
    const [x, y] = entry.group.getAttributes().translate;
    entry.group.atStart((node) => {
      this.group.appendChild(node);
      node.setTranslate(x + source[0] - target[0], y + source[1] - target[1]);
    });
    this.entries.splice(position, 0, entry);
    cellOwners.set(entry, this);
    detachedCells.delete(entry);
    this.bindContent(entry);
    this.relayout();
    return this;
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
    cellOwners.set(entry, target);
    target.group.appendChild(entry.group);
    entry.disposeContent?.();
    target.bindContent(entry);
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

  beginLayout(): this {
    this.layoutDepth++;
    return this;
  }
  endLayout(): this {
    if (!this.layoutDepth) throw new Error("No array layout batch is open");
    this.layoutDepth--;
    if (!this.layoutDepth) {
      this.relayout();
      this.newEntries.clear();
    }
    return this;
  }
  private relayout(initialized?: Entry): void {
    if (this.layoutDepth) {
      if (initialized) this.newEntries.add(initialized);
      return;
    }
    this.entries.forEach((entry, index) => {
      if (entry === initialized) return;
      const place = () => {
        entry.group.setTranslate(this.x + index * (this.width + this.gap), 0);
        entry.box.setWidth(this.width).setHeight(this.height).setY(this.y);
        if (entry.content) this.centerContent(entry.content);
      };
      if (this.newEntries.has(entry)) entry.group.atStart(place);
      else place();
    });
    for (const listener of this.layoutListeners) listener();
  }

  private validateContent(value: CellValue, entry?: Entry): void {
    if (!(value instanceof SDNode)) {
      if (
        value !== null &&
        typeof value !== "string" &&
        typeof value !== "number"
      )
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
    const owner = ownedContents.get(value);
    if (owner && owner !== entry)
      throw new Error(
        "Content already belongs to a cell; use transferTo for cells or transferContentTo/takeContent for content",
      );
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
    const box = new Rect({
      width: this.width,
      height: this.height,
      y: this.y,
      fill: palette.white,
      stroke: palette.steelBlue,
      strokeWidth: 2,
    });
    const frame = new CompositeView(box, this.group, { opacity: 0 });
    const group = frame.group;
    group
      .getRootRenderNode()
      .element()
      .setAttribute("data-sd-cell", String(cellIdentity + 1));
    const entry: Entry = {
      id: ++cellIdentity,
      value,
      fontSize: 20,
      group,
      box,
      frame,
      content:
        value instanceof SDNode
          ? value
          : value === null
            ? undefined
            : new Text({
                text: String(value),
                fontSize: 20,
                fill: palette.black,
              }),
      get label() {
        return this.content instanceof Text ? this.content : undefined;
      },
    };
    this.entries.splice(position, 0, entry);
    cellOwners.set(entry, this);
    group.atStart((node) =>
      node.setTranslate(this.x + position * (this.width + this.gap), 0),
    );
    if (entry.content) {
      entry.content.atStart((content) => {
        group.appendChild(content);
        this.centerContent(content);
      });
    }
    this.bindContent(entry);
    this.relayout(entry);
    group.setOpacity(1);
    return this;
  }

  private centerContent(content: SDNode): void {
    const bounds = content.getLocalBox();
    content.setTranslate(
      this.width / 2 - bounds.x - bounds.width / 2,
      this.y + this.height / 2 - bounds.y - bounds.height / 2,
    );
  }

  private bindContent(entry: Entry): void {
    const content = entry.content;
    if (!content) {
      entry.disposeContent = undefined;
      return;
    }
    ownedContents.set(content, entry);
    if (!(content instanceof Text) && !(content instanceof MathText)) {
      entry.disposeContent = undefined;
      return;
    }
    const textChanged = () => {
      if (!(entry.value instanceof SDNode)) entry.value = content.getText();
      this.centerContent(content);
    };
    const sizeChanged = () => this.centerContent(content);
    content.onAttributeChanged("text", textChanged);
    for (const key of ["fontSize", "fontFamily"])
      content.onAttributeChanged(key, sizeChanged);
    entry.disposeContent = () => {
      content.offAttributeChanged("text", textChanged);
      for (const key of ["fontSize", "fontFamily"])
        content.offAttributeChanged(key, sizeChanged);
    };
  }

  private replaceContent(
    entry: Entry,
    value: CellValue,
    content?: SDNode,
  ): void {
    entry.disposeContent?.();
    if (entry.content && entry.content !== content) {
      ownedContents.delete(entry.content);
      entry.content.exit();
    }
    entry.value = value;
    entry.content = content;
    this.bindContent(entry);
  }

  setValue(index: number, value: CellValue): this {
    const entry = this.entry(index);
    this.validateContent(value, entry);
    if (entry.value === value) return this;
    const content =
      value instanceof SDNode
        ? value
        : value === null
          ? undefined
          : new Text({
              text: String(value),
              fontSize: entry.fontSize,
              fill: color().black,
            });
    this.replaceContent(entry, value, content);
    if (content) {
      const opacity = content.getOpacity();
      content.atStart((node) => {
        entry.group.appendChild(node);
        this.centerContent(node);
        node.setOpacity(0);
      });
      content.setOpacity(opacity);
    }
    return this;
  }

  private translationOffset(parent: SDNode | undefined): [number, number] {
    let x = 0,
      y = 0;
    for (let current = parent; current; current = current.getParent()) {
      const attributes = current.getAttributes();
      if (
        attributes.rotate !== 0 ||
        attributes.scale.some((value) => value !== 1)
      )
        throw new Error(
          "Content transfer requires translation-only ancestor groups",
        );
      x += attributes.translate[0];
      y += attributes.translate[1];
    }
    return [x, y];
  }

  takeContent(index: number): SDNode | undefined {
    const entry = this.entry(index);
    const content = entry.content;
    if (!content) return;
    const source = this.translationOffset(content.getParent());
    const root = svg();
    const target = this.translationOffset(root);
    const [x, y] = content.getAttributes().translate;
    content.atStart((node) => {
      root.appendChild(node);
      node.setTranslate(x + source[0] - target[0], y + source[1] - target[1]);
    });
    entry.disposeContent?.();
    entry.disposeContent = undefined;
    ownedContents.delete(content);
    releasedContents.set(content, entry.value);
    entry.value = null;
    entry.content = undefined;
    return content;
  }

  adoptContent(
    index: number,
    content: SDNode,
    options: { transition?: "move" | "appear" } = {},
  ): this {
    const entry = this.entry(index);
    const owner = ownedContents.get(content);
    if (owner === entry) return this;
    if (owner)
      throw new Error(
        "Content already belongs to a cell; use transferTo for cells or transferContentTo/takeContent for content",
      );
    for (
      let ancestor: SDNode | undefined = entry.group;
      ancestor;
      ancestor = ancestor.getParent()
    )
      if (ancestor === content)
        throw new Error("An array cannot contain its ancestor or cell frame");
    if (content === entry.box)
      throw new Error("An array cell cannot contain its own frame");
    if (options.transition === "appear") {
      const value = releasedContents.has(content)
        ? releasedContents.get(content)!
        : content;
      const opacity = content.getOpacity();
      this.replaceContent(entry, value, content);
      content.atStart((node) => {
        entry.group.appendChild(node);
        this.centerContent(node);
        node.setOpacity(0);
      });
      content.setOpacity(opacity);
      releasedContents.delete(content);
      return this;
    }
    const source = this.translationOffset(content.getParent());
    const target = this.translationOffset(entry.group);
    const bounds = content.getWorldAABB();
    const [x, y] = content.getAttributes().translate;
    const moving: [number, number] = [
      x + target[0] + this.width / 2 - bounds.x - bounds.width / 2,
      y + target[1] + this.y + this.height / 2 - bounds.y - bounds.height / 2,
    ];
    const value = releasedContents.has(content)
      ? releasedContents.get(content)!
      : content;
    this.replaceContent(entry, value, content);
    content.setTranslate(moving);
    content
      .startSubAnimate()
      .subAnimate(1, 1)
      .setTranslate(
        moving[0] + source[0] - target[0],
        moving[1] + source[1] - target[1],
      )
      .endSubAnimate();
    entry.group.appendChild(content);
    releasedContents.delete(content);
    return this;
  }

  transferContentTo(
    index: number,
    target: ArrayView,
    destination: number,
  ): this {
    this.entry(index);
    target.entry(destination);
    if (this === target && index === destination) return this;
    const content = this.entry(index).content;
    if (!content) throw new Error("Source cell has no content");
    this.translationOffset(content.getParent());
    target.translationOffset(target.entry(destination).group);
    target.adoptContent(destination, this.takeContent(index)!);
    return this;
  }

  swapContents(first: number, second: number): this {
    const left = this.entry(first),
      right = this.entry(second);
    if (left === right) return this;
    if (left.content) this.translationOffset(left.content.getParent());
    if (right.content) this.translationOffset(right.content.getParent());
    const leftContent = this.takeContent(first),
      rightContent = this.takeContent(second);
    if (rightContent) this.adoptContent(first, rightContent);
    if (leftContent) this.adoptContent(second, leftContent);
    return this;
  }

  sort(compare: (left: ArrayCell, right: ArrayCell) => number): this {
    const ordered = [...this.entries].sort(compare);
    this.entries = ordered;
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
    entry.disposeContent?.();
    if (entry.content) ownedContents.delete(entry.content);
    cellOwners.delete(entry);
    entry.frame.remove();
    this.relayout();
    return this;
  }

  remove(): void {
    this.layoutListeners.clear();
    this.newEntries.clear();
    this.layoutDepth = 0;
    for (const entry of this.entries) {
      cellOwners.delete(entry);
      entry.frame.dispose();
      entry.disposeContent?.();
      if (entry.content) ownedContents.delete(entry.content);
    }
    this.group.exit();
  }
}
