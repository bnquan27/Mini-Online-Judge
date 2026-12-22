const textLimit = 65536

async function text(file: File) {
  if (file.size > textLimit * 4) throw Error(`${file.name}: tệp quá lớn.`)
  let value: string
  try {
    value = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
  } catch {
    throw Error(`${file.name}: không đọc được văn bản UTF-8.`)
  }
  if (value.includes('\0') || value.length > textLimit)
    throw Error(`${file.name}: chỉ hỗ trợ văn bản tối đa ${textLimit} ký tự.`)
  return value
}

export async function readTests(files: File[]) {
  if (!files.length || files.length > 200) throw Error('Chọn từ 1 đến 100 cặp .in và .out.')
  const pairs = new Map<string, { in?: File; out?: File }>()
  for (const file of files) {
    const match = /^(.+)\.(in|out)$/i.exec(file.name)
    if (!match) throw Error(`${file.name}: cần tệp .in hoặc .out.`)
    const name = match[1].normalize('NFC')
    const pair = pairs.get(name) ?? {}
    const part = match[2].toLowerCase() === 'in' ? 'in' : 'out'
    if (pair[part]) throw Error(`Trùng tệp ${file.name}.`)
    pair[part] = file
    pairs.set(name, pair)
  }
  const tests = []
  for (const [name, pair] of pairs) {
    if (!pair.in || !pair.out) throw Error(`Thiếu ${name}.${pair.in ? 'out' : 'in'}.`)
    tests.push({ input: await text(pair.in), expected: await text(pair.out), sample: false, weight: 1 })
  }
  return tests
}

export async function readStatement(file: File) {
  const warnings: string[] = []
  let markdown: string
  if (/\.(md|markdown|txt)$/i.test(file.name)) markdown = await text(file)
  else if (/\.docx$/i.test(file.name)) {
    const { wordMarkdown } = await import('./word')
    markdown = await wordMarkdown(file, warnings)
  } else throw Error('Chọn .md, .markdown, .txt hoặc .docx. Hãy lưu tệp .doc thành .docx trước.')
  if (!markdown.trim()) throw Error('Không tìm thấy nội dung văn bản.')
  if (markdown.length > textLimit) throw Error(`Nội dung vượt quá ${textLimit} ký tự.`)
  return { markdown, warnings }
}
