# PMake 原始快照

这里保存 PMake 的历史原文，供 SD 的兼容播放、迁移对照及故障复现使用。归档文件不做格式化或代码修复；修复只作用于 `dist/legacy/sources/` 下经校验的构建副本。

| ID | 来源提交 | 选择依据 |
| --- | --- | --- |
| v1 | `2be2b7169e750c1326d95dd9233cf6efb17aa60d` | `07768f4bc` 封档删除课件前的完整快照，保留 Updater / Rule 与当时课件 |
| v2 | `a3d8ee427b007d82ad338bf54c96329593c2a2dc` | `bb9c6af78` 删除 work、题库并改用 ppt 子模块前的快照 |
| transition | `1a41ded6257a28366176f71adc75740947a6a8ea` | PMake master，复杂组件已拆成布局函数，节点仍使用响应式 |
| v3 | `198a4a922f621e5a246f17b0e70eadbdc2e98de6` | PMake simplify，显式图元与属性监听 |

来源仓库为 <https://github.com/whoseJam/pmake>。每份归档含当时的 SD 源码、课件宿主、构建代码、存在的 unit / example / work / 题库目录，以及原始依赖清单和锁文件。它们是选定提交的快照，不声称涵盖 Git 历史里所有曾删除的文件或子模块后新增的内容。

`catalog.json` 记录确切提交、归档 SHA-256，以及每个文件的 Git blob SHA-1 和大小。构建前先校验归档，再逐文件校验 `SHA1("blob " + byteLength + "\0" + bytes)`。CI 也执行这些校验。可用来源提交和目录列表重新执行 `git archive --format=tar.gz <commit> -- <paths...>`，检查内容；原始 Git 对象和此清单共同提供追溯依据。

## 播放

在仓库根目录运行：

```sh
pnpm install --frozen-lockfile
pnpm legacy list
pnpm legacy build v1
pnpm legacy build v2
pnpm legacy build transition
pnpm legacy build v3
pnpm start
```

打开 <http://127.0.0.1:8765/legacy/index.html>。默认构建各版本现存的数组、树、小图和矩形示例。链接在新标签页加载该快照自己的运行时，不把旧 API 注入当前 SD 页面。使用小写 `n` 前进、`p` 回退；Version 1 的原始按键只绑定小写字母。

构建指定动画、单份课件、全部课件或逐脚本检查：

```sh
pnpm legacy build v2 --animation unit/Reactive.js
pnpm legacy build v2 --deck work/扫描线
pnpm legacy build v2 --decks
pnpm legacy build v2 --all
pnpm legacy build v2 --failed
pnpm legacy catalog
```

归档中的辅助模块也会列为脚本候选；构建成功不代表它是可独立播放的动画。原始示例中可能有已经失效的 API、缺失素材或未完成代码，逐文件失败会写入 `dist/legacy/<version>/build-results.json`，命令返回非零状态。`--decks` 批量生成课件与独立章节入口，`--all` 仅检查脚本候选。`deck-inventory.json` 记录每份课件实际引用的正文、动画、资源、空文件和外站。构建状态与播放验收分开；缺失或空正文、未成功构建的引用动画会作为课件缺项报告。当前全量浏览器巡检仍发现运行时 API 和组件能力缺口，不能把构建通过解释为课件已经完整可播放。见 [历史课件现状](../../docs/historical-playback-status.md)。

`REVEAL_ROOT` 可以替换输出根目录，仍需把该根目录作为 HTTP 服务根路径。此维护命令需要系统 `tar`，在 macOS / Linux 和提供 tar 的 Windows 环境运行。当前验证环境为 macOS；没有宣称已完成 Windows 验证。

## 构建副本修复

每次构建在 `provenance.json` 中记录原始提交、归档校验值、已校验文件数和应用的修复。当前修复包括：失效的 `whosejam.site/public/` 资源改为 SD 本地 assets；粉笔工具图片使用固定版本的本地资源；Version 1 画布初始化中过期的 2025-03-01 日期限制在播放副本中移除。没有伪造系统时间或修改归档原文。

历史 Reveal 的主题由各快照自己的 SCSS 编译到独立目录，避免不同版本互相覆盖。编译冻结的 SCSS 时仅关闭 Sass 的弃用日志，编译错误仍直接失败。运行时依赖通过当前 pnpm 锁文件固定，原始 npm 锁文件作为历史证据保留；不声称复现了当年完全相同的浏览器和依赖环境。

## 外部资源来源

`packages/assets/snap.svg.js` 来自 PMake 的 assets，保留 Snap.svg 0.5.0 的 Apache 2.0 声明。`packages/assets/chalkboard/` 的图片及 LICENSE 来自 npm `reveal.js-plugins@4.6.0`（<https://registry.npmjs.org/reveal.js-plugins/-/reveal.js-plugins-4.6.0.tgz>），替换旧代码中不固定版本的 CDN 图片地址。

Font Awesome 6.4.0 样式对应的字体和 LICENSE 来自 `@fortawesome/fontawesome-free@6.4.0`（<https://registry.npmjs.org/@fortawesome/fontawesome-free/-/fontawesome-free-6.4.0.tgz>）。字体保存在 `packages/assets/font-awesome/webfonts/`，原样式的字体路径改为指向该目录，避免离线课件的工具图标缺失。辅助模块恢复、相对路径和明显语法笔误也只修复播放副本，见 provenance 和 [首批验收记录](../../docs/fusion-verification.md)。

## 当前 SD 的统一组件样例

`pnpm legacy unified` 校验并编译普通队列、KMP 匹配和多项式与函数的原始入口及辅助代码，显式接到当前 SD 的 `pmake` 创作命名空间。运行前先 `pnpm -r build` 和 `pnpm exec gulp sd -o dist`；输出为 `dist/unified/index.html`，课件示例使用 `pnpm open unified`。三份样例共享当前组件和时间线，不给它们分别配置历史引擎。范围、原文校验和验证结果见 [统一创作验证](../../docs/unified-authoring-validation.md)，不代表全部历史内容已经适配。
