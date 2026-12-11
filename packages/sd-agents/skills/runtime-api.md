---
title: sd runtime API reference
trigger: Use when calling any sd.X identifier in a deck animation file, looking up the public surface of @whosejam/sd, choosing between Node subclasses, or picking a layout class from the layout() factory.
priority: high
---

# sd runtime API

Everything in this skill is reachable via `import * as sd from "@whosejam/sd"`. The meta-package re-exports all of `@whosejam/sd-core` flat plus the `layout()` factory from `@whosejam/sd-layout`.

## Structural views and explicit reactivity

`sd.ArrayView`, `sd.GraphView`, and `sd.TreeView` manage common structures using the same primitive nodes and timeline. Array `swap` moves stable cells; `setValue` changes the value in a cell. Tree `reroot` keeps node identity; use `addChild` / `removeLeaf` for valid tree edits. `getCell`, `getNode`, and `getEdge` expose primitives for styling. Graph geometry changes go through `moveNode` so labels and incident lines update together. Self-loops and parallel edges need custom paths.

Use `sd.reactive` for opt-in plain object / array state, or `sd.signal` and `sd.computed` for derived values. `sd.effect` returns a disposer. `sd.animate({ duration, delay, easing }, () => { ... })` batches synchronous changes and schedules resulting visual updates on the normal SD timeline. Use `sd.batch` for multiple data changes without choosing animation timing; use `sd.untracked` for reads that should not subscribe. Put `await sd.pause()` between animate calls, never inside them.

This is authoring state: P restores the picture, while JS variables and reactive state retain their authored values. Do not use model data to query the current displayed frame. Explicit node `startAnimate` timing overrides the surrounding animate scope. The `fusion-structures` example demonstrates swaps, rerooting and graph motion.

Structural view removals use `node.exit()`: opacity fades from its current value to zero over the active timing, then the render node detaches. Use `node.onExit(exiting => { exiting.setOpacity(0).setScale(0.8); })` to customize synchronous exit actions; `onExit(null)` restores the default. Array cells expose their group; whole views expose `view.group`. Record exits inside `sd.animate` or node `startAnimate` so they have a nonzero duration. The hook runs once when authoring; rollback and replay reuse the recorded fade and structural actions. Low-level `node.remove()` remains a structural operation.

## Root canvas and lifecycle

```ts
const svg = sd.svg();            // root canvas, math y-up
sd.main(async () => { ... });    // entry: runs the animation
await sd.pause();                // semantic beat between steps
```

`sd.main` registers an animation that the host (`<sd-animation>`) drives. Within `main`, every `await sd.pause()` is one step the viewer advances with N.

## Palette and easings

```ts
const C = sd.color();
const E = sd.easing();

C.steelBlue; // SDColor: named palette entries
C.muted; // semantic groups
E.easeOut; // named curves
E.easeInOut;
E.linear;
```

By deck convention `sd.color()` is bound to `C` and `sd.easing()` to `E`.

Never reach for hex literals or string easing names. The factories exist so a deck stays visually coherent.

## Nodes

All visual primitives inherit from `SDNode`. Every node has a parent set via constructor (`{ targetNode: svg }`), is positioned with `setCx` / `setCy` (math-y-up coordinates), has `startAnimate()` / `endAnimate()` to wrap a transition, and chains setters (every setter returns `this`).

### Shapes

```
sd.Rect       sd.Circle     sd.Ellipse
sd.Polygon    sd.Image
```

Example:

```ts
const rectangle = new sd.Rect({ targetNode: svg, x: 0, y: 0, w: 100, h: 50 })
  .setStrokeWidth(2)
  .setFill(C.steelBlue);
```

`Rect`'s `y` is the bottom edge (math y-up).

### Paths

```
sd.Line       sd.Polyline    sd.Path    sd.PathPen
```

`PathPen` is the imperative drawing API: `pen.moveTo(...).lineTo(...).curveTo(...)` etc. `Path` is the data-driven version (give it the final path string).

### Text

```
sd.Text       sd.Math
```

`Math` renders MathJax (TeX source). `Text` is plain.

### Controls (interactive demos)

```
sd.Button    sd.Input    sd.Slider
```

Used in interactive figures; rarely needed in a normal deck.

### Filters and effects

```
sd.Filter           sd.GaussianBlur    sd.DropShadow
sd.ColorMatrix      sd.Offset          sd.Composite       sd.Blend
sd.Marker           // <marker> definition for arrowheads etc.
```

### Containers

```
sd.Group            // group of nodes, transformed together
sd.Caption          // labeled enclosure
```

## Animation primitives

```
sd.Animate          // low-level: one animated property over a duration
sd.Action           // a callable that records intent
sd.Window           // stage/timeline window
sd.CONTINUE_STAGE   // sentinel: keep current stage
```

Most decks don't construct these directly. The high-level pattern is `node.startAnimate().setX(...).endAnimate()`. Reach for `Animate` directly only when you need a custom interpolator.

## Math utilities

```
sd.Vector / sd.vec(x, y)     // 2D vector type + constructor
sd.mapTo                     // linear remap helper
sd.rand                      // seeded random
```

## Layout factory

```ts
const L = sd.layout();
const grid = new L.GridLayout(...);
```

By deck convention `sd.layout()` is bound to `L`.

The `layout()` factory returns a bag of layout classes. Pick one by intent:

```
ArrayLayout    StackLayout    PileLayout              // 1D arrangements
BezierLayout   CurveLayout    VHBezierLayout          // smooth curves
BraceLayout                                           // mathematical brace
GridLayout                                            // 2D grid
TinyGraphLayout    GridGraphLayout    DAGLayout       // graph drawing
BipartiteGraphLayout
CenterLayout         + CenterContentFitLayout,        // centered, optionally sized to fit content
                       CenterRectContentFitLayout,
                       CenterCircleContentFitLayout,
                       CenterEllipseContentFitLayout
AsideLayout                                           // node beside another node
BackgroundLayout    CircleBackgroundLayout            // node wrapping another node
```

Most algorithm decks lean heavily on `GridLayout` (for tables / arrays) and the graph layouts (`DAGLayout` for `dagre`-driven arrangement).

## Utility

```
sd.init / sd.inter / sd.make1d / sd.make2d / sd.loopUpdate
sd.input            // stdin-style read for interactive demos
sd.trim
sd.device           // device-info object
```

## Type exports

For consumers needing explicit types:

```
sd.SDNode           sd.SDNodeWithRadius
sd.BoxNode          sd.SizedBoxNode
sd.SDColor          sd.SDHEXColor       sd.SDRGBColor
sd.SDRGBAColor      sd.SDPacketColor    sd.SDLiteralColor
sd.SDAllColor
```

## Shared structural components

Use `ArrayView({ values, startIndex, x, y })` for cells containing strings, numbers or unowned SDNode content. Use explicit `transferTo` for existing cells instead of adopting content owned by another container. `getCell(index)` retains identity and exposes `group`, `box`, `label` (the text slot) and `content`. `transferTo(index, target, destination?)` transfers the same cell and DOM to another array with the destination's cell size. Authoring data remains final during playback rollback.

`new ArrayPointer(array, { label, side: "above" | "below" }).setTarget(indexOrCell)` follows an index or a stable cell. Indices can address virtual boundary slots; an identity target hides when its cell leaves that array. `new ArrayBrace(array, { label }).setRange(first, last)` follows an index range. Both participate in array layout, use the current animation scope and exit with their owning array. `remove()` releases their subscriptions.

`CoordinatePlane({ x, y, width, height }).setViewBox(x, y, width, height)` uses mathematical coordinates. `plot(key, fn)` samples 128 finite segments and clips them to the view; `project(x, y)` converts data to scene coordinates. `new Focus().setTarget(nodeOrView)` records the target's authored geometry explicitly. These APIs use the shared Action timeline. Mathematical positive y translates upward for SVG and HTML controls. New nodes mount at the delay start for entry animation; reparenting existing nodes still commits at its endpoint.

Prefer the modern APIs for new animations. The explicit `sd.pmake` namespace is a limited archived-authoring entry used by `pnpm legacy unified` for three verified historical samples, not the default creation API or a promise of full PMake compatibility.

### Instantaneous setup before a fade

For a hidden node, place its geometry at the animation start separately from its opacity transition:

```ts
sd.animate({ duration: 300 }, () => {
  node.atStart((node) => node.setX(100).setY(50));
  node.setOpacity(1);
});
```

`atStart` records zero-duration changes for that node at the current interval's delay, then restores its previous timing, including on error. The callback must be synchronous; other nodes need their own explicit timing. Deferred reactive effects are outside this node-local override. Different timing intervals on the same property remain separate timeline instructions. Hidden ArrayPointer, ArrayBrace and Focus components place their geometry before fading; later visible target changes still interpolate. Rollback fades them out before restoring their hidden pose, and replay places them before fading again.
