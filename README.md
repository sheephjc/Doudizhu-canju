# 斗地主残局求解器

双人明牌斗地主的残局练习工具。输入双方手牌，选择先手，就可以练习出牌，或计算双方都按最佳策略应对时谁能获胜。[在线体验](https://doudizhucanju.xiaoelong.cn/)

## 玩法

- 点桌上的加号输入手牌。可以打字，也可以连续点击同一牌点来选择多张。
- 载入经典牌谱可以直接挑战。点「判定胜负」查看当前局面的赢家，点「策略提示」查看所有必胜走法。点击其中一手会立即打出。
- 自己选牌时，点选手牌后按「出牌」。如果整手牌都压不住，点「不出」把牌权交给对方。
- 点「控制地主」后按钮变绿，轮到地主时可以点选上方手牌，再次点击按钮可恢复自动应牌。
- 点「撤回」可回到上一次手动出牌或不出之前，连同随后的自动应牌一起撤销。双方都由你控制时，可以逐手回退。

## 本地运行

下载或克隆仓库后，用浏览器打开 `dist/index.html` 即可离线使用。若要通过本地 HTTP 服务访问，在仓库根目录运行以下命令，然后打开 `http://localhost:8000/`。

```sh
python -m http.server 8000 --directory dist
```

网站是静态 HTML、CSS 和 JavaScript。部署时将 `dist/` 作为网站根目录即可。局面搜索在浏览器内完成。

## 算法来源

胜负搜索移植自 Mao Haijian 的 `aohajin/doudizhu_resolver`，对应上游提交 `49638be` 中的 `play.try_play` 和 `play.try_win`。合法出牌的生成参考了该项目使用的 Larry He（onestraw）的斗地主牌型引擎。[胜负求解器上游版本](https://github.com/aohajin/doudizhu_resolver/tree/49638be3026ea1712126f09be6537c69b2ba9050) · [牌型引擎](https://github.com/onestraw/doudizhu)

浏览器版按点数枚举合法走法，轮流从双方视角搜索，并缓存已算过的局面。如果存在一种走法能让对手在最佳应对下仍然必败，该走法就会列入策略提示。[浏览器版实现](dist/engine.js)

两个上游项目均采用 MIT 许可证，随项目保留原版权声明和许可文本。[求解器许可证](dist/licenses/doudizhu-resolver.txt) · [牌型引擎许可证](dist/licenses/doudizhu.txt)
