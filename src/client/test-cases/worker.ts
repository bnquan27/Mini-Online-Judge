import { decode, encode } from './codec'
import { message, type Test } from './pairs'
export type Task = { files: File[] } | { tests: Test[]; format: 'zip' | 'xlsx' }
onmessage = async ({ data }: MessageEvent<Task>) => {
  try {
    postMessage('files' in data ? await decode(data.files) : await encode(data.tests, data.format))
  } catch (error) {
    postMessage(message(error))
  }
}
