import { SDNode } from "@/node/node";
import { RenderNode } from "@/renderer/render-node";

export abstract class SDHTMLNode extends SDNode {
  private renderedY = 0;
  renderAttribute(renderer: RenderNode, key: string, value: unknown) {
    if (renderer === this.foreign) {
      if (key === "translate") {
        const [x, y] = value as [number, number];
        renderer.setAttribute(key, [x, -y]);
        return;
      }
      if (key === "y") {
        this.renderedY = Number(value);
        renderer.setAttribute(
          key,
          -(Number(value) + this.getLocalBox().height),
        );
        return;
      }
      if (key === "height") {
        (this.attributes as Record<string, unknown>).height = value;
        renderer.setAttribute(key, value);
        renderer.setAttribute("y", -(this.renderedY + Number(value)));
        return;
      }
    }
    super.renderAttribute(renderer, key, value);
  }
  /**
   * Creates an HTML node wrapped in a foreignObject element.
   * @param label - The HTML element tag name
   * @param attributes - Additional attributes to apply to the HTML element
   * @returns The created RenderNode
   */
  protected createHTMLNode(
    label: string,
    attributes: Record<string, any> = {},
  ): [RenderNode, RenderNode] {
    Object.assign(this, attributes);
    const foreign = RenderNode.createRenderNode(
      this,
      undefined,
      "foreignObject",
    );
    this.renderedY = attributes.y;
    foreign.setAttribute("x", attributes.x);
    foreign.setAttribute("y", -(attributes.y + attributes.height));
    foreign.setAttribute("width", attributes.width);
    foreign.setAttribute("height", attributes.height);
    foreign.setAttribute("display", "flex");
    foreign.setAttribute("justify-content", "center");
    foreign.setAttribute("align-items", "center");
    const object = RenderNode.createRenderNode(this, foreign, label);
    object.setAttribute("width", "95%");
    object.setAttribute("height", "95%");
    for (const key in attributes) object.setAttribute(key, attributes[key]);
    return [foreign, object];
  }
}
