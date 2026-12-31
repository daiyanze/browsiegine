# 配对服务

房主和朋友靠它找到彼此：房主拿到一个 4 位房间码，朋友用房间码把连接信息送过去，之后两边直接相连。它不经手游戏内容，不写任何东西到磁盘；房主一离开，房间码就作废。游戏开了断线重连时，换了房主也沿用原来的房间码，掉线的人靠它找回来。和任何网站一样，它能看到访问者的公网 IP。

跑在 Cloudflare Workers 上，每个房间是一个 Durable Object，免费档就能用。

## 部署

1. 在 Cloudflare 后台新建一个 Worker，选择从 Git 仓库导入，选这个仓库（或你自己的副本）。
2. 根目录填 `services/meet`。
3. 构建命令填 `(cd ../.. && bun install --frozen-lockfile && bun run duo && bun run swing)`，部署命令填 `bunx wrangler deploy`。

也可以在自己的电脑上运行：

```bash
bun install && bun run duo && bun run swing   # 在仓库根目录
cd services/meet && bun install && bunx wrangler deploy
```

部署后打开它给的网址就是双人样例，可以用两台设备试；后面加上 `/swing/` 是[挥拍样例](../../examples/swing)，用电脑打开，再用手机扫码。游戏里写 `meet('https://那个网址')`。

只想给自己的网站用，就把 `wrangler.jsonc` 里的 `ORIGINS` 写成网站的地址，多个用空格隔开。

## 改它

`bun run dev` 在本机运行，`bun run check` 做类型检查。仓库根目录的 `bun test/lan.mjs` 会用它真的玩一局。
