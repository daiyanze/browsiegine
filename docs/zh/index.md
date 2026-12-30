# 用网页做游戏的小引擎

Syndroo 用 TypeScript 写，只在浏览器里跑。它管主循环、操作、声音、存档、镜头、特效、3D 画面，还能把任意网页变成游戏地图。规则、数值和画法由你来写。

<p class="try"><button id="play">在这一页上玩</button> <button id="eye" aria-pressed="false">看引擎眼里的这一页</button></p>

第一个按钮会在这张网页上开始一局跳平台：标题、按钮和图片变成平台，空中按 S 能砸碎脚下的东西，按 Esc 退出，网页会完全复原。第二个按钮给引擎认出来的每样东西画上框。它们用的都是这份文档里讲的接口。

## 从哪里开始

- 第一次用：看[快速开始](start.md)，做出一个能玩的小游戏。
- 想知道该怎么组织一个游戏：看[规则和画面](rules.md)。
- 想找某个名字：看[接口一览](api.md)，它由源码自动生成。

## 它有什么

| 要做的事 | 用什么 |
|---|---|
| 按固定步长跑规则，画面照样顺滑 | [Loop](rules.md) |
| 键盘和两个拇指的触屏操作 | [Keys、Thumbs](controls.md) |
| 不用音频文件的音效，也能分左右远近 | [Synth、Stereo](sound.md) |
| 存档和可以重来的随机数 | [kept、Rng](save.md) |
| 镜头、特效、像素角色 | [Camera、Bits、Figures](draw.md) |
| 让玩家用自己的 AI 做关卡、武器、故事 | [AI 工坊](workshop.md) |
| 斜看的场地和会弹会滚的球 | [GroundView、stepBall](ball.md) |
| 有墙的格子地面、寻路、视线 | [Grid](grid.md) |
| 3D 世界 | [Stage 和它的伙伴](solid.md) |
| 把网页变成地图 | [PageMap、PageFx](page.md) |
| 同一个 Wi-Fi 下几个人一起玩 | [Room、Match、Voice](lan.md) |

## 它没有什么

没有编辑器，没有场景文件，没有现成的物理世界、动画系统和界面组件。每个部分都是一个小类，互相不依赖，只用一个也可以。没用到的部分不会进你的成品。

引擎现在是 0.1，接口还会变。所以请在自己的游戏里[写明用哪一次提交](start.md#装上)，想换的时候再换。
