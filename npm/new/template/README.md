# __TITLE__

{{A game made with|用}} [Syndroo](https://syndroo.com){{.| 做的游戏。}}

| {{Command|命令}} | {{What it does|做什么}} |
|---|---|
| `__PM__ run dev` | {{Runs the game at the address it prints, and opens the page again after every change. A phone on the same Wi-Fi can open the one after "Network"|打开它显示的地址就能玩，改了代码会自动刷新。同一个 Wi-Fi 下的手机可以打开 Network 后面那个地址}} |
| `__PM__ run check` | {{Checks the types|检查类型}} |
| `__PM__ run build` | {{Makes `public/` ready: put that folder on any static host|把 `public/` 准备好：整个文件夹放到任何静态网站上就行}} |

{{Where things are:|东西都在哪里：}}

- `src/rules.ts`: {{the rules and the numbers. Start here|规则和数值。从这里改起}}
- `src/main.ts`: {{the input, the sounds and the picture|操作、声音和画面}}
- `public/index.html`: {{the title, the pause and the end, with their looks|标题、暂停、结束画面和它们的样子}}

{{Docs, with examples that run: https://syndroo.com/en/|文档和能直接运行的例子：https://syndroo.com/zh/}}
