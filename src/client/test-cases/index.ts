import type { Preview, Test } from './pairs'
import type { Task } from './worker'
export type { Row, Preview, Test } from './pairs'

function run(task: Task, signal?: AbortSignal) {
  signal?.throwIfAborted()
  return new Promise<Preview | Blob>((resolve, reject) => {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), {
      type: 'module',
    })
    function finish(result: Preview | Blob | Error) {
      clearTimeout(timer)
      signal?.removeEventListener('abort', cancel)
      worker.terminate()
      if (result instanceof Error) reject(result)
      else resolve(result)
    }
    const cancel = () => finish(new DOMException('Đã hủy', 'AbortError'))
    const timer = setTimeout(() => finish(Error('Xử lý tệp quá lâu. Hãy giảm dung lượng.')), 30000)
    signal?.addEventListener('abort', cancel, { once: true })
    worker.onmessage = ({ data }: MessageEvent<Preview | Blob | string>) =>
      finish(typeof data === 'string' ? Error(data) : data)
    worker.onerror = () => finish(Error('Không thể xử lý tệp.'))
    worker.postMessage(task)
  })
}

export async function readCases(files: File[], signal?: AbortSignal): Promise<Preview> {
  signal?.throwIfAborted()
  if (typeof Worker === 'undefined') return (await import('./codec')).decode(files)
  const result = await run({ files }, signal)
  if (result instanceof Blob) throw Error('Không đọc được dữ liệu.')
  return result
}
export async function exportCases(tests: Test[], format: 'zip' | 'xlsx'): Promise<Blob> {
  if (typeof Worker === 'undefined') return (await import('./codec')).encode(tests, format)
  const result = await run({ tests, format })
  if (!(result instanceof Blob)) throw Error('Không tạo được tệp.')
  return result
}
