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

`Math` renders MathJax (TeX source). `Text` is plain. Both own a presentation group so text and temporary morph glyphs share transforms and opacity. For low-level DOM inspection, the root can be a group rather than a `<text>` element.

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

Use `ArrayView({ values, startIndex, x, y })` for cells containing strings, numbers or unowned SDNode content. Use explicit `transferTo` for existing cells instead of adopting content owned by another container. `getCell(index)` retains identity and exposes `group`, `box`, `content`, and `label` (the current Text content, or undefined). `transferTo(index, target, destination?)` transfers the same cell and DOM to another array with the destination's cell size. Authoring data remains final during playback rollback.

`new ArrayPointer(array, { label, side: "above" | "below" }).setTarget(indexOrCell)` follows an index or a stable cell. Indices can address virtual boundary slots; an identity target hides when its cell leaves that array. `new ArrayBrace(array, { label }).setRange(first, last)` follows an index range. Both participate in array layout, use the current animation scope and exit with their owning array. `remove()` releases their subscriptions.

`CoordinatePlane({ x, y, width, height }).setViewBox(x, y, width, height)` uses mathematical coordinates. `plot(key, fn)` samples 128 finite segments and clips them to the view; `project(x, y)` converts data to scene coordinates. `new Focus().setTarget(nodeOrView)` records the target's authored geometry explicitly. These APIs use the shared Action timeline. Mathematical positive y translates upward for SVG and HTML controls. New nodes mount at the delay start for entry animation; reparenting existing nodes still commits at its endpoint.

Prefer the modern APIs for new animations. The explicit `sd.pmake` namespace is a limited archived-authoring entry used by `pnpm legacy unified` and the historical migration library, not the default creation API or a promise of full PMake compatibility.

### Explicit assignment boundaries

A setter outside node `startAnimate` / `endAnimate` records an instantaneous action. A setter between them interpolates with the node's delay, duration and easing. `endAnimate` ends authoring configuration; it does not play, wait or advance time. Set initial geometry before starting the animated property changes:

```ts
node.setX(100).setY(50).setOpacity(0);
node.startAnimate({ duration: 300 });
node.setOpacity(1);
node.endAnimate();
```

Drawing a line needs no special effect method:

```ts
line.setSourcePoint(100, 50).setTargetPoint(200, 50);
line.setStrokeDashArray([0, 100]);
line.startAnimate({ duration: 300 });
line.setStrokeDashArray([100, 0]);
line.endAnimate();
```

`sd.animate` explicitly supplies timing to the assignments in its synchronous callback. Linked attribute listeners inherit the triggering assignment's timing, including zero duration. Nested setup and sub-animations restore the exact previous local timing state and easing. Unrelated later assignments do not inherit it.

Reactive effects retain their actual changed dependencies' timing across an outer batch, through cached computed values and dynamic dependency branches. If one effect combines dependencies modified with different intervals or easing, an untimed visual output throws a timing conflict. Split the steps or explicitly configure the output node's timing; never assume last-write timing. `peek` and `untracked` reads do not contribute timing dependencies.

Use `CompositeView(body, targetGroup)` for a shape with owned content. Its `group` transforms/fades the whole component; `body` defines layout bounds. `addContent(key, node, layout)` initializes child layout at the interval start before fading, then binds future source changes with inherited timing. Update only the child inside a layout callback. Array cells and composites share content ownership checks. Array cells expose their common `frame`; auxiliary annotations attach there without changing the scalar content owner. Layout bounds exclude overflowing content; `getRenderBounds()` includes visible descendants for framing.

Composite transforms use a fixed local pivot, defaulting to `[0, 0]`. Named/percentage transform origins resolve to coordinates when assigned. Set a numeric pivot explicitly for an animation rather than relying on overflowing content to define a CSS transform box.

`CoordinatePlane.project` / `unproject` operate between data and group-local mathematical coordinates. Use `group.localToWorld` / `worldToLocal` across transformed frames. `setTicks(axis, number | [start,end,step])` updates the axis domain and projection together; `setAxisCrossing` controls zero/edge/center placement independently. Projected points keep their data coordinates as the view changes. Release managed points, curves or lines before adopting their nodes into another owner.

`plane.plot(key, fn)` fades by default; use the third argument `"draw"` for path-length drawing. `addLine(position, direction, ray, entrance)` clips infinite lines or rays to the data view. `setLine`, `setCurveFunction`, `setCurveSamples` and `refreshCurve` update the existing nodes on the shared timeline. Keep continuous curves in continuous subpaths so SVG stroke dashes do not restart per sample. Non-finite sampled points split branches.

Historical `sd.pmake` default parameters come from explicit source metadata through `withDefaults`, without changing global defaults or choosing an engine. Do not infer a source generation from whichever method happens to run first. New SDK authors should use explicit CoordinatePlane configuration.

`LabelView.setSource` retargets a label and replaces source subscriptions. A source may supply `getOpacity` separately from label opacity. `PresentationDrag` adds a temporary viewing offset without changing authored transforms or timeline history; dispose it to remove the offset. It is not a timeline editing API.

`node.atStart(node => node.setX(100))` is available for deliberate zero-duration setup inside an existing interval. Normal placement before `startAnimate` does not need it. Hidden ArrayPointer, ArrayBrace and Focus implement their entry lifecycle by explicitly placing their geometry before the root fades, as the original PMake components did; later visible target changes still interpolate. Rollback fades them out before restoring their hidden pose, and replay places them before fading again.

### Cell identity and transferable content

Cells retain their `id`, `group` and `box`. Text is an owned content node, like other shapes. `null` creates an empty cell; `content` is undefined in an empty cell. `label` aliases the current Text content and is undefined for empty cells or other content types. Do not retain `label` as a permanent slot across content replacement.

Use `swapContents(first, second)` or `source.transferContentTo(index, target, destination)` to move only the content between fixed cells. Use `takeContent` and `adoptContent` for explicit release/adoption. Content identity and DOM survive movement, rollback and replay; authoring data retains its final state. Normal `setValue` replaces content, fades the old node out and places the new one before fading it in. Current content transfers require translation-only ancestor groups and reject unsupported transforms before mutating ownership.

`LabelView` uses the shared AsideLayout's twelve mathematical-coordinate positions, and supports explicit math labels. Historical `sd.pmake` scripts keep their original `value()` content-handle semantics. Their Pointer t/b names describe pointing direction (located below/above), whereas the new ArrayPointer API uses explicit `side: "above" | "below"`.

`ArrayView.beginLayout()` / `endLayout()` defer layout notifications across a synchronous batch (nested calls supported). Model values, indices and bounds remain current; close the outer batch inside the intended animation interval. New cells initialize at their final positions before their opacity animation. Historical array `freeze` / `unfreeze` use this layout operation, not general reactive suspension. Historical `element(index)` preserves its facade identity within its owning array.

Subtext styling accepts an occurrence number or `"first"`, `"last"`, `"all"`. In formula mappings, plain substrings consume distinct unmatched occurrences; explicit `{ subtext, i }` selects a fixed occurrence and permits deliberate merge/copy mappings. Missing matches throw. Glyph fade paths retain their own transforms. Historical grouped `transformMath` and cross-object mappings remain separate unsupported capabilities.

Whole cells and cell contents have separate ownership operations: `ArrayView.takeCell(index)` / `insertCell(index, cell)` preserve frame/content identity, while `takeContent` / `adoptContent` move only the contents. Explicit whole-cell release/adoption preserves the on-screen start position and currently requires translation-only ancestors. `ownerOf(cell)` returns its authored array owner; released cells have none. Direct `transferTo` retains its endpoint reparenting behavior. Playback rollback restores visuals, not authored ownership.

The historical facade's modern text/shape getters and setters use local mathematical coordinates, while its old positional methods retain screen-y conversion. Modern Line object options use core coordinates directly. Scalar Text scale is normalized to a pair. Historical named/percentage shape origins resolve against primary geometry, not overflowing children. Cell facades follow identity across array owners.

### Explicit layout bounds and historical layout effects

`sd.LayoutGroup` aggregates child layout bounds by default. Call `setLayoutBox({ x, y, width, height })` to declare a finite, positive-size local mathematical viewport; overflowing children still contribute to visible framing, but do not resize that viewport. `getLayoutBox()` reads the declared box. Composite primary geometry remains the bounds source when no explicit viewport is declared.

Historical `sd.pmake.Group` accepts `layoutBox` in its options. The migration metadata binds the earlier 40×40 default explicitly; modern sources keep aggregate bounds. Historical Group/shape/cell/line composition uses the same shared components. Group containers normalize facade children to their owned core nodes.

Historical named `object.effect(name, callback)` tracks geometric position/size/center reads and ordinary opt-in reactive signals through the shared effect scheduler. It replaces an existing effect with the same name and is disposed with the object. Only getters implemented as tracked geometric reads establish geometry dependencies; do not assume arbitrary native getters are reactive. Setter internals do not subscribe to their own implementation reads. Derived writes inherit changed-input timing; conflicting timings require separate steps or explicit output timing. Group's explicit layout box prevents child-layout feedback from resizing the parent.
