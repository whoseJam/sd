import type { SDNode } from "@whosejam/sd-core";

import { Group, Rect, color, svg } from "@whosejam/sd-core";

export class Focus {
  readonly group = new Group({ targetNode: svg(), opacity: 0 });
  readonly box = new Rect({
    targetNode: this.group,
    stroke: color().red,
    strokeWidth: 2,
    fillOpacity: 0,
  });
  constructor(readonly padding = 6) {
    this.group
      .getRootRenderNode()
      .element()
      .setAttribute("data-sd-component", "focus");
  }
  setTarget(
    target:
      | SDNode
      | {
          getBounds(): { x: number; y: number; width: number; height: number };
        },
  ): this {
    const bounds =
      "getBounds" in target ? target.getBounds() : target.getWorldAABB();
    this.box
      .setX(bounds.x - this.padding)
      .setY(bounds.y - this.padding)
      .setWidth(bounds.width + 2 * this.padding)
      .setHeight(bounds.height + 2 * this.padding);
    this.group.setOpacity(1);
    return this;
  }
  remove(): void {
    this.group.exit();
  }
}
