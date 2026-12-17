import type { Result } from '../core/sync'
export function csv(results: Result[]) {
  const columns: (keyof Result)[] = [
    'malId',
    'title',
    'subjectId',
    'match',
    'category',
    'status',
    'fields',
    'episodes',
    'issues',
    'error',
  ]
  const cell = (value: unknown) => {
    const s = Array.isArray(value) ? value.join(' | ') : String(value ?? '')
    return '"' + (/^[\s]*[=+@\-\t\r]/.test(s) ? "'" : '') + s.replaceAll('"', '""') + '"'
  }
  return (
    '\uFEFF' +
    [columns.join(','), ...results.map((r) => columns.map((c) => cell(r[c])).join(','))].join('\r\n')
  )
}
export function download(filename: string, value: unknown) {
  const data = typeof value === 'string' ? value : JSON.stringify(value, null, 2)
  const link = document.createElement('a')
  link.href = URL.createObjectURL(
    new Blob([data], {
      type: filename.endsWith('.csv') ? 'text/csv;charset=utf-8' : 'application/json',
    }),
  )
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 5000)
}
