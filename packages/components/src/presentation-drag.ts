import type { SDNode } from "@whosejam/sd-core";

export class PresentationDrag {
  private pointer?: number;
  private previous?: [number, number];
  private offset: [number, number] = [0, 0];
  private readonly element: SVGElement;
  private readonly previousTouchAction: string;
  private readonly previousTranslate: string;

  constructor(
    node: SDNode,
    private options: {
      canStart?: () => boolean;
      constrain?: (dx: number, dy: number) => [number, number];
    } = {},
  ) {
    const element = node.getRootRenderNode().element();
    if (!(element instanceof SVGElement))
      throw new TypeError("Presentation drag requires an SVG element");
    this.element = element;
    this.previousTouchAction = element.style.touchAction;
    this.previousTranslate = element.style.translate;
    if (this.previousTranslate && this.previousTranslate !== "none")
      throw new Error("Presentation drag requires an unused CSS translate");
    element.style.touchAction = "none";
    element.setAttribute("data-sd-interactive-drag", "true");
    element.addEventListener("pointerdown", this.down);
    element.addEventListener("pointermove", this.move);
    element.addEventListener("pointerup", this.up);
    element.addEventListener("pointercancel", this.up);
    element.addEventListener("lostpointercapture", this.up);
  }
  private point(event: PointerEvent): [number, number] {
    const parent = this.element.parentElement;
    if (!(parent instanceof SVGGraphicsElement))
      throw new TypeError("Presentation drag requires an SVG graphics parent");
    const matrix = parent.getScreenCTM();
    if (!matrix) throw new Error("Cannot drag an unmounted SVG element");
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(
      matrix.inverse(),
    );
    return [point.x, -point.y];
  }
  private readonly down = (event: PointerEvent) => {
    if (event.button !== 0 || this.pointer !== undefined) return;
    if (this.options.canStart && !this.options.canStart()) return;
    this.previous = this.point(event);
    this.pointer = event.pointerId;
    this.element.setPointerCapture(event.pointerId);
    event.preventDefault();
  };
  private readonly move = (event: PointerEvent) => {
    if (event.pointerId !== this.pointer || !this.previous) return;
    if (this.options.canStart && !this.options.canStart()) {
      this.cancel();
      return;
    }
    const point = this.point(event);
    let delta: [number, number] = [
      point[0] - this.previous[0],
      point[1] - this.previous[1],
    ];
    this.previous = point;
    if (this.options.constrain) delta = this.options.constrain(...delta);
    if (!delta.every(Number.isFinite))
      throw new RangeError("Drag delta must be finite");
    this.offset = [this.offset[0] + delta[0], this.offset[1] + delta[1]];
    // CSS translate is a presentation offset independent of authored transforms.
    this.element.style.translate = `${this.offset[0]}px ${-this.offset[1]}px`;
  };
  private readonly up = (event: PointerEvent) => {
    if (event.pointerId === this.pointer) this.cancel();
  };
  cancel(): void {
    const pointer = this.pointer;
    this.pointer = undefined;
    this.previous = undefined;
    if (pointer !== undefined && this.element.hasPointerCapture(pointer))
      this.element.releasePointerCapture(pointer);
  }
  dispose(): void {
    this.cancel();
    this.element.removeEventListener("pointerdown", this.down);
    this.element.removeEventListener("pointermove", this.move);
    this.element.removeEventListener("pointerup", this.up);
    this.element.removeEventListener("pointercancel", this.up);
    this.element.removeEventListener("lostpointercapture", this.up);
    this.element.removeAttribute("data-sd-interactive-drag");
    this.element.style.touchAction = this.previousTouchAction;
    this.element.style.translate = this.previousTranslate;
  }
}
