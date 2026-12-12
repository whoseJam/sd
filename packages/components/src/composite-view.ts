import type { SDNode } from "@whosejam/sd-core";

import { Group, svg } from "@whosejam/sd-core";

import { contentOwners } from "./content-ownership.js";

class FrameGroup extends Group {
  body?: SDNode;
  private renderedTransform?: {
    translate: [number, number];
    scale: [number, number];
    rotate: number;
    origin: SDNode["transformOrigin"];
  };
  override get transformOrigin(): SDNode["transformOrigin"] {
    return super.transformOrigin;
  }
  override set transformOrigin(value: SDNode["transformOrigin"]) {
    super.transformOrigin = this.getTransformOriginPoint(value);
  }
  override renderAttribute(
    renderer: ReturnType<SDNode["getRootRenderNode"]>,
    key: string,
    value: unknown,
  ) {
    if (!["translate", "scale", "rotate", "transformOrigin"].includes(key)) {
      super.renderAttribute(renderer, key, value);
      return;
    }
    const state = (this.renderedTransform ??= {
      translate: [0, 0],
      scale: [1, 1],
      rotate: 0,
      origin: [0, 0],
    });
    if (key === "translate") state.translate = value as [number, number];
    if (key === "scale") state.scale = value as [number, number];
    if (key === "rotate") state.rotate = value as number;
    if (key === "transformOrigin")
      state.origin = value as SDNode["transformOrigin"];
    const radians = (state.rotate * Math.PI) / 180;
    const cosine = Math.cos(radians),
      sine = Math.sin(radians);
    const [scaleX, scaleY] = state.scale;
    const [x, y] = this.getTransformOriginPoint(state.origin);
    const horizontalX = scaleX * cosine,
      horizontalY = -scaleY * sine;
    const verticalX = scaleX * sine,
      verticalY = scaleY * cosine;
    renderer.setAttribute(
      "transform",
      `matrix(${horizontalX} ${horizontalY} ${verticalX} ${verticalY} ${state.translate[0] + x - horizontalX * x + verticalX * y} ${-state.translate[1] - y - horizontalY * x + verticalY * y})`,
    );
  }
  override getLocalBox() {
    return this.body?.getParentAABB() ?? { x: 0, y: 0, width: 0, height: 0 };
  }
}

export class CompositeView {
  readonly group: Group;
  private contents = new Map<string | SDNode, SDNode>();
  private bindings = new Map<SDNode, () => void>();

  constructor(
    readonly body: SDNode,
    target: Group = svg(),
  ) {
    if (contentOwners.has(body)) throw new Error("Body already has an owner");
    for (
      let ancestor: SDNode | undefined = target;
      ancestor;
      ancestor = ancestor.getParent()
    )
      if (ancestor === body)
        throw new Error("Composite body cannot contain its target");
    const group = new FrameGroup({ targetNode: target });
    group.body = body;
    group.setTransformOrigin([0, 0]);
    this.group = group;
    group.appendChild(body);
    contentOwners.set(body, this);
    group
      .getRootRenderNode()
      .element()
      .setAttribute("data-sd-component", "composite");
  }
  onLayout(listener: () => void): () => void {
    const sources = [this.body, this.group];
    const geometry = new Set([
      "x",
      "y",
      "cx",
      "cy",
      "width",
      "height",
      "r",
      "rx",
      "ry",
      "x1",
      "y1",
      "x2",
      "y2",
      "d",
      "points",
      "text",
      "fontSize",
      "fontFamily",
      "translate",
      "rotate",
      "scale",
      "transformOrigin",
    ]);
    const keys = sources.map((source) =>
      Object.keys(source.getAttributes()).filter((key) => geometry.has(key)),
    );
    sources.forEach((source, index) => {
      for (const key of keys[index]) source.onAttributeChanged(key, listener);
    });
    return () =>
      sources.forEach((source, index) => {
        for (const key of keys[index])
          source.offAttributeChanged(key, listener);
      });
  }
  addContent(key: string | SDNode, content: SDNode, layout?: () => void): this {
    const existing = this.contents.get(key);
    const owner = contentOwners.get(content);
    const previousKey = [...this.contents].find(
      ([, node]) => node === content,
    )?.[0];
    if (owner && owner !== this)
      throw new Error(
        "Content already has an owner; detach it before adoption",
      );
    if (owner === this && previousKey === undefined)
      throw new Error("The primary body cannot also be adopted as content");
    for (
      let ancestor: SDNode | undefined = this.group;
      ancestor;
      ancestor = ancestor.getParent()
    )
      if (ancestor === content)
        throw new Error("Composite content cannot contain its ancestor");
    if (existing && existing !== content) this.removeContent(key);
    if (previousKey !== undefined && previousKey !== key)
      this.contents.delete(previousKey);
    this.bindings.get(content)?.();
    this.contents.set(key, content);
    contentOwners.set(content, this);
    const opacity = content.getOpacity();
    content.atStart(() => {
      this.group.appendChild(content);
      layout?.();
      if (owner !== this) content.setOpacity(0);
    });
    if (owner !== this) content.setOpacity(opacity);
    if (layout) {
      let updating = false;
      const update = () => {
        if (updating)
          throw new Error("Composite layout cannot mutate its source");
        updating = true;
        try {
          layout();
        } finally {
          updating = false;
        }
      };
      this.bindings.set(content, this.onLayout(update));
    }
    return this;
  }
  getContent(key: string | SDNode): SDNode | undefined {
    return this.contents.get(key);
  }
  removeContent(key: string | SDNode, exit = true): SDNode | undefined {
    const found =
      typeof key === "string"
        ? key
        : [...this.contents].find(([, content]) => content === key)?.[0];
    if (found === undefined) return;
    const content = this.contents.get(found);
    if (!content) return;
    this.bindings.get(content)?.();
    this.bindings.delete(content);
    this.contents.delete(found);
    contentOwners.delete(content);
    if (exit) content.exit();
    return content;
  }
  static release(content: SDNode): void {
    const owner = contentOwners.get(content);
    if (owner instanceof CompositeView) owner.removeContent(content, false);
  }
  remove(): void {
    for (const dispose of this.bindings.values()) dispose();
    this.bindings.clear();
    for (const content of this.contents.values()) contentOwners.delete(content);
    contentOwners.delete(this.body);
    this.contents.clear();
    this.group.exit();
  }
}
