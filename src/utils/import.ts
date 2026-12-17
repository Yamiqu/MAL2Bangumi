import type { Imported } from '../core/parser'
export function importFile(file: File) {
  return new Promise<Imported>((resolve, reject) => {
    const worker = new Worker(new URL('../core/parser.worker.ts', import.meta.url), { type: 'module' })
    const timer = setTimeout(() => fail('tooBig'), 30000)
    function stop() {
      clearTimeout(timer)
      worker.terminate()
    }
    function fail(code: string) {
      stop()
      reject(Error(code))
    }
    worker.onerror = () => fail('badXml')
    worker.onmessage = ({ data }) => {
      if (data.error) fail(data.error)
      else {
        stop()
        resolve(data.result)
      }
    }
    worker.postMessage(file)
  })
}
