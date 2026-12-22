import { maxText as textLimit, readPairs, text } from './test-cases/pairs'

export async function readTests(files: File[]) {
  const result = await readPairs(files)
  if (result.errors.length) throw Error(result.errors.join('\n'))
  return result.rows.map(row => row.test)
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
