# MAL2Bangumi

**[在线使用 MAL2Bangumi](https://yamiqu.github.io/MAL2Bangumi/)** · [English](README.md)

将 MyAnimeList 的**动画**收藏单向迁移到 Bangumi。所有列表处理都在浏览器完成，可以先检查差异、修正匹配，再决定写入哪些内容。支持简体中文、英文、浅色与深色模式、键盘操作和手机浏览。无需自建后端或注册新账号，无统计和后台同步。

点击进度圆环可以换色。顶部的闪电按钮可开关动效，网站也会遵循系统的「减少动态效果」设置。总数未知时显示扫描光带，取得总数后按实际处理条数显示百分比。

## 使用流程

1. 登录 [MyAnimeList 导出页](https://myanimelist.net/panel.php?go=export)，选择 **Anime List**，点击 **Export**，下载生成的 UTF-8 `.xml` 或 `.xml.gz`。拖入或选择文件，检查收藏统计和跳过的记录。
2. 登录 [Bangumi 令牌页面](https://next.bgm.tv/demo/access-token)，生成有收藏写入权限的短期 Personal Access Token，复制到「连接」页。请勿在问题反馈中粘贴令牌。
3. 验证账号后，工具会分页读取所有动画收藏（包括私密条目）。「匹配」先使用本地映射，再向 Bangumi 查询条目、必要的标题和章节。大型列表可能需要数分钟。
4. 在「核对」页先导出原收藏快照。点击「调整」选择策略和字段，点击作品或计划查看差异。「搜索匹配」和「改配」可按标题或 ID 选择目标。开启进度同步且有观看记录时，选用目标后可直接选集，也可点击行内「选集」。用「连续选集」逐条处理筛选结果中待核对的进度。章节读取失败时可单独重试或跳过进度，保留作品匹配。匹配可靠且无冲突的改动已自动勾选。「批量确认」可跨页处理筛选出的单一候选，默认保留有冲突的 Bangumi 评分和状态，可改选 MAL 值。批量确认会跳过无法对齐或读取失败的进度。批量确认后可立即撤销，到最后一步才会写入。表头全选作用于筛选结果的所有页，隐藏其他行不会取消先前选择。
5. 核实账号、字段数量和条目数后点击「确认写入」。新增收藏遵循 Bangumi 默认可见性，可能公开或出现在时间线上。取消会停止后续请求，已提交的操作无法自动撤销。
6. 下载 JSON / CSV 报告。取消时已选但尚未处理的条目显示为「待继续」。在当前页面选择「继续未完成项」可重新核对待继续、失败和部分成功的条目，只补写缺失改动。如果其他客户端修改了同一字段，请重新连接并核对。刷新或断开会清除任务。结束后断开连接，可在 Bangumi 撤销令牌。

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

在仓库 **Settings → Pages → Build and deployment** 选择 **GitHub Actions**。私有仓库是否支持 Pages 取决于所属账号套餐，网站可见性需单独确认。PR 自动检查，`main` 通过检查后部署。每周更新映射的工作流需有推送 `main` 的权限。若受分支保护限制，可本地运行 `pnpm mapping` 和 `node scripts/titles.mjs` 并提交评审。下载或校验失败会保留原映射。

## 数据来源及许可

- [Bangumi OpenAPI](https://bangumi.github.io/api/) 与[服务端实现](https://github.com/bangumi/server)。[接口调研记录](docs/integration.md)列出了跨域、写入、限流及 MAL 样本依据。
- [Rhilip/BangumiExtLinker](https://github.com/Rhilip/BangumiExtLinker) 和 [bangumi-data](https://github.com/bangumi-data/bangumi-data) 均采用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。随站点分发的衍生数据合并、规范化并去重 ID 对，保留冲突，以及 bangumi-data 的部分标题和年份。再分发时须保留署名。
- [Anime Offline Database](https://github.com/manami-project/anime-offline-database) 的独立[别名表](public/data/titles.json)按 MAL ID 提取一个检索别名和年份，沿用 [ODbL 1.0 + DbCL 1.0](https://github.com/manami-project/anime-offline-database/blob/master/LICENSE)。首次需要标题搜索时从本站加载。部分作品没有日文别名。
- 应用代码采用 [MIT](LICENSE)。改编的 [shadcn/ui](https://ui.shadcn.com/) 按钮保留了 [MIT 声明](public/shadcn-LICENSE.txt)，其他依赖遵循各自的许可证。

## 参与贡献

请提供复现步骤、合成样例、回归测试和受影响的中英文界面。写入测试一律使用 Mock，切勿提交真实令牌、个人导出文件或私密快照。
