import { test, expect } from 'vitest'
import { readStatement, readTests } from '../src/client/imports'

test('UTF-8 Markdown, BOM, empty files and binary files', async () => {
  for (const ext of ['md', 'markdown', 'TXT']) {
    const file = new File(['\uFEFF# Đề bài'], `đề.${ext}`)
    expect(await readStatement(file)).toEqual({ markdown: '# Đề bài', warnings: [] })
  }
  await expect(readStatement(new File([], 'trống.md'))).rejects.toThrow('nội dung')
  await expect(readStatement(new File([new Uint8Array([255])], 'hỏng.txt'))).rejects.toThrow('UTF-8')
  await expect(readStatement(new File([], 'cũ.doc'))).rejects.toThrow('.docx')
})

test('pair tests by name without trimming whitespace or losing empty files', async () => {
  const input = new File([' 2 3\r\n'], '01.in')
  const output = new File(['5\n'], '01.OUT')
  const tests = await readTests([output, input, new File([], '02.in'), new File([], '02.out')])
  expect(tests).toMatchObject([
    { input: ' 2 3\r\n', expected: '5\n' },
    { input: '', expected: '' },
  ])
  await expect(readTests([input, input, output])).rejects.toThrow('Trùng')
  await expect(readTests([input])).rejects.toThrow('01.out')
  await expect(readTests([output])).rejects.toThrow('01.in')
  await expect(readTests([input, new File(['a'.repeat(65537)], '01.out')])).rejects.toThrow('65536')
})
