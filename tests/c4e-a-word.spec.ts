import { test, expect } from '@playwright/test'
import { build } from 'vite'
import JSZip from 'jszip'

test('Word to Markdown in Chromium: formatting, warnings and limits', async ({ page }) => {
  const result = await build({
    configFile: false,
    logLevel: 'error',
    build: {
      write: false,
      lib: { entry: 'src/client/imports.ts', name: 'files', formats: ['iife'] },
      rollupOptions: { output: { inlineDynamicImports: true } },
    },
  })
  const bundle = Array.isArray(result) ? result[0] : result
  if (!('output' in bundle)) throw Error('No bundle')
  await page.addScriptTag({ content: bundle.output[0].code })
  async function convert(xml: string) {
    const zip = new JSZip()
    zip.file('word/document.xml', xml)
    const data = await zip.generateAsync({ type: 'base64', compression: 'DEFLATE' })
    return page.evaluate(async (encoded) => {
      const bytes = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0))
      const files: typeof import('../src/client/imports') = Reflect.get(window, 'files')
      return files.readStatement(new File([bytes], 'test.docx'))
    }, data)
  }
  const doc =
    await convert(`<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
    <w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t>Đề bài</w:t></w:r></w:p>
    <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Ví dụ</w:t></w:r><w:drawing/></w:p>
    <w:tbl><w:tr><w:tc><w:p><w:r><w:t>1</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>2</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
  </w:body></w:document>`)
  expect(doc.markdown).toBe('## Đề bài\n\n**Ví dụ**\n\n    1 | 2')
  expect(doc.warnings).toHaveLength(2)
  await expect(convert('<invalid>')).rejects.toThrow('cấu trúc')
  await expect(convert('x'.repeat(4194305))).rejects.toThrow('quá lớn')
})
