import JSZip from 'jszip'
import { z } from 'zod'
import { problem } from '../../shared/model'
import { unpack, archiveLimit } from './archive'
import { readPairs, text, type Test } from './pairs'

const metadata = z.strictObject({
  version: z.literal(1),
  tests: z
    .array(
      problem.shape.tests.element
        .omit({ input: true, expected: true })
        .extend({ name: z.string().min(1) })
        .strict(),
    )
    .min(1)
    .max(100),
})

export async function readZip(file: File) {
  const files = (await unpack(file, 'zip')).filter(
    (f) => !/(^|\/)(desktop\.ini|Thumbs\.db|\.DS_Store|HUONG-DAN\.txt)$/i.test(f.name),
  )
  const info = files.filter((f) => /(^|\/)metadata\.json$/i.test(f.name))
  if (info.length > 1) throw Error('Chỉ hỗ trợ một metadata.json.')
  const result = await readPairs(files.filter((f) => !info.includes(f)))
  if (!info.length || result.errors.length) return result
  const prefix = info[0].name.slice(0, info[0].name.lastIndexOf('/') + 1)
  const parsed = metadata.safeParse(JSON.parse(await text(info[0])))
  if (!parsed.success) throw Error('Cấu trúc metadata.json không hợp lệ.')
  const byName = new Map(result.rows.map((row) => [row.name, row.test]))
  const rows = parsed.data.tests.map(({ name, ...config }) => {
    const key = prefix + name.normalize('NFC')
    const data = byName.get(key)
    if (!data || (config.emptyInput && data.input) || (config.emptyOutput && data.expected))
      throw Error(`metadata.json không khớp test ${name}.`)
    byName.delete(key)
    return { name: key, test: { ...data, ...config } }
  })
  if (byName.size)
    throw Error('metadata.json thiếu thông tin test. Cập nhật hoặc bỏ tệp này để nhập các cặp mặc định.')
  return { ...result, rows }
}

export async function writeZip(tests: Test[]) {
  const zip = new JSZip()
  const entries = tests.map(({ input, expected, sample, weight, emptyInput, emptyOutput }, index) => {
    const name = String(index + 1).padStart(2, '0')
    zip.file(name + '.in', input)
    zip.file(name + '.out', expected)
    return { name, sample, weight, emptyInput, emptyOutput }
  })
  zip.file('metadata.json', JSON.stringify({ version: 1, tests: entries }, null, 2))
  zip.file(
    'HUONG-DAN.txt',
    'Mỗi test gồm hai tệp UTF-8 cùng tên .in và .out. Giữ metadata.json để giữ thứ tự, loại và trọng số. Khi thêm hoặc xóa cặp, cập nhật metadata.json hoặc bỏ tệp này để nhập tất cả dưới dạng test ẩn, trọng số 1. Không gửi đáp án ẩn cho sinh viên.',
  )
  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
  })
  if (blob.size > archiveLimit.zip) throw Error('ZIP vượt 10 MiB, không thể nhập lại. Hãy chia nhỏ bộ test.')
  return blob
}
