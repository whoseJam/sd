import type { SDNode, Group } from "@whosejam/sd-core";

import { Math as MathText, Text } from "@whosejam/sd-core";
import { layout } from "@whosejam/sd-layout";

type Location = NonNullable<
  Parameters<ReturnType<typeof layout>["AsideLayout"]>[2]["align"]
>;

export class LabelView {
  readonly node: Text | MathText;
  private location: Location;
  private gap: number;
  private dispose?: () => void;

  constructor(
    readonly options: {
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
    this.gap = options.gap ?? 10;
    this.node = options.math
      ? new MathText({
          targetNode: options.targetNode,
          text: options.text,
          fontSize: options.fontSize ?? 20,
        })
      : new Text({
          targetNode: options.targetNode,
          text: options.text,
          fontSize: options.fontSize ?? 20,
        });
    this.update();
    this.dispose = options.onLayout?.(() => this.update());
    for (const key of ["text", "fontSize", "fontFamily"])
      this.node.onAttributeChanged(key, this.update);
  }
  private readonly update = () => {
    const bounds = this.options.getBounds();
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
    this.node.exit();
  }
}
