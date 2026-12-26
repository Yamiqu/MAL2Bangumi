# MAL2Bangumi

**[在线使用 MAL2Bangumi](https://yamiqu.github.io/MAL2Bangumi/)** · [English](README.md)

将 MyAnimeList 的**动画**收藏单向迁移到 Bangumi。所有列表处理都在浏览器完成，可以先检查差异、修正匹配，再决定写入哪些内容。支持简体中文、英文、浅色与深色模式、键盘操作和手机浏览。无需自建后端或注册新账号，无统计和后台同步。

星夜迁移站默认使用深色主题。设置里可切换清晨站台、语言、动效和并发数（默认 2）。动效遵循系统的「减少动态效果」偏好。选择「试用示例」即可体验 300 部模拟收藏，所有匹配、对应关系和写入都只在示例内存中生效。

## 使用流程

1. **准备**。登录 [MyAnimeList 导出页](https://myanimelist.net/panel.php?go=export)，选择 **Anime List → Export**，下载 UTF-8 的 `.xml` 或 `.xml.gz` 并导入。核对数量和跳过原因。前往 [Bangumi 令牌页面](https://next.bgm.tv/demo/access-token) 生成有收藏写入权限的短期令牌。粘贴后选择「读取收藏并匹配」，工具会验证账号、读取包括私密条目在内的动画收藏，并自动匹配作品与章节。停止后可在本页继续。更换账号会清除旧账号的核对决定，保留文件。
2. **核对**。先处理「待核对」，再在「准备写入」确认选择。可靠且有改动的作品默认选中，可按本页或全部筛选结果批量选择。筛选外的选择会保留。「无需改动」列出保护和排除原因。「全部」可按匹配类型筛选。
3. **确认写入**。点击「预览写入内容」，核实账号、数量和实际字段。点击统计项查看作品。建议先下载含私密信息的原收藏快照。仅点击「确认写入」后才会修改收藏。新收藏可能公开并出现在时间线上。停止后续写入时，正在发送的请求可能已生效，已完成的改动无法自动撤销。
4. **结果**。可继续核对剩余作品，或复查失败、部分成功及待继续的作品，只补写缺失改动。其他客户端改动了同一字段时请重新读取并核对受影响的作品。JSON 和 CSV 报告按 MAL ID 累计。刷新或断开会清除任务，请先下载报告，结束后在 Bangumi 撤销令牌。

## 核对操作

- 选择作品后可按标题、ID 或 Bangumi 链接搜索。仅本次使用、记住对应关系和删除保存的对应关系分别生效。手动改配会清除依赖旧目标的选择。
- 分别选择状态、评分、标签和短评。展开观看进度可重试读取、应用选集或单独略过进度。点击「保存并下一部」确认字段决定。调整迁移设置前会预览影响数量。
- 左右方向键切换作品。手机上点开作品进入全屏，按 Esc 或「列表」返回。「暂时跳过」保留疑问，「不迁移这部」可从「无需改动」恢复。
- 批量处理作用于全部筛选页，可保留冲突的评分和状态、略过不确定进度或明确接受单一可能匹配。应用前可查看范围，操作后可撤销最近一次批量变更。

## 映射与保护规则

| MAL           | Bangumi | API 类型 |
| ------------- | ------- | -------- |
| Plan to Watch | 想看    | 1        |
| Completed     | 看过    | 2        |
| Watching      | 在看    | 3        |
| On-Hold       | 搁置    | 4        |
| Dropped       | 抛弃    | 5        |

- 优先使用手动映射和公共 ID 对照表。没有有效 ID 时搜导出标题，未能确定作品时会用本地别名补搜，优先使用含假名的标题。标题唯一、类型相符，且集数或年份能印证、其他已知信息无矛盾时自动勾选。只有标题相同或 ID 对应的年份、类型有矛盾时需确认。一对多、季度拆分、重制版等歧义需要人工选择。每行选择一个目标，多个来源指向同一目标时，需改配或跳过多余条目。
- 默认「安全合并」保留已完成状态、隐私、额外已看章节和已有短评。未评分不清空原评分，不同的有效评分需确认。选中标签时合并标签。「跳过已有」只新增。「覆盖所选字段」允许经核对替换指定数据。空字段不清空原值，新增必须选择收藏状态。工具不会删除收藏。
- 已看 N 集按顺序解释为前 N 集正片，只补标缺失的章节 ID。SP、OP、ED 等保持原样。两站正片数量一致且编号为连续正整数时，允许续季沿用上季集号。没有正片时只同步其他字段。遇到跳号、小数编号、已抛弃章节或集数不一致，请勾选具体正片或跳过进度。已有进度高于可解释的章节记录时不改进度。
- 标签和短评默认关闭。标签超过 10 个、含空格或单字标签等情况会整组提示并略过。超过 380 字符的短评会提示并略过。观看日期、重看记录、存储、优先级等未映射字段不迁移。重复 MAL ID 保留第一条有效记录。

## 隐私与限制

XML 在独立 Worker 中解析，文件不会上传。令牌仅存于内存，只经 Authorization 请求头发往 `https://api.bgm.tv`，请求不带 Cookie 且拒绝重定向。除本站静态资源和映射表外，应用只请求该官方 API。匹配会查询 ID 和必要的标题，确认后才发送所选字段、章节 ID。浏览器仅保存语言、主题、动效开关及用户选择记住的手动 ID 对。妥善保管下载文件，快照包含原动画收藏列表、私密短评及进度计数，无法直接恢复逐集状态。

请使用支持 Fetch、Worker、AbortSignal 的现代浏览器。若不支持 DecompressionStream，请先解压。文件及解压后内容均限制 20 MiB，最多 15,000 条，解析超时 30 秒。v1 不支持漫画、反向同步或自动定时同步。公共映射覆盖有限。网络、API 变更、账号权限和频率限制可能影响同步。读取失败和限流可有限重试，结果不明的写入需重新核对。检查和写入之间仍可能发生并发编辑。

## 本地开发与部署

使用 Node.js 24 和 `package.json` 指定的 pnpm 版本。运行 `pnpm install --frozen-lockfile` 后用 `pnpm dev` 启动。提交前运行 `pnpm lint`、`pnpm typecheck`、`pnpm test`、`pnpm build`，用 `pnpm preview` 预览 `dist/`。Vite 使用相对路径，支持仓库子目录。

浏览器回归在 Linux 上使用 Chromium 和 Noto Sans CJK SC。先执行 `pnpm exec playwright install chromium --only-shell`，构建后运行 `pnpm test:e2e`。测试拦截外部请求，使用模拟接口，覆盖 360 到 1920px 的六种宽度。主动调整视觉后，请检查截图差异再用 `pnpm test:e2e --update-snapshots` 更新基准。

在仓库 **Settings → Pages → Build and deployment** 选择 **GitHub Actions**。私有仓库是否支持 Pages 取决于所属账号套餐，网站可见性需单独确认。PR 自动检查，`main` 通过检查后部署。每周更新映射的工作流需有推送 `main` 的权限。若受分支保护限制，可本地运行 `pnpm mapping` 和 `node scripts/titles.mjs` 并提交评审。下载或校验失败会保留原映射。

## 数据来源及许可

- [Bangumi OpenAPI](https://bangumi.github.io/api/) 与[服务端实现](https://github.com/bangumi/server)。[接口调研记录](docs/integration.md)列出了跨域、写入、限流及 MAL 样本依据。
- [Rhilip/BangumiExtLinker](https://github.com/Rhilip/BangumiExtLinker) 和 [bangumi-data](https://github.com/bangumi-data/bangumi-data) 均采用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。随站点分发的衍生数据合并、规范化并去重 ID 对，保留冲突，以及 bangumi-data 的部分标题和年份。再分发时须保留署名。
- [Anime Offline Database](https://github.com/manami-project/anime-offline-database) 的独立[别名表](public/data/titles.json)按 MAL ID 提取一个检索别名和年份，沿用 [ODbL 1.0 + DbCL 1.0](https://github.com/manami-project/anime-offline-database/blob/master/LICENSE)。首次需要标题搜索时从本站加载。部分作品没有日文别名。
- 应用代码采用 [MIT](LICENSE)。改编的 [shadcn/ui](https://ui.shadcn.com/) 按钮保留了 [MIT 声明](public/shadcn-LICENSE.txt)，其他依赖遵循各自的许可证。

## 参与贡献

请提供复现步骤、合成样例、回归测试和受影响的中英文界面。写入测试一律使用 Mock，切勿提交真实令牌、个人导出文件或私密快照。
