# Historical migration batch

This batch extends the original three unified examples into a reproducible library inventory and playback pipeline. All migrated scripts use the current SD kernel through the explicit `sd.pmake` authoring facade. Archived algorithms and their imported source files remain unchanged and are checked against original Git blobs.

## Status receipt

The committed `historical-migration-ledger.json` is a receipt for this batch, not a live claim about subsequent engine revisions. The generated `dist/unified/library/migration.json` is the local working report. Evidence is invalidated when the engine SHA-256, source blob, or complete imported input closure changes.

The inventory contains 1,971 script candidates across v1, v2, transition, and v3, including supplemental recovered files. Of these, 1,473 contain a statically detected main call, 129 are exported modules, and 369 need further classification. A detected call is only an entry candidate: static analysis cannot establish that execution reaches it. Versions are counted separately, not deduplicated into courses.

163 entries build against the current facade (133 distinct input closures); 1,310 entry candidates remain statically blocked. Unsupported API counts overlap and must not be added to estimate how many entries one feature will unlock.

The final measured browser run initialized 152 entries successfully; 11 failed initialization. 139 entries completed without recorded errors (111 distinct input closures), while 13 more failed during playback. Of those 139 successes, 46 have zero main steps and are static/interactive entries. The run sampled 880 main steps and 12,924 timeline points, with 31 interaction samples. Randomized examples can change step counts between runs. All entries remain `not-reviewed` for complete visual acceptance. The broad integration test intentionally fails for the 24 failed entries; its report preserves every result.

The ordinary suite passes 352 tests (core 264, components 51, CLI 37), with the opt-in browser test skipped by default. Final workspace builds pass. The original queue, KMP, polynomial and native examples also pass their browser regression; KMP's 34 steps retain zero boundary violations. Representative official-viewer real-mouse checks pass, including clicking text to exchange P11361 content and removing the observed maximum from the priority queue.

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

`inventory` restores and verifies originals, inspects their import closures, and creates the searchable report. `build` compiles supported entries, reusing bundles only when their inputs, kind, and blockers still match. Bundle reuse never implies reuse of evidence from another engine.

Serve `dist` at `http://127.0.0.1:18765`, then run the maintained opt-in integration test using an installed Chrome:

```sh
SD_MIGRATION_PLAYBACK=1 pnpm --filter @whosejam/sd-cli exec vitest run test/migration-playback.test.ts
SD_MIGRATION_PLAYBACK=1 SD_MIGRATION_FILTER='KMP' pnpm --filter @whosejam/sd-cli exec vitest run test/migration-playback.test.ts
```

Open `/unified/library/index.html` for the searchable per-entry inventory. `view.html` embeds the official `<sd-animation>` player. `summary.json`, `migration.json`, and `captures/` provide local results and evidence. Do not rebuild or write under the preview root during playback: preview reloads would invalidate the run. The integration test buffers captures outside that root and writes results after closing the browser.

The mechanical profile samples action starts plus start/quarter/mid/three-quarter/end points, checks finite geometry and nonempty scenes, and compares rewind/replay endpoints for each main step. Interaction sampling dispatches DOM events and cannot prove pointer hit testing. Separate real-mouse checks in the official viewer covered DFS layout bounds, P11361 content exchange, priority-queue push/pop semantics, and KMP bounds. These representative checks do not promote the whole library to visually reviewed.

## Remaining work

- Runtime gaps include coordinate axes/rays, per-node freeze, pointer drag, richer Math glyph lookup/mapping and transforms, and child/transform accessors.
- Static gaps include rule, links, primitives, grids, graphs and trees, plus lesson-specific arguments and imports. Existing current components should remain the owners as facade coverage expands.
- Complete deck restoration still needs chapter/body reconciliation, missing-resource handling, deck navigation and entry/exit validation, and visual comparison with historical behavior. Batch script execution alone does not complete PPT migration.
- Automated checks cannot detect every wrong label, timing intention, overlap, or algorithm explanation. Keep visual review explicit and review representative feature families before claiming course-level acceptance.

The standalone CLI type check also encounters two existing errors in `snap-animation.ts` and `snap-deck.ts` concerning `BrowserType.prototype`; workspace package builds and the maintained tests are the validation gates for this batch.
