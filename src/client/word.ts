import JSZip from 'jszip'

function attr(element: Element | undefined, name: string) {
  return Array.from(element?.attributes ?? []).find((a) => a.localName === name)?.value
}

function paragraph(p: Element) {
  const first = (name: string) => p.getElementsByTagNameNS('*', name)[0]
  const style = attr(first('pStyle'), 'val') ?? ''
  const heading = /^heading([1-6])$/i.exec(style)
  const code = /^(code|sourcecode|htmlpreformatted)$/i.test(style)
  const prefix = heading ? '#'.repeat(Number(heading[1])) + ' ' : first('numPr') ? '- ' : ''
  let result = ''
  for (const run of p.getElementsByTagNameNS('*', 'r')) {
    let value = ''
    for (const part of run.children) {
      if (part.localName === 't') value += part.textContent ?? ''
      if (part.localName === 'tab') value += '\t'
      if (part.localName === 'br' || part.localName === 'cr') value += code ? '\n' : '  \n'
    }
    if (!code) {
      value = value.replace(/[\\`*_{}[\]<>#$|~]/g, '\\$&')
      for (const [tag, marker] of [
        ['b', '**'],
        ['i', '*'],
      ]) {
        const format = run.getElementsByTagNameNS('*', tag)[0]
        if (format && !['0', 'false', 'off'].includes(attr(format, 'val') ?? '') && value.trim())
          value = value.replace(value.trim(), () => marker + value.trim() + marker)
      }
    }
    result += value
  }
  if (!result.trim()) return ''
  if (code)
    return result
      .split('\n')
      .map((line) => '    ' + line)
      .join('\n')
  return prefix + result.trim()
}

export async function wordMarkdown(file: File, warnings: string[]) {
  if (file.size > 8 * 1024 * 1024) throw Error('Tệp Word vượt quá 8 MiB.')
  const xml = await readDocument(file)
  if (/<!DOCTYPE/i.test(xml)) throw Error('Cấu trúc Word không hỗ trợ.')
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  const body = doc.getElementsByTagNameNS('*', 'body')[0]
  if (doc.documentElement.localName !== 'document' || !body || doc.querySelector('parsererror'))
    throw Error('Không đọc được cấu trúc tài liệu Word.')
  const blocks: string[] = []
  const unsupported = new Set<string>()
  for (const block of body.children) {
    if (block.localName === 'p') blocks.push(paragraph(block))
    else if (block.localName === 'tbl') {
      const rows = Array.from(block.children).filter((el) => el.localName === 'tr')
      blocks.push(
        rows
          .map(
            (row) =>
              '    ' +
              Array.from(row.children)
                .filter((el) => el.localName === 'tc')
                .map((cell) =>
                  Array.from(cell.getElementsByTagNameNS('*', 't'), (t) => t.textContent).join(''),
                )
                .join(' | '),
          )
          .join('\n'),
      )
      unsupported.add('Bảng được chuyển thành các dòng văn bản, cột cách nhau bởi dấu |.')
    } else if (block.localName !== 'sectPr') unsupported.add('Một số khối nội dung đặc biệt không được nhập.')
  }
  for (const element of doc.getElementsByTagName('*')) {
    if (['drawing', 'pict', 'object', 'oMath', 'altChunk'].includes(element.localName))
      unsupported.add('Ảnh, công thức và đối tượng nhúng không được giữ nguyên. Hãy kiểm tra lại nội dung.')
    if (
      ['numPr', 'hyperlink', 'headerReference', 'footerReference', 'footnoteReference'].includes(
        element.localName,
      )
    )
      unsupported.add('Đánh số, liên kết, đầu/chân trang và chú thích có thể bị thay đổi hoặc bỏ qua.')
  }
  warnings.push(...unsupported)
  return blocks.filter(Boolean).join('\n\n')
}

async function readDocument(file: File) {
  try {
    const zip = await JSZip.loadAsync(await file.arrayBuffer())
    const entry = zip.file('word/document.xml')
    if (!entry) throw Error()
    if (!('internalStream' in entry) || typeof entry.internalStream !== 'function') throw Error()
    const stream: JSZip.JSZipStreamHelper<Uint8Array> = entry.internalStream('uint8array')
    return await new Promise<string>((resolve, reject) => {
      const decoder = new TextDecoder()
      let size = 0
      let xml = ''
      stream.on('data', (chunk) => {
        size += chunk.length
        if (size > 4 * 1024 * 1024) {
          stream.pause()
          reject(Error())
          return
        }
        xml += decoder.decode(chunk, { stream: true })
      })
      stream.on('error', reject)
      stream.on('end', () => resolve(xml + decoder.decode()))
      stream.resume()
    })
  } catch {
    throw Error('Tệp .docx hỏng, được bảo vệ hoặc nội dung quá lớn.')
  }
}
