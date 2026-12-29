import type { Problem } from '../../shared/model'

export type Test = Problem['tests'][number]
export type Row = { name: string; test: Test }
export type Preview = { rows: Row[]; errors: string[]; warnings: string[] }
export const preview = (): Preview => ({ rows: [], errors: [], warnings: [] })
export const message = (error: unknown) =>
  error instanceof Error ? error.message : 'Không đọc được dữ liệu.'
export const maxText = 65536

export async function text(file: File) {
  if (file.size > maxText * 4) throw Error(`${file.name}: tệp quá lớn.`)
  let value: string
  try {
    value = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
  } catch {
    throw Error(`${file.name}: không đọc được văn bản UTF-8.`)
  }
  if (value.includes('\0') || value.length > maxText)
    throw Error(`${file.name}: chỉ hỗ trợ văn bản tối đa ${maxText} ký tự.`)
  return value
}

export async function readPairs(files: File[]): Promise<Preview> {
  const result = preview()
  const { errors, rows } = result
  if (!files.length || files.length > 200) throw Error('Chọn từ 1 đến 100 cặp .in và .out.')
  const pairs = new Map<string, { in?: File; out?: File }>()
  for (const file of files) {
    const match = /^(.+)\.(in|out)$/i.exec(file.name)
    if (!match || match[1].endsWith('/')) {
      errors.push(`${file.name}: cần tệp .in hoặc .out.`)
      continue
    }
    const name = match[1].normalize('NFC')
    const pair = pairs.get(name) ?? {}
    const part = match[2].toLowerCase() === 'in' ? 'in' : 'out'
    if (pair[part]) errors.push(`Trùng tệp ${file.name}.`)
    else pair[part] = file
    pairs.set(name, pair)
  }
  const order = new Intl.Collator('vi', { numeric: true })
  for (const [name, pair] of [...pairs].sort(([a], [b]) => order.compare(a, b))) {
    if (!pair.in || !pair.out) {
      errors.push(`Thiếu ${name}.${pair.in ? 'out' : 'in'}.`)
      continue
    }
    try {
      const input = await text(pair.in),
        expected = await text(pair.out)
      rows.push({ name, test: { input, expected, sample: false, weight: 1 } })
    } catch (error) {
      errors.push(message(error))
    }
  }
  if (errors.length) rows.length = 0
  return result
}
