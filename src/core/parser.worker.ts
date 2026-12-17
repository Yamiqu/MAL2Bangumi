import { readFile } from './parser'
self.onmessage = async ({ data }: MessageEvent<File>) => {
  try {
    self.postMessage({ result: await readFile(data) })
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : 'badXml' })
  }
}
