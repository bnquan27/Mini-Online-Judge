import { problem } from '../../shared/model'
import { readPairs, message, type Preview, type Test } from './pairs'
import { readZip, writeZip } from './zip'
import { readWorkbook, writeWorkbook } from './excel'

export async function decode(files: File[]): Promise<Preview> {
  try {
    if (files.length === 1 && /\.zip$/i.test(files[0].name)) return await readZip(files[0])
    if (files.length === 1 && /\.xlsx$/i.test(files[0].name)) return await readWorkbook(files[0])
    if (files.some((f) => /\.(zip|xlsx)$/i.test(f.name)))
      throw Error('Chọn một ZIP, một Excel hoặc các cặp .in/.out, không trộn định dạng.')
    return await readPairs(files)
  } catch (error) {
    return {
      rows: [],
      errors: [
        `Không đọc được tệp. Kiểm tra định dạng, mật khẩu và nội dung. ${message(error).slice(0, 240)}`,
      ],
      warnings: [],
    }
  }
}

export async function encode(tests: Test[], format: 'zip' | 'xlsx') {
  if (!tests.length || !problem.shape.tests.safeParse(tests).success)
    throw Error('Kiểm tra số lượng, nội dung và trọng số test trước khi xuất.')
  const blob = await (format === 'zip' ? writeZip(tests) : writeWorkbook(tests))
  const check = await decode([new File([blob], `test.${format}`)])
  if (
    check.rows.length !== tests.length ||
    tests.some((t, i) => {
      const copy = check.rows[i].test
      return (
        t.input !== copy.input ||
        t.expected !== copy.expected ||
        t.weight !== copy.weight ||
        t.sample !== copy.sample ||
        t.emptyInput !== copy.emptyInput ||
        t.emptyOutput !== copy.emptyOutput
      )
    })
  )
    throw Error(
      format === 'xlsx'
        ? 'Excel không giữ được dữ liệu. Hãy xuất ZIP.'
        : 'Không thể nhập lại ZIP. Kiểm tra kích thước và dữ liệu rỗng.',
    )
  return blob
}
