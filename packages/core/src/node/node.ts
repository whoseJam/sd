import type { InterpKind } from "@/animate/interp";
import type { AABB } from "@/math/aabb";
import type { SDEasingFunction } from "@/math/easing-function";
import type { Filter } from "@/node/filter/filter";
import type { Group } from "@/node/other/group";
import type { RenderNode } from "@/renderer/render-node";

import { Action } from "@/animate/action";
import { Animate } from "@/animate/animate";
import { Context } from "@/animate/context";
import { Interp } from "@/animate/interp";
import {
  ParametricAction,
  type TweenBounds,
  type TweenFn,
} from "@/animate/parametric-action";
import { animationOptions, deferAttribute } from "@/animate/scope";
import { withAnimationTimings } from "@/animate/timing";
import { Window } from "@/animate/window";
import {
  aabbContainsPoint,
  aabbCorners,
  aabbFromCorners,
  inverseTransformPoint,
  originPointIn,
  composeTransform,
  transformPoint,
} from "@/math/aabb";
import { EasingFunction as T } from "@/math/easing-function";
import { batch } from "@/reactive/state";

export type Percent = `${number}%`;
export type NumberOrPercent = number | Percent;
type XLocationString = "left" | "center" | "right";
type YLocationString = "top" | "center" | "bottom";
type XLocation = NumberOrPercent | XLocationString;
type YLocation = NumberOrPercent | YLocationString;
export type TransformOrigin = [XLocation, YLocation];

export type { AABB } from "@/math/aabb";

type AttributeListener = (vn: any, vo: any) => void;

// Reactive attribute shape. Each reactive field is stored on `this.attributes`
// (not as a direct instance field) and exposed via getter/setter pairs.
// Subclasses widen this type via `declare attributes: SDNodeAttributes & { ... }`
// so their own reactive fields (cx, cy, r, x, y, d, text, ...) become
// first-class typed keys for triggerAttributeChanged / on*Changed.
export type SDNodeAttributes = {
  opacity: number;
  scale: [number, number];
  rotate: number;
  translate: [number, number];
  transformOrigin: TransformOrigin;
};

// Structural read of a subclass's widened attributes shape. Used in place of
// `this["attributes"]`, which TS rejects (TS4105) because `attributes` is
// protected and direct indexed access through a type parameter is disallowed.
// `infer` extracts the shape at the type-system level without triggering the
// visibility check.
type AttrsOf<T> = T extends { attributes: infer A } ? A : SDNodeAttributes;

export abstract class SDNode {
  nodeId: number;
  protected parent: Group | Filter | undefined = undefined;
  protected renderer: RenderNode | undefined = undefined;
  protected foreign?: RenderNode;
  frame: number = -1;
  // delayMs / durationMs collide with the delay() / duration() methods if
  // named the same; the methods stay because they're the public API.
  protected delayMs: number = 0;
  protected durationMs: number = 0;
  protected subAnimates: Array<Context> = [];
  protected timingFunction: ((t: number) => number) | undefined = undefined;
  protected ready: boolean = false;
  private hasLocalAnimation = false;
  private exitCallback?: (node: this) => void;
  protected attributes: SDNodeAttributes = {
    opacity: 1,
    scale: [1, 1],
    rotate: 0,
    translate: [0, 0],
    transformOrigin: ["50%", "50%"],
  };
  private listeners: { [key: string]: Array<AttributeListener> };
  private static authoringListeners = new Set<() => void>();
  static observeAuthoring(listener: () => void): () => void {
    this.authoringListeners.add(listener);
    return () => {
      this.authoringListeners.delete(listener);
    };
  }
  static NODE_ID = 0;
  constructor() {
    this.nodeId = ++SDNode.NODE_ID;
    this.listeners = {};
  }

  getRootRenderNode(): RenderNode {
    if (this.foreign) return this.foreign;
    return this.renderer;
  }

  getParent(): Group | Filter | undefined {
    return this.parent;
  }

  /** Called by Group and Filter when adopting or releasing this node. */
  setParent(parent: Group | Filter | undefined): void {
    this.parent = parent;
    if (SDNode.authoringListeners.size)
      withAnimationTimings(
        [
          {
            delay: this.delay(),
            duration: this.duration(),
            easing: T.toEasingFunction(this.getTimingFunction()),
          },
        ],
        () =>
          batch(() => {
            for (const listener of SDNode.authoringListeners) listener();
          }),
      );
  }

  getAttributes(): SDNodeAttributes {
    return this.attributes;
  }

  getTimingFunction(): ((t: number) => number) | undefined {
    return this.hasLocalAnimation || !animationOptions()
      ? this.timingFunction
      : T.toEasingFunction(animationOptions().easing);
  }

  startSubAnimate() {
    const context = new Context(this, this.captureAnimationTiming());
    this.subAnimates.push(context);
    return this;
  }

  subAnimate(l: number, r: number) {
    const context = this.subAnimates[this.subAnimates.length - 1];
    context.till(l, r);
    return this;
  }
  endSubAnimate() {
    const context = this.subAnimates.pop();
    context.recover();
    return this;
  }

  startAnimate(args?: {
    delay?: number;
    duration?: number;
    easing?: SDEasingFunction;
  }) {
    this.hasLocalAnimation = true;
    this.delayMs = args?.delay ?? 0;
    this.durationMs = args?.duration ?? 300;
    this.timingFunction = T.toEasingFunction(args?.easing);
    return this;
  }

  private captureAnimationTiming(): () => void {
    const saved = {
      hasLocalAnimation: this.hasLocalAnimation,
      delay: this.delayMs,
      duration: this.durationMs,
      timing: this.timingFunction,
    };
    return () => {
      this.hasLocalAnimation = saved.hasLocalAnimation;
      this.delayMs = saved.delay;
      this.durationMs = saved.duration;
      this.timingFunction = saved.timing;
    };
  }

  /** Records synchronous setup at the start of this node's current interval. */
  atStart(changes: (node: this) => void): this {
    const restore = this.captureAnimationTiming();
    this.startAnimate({ delay: this.delay(), duration: 0 });
    try {
      const result: unknown = withAnimationTimings(
        [
          {
            delay: this.delay(),
            duration: 0,
            easing: this.getTimingFunction(),
          },
        ],
        () => changes(this),
      );
      if (
        result &&
        typeof result === "object" &&
        typeof Reflect.get(result, "then") === "function"
      )
        throw new TypeError("atStart() requires synchronous changes");
    } finally {
      restore();
    }
    return this;
  }

  /**
   * Finalizes and applies the current animation sequence.
   * - Call this method after configuring properties with `startAnimate()` to finish the animation.
   * @returns The current component instance for method chaining.
   */
  endAnimate(): this {
    this.hasLocalAnimation = false;
    this.delayMs = 0;
    this.durationMs = 0;
    this.timingFunction = undefined;
    return this;
  }

  /**
   * Parametric animation: fn(t) is called each frame with t in [0, 1].
   * Unlike startAnimate's [from, to] interpolation, the curve can follow any
   * shape (circle, bezier, lissajous) without being split into N short actions.
   * @param options.bounds World-space bbox the entity sweeps mid-tween; only
   * needed when fn(0.5) falls outside the bbox implied by fn(0) and fn(1).
   * @returns The current component instance for method chaining.
   */
  tween(options: {
    delay?: number;
    duration: number;
    easing?: SDEasingFunction;
    bounds?: TweenBounds;
    fn: TweenFn;
  }): this {
    const delay = options.delay ?? 0;
    const duration = options.duration;
    const timing = T.toEasingFunction(options.easing);
    const finalValues = options.fn(1);
    const attrs = Object.keys(finalValues);
    Object.assign(this.attributes, finalValues);
    Animate.pushParametric(
      new ParametricAction(
        delay,
        delay + duration,
        this,
        this.getRootRenderNode(),
        attrs,
        options.fn,
        timing,
        options.bounds,
      ),
    );
    return this;
  }

  /**
   * Gets the delay of current animation sequence.
   * This method returns the time offset from the animation's start time.
   * @returns The delay duration in milliseconds.
   */
  delay() {
    return this.hasLocalAnimation
      ? this.delayMs
      : (animationOptions()?.delay ?? this.delayMs);
  }

  /**
   * Gets the duration of current animation sequence.
   */
  duration() {
    return this.hasLocalAnimation
      ? this.durationMs
      : animationOptions()
        ? (animationOptions().duration ?? 300)
        : this.durationMs;
  }

  /**
   * Removes this component from the scene.
   * @returns The current component instance for method chaining.
   */
  remove(): this {
    this.getRootRenderNode().remove();
    this.parent?.untrackChild(this);
    this.setParent(undefined);
    return this;
  }

  onExit(callback: ((node: this) => void) | null | false | undefined): this {
    this.exitCallback = callback || undefined;
    return this;
  }

  exit(): this {
    if (this.exitCallback) this.exitCallback(this);
    else this.setOpacity(0);
    return this.remove();
  }

  // No-op on the base class; Group overrides to splice from its nodes[]
  // list. Putting the hook here avoids node.ts importing Group (circular)
  // and means SDNode.remove() doesn't have to type-check the parent.
  untrackChild(_child: SDNode): void {}

  raise() {
    this.getRootRenderNode().raise();
    return this;
  }

  lower() {
    this.getRootRenderNode().lower();
    return this;
  }

  renderAttribute(renderer: RenderNode, key: string, value: any) {
    renderer.setAttribute(key, value);
  }

  get opacity(): number {
    return this.attributes.opacity;
  }

  set opacity(v: number) {
    this.triggerAttributeChanged(
      this.getRootRenderNode(),
      "opacity",
      v,
      this.attributes.opacity,
      Interp.numberInterp,
    );
  }

  getOpacity(): number {
    return this.opacity;
  }

  setOpacity(opacity: number): this {
    this.opacity = opacity;
    return this;
  }

  onOpacityChanged(listener: (vn: number, vo: number) => void): this {
    return this.onAttributeChanged("opacity", listener);
  }

  offOpacityChanged(listener: (vn: number, vo: number) => void): this {
    return this.offAttributeChanged("opacity", listener);
  }

  // Local: untransformed authoring frame.
  // World: after walking this node's transform up the parent chain.
  // Subclasses implement getLocalBox; everything else derives from it.
  abstract getLocalBox(): AABB;

  getLocalX(): number {
    return this.getLocalBox().x;
  }

  getLocalY(): number {
    return this.getLocalBox().y;
  }

  getLocalWidth(): number {
    return this.getLocalBox().width;
  }

  getLocalHeight(): number {
    return this.getLocalBox().height;
  }

  getLocalCenterX(): number {
    const b = this.getLocalBox();
    return b.x + b.width / 2;
  }
  getLocalCx(): number {
    return this.getLocalCenterX();
  }

  getLocalCenterY(): number {
    const b = this.getLocalBox();
    return b.y + b.height / 2;
  }
  getLocalCy(): number {
    return this.getLocalCenterY();
  }

  getLocalCenter(): [number, number] {
    return [this.getLocalCenterX(), this.getLocalCenterY()];
  }

  getLocalMaxX(): number {
    const b = this.getLocalBox();
    return b.x + b.width;
  }
  getLocalMx(): number {
    return this.getLocalMaxX();
  }

  getLocalMaxY(): number {
    const b = this.getLocalBox();
    return b.y + b.height;
  }
  getLocalMy(): number {
    return this.getLocalMaxY();
  }

  getWorldAABB(): AABB {
    let corners = aabbCorners(this.getLocalBox());
    let node: SDNode | undefined = this;
    while (node) {
      const t = composeTransform(node.getLocalBox(), node.attributes);
      corners = corners.map((c) => transformPoint(c, t));
      node = node.parent;
    }
    return aabbFromCorners(corners);
  }

  getParentAABB(): AABB {
    const box = this.getLocalBox();
    const transform = composeTransform(box, this.attributes);
    return aabbFromCorners(
      aabbCorners(box).map((point) => transformPoint(point, transform)),
    );
  }
  getTransformOriginPoint(
    origin = this.attributes.transformOrigin,
  ): [number, number] {
    return originPointIn(this.getLocalBox(), origin);
  }
  getRenderBounds(): AABB | undefined {
    return this.getOpacity() === 0 ? undefined : this.getWorldAABB();
  }

  worldToLocal(p: [number, number]): [number, number] {
    const chain: Array<SDNode> = [];
    let node: SDNode | undefined = this;
    while (node) {
      chain.push(node);
      node = node.parent;
    }
    let q = p;
    for (let i = chain.length - 1; i >= 0; i--) {
      const n = chain[i];
      const t = composeTransform(n.getLocalBox(), n.attributes);
      q = inverseTransformPoint(q, t);
    }
    return q;
  }
  localToWorld(point: [number, number]): [number, number] {
    let result = point;
    for (let node: SDNode | undefined = this; node; node = node.parent) {
      result = transformPoint(
        result,
        composeTransform(node.getLocalBox(), node.attributes),
      );
    }
    return result;
  }

  /**
   * Broad-phase reject on world AABB, then per-shape local test.
   * Default is local AABB containment; Ellipse, Polygon, and Path override.
   */
  containsPoint(p: [number, number]): boolean {
    if (!aabbContainsPoint(this.getWorldAABB(), p)) return false;
    return this.containsLocalPoint(this.worldToLocal(p));
  }

  protected containsLocalPoint(p: [number, number]): boolean {
    return aabbContainsPoint(this.getLocalBox(), p);
  }

  get scale(): [number, number] {
    return this.attributes.scale;
  }

  set scale(v: [number, number]) {
    this.triggerAttributeChanged(
      this.getRootRenderNode(),
      "scale",
      v,
      this.attributes.scale,
      Interp.vectorInterp,
    );
  }

  setScale(scale: number): this;
  setScale(sx: number, sy: number): this;
  setScale(s: [number, number]): this;
  setScale(sx: number | [number, number], sy?: number): this {
    if (Array.isArray(sx)) return this.setScale(sx[0], sx[1]);
    if (sy === undefined) return this.setScale(sx, sx);
    this.scale = [sx, sy];
    return this;
  }

  getScale(): [number, number] {
    return this.scale;
  }

  onScaleChanged(
    listener: (vn: [number, number], vo: [number, number]) => void,
  ): this {
    return this.onAttributeChanged("scale", listener);
  }

  offScaleChanged(
    listener: (vn: [number, number], vo: [number, number]) => void,
  ): this {
    return this.offAttributeChanged("scale", listener);
  }

  get rotate(): number {
    return this.attributes.rotate;
  }

  set rotate(v: number) {
    this.triggerAttributeChanged(
      this.getRootRenderNode(),
      "rotate",
      v,
      this.attributes.rotate,
      Interp.numberInterp,
    );
  }

  setRotate(rotate: number): this {
    this.rotate = rotate;
    return this;
  }

  setRotation(rotation: number): this {
    return this.setRotate(rotation);
  }

  onRotateChanged(listener: (vn: number, vo: number) => void): this {
    return this.onAttributeChanged("rotate", listener);
  }

  offRotateChanged(listener: (vn: number, vo: number) => void): this {
    return this.offAttributeChanged("rotate", listener);
  }

  get translate(): [number, number] {
    return this.attributes.translate;
  }

  set translate(v: [number, number]) {
    this.triggerAttributeChanged(
      this.getRootRenderNode(),
      "translate",
      v,
      this.attributes.translate,
      Interp.vectorInterp,
    );
  }

  setTranslate(dx: number, dy: number): this;
  setTranslate(d: [number, number]): this;
  setTranslate(dx: number | [number, number], dy?: number): this {
    if (Array.isArray(dx)) return this.setTranslate(dx[0], dx[1]);
    this.translate = [dx, dy];
    return this;
  }

  onTranslateChanged(
    listener: (vn: [number, number], vo: [number, number]) => void,
  ) {
    return this.onAttributeChanged("translate", listener);
  }

  offTranslateChanged(
    listener: (vn: [number, number], vo: [number, number]) => void,
  ) {
    return this.offAttributeChanged("translate", listener);
  }

  get transformOrigin(): TransformOrigin {
    return this.attributes.transformOrigin;
  }

  set transformOrigin(v: TransformOrigin) {
    this.triggerAttributeChanged(
      this.getRootRenderNode(),
      "transformOrigin",
      v,
      v.every((coordinate) => typeof coordinate === "number")
        ? this.getTransformOriginPoint()
        : this.attributes.transformOrigin,
      v.every((coordinate) => typeof coordinate === "number")
        ? Interp.vectorInterp
        : undefined,
    );
  }

  setTransformOrigin(x: XLocation, y: YLocation): this;
  setTransformOrigin(origin: TransformOrigin): this;
  setTransformOrigin(x: XLocation | TransformOrigin, y?: YLocation) {
    if (Array.isArray(x)) return this.setTransformOrigin(x[0], x[1]);
    this.transformOrigin = [x, y];
    return this;
  }

  getTransformOrigin(): TransformOrigin {
    return this.transformOrigin;
  }

  onTransformOriginChanged(
    listener: (
      vn: [NumberOrPercent, NumberOrPercent],
      vo: [NumberOrPercent, NumberOrPercent],
    ) => void,
  ) {
    return this.onAttributeChanged("transformOrigin", listener);
  }

  offTransformOriginChanged(
    listener: (
      vn: [NumberOrPercent, NumberOrPercent],
      vo: [NumberOrPercent, NumberOrPercent],
    ) => void,
  ) {
    return this.offAttributeChanged("transformOrigin", listener);
  }

  /**
   * Makes this component appear.
   *
   * This component must be animated currently.
   * @returns The current component instance for method chaining.
   * @example
   * // Makes a component appear.
   * node.startAnimate().appear().endAnimate();
   */
  appear() {
    return this.startSubAnimate() // opacity from 0 to 1
      .subAnimate(0, 0)
      .setOpacity(0)
      .subAnimate(0, 1)
      .setOpacity(1)
      .endSubAnimate();
  }

  /**
   * Makes this component disappear.
   *
   * This component must be animated currently.
   * @returns The current component instance for method chaining.
   * @example
   * // Makes a component disappear.
   * node.startAnimate().disappear().endAnimate();
   */
  disappear() {
    return this.startSubAnimate() // opacity from 1 to 0
      .subAnimate(0, 0)
      .setOpacity(1)
      .subAnimate(0, 1)
      .setOpacity(0)
      .endSubAnimate();
  }

  /**
   * Makes this component zoom in from scale 0 to 1.
   *
   * This component must be animated currently.
   * @returns The current component instance for method chaining.
   * @example
   * // Makes a component zoom in.
   * node.startAnimate().zoomIn().endAnimate();
   */
  zoomIn() {
    return this.startSubAnimate() // scale from 0 to 1
      .subAnimate(0, 0)
      .setTransformOrigin(this.getLocalCenter())
      .setScale(0)
      .subAnimate(0, 1)
      .setScale(1)
      .endSubAnimate();
  }

  /**
   * Makes this component zoom out from scale 1 to 0.
   *
   * This component must be animated currently.
   * @returns The current component instance for method chaining.
   * @example
   * // Makes a component zoom out.
   * node.startAnimate().zoomOut().endAnimate();
   */
  zoomOut() {
    return this.startSubAnimate() // scale from 1 to 0
      .subAnimate(0, 0)
      .setTransformOrigin(this.getLocalCenter())
      .setScale(1)
      .subAnimate(0, 1)
      .setScale(0)
      .endSubAnimate();
  }

  /**
   * Makes this component fade in by gradually increasing opacity from 0 to 1.
   *
   * This component must be animated currently.
   * @returns The current component instance for method chaining.
   * @example
   * // Makes a component fade in.
   * node.startAnimate().fadeIn().endAnimate();
   */
  fadeIn() {
    return this.appear();
  }

  /**
   * Makes this component fade out by gradually decreasing opacity from 1 to 0.
   *
   * This component must be animated currently.
   * @returns The current component instance for method chaining.
   * @example
   * // Makes a component fade out.
   * node.startAnimate().fadeOut().endAnimate();
   */
  fadeOut() {
    return this.disappear();
  }

  onAttributeChanged(key: string, listener: AttributeListener) {
    if (!this.listeners[key]) this.listeners[key] = [];
    this.listeners[key].push(listener);
    return this;
  }

  offAttributeChanged(key: string, listener: AttributeListener) {
    const index = this.listeners[key].indexOf(listener);
    if (index !== -1) this.listeners[key].splice(index, 1);
    return this;
  }

  protected triggerAttributeChanged<K extends keyof AttrsOf<this> & string>(
    object: RenderNode | undefined,
    key: K,
    vn: AttrsOf<this>[K],
    vo: AttrsOf<this>[K],
    interp?: InterpKind<AttrsOf<this>[K]>,
  ): this {
    const delay = this.delay();
    const duration = this.duration();
    const timing = this.getTimingFunction();
    (this.attributes as AttrsOf<this>)[key] = vn;
    if (interp && Window.SHOULD_INTERP) {
      deferAttribute(this, key, vo, delay, duration, (source) =>
        Animate.push(
          new Action(
            delay,
            delay + duration,
            source,
            vn,
            interp(object, key),
            timing,
            this,
            key,
          ),
        ),
      );
    } else if (object) this.renderAttribute(object, key, vn);
    if (this.listeners[key]?.length || SDNode.authoringListeners.size)
      withAnimationTimings(
        [{ delay, duration, easing: T.toEasingFunction(timing) }],
        () =>
          batch(() => {
            for (const listener of this.listeners[key] ?? []) listener(vn, vo);
            for (const listener of SDNode.authoringListeners) listener();
          }),
      );
    return this;
  }
}

type AnyFunction = (...args: any[]) => any;
export type SDNodeWithColor = SDNode & { color: AnyFunction };
export type SDNodeWithDrop = SDNode & { drop: AnyFunction };
export type SDNodeWithIntValue = SDNode & { intValue: AnyFunction };
export type SDNodeWithText = SDNode & { text: AnyFunction };
export type SDNodeWithValue = SDNode & { value: AnyFunction };
export type SDNodeWithValueFromExist = SDNode & { valueFromExist: AnyFunction };
export type SDNodeWithRadius = SDNode & { r: AnyFunction };
