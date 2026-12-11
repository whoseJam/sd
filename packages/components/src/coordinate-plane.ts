import { Group, Line, Path, color, svg } from "@whosejam/sd-core";

export class CoordinatePlane {
  readonly group: Group;
  readonly horizontal: Line;
  readonly vertical: Line;
  private curves = new Map<
    string | number,
    { node: Path; fn: (x: number) => number }
  >();
  private x: number;
  private y: number;
  private width: number;
  private height: number;
  private view: [number, number, number, number] = [-5, -5, 10, 10];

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
    this.validate();
    this.group = new Group({ targetNode: options.targetNode ?? svg() });
    this.group
      .getRootRenderNode()
      .element()
      .setAttribute("data-sd-component", "coordinate-plane");
    this.horizontal = new Line({
      targetNode: this.group,
      stroke: color().grey,
    });
    this.vertical = new Line({
      targetNode: this.group,
      stroke: color().grey,
    });
    this.update();
  }
  getBounds() {
    return { x: this.x, y: this.y, width: this.width, height: this.height };
  }
  private validate(): void {
    if (
      ![this.x, this.y, this.width, this.height].every(Number.isFinite) ||
      this.width <= 0 ||
      this.height <= 0
    )
      throw new RangeError(
        "Coordinate plane requires finite position and positive size",
      );
  }
  setPosition(x: number, y: number): this {
    if (![x, y].every(Number.isFinite))
      throw new RangeError("Coordinate position must be finite");
    this.x = x;
    this.y = y;
    this.update();
    return this;
  }
  setSize(width: number, height: number): this {
    if (![width, height].every((value) => Number.isFinite(value) && value > 0))
      throw new RangeError("Coordinate size must be positive");
    this.width = width;
    this.height = height;
    this.update();
    return this;
  }
  setViewBox(x: number, y: number, width: number, height: number): this {
    if (
      ![x, y, width, height].every(Number.isFinite) ||
      width <= 0 ||
      height <= 0
    )
      throw new RangeError("Coordinate view box must be finite and positive");
    this.view = [x, y, width, height];
    this.update();
    return this;
  }
  project(x: number, y: number): [number, number] {
    return [
      this.x + ((x - this.view[0]) / this.view[2]) * this.width,
      this.y + ((y - this.view[1]) / this.view[3]) * this.height,
    ];
  }
  plot(key: string | number, fn: (x: number) => number): Path {
    if (this.curves.has(key)) throw new Error(`Curve already exists: ${key}`);
    const palette = [color().steelBlue, color().red, color().green];
    const data = this.curvePath(fn);
    const node = new Path({
      d: data,
      opacity: 0,
      targetNode: this.group,
      stroke: palette[this.curves.size % palette.length],
      strokeWidth: 2,
    });
    this.curves.set(key, { node, fn });
    node.setOpacity(1);
    return node;
  }
  private curvePath(fn: (x: number) => number): string {
    const points: [number, number][] = [];
    for (let index = 0; index <= 128; index++) {
      const x = this.view[0] + (index / 128) * this.view[2];
      points.push([x, fn(x)]);
    }
    if (points.some((point) => !Number.isFinite(point[1])))
      throw new RangeError(
        "Curve values must be finite throughout the view interval",
      );
    const bottom = this.view[1];
    const top = bottom + this.view[3];
    const segments: string[] = [];
    for (let index = 1; index < points.length; index++) {
      let [leftX, leftY] = points[index - 1];
      let [rightX, rightY] = points[index];
      if ((leftY < bottom && rightY < bottom) || (leftY > top && rightY > top))
        continue;
      if (leftY < bottom || leftY > top) {
        const edge = leftY < bottom ? bottom : top;
        leftX += ((rightX - leftX) * (edge - leftY)) / (rightY - leftY);
        leftY = edge;
      }
      if (rightY < bottom || rightY > top) {
        const edge = rightY < bottom ? bottom : top;
        rightX =
          points[index - 1][0] +
          ((points[index][0] - points[index - 1][0]) *
            (edge - points[index - 1][1])) /
            (points[index][1] - points[index - 1][1]);
        rightY = edge;
      }
      const left = this.project(leftX, leftY);
      const right = this.project(rightX, rightY);
      segments.push(`M ${left[0]} ${left[1]} L ${right[0]} ${right[1]}`);
    }
    return segments.join(" ");
  }
  private update(): void {
    const [zeroX, zeroY] = this.project(0, 0);
    this.horizontal
      .setSourcePoint(
        this.x,
        Math.max(this.y, Math.min(this.y + this.height, zeroY)),
      )
      .setTargetPoint(
        this.x + this.width,
        Math.max(this.y, Math.min(this.y + this.height, zeroY)),
      );
    this.vertical
      .setSourcePoint(
        Math.max(this.x, Math.min(this.x + this.width, zeroX)),
        this.y,
      )
      .setTargetPoint(
        Math.max(this.x, Math.min(this.x + this.width, zeroX)),
        this.y + this.height,
      );
    for (const { node, fn } of this.curves.values())
      node.setD(this.curvePath(fn));
  }
  remove(): void {
    this.group.exit();
  }
}
