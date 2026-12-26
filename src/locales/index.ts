import { createContext, useContext } from 'react'
export type Lang = 'zh' | 'en'
export const Language = createContext<Lang>('zh')
export function useText() {
  const lang = useContext(Language)
  function t(zh: string, en: string) {
    return lang === 'zh' ? zh : en
  }
  function label(key: string | number) {
    const text = messages[key] ?? messages.network
    return t(...text)
  }
  return { lang, t, label }
}
const messages: Record<string, [string, string]> = {
  done: ['本次会话已完成', 'Completed this session'],
  excluded: ['已选择不迁移', 'Excluded by you'],
  skip: ['跳过已有收藏', 'Skip existing'],
  merge: ['安全合并', 'Safe merge'],
  overwrite: ['覆盖所选字段', 'Overwrite chosen fields'],
  noStatus: ['新增收藏需开启状态同步', 'Enable status to add titles'],
  kept: ['已保留 Bangumi 数据', 'Kept Bangumi values'],
  1: ['想看', 'Plan to watch'],
  2: ['看过', 'Completed'],
  3: ['在看', 'Watching'],
  4: ['搁置', 'On hold'],
  5: ['抛弃', 'Dropped'],
  Exact: ['精确匹配', 'Exact'],
  Probable: ['可能匹配', 'Probable'],
  Ambiguous: ['多个候选', 'Ambiguous'],
  Manual: ['手动匹配', 'Manual'],
  Unmatched: ['未匹配', 'Unmatched'],
  New: ['新增', 'New'],
  Update: ['更新', 'Update'],
  Unchanged: ['无变化', 'Unchanged'],
  Conflict: ['需确认', 'Conflict'],
  Skipped: ['跳过', 'Skipped'],
  status: ['收藏状态', 'Status'],
  rating: ['评分', 'Rating'],
  progress: ['观看进度', 'Episodes'],
  tags: ['标签', 'Tags'],
  comments: ['短评', 'Comments'],
  verifyMatch: ['请核对候选条目', 'Verify this candidate'],
  regression: ['将回退收藏状态', 'Status will go backwards'],
  success: ['成功', 'Successful'],
  partial: ['部分成功', 'Partial'],
  failed: ['失败', 'Failed'],
  pending: ['待继续', 'Pending'],
  skipped: ['已跳过', 'Skipped'],
  invalidRate: ['评分无效，已忽略', 'Invalid rating omitted'],
  invalidProgress: ['进度缺失或无效，已忽略', 'Missing or invalid progress omitted'],
  invalidTotal: ['总集数未知', 'Unknown episode count'],
  rewatch: ['重看次数与重看进度不会同步', 'Rewatch counts and rewatch progress are excluded'],
  invalidTags: ['标签不符合 Bangumi 规则，整组略过', 'Invalid tag set omitted'],
  invalidComment: ['短评超长或含无效字符，已略过', 'Long or invalid comment omitted'],
  protectedStatus: ['保留现有收藏状态', 'Existing status preserved'],
  protectedProgress: ['保留额外已看章节', 'Additional watched episodes preserved'],
  protectedComment: ['保留已有短评', 'Existing comment preserved'],
  omittedProgress: ['已跳过观看进度，可重新选集', 'Progress omitted. You can choose episodes again'],
  noEpisodes: ['Bangumi 暂无正片章节，已跳过进度', 'No regular episodes available. Progress excluded'],
  episodeLoad: ['章节读取失败，请重试或跳过进度', 'Could not load episodes. Retry or omit progress'],
  progressMismatch: [
    '现有进度高于章节记录，已跳过进度',
    'Progress exceeds marked episodes. Progress excluded',
  ],
  numbering: [
    '正片编号不连续或数量不足，请选择章节或跳过进度',
    'Irregular or missing episode numbers. Choose episodes or omit progress',
  ],
  sizeMismatch: ['两站正片数量不同，请核对章节', 'Episode counts differ. Check the episode list'],
  droppedEpisode: ['包含已抛弃的章节，请核对', 'Check episodes previously marked dropped'],
  collision: [
    '多个 MAL 条目指向同一作品，请跳过或改配其余条目',
    'Multiple entries point here. Skip or remap the others',
  ],
  metadata: ['年份、类型或集数不一致', 'Year, format or episode count differs'],
  duplicate: ['重复 ID，已保留第一条有效记录', 'Duplicate ID, kept first valid entry'],
  invalidRow: ['缺少有效的 ID、标题或收藏状态', 'Invalid ID, title or status'],
  extension: ['请选择 .xml 或 .xml.gz 文件', 'Choose an .xml or .xml.gz file'],
  tooBig: [
    '文件过大或过于复杂，请拆分后重试',
    'File too large or complex. Split your export and try again',
  ],
  unsafe: ['不支持含有 DTD 或实体声明的 XML', 'DTD and entity declarations are not allowed'],
  badXml: ['XML 格式无效，请使用 MAL 导出的 UTF-8 文件', 'Invalid XML. Use a UTF-8 MAL export'],
  badGzip: ['解压失败，请检查文件是否损坏', 'Could not read the compressed XML. Check your file'],
  noGzip: ['浏览器不支持解压，请先解压为 XML', 'Extract your XML before importing in this browser'],
  manga: ['仅支持动画，请重新导出 Anime List', 'Only anime is supported. Export your Anime List'],
  empty: ['没有有效记录，请重新导出含动画的 Anime List', 'Export a nonempty Anime List from MAL'],
  mapping: ['本地映射表加载失败，请刷新重试', 'Could not load the mapping file. Reload to retry'],
  400: ['请求被拒绝，请检查字段格式', 'Invalid request. Check the fields'],
  401: ['令牌无效或已过期，请重新连接', 'Invalid or expired token. Reconnect to continue'],
  403: ['没有访问权限，请检查账号和令牌权限', 'Access denied. Check your account and token permissions'],
  404: ['未找到条目或无法访问', 'Not found or inaccessible'],
  429: ['请求受限，请稍后重试', 'Rate limit reached. Try again later'],
  server: ['Bangumi 服务暂时不可用', 'Bangumi is temporarily unavailable'],
  network: ['连接失败，请检查网络后重试', 'Connection failed. Check your network and retry'],
  timeout: ['请求超时，请重试', 'Request timed out. Try again'],
  interrupted: ['请求中断，重试时将重新核对', 'Interrupted. Retry to reconcile'],
  schema: ['接口数据异常或不完整，请重新加载', 'Unexpected or incomplete API data. Reload and retry'],
  stale: ['收藏已变化，请重新核对', 'Collection changed. Review again'],
  storage: [
    '无法保存浏览器设置，本次修改仅在当前页面生效',
    'Browser storage unavailable. Changes apply to this session only',
  ],
}
