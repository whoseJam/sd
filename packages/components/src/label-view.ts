import type { SDNode } from "@whosejam/sd-core";

import { Group, Math as MathText, Text } from "@whosejam/sd-core";
import { layout } from "@whosejam/sd-layout";

type Location = NonNullable<
  Parameters<ReturnType<typeof layout>["AsideLayout"]>[2]["align"]
>;
export interface LabelSource {
  getBounds: () => ReturnType<SDNode["getWorldAABB"]>;
  onLayout?: (listener: () => void) => () => void;
  getOpacity?: () => number;
}

export class LabelView {
  readonly node: Text | MathText;
  readonly group: Group;
  private location: Location;
  private gap: number;
  private dispose?: () => void;
  private source: LabelSource;

  constructor(
    readonly options: LabelSource & {
      targetNode: Group;
      getBounds: () => ReturnType<SDNode["getWorldAABB"]>;
      onLayout?: (listener: () => void) => () => void;
      text: string;
      math?: boolean;
      location?: Location;
      gap?: number;
      fontSize?: number;
    },
  ) {
    this.location = options.location ?? "lc";
    this.source = options;
    this.gap = options.gap ?? 10;
    this.group = new Group({ targetNode: options.targetNode });
    this.node = options.math
      ? new MathText({
          targetNode: this.group,
          text: options.text,
          fontSize: options.fontSize ?? 20,
        })
      : new Text({
          targetNode: this.group,
          text: options.text,
          fontSize: options.fontSize ?? 20,
        });
    this.update();
    this.dispose = this.source.onLayout?.(() => this.update());
    for (const key of ["text", "fontSize", "fontFamily"])
      this.node.onAttributeChanged(key, this.update);
  }
  private readonly update = () => {
    this.group.setOpacity(this.source.getOpacity?.() ?? 1);
    const bounds = this.source.getBounds();
    layout().AsideLayout(
      {
        getLocalX: () => bounds.x,
        getLocalY: () => bounds.y,
        getLocalCenterX: () => bounds.x + bounds.width / 2,
        getLocalCenterY: () => bounds.y + bounds.height / 2,
        getLocalMaxX: () => bounds.x + bounds.width,
        getLocalMaxY: () => bounds.y + bounds.height,
      },
      this.node,
      { align: this.location, gap: this.gap },
    );
  };
  setSource(source: LabelSource): this {
    this.dispose?.();
    this.source = source;
    this.dispose = source.onLayout?.(() => this.update());
    this.update();
    return this;
  }
  setLocation(location: Location): this {
    this.location = location;
    this.update();
    return this;
  }
  setGap(gap: number): this {
    if (!Number.isFinite(gap)) throw new RangeError("Label gap must be finite");
    this.gap = gap;
    this.update();
    return this;
  }
  remove(): void {
    this.dispose?.();
    for (const key of ["text", "fontSize", "fontFamily"])
      this.node.offAttributeChanged(key, this.update);
    this.group.exit();
  }
}
