# Historical migration batch

This batch extends the original three unified examples into a reproducible library inventory and playback pipeline. All migrated scripts use the current SD kernel through the explicit `sd.pmake` authoring facade. Archived algorithms and their imported source files remain unchanged and are checked against original Git blobs.

## Status receipt

The committed `historical-migration-ledger.json` is a receipt for this batch, not a live claim about subsequent engine revisions. The generated `dist/unified/library/migration.json` is the local working report. Evidence is invalidated when the engine SHA-256, source blob, complete imported input closure, or declared authoring defaults change. Raw-source and configured-execution hashes are recorded separately.

The inventory contains 1,971 script candidates across v1, v2, transition, and v3, including supplemental recovered files. Of these, 1,473 contain a statically detected main call, 129 are exported modules, and 369 need further classification. A detected call is only an entry candidate: static analysis cannot establish that execution reaches it. Versions are counted separately, not deduplicated into courses.

234 entries build against the current facade (187 distinct input closures); 1,239 entry candidates remain statically blocked. Unsupported API counts overlap and must not be added to estimate how many entries one feature will unlock.

The final measured browser run initialized 233 entries successfully; 1 failed initialization. 227 finite main timelines completed without recorded errors, representing 180 distinct raw input closures and 217 configured executions. Three entries failed during the main timeline; two more completed their main but failed during interaction because the shipped fonts lack Chinese morph glyphs. One intentional infinite Line example reached the 180-step sampling cap with no recorded errors, finite geometry and passing rewind/replay; it is excluded from completed-success totals. Of the successes, 52 have zero main steps and are static/interactive entries. The run sampled 1,631 steps (including 180 cyclic steps), 23,695 timeline points and 34 successful interaction samples. Randomized examples can change sample counts. Complete visual acceptance remains not-reviewed. The broad integration test intentionally remains red for 6 errored entries plus the capped infinite example.

Compared with the previous batch at commit `5d341036`, 4 more entries complete without recorded errors, representing 4 additional distinct raw input closures. All previous 223 successes still pass. Newly successful entries are the moving-time Mo example, moving-point encounter, transition TextBox and Festival4. These are script-level results, not four complete PPT courses.

The ordinary suite passes 405 tests (core 269, components 97, CLI 39), with three opt-in browser tests skipped by default. Workspace/UMD builds, formatting, lint and generated agent documentation checks pass. Targeted Chrome checks cover shared frame connector anchoring, explicit TextBox layout, transformed text morphs, opacity inheritance, fixed Manacher entrances, KMP's 34 timing-checked steps, formulas, coordinates, real dragging, exit fading and four-page Reveal playback. Representative checks do not establish complete visual acceptance of the library.

## Whole cells, modern options and resolved pivots

ArrayView now exposes takeCell/insertCell and ownerOf. Explicit release/adoption preserves whole frame/content identity and display position through a root-canvas handoff; ancestor coordinate conversion currently requires translation-only groups and rejects unsupported transforms before mutation. Direct transferTo retains its existing endpoint reparenting. Cell facades follow stable identity across owners, route later writes to the current array, and read detached text/value without a stale index. The CDQ lesson now sorts the original eight cells without replacing them; rollback restores their original display positions while authored ownership/order remain final.

The facade separates modern local mathematical text/shape accessors and Line options from historical screen-y positional calls. Scalar Text scale normalizes to a pair; Text packet colors apply fill and stroke. Focus styles address the shared primary rectangle. Historical named/percentage shape origins resolve against primary geometry into the existing fixed composite origin. Core numeric origin changes now produce interpolation actions, fixing immediate-render and rewind gaps. Tests cover stable cross-owner facade writes, duplicate adoption rejection, invalid ancestor rejection, modern options and pivot reverse/replay.

The original v3 unit/Line.ts uses while(true), so reaching a finite step limit does not establish a runtime failure or successful termination. Its 180 sampled steps remain visible separately. The remaining errors concern grouped Math APIs, a text fillOpacity facade gap, shape-to-shape braces, and missing Chinese glyphs during readout morphs.

Generated library output paths now retain the source extension. The previously shared output for v3 unit/Math.js and unit/Math.ts allowed one script to overwrite the other; old paths are no longer accepted for cache reuse. All 234 entries were rebuilt and checked for unique output addresses. The JavaScript Math entry now independently completes four steps, while the TypeScript entry independently completes one; their sources and receipts remain separate. A maintained collision regression covers same-basename JavaScript/TypeScript files.

## Shared frames, explicit layout boxes and geometry effects

Line and array-cell facades now use the same CompositeView model as shapes. A line's native drawing body remains separately accessible; its annotations are owned content and do not affect primary bounds. Cell auxiliary content belongs to its stable frame, independently of transferable scalar content. Array sorting operates on a copy and commits the stable cell order only after its comparator succeeds. Facade Group containers normalize authored children to core nodes; the canvas is an identity container under the current core root.

The user approved optional explicit layoutBox. LayoutGroup aggregates content unless a viewport is declared; a composite otherwise uses its primary body. The declared box controls layout while overflowing visible content still contributes to framing. Source metadata binds the earlier 40×40 box and keeps modern v3 aggregate bounds. TextBox can therefore resize its body and center text from its own independent geometry without child-layout feedback changing the parent frame.

Named facade effects track geometric position/size/center reads and generic opt-in signals through the existing reactive scheduler. Authored attribute and parent changes refresh geometry signals with source timing; playback ticks do not author new effects. Setter implementation reads are untracked. Named replacement and removal dispose dependencies, and mixed input timings still throw unless the output explicitly chooses its interval. This covers declared geometry reads, not arbitrary native getter tracking or historical general freeze/unfreeze.

Browser intermediate checks exposed ordinary text morph paths as siblings that lost the text's own transform. Text now shares a presentation group with its temporary glyphs, following the existing Math structure; owned glyph layers inherit opacity once. Array insertion also seeds opacity in construction, before the animated assignment, so setup cannot coalesce away its entrance fade. Maintained tests cover both bugs. Targeted Chrome samples check cell-anchored Mo connectors at 0/25/50/75/100%, the 40×40 TextBox, transformed text morph ownership and opacity, and rollback/replay. Manacher entrance geometry stays fixed while opacity changes; KMP retains all 34 checked steps with zero violations.

The newly restored scripts are v2 moving-time Mo, v2 moving-point encounter, transition TextBox, and v3 Festival4. P1868 now reaches its interaction, but morphing its Chinese readout fails because the shipped Latin fonts have no CJK glyphs. That error remains explicit and those entries are excluded from successful totals. Supplying portable CJK outlines is still required; browser system fallback for static text is not equivalent to path-morph coverage.

## Batched array layout and formula matching

ArrayView now exposes nested beginLayout/endLayout. Data, indices and authored bounds update immediately; the outer close updates geometry and listeners once. New cells initialize at the final batch position before entrance opacity interpolation. The historical array freeze/unfreeze facade uses this shared layout operation, not general reactive freezing. Stable per-array cell facades preserve lesson annotations across lookups and index changes; indexOf maps back to the current cell index. This repairs the P11361 greedy scripts' lost partition annotations and the coloring interaction's index lookup.

Shared Text/Math subtext selectors support numbered, first, last and all occurrences. Plain formula mappings consume distinct unmatched glyphs; explicit occurrence objects select fixed positions and allow many sources to converge on one target. Math color uses the existing fill/stroke timeline. This does not implement old grouped transformMath or cross-object mappings.

Visual review caught a separate core issue that mechanical finite-geometry checks missed: fade-only glyphs discarded their path transform, rendering font-local thousand-unit coordinates directly in the scene. Both fade-in and fade-out now retain the glyph matrix, including whitespace substitutions. Unit regressions cover both directions. Targeted Chrome checks verify actual Math glyph colors and replay, fixed Manacher entrance positions at 0/25/50/75/100% opacity progress, and formula merge intermediate path bounds. Screenshots are representative checks, not complete lesson acceptance.

## Coordinates and declared authoring defaults

`AxisView` and `CoordinatePlane` own tick domains, labels, arrowheads, projected content, sampled curves and clipped infinite lines/rays. The plane uses the common composite frame, so its logical viewport remains stable under overflowing labels and affine transforms. Managed content initializes in place before opacity animation; subsequent projection updates inherit source timing. Curves keep continuous subpaths and break at nonfinite gaps. Historical curves and rays use path-length drawing with black initial strokes, matching original PathRule/BasePath behavior; the public new API retains its existing fade/palette defaults. Closed-over curve functions can be explicitly refreshed.

The user approved explicit source-generation defaults in `__deprecated__/pmake/authoring-defaults.json`: v1 uses 100×100 and [0,5], while v2 uses 300×300 and [0,10], with their respective axis presentation. Thirteen reviewed v2 files explicitly declare older viewport semantics. Generated namespaces bind those parameters to the same current facade and kernel; no source rewrite or historical engine selection occurs. Evidence includes the resolved defaults. There are 187 raw built input closures and 224 configured executions; these are different denominators.

Visible axes reject more than 1001 ticks before mutation and require an explicit coarser step. Hidden axes can span large domains without allocating ticks. Unit tests cover projection/inverse, clipped rays, nonfinite curve gaps, atomic viewport updates, tick identity, content ownership, refresh/release, timing, midpoint and rewind/replay. The maintained coordinate browser test checks actual SVG dash fractions at 0/25/50/75/100%, fixed geometry during entrance, profile defaults, affine DOM center and inverse roundtrip.

## Composite shapes and historical intervals

The user approved a common outer-group / primary-body / child-content model instead of allowing every core primitive to own arbitrary children. `CompositeView` is shared by new API authors and the Rect/Circle facade. Primary geometry defines layout bounds; visible descendants define framing bounds. Child layout initializes before opacity interpolation and then follows source geometry timing, with bindings disposed on release. Style and opacity changes do not trigger child re-layout. Arrays and composites share the same content ownership registry. An existing child can be assigned a name or a new layout within its owner without being treated as a second owner.

Composite transforms use fixed local pivots and explicit matrices, so overflowing text does not change the primary shape's scale or rotation center. The public component defaults to local `[0, 0]`; the historical shape facade initially anchors at the primary body's center. Named origins resolve to coordinates when assigned. This batch validates the component's own affine transforms; it does not claim complete visual qualification of every arbitrary external ancestor hierarchy.

The facade now distinguishes historical downward-y setters from later object-form construction and mathematical `setX`/`setY` setters. Numeric `startAnimate(duration)` and absolute `startAnimate(start, end)` retain their intervals. Consecutive intervals advance the per-node cursor within a beat and reset on the next beat; assignments outside the intervals remain instantaneous. The playback watchdog now allows a twelve-second settle and a thirty-second per-entry budget, because historical numeric-pause examples legitimately take longer than four seconds to reach their first manual pause.

## Content ownership

Text is transferable graphical content. `ArrayCell.content` owns the current node, and `label` accesses it only when it is Text. Empty cells have no label. Setting a new scalar replaces content; dropping, adopting, transferring, and swapping content preserve node identity independently of the stable cell frame. Whole-cell transfer remains a separate operation.

The facade's `value(index)` returns a content handle, while `text(index)` and `intValue(index)` read values. `drop()` and `valueFromExist()` use the common ownership implementation. Current content transfer supports translation-only ancestor groups and throws before mutation for unsupported scaled/rotated ancestors. Text listeners follow the new owner. Rewind restores rendered ownership and geometry while ordinary authoring variables remain at their final authored state.

Historical pointer `t`/`b` mean pointing direction: `t` is below the target and points upward; `b` is above it and points downward. This differs from label-side positioning. Cell click handlers attach to the stable group so clicking its text also triggers the handler; stale-frame mutation remains guarded.

## Reproduction

```sh
pnpm -r build
pnpm exec gulp sd -o dist
pnpm legacy migrate inventory
pnpm legacy migrate build
pnpm legacy migrate build v2
pnpm -r --filter @whosejam/sd-core --filter @whosejam/sd-components --filter @whosejam/sd-cli test
```

`inventory` restores and verifies originals, inspects their import closures, and creates the searchable report. `build` compiles supported entries, reusing bundles only when their inputs, declared defaults, kind, and blockers still match. Bundle reuse never implies reuse of evidence from another engine.

Serve `dist` at `http://127.0.0.1:18765`, then run the maintained opt-in integration test using an installed Chrome:

```sh
SD_MIGRATION_PLAYBACK=1 pnpm --filter @whosejam/sd-cli exec vitest run test/migration-playback.test.ts
SD_MIGRATION_PLAYBACK=1 pnpm --filter @whosejam/sd-cli exec vitest run test/presentation-drag-browser.test.ts
SD_MIGRATION_PLAYBACK=1 pnpm --filter @whosejam/sd-cli exec vitest run test/coordinate-browser.test.ts
SD_MIGRATION_PLAYBACK=1 SD_MIGRATION_FILTER='KMP' pnpm --filter @whosejam/sd-cli exec vitest run test/migration-playback.test.ts
```

Open `/unified/library/index.html` for the searchable per-entry inventory. `view.html` embeds the official `<sd-animation>` player. `summary.json`, `migration.json`, and `captures/` provide local results and evidence. Do not rebuild or write under the preview root during playback: preview reloads would invalidate the run. The integration test buffers captures outside that root and writes results after closing the browser.

The mechanical profile samples action starts plus start/quarter/mid/three-quarter/end points, checks finite geometry and nonempty scenes, and compares rewind/replay endpoints for each main step. The broad batch dispatches DOM events and cannot prove pointer hit testing; `presentation-drag-browser.test.ts` separately uses real mouse input. Separate real-mouse checks in the official viewer covered DFS layout bounds, P11361 content exchange, priority-queue push/pop semantics, and KMP bounds. These representative checks do not promote the whole library to visually reviewed.

## Remaining work

- Runtime gaps include general historical freeze, grouped and cross-object Math transforms, text fillOpacity, shape-to-shape braces, and portable Chinese glyph coverage for morphing readouts. Named layout effects support tracked geometry and generic reactive signals; this is not blanket historical getter compatibility. Named historical palette fields also need source-semantic mapping; undefined colors must not be silently accepted.
- Static gaps include rule, links, other primitives, grids, graphs and trees, plus lesson-specific arguments and imports. Existing current components should remain the owners as facade coverage expands.
- Complete deck restoration still needs chapter/body reconciliation, missing-resource handling, deck navigation and entry/exit validation, and visual comparison with historical behavior. Batch script execution alone does not complete PPT migration.
- Automated checks cannot detect every wrong label, timing intention, overlap, or algorithm explanation. Keep visual review explicit and review representative feature families before claiming course-level acceptance.

The standalone CLI type check also encounters two existing errors in `snap-animation.ts` and `snap-deck.ts` concerning `BrowserType.prototype`; workspace package builds and the maintained tests are the validation gates for this batch.
