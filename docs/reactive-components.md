# 结构组件与显式响应式

融合后的新创作路径使用当前 SD 的图元和动作时间线。`ArrayView`、`GraphView`、`TreeView` 来自 `@whosejam/sd-components`，也由 `@whosejam/sd` 统一导出。归档运行时保留为历史对照；显式 `pmake` 创作入口已从三份样例扩展到批量接入；逐入口状态和边界见 [历史迁移批次](historical-migration-batch.md)，深度样例见 [统一创作验证](unified-authoring-validation.md)。

## 已确认的状态语义

通用响应式显式启用，不自动代理所有图元。`reactive` 包装普通对象和数组，`signal` / `computed` / `effect` / `batch` / `untracked` 提供通用依赖。调度采用 `@preact/signals-core`，不重新复制 PMake 的全局 Proxy 调度器。effect 返回解除订阅的函数，组件或场景不再需要绑定时调用它。

算法数据保持 SD 现有的编排态：代码记录动作时读取和修改数据，播放时按既有动作重放。按 p 会恢复画面，普通 JS 变量和响应式数据不会自动回到旧值。不要把响应式数据当作当前播放帧的查询接口；需要当前画面状态时读取渲染结果或使用播放控制。用户已确认这条规则。

```ts
const state = sd.reactive({ x: 0 });
const node = new sd.Circle({ cx: 0, cy: 0, r: 20 });
const dispose = sd.effect(() => {
  node.setCx(state.x);
});
await sd.pause();
sd.animate({ duration: 600, easing: sd.easing().easeInOut }, () => {
  state.x = 100;
});
await sd.pause();
dispose();
```

`animate` 中的数据更新及其同步 effect 在一个批次内结算。同一图元属性在同一时间区间内的连续写入合并为从最初值到最终值的一条 Action；不同区间分别保留，零时长初始化不会被后续插值覆盖，避免中间推导状态进入画面。新作用域沿用现有插值、暂停、回退系统；没有第二条播放时钟。单个节点显式 `startAnimate` 的参数优先于外部作用域。animate 不支持嵌套；同一批次中需要不同参数时，使用节点的显式 startAnimate。内部属性监听器继承来源赋值的 delay、duration 和 easing，不把这些参数留给后续无关赋值。响应式 signal / computed / effect 保留依赖修改的时序，即使被外部 batch 延迟结算也不丢失；同一个 effect 的实际依赖若在不同区间修改，视觉输出会报时序冲突，要求拆分编排或对输出节点显式 startAnimate。不同 effect 可以分别继承各自来源的时间参数。

`animate` 的回调必须同步，`await sd.pause()` 放在相邻的作用域之间。它不是数据回滚事务：回调抛错会保留已经发生的数据修改和对应动作，继续抛出原始错误，并恢复作用域。依赖计算优先用 computed；批量改变数组或多个字段时用 batch 或 animate。

## 退出生命周期

结构组件的 erase / remove / removeNode / removeEdge / removeLeaf 通过图元的 `exit()` 记录退出：默认从当前 opacity 淡出到 0，在所配置的 delay / duration 结束时才从渲染树移除。逻辑结构在编排时更新，退出中的 DOM 保留到动画终点。单个节点、标签、关联边和整个组件根组都遵循这条路径。

用 `node.onExit(exiting => { exiting.setOpacity(0).setScale(0.8); })` 自定义同步视觉变化；数组单元可通过 `getCell(index).group` 配置，整个组件可通过 `view.group` 配置。回调沿用外部 animate 或显式 startAnimate 的时间参数，在编排退出时执行一次；回退和重放只回放记录的动作，不重新调用回调。`onExit(null)` 清除自定义行为并恢复默认淡出。

底层 `SDNode.remove()` 仍是结构移除操作；需要退出动画时使用 exit。回退会先恢复同一 DOM 到原父级和同级位置，再从 0 反向恢复至原有透明度，包括初始 opacity 小于 1 的节点。

## 数组

```ts
const array = new sd.ArrayView({ values: [1, 2, 3], cellWidth: 48 });
sd.animate({ duration: 500 }, () => {
  array.swap(0, 2);
});
```

`swap` 交换稳定的单元对象及其位置，`setValue` 修改现有单元的数值，两者语义不同。`insert` / `erase` 管理结构并重新布局；`getCell(index)` 返回稳定的 id、group 和 box，可继续用原始图元定制样式；内容图元可以替换或转移，label 只在当前内容是 Text 时存在。`getValues()` 返回编排数据副本。

## 图与树

```ts
const tree = new sd.TreeView({
  root: 1,
  nodes: [{ id: 1 }, { id: 2 }, { id: 3 }],
  edges: [
    { source: 1, target: 2 },
    { source: 2, target: 3 },
  ],
});
sd.animate({ duration: 600 }, () => {
  tree.reroot(3);
});
```

GraphView 管理节点、标签和连线，支持 moveNode、addNode、addEdge、removeNode、removeEdge、环形布局和 DAG 布局。位置变化通过 moveNode 同步标签和线段端点；getNode / getEdge 供样式及特殊效果定制。树组合图视图，验证连通和 n-1 条边，提供 reroot、addChild、removeLeaf，避免继承图的任意增删边接口后破坏树约束。换根保留节点和边的对象身份。

这些是第一批组件原型，不是 PMake 全量组件 API 的替代品。目前连线为直线，不含多重边、自环或自动避障；特殊路径继续用 SD Path / Line 自行制作。绑定几何通过共同目标值与相同时间参数插值；不声称支持任意非线性 tween 的逐帧约束求解。后续 Grid、Pointer、Label、Focus 及完整课件迁移仍在融合计划中。

可运行示例：`pnpm open fusion-structures`，或 `pnpm open fusion` 查看内嵌的 Reveal 课件。组件的 x / y 使用数学坐标，GraphView.moveNode 的位置相对组件原点。前进和回退后可检查数组交换、树换根、节点联动与结构增删。当前组件验证目标为正确性和表达方式，还没有进行多模型 AI 创作成功率实验或大图性能资格测试。

## 通用组件的下一批能力

数组支持 `startIndex`、`setStartIndex`、`setPosition`、任意 SDNode 内容，以及 `source.transferTo(index, target, destination)`；目标下标默认为目标尾部。转移保留原单元身份和 DOM，并采用目标数组的尺寸。`getCell(index).content` 返回当前实际内容图元，空单元为 undefined；`label` 是当前 Text 内容的访问入口，非 Text 内容或空单元为 undefined，不再是固定文字槽位。`ArrayPointer` 可绑定索引或稳定单元，`ArrayBrace` 绑定范围并随布局变化。`CoordinatePlane` 提供笛卡尔函数采样与投影，`Focus` 显式记录目标几何的聚焦变化。

```ts
const source = new sd.ArrayView({
  values: [new sd.Circle({ r: 12 })],
  startIndex: 1,
});
const target = new sd.ArrayView({ values: [2], startIndex: 1, x: 200 });
const cell = source.getCell(1);
const pointer = new sd.ArrayPointer(target, { label: "same cell" });
sd.animate({ duration: 600 }, () => {
  source.transferTo(1, target);
  pointer.setTarget(cell);
});
```

新节点在 delay 起点挂载，以便播放入场过程，已有节点的换父级仍在动作终点交接。SVG 平移和 HTML 控件均采用 SD 的数学坐标；旧屏幕坐标只在历史创作入口转换。后续绑定和内容迁移继续使用明确的组件所有权，不自动把所有旧方法加入新的默认 API。

## 入场位置与淡入

位置初始化和透明度动画是两条独立指令。`node.atStart(node => node.setX(100))` 将同步回调中的该节点属性设置记录在当前动画区间的起点，时长为 0；之后恢复节点原来的时间参数。它沿用 Action 时间线，支持回退和重播，不直接写 DOM。回调只覆盖该节点，其他节点需要各自明确设置。不要在回调中 await。由该节点属性触发的监听器和响应式联动继承这次零时长设置；回调中的其他直接操作仍按各自的显式时间参数执行。

```ts
sd.animate({ duration: 300 }, () => {
  node.atStart((node) => node.setX(100).setY(50));
  node.setOpacity(1);
});
```

`ArrayPointer`、`ArrayBrace` 和 `Focus` 从隐藏态显示时，在区间起点先布置自身几何，再由根组淡入。已显示时改变目标仍插值移动；隐藏后换位置再显示会重新就位。反向播放先淡出，再在不可见时恢复初始化前的几何。

## 显式动画边界

节点赋值在 `startAnimate` / `endAnimate` 外记录为零时长动作，在两者之间才按配置插值。零时长动作仍进入时间线，以便回退和重播。`endAnimate` 不会等待、播放或推进时间；同一步里的各条指令按 delay 定位。`sd.animate` 是另一种显式包裹一组赋值的方式，回调外不继承它的时间参数。

```ts
line.setSourcePoint(100, 50).setTargetPoint(200, 50);
line.setStrokeDashArray([0, 100]);
line.startAnimate({ duration: 300 });
line.setStrokeDashArray([100, 0]);
line.endAnimate();
```

这里端点不动，只有 dash 插值。历史 `pointStoT` 等便捷方法仍可用于原文接入，但它们只能组合属性赋值并恢复进入前的时间状态；不允许把内部子动画遗留成节点持续的动画状态。子动画及内部初始化还要恢复 easing 和“原来有无局部覆盖”，而不只是恢复一个时长数字。

同一批次的响应式冲突由实际读取的依赖决定，computed 切换分支时不沿用旧分支的时序；peek / untracked 不贡献依赖。冲突在未明确配置时序的视觉输出处报错，算法数据仍按编排态保留。显式为结果配置 `output.startAnimate({ duration: 200 })` 可以消除歧义；这不意味着系统自动选取某个输入的时长。依赖调度、computed 缓存和 effect 清理由既有 signals 引擎负责，SD 只记录来源时序。

## 单元与内容分别拥有身份

用户确认把文字与其他图元统一作为可转移内容。`swap` / `transferTo` 移动整个单元；`swapContents` / `transferContentTo(index, target, destination)` 只移动内容，保留单元框及 cell 身份。`takeContent(index)` 将内容释放到根组并保留画面位置，`adoptContent(index, node)` 以当前时序把已释放或未被单元持有的图元移动到目标单元；目标已有内容按 exit 淡出。普通 setValue 替换内容，创建新内容时先就位再淡入。`null` 表示真正的空单元。

```ts
const array = new sd.ArrayView({ values: [1, 2] });
const firstCell = array.getCell(0);
const firstContent = firstCell.content;
sd.animate({ duration: 500 }, () => array.swapContents(0, 1));
// firstCell stays at index 0; firstContent becomes the content of index 1.
```

文字直接修改时更新所属数组的编排值，转移后解除原所有者的监听并绑定新所有者。回退和重播恢复同一内容 DOM、位置与父级，不回滚已经确认的数据编排态。当前内容移动支持父组的平移，缩放或旋转祖先会明确报错且不先改动所有权；不宣称已经支持跨任意仿射坐标系的转移。

历史入口保留 `array.value(i)` 返回内容对象的语义，`text(i)` 读取文字，`intValue(i)` 读取向下取整的数值；空单元的 intValue 为 0。`element(i).drop()` 与 `valueFromExist` 调用上述同一套内容所有权和动作时间线。点击绑定到单元组，文字不再阻断点击；重复获取单元包装对象仍共享同一点击绑定，onClick(null) 解除绑定，回看旧帧时拒绝修改。

`LabelView` 复用 AsideLayout 的 12 种位置，统一使用数学坐标，支持文字或显式 Math 内容。历史 Label 把 `$...$` 映射成 Math；历史 Pointer 的 t / b 表示指向上 / 下，分别位于数组下 / 上，不能直接当作所在的上下侧。

## 组合形状与布局绑定

用户确认矩形、圆等形状组件采用共用组合结构。`CompositeView(body, targetGroup)` 创建外层 group，body 是决定组件边界的主图元，子内容通过 `addContent(key, node, layout)` 加入。外层 group 的移动、缩放、旋转和透明度作用于整体，主图元的尺寸与样式仍由 body 设置；子内容不会撑大布局边界。`getRenderBounds()` 独立收集可见子内容，自动取景不会因此裁掉伸出主图元的文字或图形。

组合 group 的变换原点采用固定局部坐标，默认 `[0, 0]`；历史形状入口初始化为主图元中心。`setTransformOrigin` 的命名或百分比位置在设置时解析为固定坐标，不跟随子内容变化。变换矩阵在主图元坐标系执行，溢出子内容不会改变旋转或缩放的原点。旧形状的 `rotate` 按屏幕方向转换，后期 `setRotate` 保持数学坐标方向。

```ts
const body = new sd.Rect({ width: 100, height: 60 });
const component = new sd.CompositeView(body);
const label = new sd.Text({ text: "A" });
component.addContent("label", label, () =>
  label.setCenter(body.getLocalCenterX(), body.getLocalCenterY()),
);
sd.animate({ duration: 300 }, () => body.setWidth(200));
```

布局回调只应更新子内容，不能反过来修改来源。首次加入时在区间起点设置布局，再淡入；后续来源属性修改继承其时序。替换或移除内容会解除旧绑定；与 ArrayView 共用所有权检查，同一图元不能同时属于单元和组合组件。移除子内容的 authoring state 不随回退恢复，画面通过既有 Action 历史恢复。直接修改独立移出的对象前，应先显式解除原所有权。

历史 `pmake.Rect` / `pmake.Circle` 的 `node` 是整体 group，`body` 是实际核心图元；`childAs`、命名 `child` 与 `eraseChild` 使用共用组合模型。旧链式坐标使用向下的 y；后期对象参数和 `setX` / `setY` 保留数学坐标，转换发生在显式创作边界。数字 `startAnimate(duration)` 和 `startAnimate(start, end)` 正确记录时长；连续区间在同一编排帧内顺接，下一帧游标归零，未包裹的赋值仍然瞬时发生。新 API 继续使用明确的 timing options。

`LabelView.setSource` 可以换目标并解除旧来源订阅。历史 Label 作为独立标注，外层透明度跟随来源及其祖先，标注自身 opacity 独立相乘，因此换目标不会遗留在原目标的父组中。

`PresentationDrag` 提供 SVG 指针拖动，通过父坐标系的 screen CTM 转换位移，保留已有作者 transform。它是查看时的呈现偏移，不改变编排变量或 Action 时间线；显式 dispose 清除偏移和事件。历史 `drag(true)`、`drag()` 与约束回调使用它，旧帧和动画执行期间拒绝开始拖动。拖动不等同于动画编辑或可回退的数据修改。

## 坐标轴、投影与曲线

`CoordinatePlane` 使用共同组合框架：隐藏的主图元定义坐标区域，轴、刻度、函数、直线与投影图元在同一个 group 中渲染。`project(x, y)` / `unproject(x, y)` 转换数据坐标与 group 局部数学坐标；需要世界坐标时使用 `group.localToWorld`，反向使用 `group.worldToLocal`。历史 `Coord.global` / `local` 在此边界转换世界坐标和屏幕向下的 y；旧 `globalAt`、`coordAt`、`viewX` 等入口不另建投影实现。

`xAxis.setTicks` / `yAxis.setTicks` 与 `plane.setTicks(axis, ticks)` 同时更新轴域和投影范围。ticks 可以是正数（从 0 开始，步长 1），或 `[start, end, step]`；每根可见轴限制为 1001 个刻度；隐藏刻度不限制数据域大小，可用显式粗步长显示大范围。`AxisView` 复用刻度与文字身份，新出现的刻度先设置位置再淡入，范围重合部分继续插值移动。`setAxisCrossing` 支持数学零点、区域左下边缘或区域中心，轴位置与数据域分别表达。

```ts
const plane = new sd.CoordinatePlane({ width: 300, height: 200 });
plane.setViewBox(0, 0, 10, 10);
plane.xAxis.setTicksVisible(true).setLabelsVisible(true);
const point = plane.addPoint(3, 4, 5);
const ray = plane.addLine([3, 4], [1, 2], true, "draw");
sd.animate({ duration: 300 }, () => {
  plane.xAxis.setTicks([0, 20, 2]);
  plane.setLine(ray, { direction: [-1, 1] });
});
```

射线和直线在数据域裁剪，支持水平、竖直、边界相切和完全离开区域的情况；零方向明确报错。`bindPoint(node, dataPoint, place)` 允许现有组件参与同一投影，place 接收局部数学坐标，在范围或尺寸变化时继承相同时序。`setPointPosition` 修改编排坐标，`releasePoint` 解除绑定和所有权；曲线与直线对应 `releaseCurve` / `releaseLine`。解除绑定后不会继续被坐标系更新，也不能在被持有时直接抢入数组。历史对象的 remove 会调用相应释放入口；直接操作原始节点时应显式 release。

`plot(key, fn)` 保留新 API 的整体淡入默认值；第三个参数 `"draw"` 使用现有路径绘制动画。历史 draw / drawFunction / drawLine / drawRay 恢复按路径绘制。连续曲线保留连续子路径，否则 SVG dash 会在每段重新开始；非有限采样点断开分支，不把 Infinity 写进 SVG，整段都无有限采样时明确报错。`setCurveFunction`、`setCurveSamples` 和 `refreshCurve` 共用曲线状态；旧 `triggerRule` 对闭包数据重新采样，不是空操作。方向消隐复用核心路径实现。

历史默认参数在 [authoring-defaults.json](../__deprecated__/pmake/authoring-defaults.json) 显式声明。v1 为 100×100、[0,5]、零点轴和箭头；v2 为 300×300、[0,10]、边缘轴和刻度标签。已核对的 v2 快照内 v1 视口脚本逐份列出例外；不靠运行时调用猜测版本。`pmake.withDefaults` 只绑定构造参数，不修改全局默认值或选择引擎。迁移页面在原脚本执行前创建独立创作入口，来源、默认参数和引擎共同决定播放证据是否有效。

## 批量布局与公式匹配

`ArrayView.beginLayout()` / `endLayout()` 可嵌套地延后布局，最外层结束时统一更新已有单元与布局订阅者。数据内容、索引和 `getBounds()` 仍立即反映编排态，因此批量插入后可以按最终宽度设置中心。新单元在结束时先设置最终位置，再执行已经声明的透明度动画。历史数组 `freeze()` / `unfreeze()` 使用这个共同能力；它只批量处理数组布局，不是通用响应式冻结或播放暂停。

同一个历史数组的 `element(i)` 按稳定单元身份复用包装对象，因此课件写在单元上的分组信息不会在下一次查询时丢失；插入导致索引变化也不改变该身份。`indexOf(element)` 查询其当前索引，离开该数组后返回 -1。

`Text.setSubtextFill/Stroke/StrokeWidth` 与 `Math.setSubtextFill` 的第三个参数接受从零开始的匹配序号，以及 `"first"`、`"last"`、`"all"`。全部匹配按字符/字形位置并集处理；找不到匹配仍明确报错。历史 `subtextColorFirst/Last/All` 使用相同选择器。公式映射中普通子串依次消耗未分配的字形，显式 `{ subtext, i }` 则选择固定出现位置，允许多个源汇合到同一个目标，也允许显式重复使用来源；映射后剩余部分不重复参与默认匹配。这里只补齐当前公式内的匹配，没有据此实现旧版 `transformMath` 的分组编号或跨对象映射。

文字变形中的纯淡入/淡出字形保留各自的路径矩阵，避免把 MathJax 字体局部坐标直接当成画布坐标；匹配字形的路径变形和淡入/淡出仍使用原有时间线。

## 整单元释放与现代创作参数

`ArrayView.takeCell(index)` 释放整个单元，保留框、内容及身份，把显示位置保持在根画布；`insertCell(index, cell)` 只接收已经释放的单元，并按目标数组布局移动。它们与 `takeContent` / `adoptContent` 操作不同。跨祖先坐标换算当前要求祖先组只有平移，遇到缩放/旋转会在修改前拒绝。直接 `transferTo` 保留原有终点换父级行为；显式先取出再放入则在每个操作区间的起点接续显示位置。数组冻结批次中可先取出、排序，再在动画区间内放回并结束批次。

`ArrayView.ownerOf(cell)` 查询当前数据所有者；释放后没有数组所有者，内容仍属于原单元。历史 `dropElement` / `pushFromExistElement` 使用整单元接口。单元 facade 现在随身份在数组之间保持，后续写入路由到当前所有者，读取已释放单元的文字和值不需要旧索引。回退恢复显示父级和几何，普通编排数据及其所有权仍保留最终编排态。

历史数学对象、普通文字和形状补充了现代 `getX/getY/getWidth/getHeight` 等参数入口；这些现代入口使用当前 SD 的局部数学坐标，不复用旧式向下 y 的 setter。`Line` 的对象参数直接构造当前核心线段，旧 `source` / `target` 继续在边界转换屏幕 y。文字对象的标量 scale 统一为两个轴的比例；新 API 的元组比例仍保留。Text 的包裹配色写入 fill 和 stroke，聚焦框样式访问共用 Focus 的主矩形。

历史形状 `transformOrigin` 的命名和百分比基于主图元局部区域解析，转换为当前组合组的固定原点；返回值采用旧屏幕坐标。数值参数表示屏幕位置。溢出子内容不会参与原点计算。

组合组件解析后的数值原点通过核心向量插值进入时间线，支持中间态和回退。历史 Transform 示例里，标记点的位置写在动画区间外，因此应立即到目标位置；矩形原点在区间内插值。验收分别检查这两个行为，只在终点要求标记点和目标原点重合。
