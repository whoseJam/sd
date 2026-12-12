import type { Line } from "@whosejam/sd-core";

import { Group, Path, svg } from "@whosejam/sd-core";

export class ArrowHead {
  readonly path: Path;
  private enabled = true;
  private readonly update = () => {
    const [x, y] = this.line.getTargetPoint();
    const [sourceX, sourceY] = this.line.getSourcePoint();
    const length = Math.hypot(x - sourceX, y - sourceY);
    if (!length || !this.enabled) {
      this.path.setOpacity(0);
      return;
    }
    const directionX = (x - sourceX) / length;
    const directionY = (y - sourceY) / length;
    const baseX = x - directionX * 8;
    const baseY = y - directionY * 8;
    this.path
      .setD(
        `M ${x} ${y} L ${baseX - directionY * 4} ${baseY + directionX * 4} L ${baseX + directionY * 4} ${baseY - directionX * 4} Z`,
      )
      .setOpacity(this.line.getOpacity())
      .setFill(this.line.getStroke());
  };
  constructor(readonly line: Line) {
    const parent = line.getParent();
    this.path = new Path({
      targetNode: parent instanceof Group ? parent : svg(),
      fill: line.getStroke(),
      strokeWidth: 0,
    });
    for (const key of ["x1", "x2", "y1", "y2", "opacity", "stroke"])
      line.onAttributeChanged(key, this.update);
    this.update();
  }
  setEnabled(enabled: boolean): this {
    this.enabled = enabled;
    this.update();
    return this;
  }
  dispose(): void {
    for (const key of ["x1", "x2", "y1", "y2", "opacity", "stroke"])
      this.line.offAttributeChanged(key, this.update);
  }
  remove(): void {
    this.dispose();
    this.path.exit();
  }
}
