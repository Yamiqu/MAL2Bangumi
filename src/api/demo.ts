import { indexPairs, type Pair } from '../core/matcher'
import type { Anime, Collection, EpisodeState, Subject } from '../types'
import type { Source } from './source'

export function demo() {
  const titles = [
    '星轨列车',
    '星海来信 第二季',
    '雨后的屋顶',
    '放学后观测部',
    '海风与相机',
    '花火手记',
    '月光食堂',
    '巡星少女',
    '天空邮局',
    '南风物语',
    '橘子汽水',
    '凌晨四时的星图',
    '蓝色航线',
    '冬日花园',
    '猫与月台',
  ]
  const subjects = new Map<number, Subject>()
  const collections = new Map<number, Collection>()
  const chapters = new Map<number, EpisodeState[]>()
  const saved = new Map<number, number>()
  const pairs: Pair[] = []
  function add(id: number, title: string, eps: number) {
    subjects.set(id, {
      id,
      name: title,
      name_cn: title,
      eps,
      platform: 'TV',
      date: '2025-04-01',
      type: 2,
    })
    chapters.set(
      id,
      Array.from({ length: eps }, (_, i) => ({
        episode: {
          id: id * 100 + i + 1,
          sort: i + 1,
          type: 0,
          name: 'Episode ' + (i + 1),
          name_cn: '第 ' + (i + 1) + ' 集',
        },
        type: 0,
      })),
    )
  }
  const anime = Array.from({ length: 300 }, (_, i): Anime => {
    const id = i + 1,
      target = 1000 + id
    const title = titles[i % titles.length] + (i >= 15 ? ' · ' + id : '')
    const conflict = i < 15 && i % 3 === 0,
      split = i < 15 && i % 3 === 1,
      mismatch = i < 15 && i % 3 === 2
    const same = i >= 280
    add(target, title, mismatch ? 13 : 12)
    pairs.push([id, target, title, 2025])
    if (split) {
      add(2000 + id, title + ' · 前篇', 6)
      pairs.push([id, 2000 + id])
    }
    if (conflict || same || i >= 197) {
      collections.set(target, {
        subject_id: target,
        type: same ? 2 : 3,
        rate: conflict ? 8 : same ? 9 : 0,
        tags: ['日常'],
        ep_status: same ? 12 : 6,
        private: true,
        comment: '收藏笔记',
      })
      for (const ch of chapters.get(target)!.slice(0, same ? 12 : 6)) ch.type = 2
    }
    return {
      id,
      title,
      format: 'TV',
      total: 12,
      watched: 12,
      type: 2,
      rate: 9,
      tags: ['治愈'],
      comment: '想再看一次',
      issues: [],
    }
  })
  const source: Source = {
    demo: true,
    index: async () => indexPairs(pairs),
    mapping: (id) => saved.get(id),
    store: (id, target) => {
      if (target) saved.set(id, target)
      else saved.delete(id)
      return true
    },
    api: {
      me: async () => ({ id: 1, username: 'hoshi_demo', nickname: 'Hoshi' }),
      collections: async () => Array.from(collections.values()),
      collection: async (_, id) => collections.get(id),
      search: async (q) =>
        Array.from(subjects.values())
          .filter((s) => s.name.includes(q))
          .slice(0, 10),
      subject: async (id) => {
        const s = subjects.get(id)
        if (!s) throw Error('404')
        return s
      },
      episodes: async (id) => chapters.get(id) ?? [],
      save: async (id, patch) => {
        collections.set(id, {
          subject_id: id,
          rate: 0,
          type: 1,
          tags: [],
          ep_status: 0,
          private: false,
          ...collections.get(id),
          ...patch,
        })
      },
      watch: async (id, ids) => {
        const updated = chapters
          .get(id)!
          .map((e) => (ids.includes(e.episode.id) ? { ...e, type: 2 as const } : e))
        chapters.set(id, updated)
        collections.set(id, {
          ...collections.get(id)!,
          ep_status: updated.filter((e) => e.type === 2).length,
        })
      },
    },
  }
  return { source, list: { name: 'Midnight.xml', anime, rejected: [] } }
}
