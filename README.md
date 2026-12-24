# MAL2Bangumi

**[Open MAL2Bangumi](https://yamiqu.github.io/MAL2Bangumi/)** · [简体中文](README.zh-CN.md)

Migrate an **anime** collection from MyAnimeList to Bangumi in your browser. Preview differences, resolve uncertain matches and choose what to write. This static React app has no backend, account database, analytics or background sync. The interface supports English and Simplified Chinese, light and dark themes, keyboard navigation and mobile screens.

Tap the progress dial to change colors. The lightning button toggles animations. The app also honors your device’s reduced motion setting. The scanning light indicates a task without a known total. Counts and percentages reflect processed entries.

## Import a list

1. Sign in to [MyAnimeList Export](https://myanimelist.net/panel.php?go=export), choose **Anime List**, select **Export** and download the generated file. Drop the UTF-8 `.xml` or `.xml.gz` into the app. Review totals and skipped rows.
2. Sign in to [Bangumi's access token page](https://next.bgm.tv/demo/access-token). Create a short-lived Personal Access Token with collection write permission. Copy it into **Connect**. Never send a token in a bug report.
3. Verify the account. The app reads all anime collection pages, including private entries. **Match** uses local ID pairs and queries Bangumi for subjects, titles and episode records. This step can take minutes for large lists.
4. In **Review**, export the original collection snapshot first. Use **Edit** to choose a merge strategy and fields. Open a title or plan to compare changes. **Find match** and **Remap** search by title or subject ID. With progress enabled, select a target for a watched entry to go straight to episode selection, or use **Episodes** on a row. **Review episodes** steps through unresolved progress in the filtered list. If an episode lookup fails, retry it or omit progress while keeping the match. Reliable, conflict-free changes are preselected. **Approve matched** covers eligible single candidates across all filtered pages. It keeps conflicting Bangumi ratings and status by default, with an option to use MAL values. Uncertain or unavailable progress is omitted unless you select episodes yourself. You can immediately undo the batch before writing. The header checkbox applies to all filtered eligible rows across pages. Hidden selections stay selected.
5. Review the account, field counts and selection before **Confirm write**. New entries follow Bangumi's default visibility and may be public or appear on its timeline. Cancellation stops further work. An in-flight request may already have committed. There is no automatic rollback.
6. Export JSON or CSV. After cancellation, selected entries that have yet to start appear as **Pending**. **Resume unfinished** rechecks pending, failed and partially completed entries and sends only missing changes. If another client changed the same field, reload the collection and review again. Reloading or disconnecting clears the task. Disconnect when finished and revoke the token on Bangumi.

## Mapping and safeguards

| MAL           | Bangumi | API type |
| ------------- | ------- | -------- |
| Plan to Watch | 想看    | 1        |
| Completed     | 看过    | 2        |
| Watching      | 在看    | 3        |
| On-Hold       | 搁置    | 4        |
| Dropped       | 抛弃    | 5        |

- Manual choices take priority over public ID pairs. If no ID resolves, title search can retry the exported name with a local alias, preferring Japanese kana. A unique title with matching format and supporting year or episode count is preselected when no known metadata contradicts it. Title alone, or an ID with a year or format conflict, requires approval. Ambiguous IDs, split seasons, remakes and several sources pointing at one subject require review. Choose a single target per row and resolve duplicate destinations before writing.
- **Merge safely** preserves completed status, private settings, additional watched episodes and existing comments. A zero score never clears a rating. Different nonzero ratings require a decision. Selected tags are merged. **Skip existing** only adds entries. **Overwrite selected fields** can replace selected data after review. Empty values never clear data. Creating an entry requires status. There are no deletes.
- Progress means the first N regular episodes in order. Only missing episode IDs are marked watched. SP, OP, ED and other non-regular episodes are left alone. A complete season with matching counts can continue the previous season’s numbering. Without regular episodes only other fields can sync. For gaps, fractional numbering, dropped episodes or mismatched counts, choose individual regular episodes or omit progress. An unexplained higher existing counter blocks progress changes.
- Tags and comments start disabled. Invalid tag sets (including over ten tags, spaces or single-character tags) and comments over 380 characters are flagged and omitted. Watch dates, rewatches, storage, priority and other MAL-only fields are excluded. Duplicate MAL IDs keep the first valid row.

## Privacy and limits

Parsing runs in a worker. Files never leave your device. The token stays in memory and is only sent in the authorization header to `https://api.bgm.tv`. Requests exclude browser credentials and reject redirects. Other than static assets and the bundled mapping, the app contacts only that API. It receives ID and fallback title queries and, after confirmation, the chosen fields and episode IDs. Theme, language, animation settings and optionally manual ID pairs are the only local preferences. Treat downloaded files as sensitive. The snapshot is the original anime collection list, including private comments and counters. It is not an episode-level restore file.

Use a modern browser with Fetch, Web Workers, AbortSignal and DecompressionStream (or extract gzip yourself). Limits include 20 MiB before and after decompression, 15,000 entries and a 30-second parser timeout. Manga, reverse sync and scheduled user sync are outside v1. Public ID coverage is incomplete. Network restrictions, API changes, account permissions or rate limits can prevent sync. Reads and throttled requests have bounded retries. Uncertain writes require reconciliation. Concurrent edits between a check and write cannot be ruled out.

## Development and deployment

Use Node.js 24 and the pnpm version in `package.json`. Run `pnpm install --frozen-lockfile`, then `pnpm dev`. Run `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm build` before submitting. Preview the static `dist/` directory with `pnpm preview`. Vite uses relative paths for project subdirectories.

In **Settings → Pages → Build and deployment**, choose **GitHub Actions**. Pages availability for private repositories depends on the owner's plan. Review site visibility separately. Pull requests run checks. Passing builds on `main` deploy to Pages. The weekly mapping workflow needs permission to push the generated files to `main`. With branch protection, run `pnpm mapping` and `node scripts/titles.mjs` locally and submit the change through review. Failed downloads or validation leave the checked-in mapping intact.

## Sources and licenses

- [Bangumi OpenAPI](https://bangumi.github.io/api/) and [server](https://github.com/bangumi/server). See [integration checks](docs/integration.md) for CORS, payloads, throttling and XML samples.
- [Rhilip/BangumiExtLinker](https://github.com/Rhilip/BangumiExtLinker) and [bangumi-data](https://github.com/bangumi-data/bangumi-data) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The bundled data combines normalized ID pairs, retaining conflicts, and selected titles and years from bangumi-data. Redistribution must retain attribution.
- The separate [title index](public/data/titles.json) extracts a search alias and release year per MAL ID from the [Anime Offline Database](https://github.com/manami-project/anime-offline-database) under [ODbL 1.0 + DbCL 1.0](https://github.com/manami-project/anime-offline-database/blob/master/LICENSE). It loads from this site on the first title lookup. Japanese aliases are available for only part of the catalog.
- Application code is [MIT](LICENSE). The adapted [shadcn/ui](https://ui.shadcn.com/) button retains its [MIT notice](public/shadcn-LICENSE.txt). Other dependencies retain their respective licenses.

## Contributing

Include reproduction steps, synthetic samples, regression tests and both UI languages where applicable. Use mocks for all write tests. Keep tokens, real exports and private snapshots out of issues and commits.
