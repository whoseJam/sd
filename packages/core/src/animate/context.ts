import type { SDNode } from "@/node/node";

export class Context {
  target: SDNode;
  start: number;
  duration: number;
  private easing: ReturnType<SDNode["getTimingFunction"]>;
  constructor(
    target: SDNode,
    private restore: () => void,
  ) {
    this.target = target;
    this.start = target.delay();
    this.duration = target.duration();
    this.easing = target.getTimingFunction();
  }

  till(l: number, r: number) {
    this.target.startAnimate({
      delay: this.start + this.duration * l,
      duration: this.duration * (r - l),
      easing: this.easing,
    });
  }

  recover() {
    this.restore();
  }
}
