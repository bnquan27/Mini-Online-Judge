import { expect, test } from 'vitest'
import { readFile } from 'node:fs/promises'
import JSZip from 'jszip'
import Excel from 'exceljs'
import { exportCases, readCases, type Test } from '../src/client/test-cases'

const cases: Test[] = [
  {
    input: ' 00123\n\nTiếng Việt  ',
    expected: '=1+2',
    weight: 0,
    sample: true,
  },
  {
    input: '123456789012345678901234567890',
    expected: '01/02/2026',
    weight: 100000,
    sample: false,
  },
  {
    input: '',
    expected: '',
    emptyInput: true,
    emptyOutput: true,
    weight: 2,
    sample: false,
  },
]
const file = (name: string, body = '1') => new File([body], name)
async function zipped(zip: JSZip) {
  return new File([await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' })], 'test.zip')
}
test('F27 reports all pair errors without importing a subset', async () => {
  const result = await readCases(['1.in', '1.out', '2.in', '3.out', '3.OUT', '4.jpg'].map((n) => file(n)))
  expect(result.rows).toEqual([])
  for (const name of ['2.out', '3.in', '3.OUT', '4.jpg']) expect(result.errors.join(' ')).toContain(name)
})
test('F25 pairs only within one directory and sorts naturally', async () => {
  const zip = new JSZip()
  for (const n of [10, 2]) zip.file(`Test${n}/a.IN`, String(n)).file(`Test${n}/a.out`, '0\r\n')
  const result = await readCases([await zipped(zip)])
  expect(result.errors).toEqual([])
  expect(result.rows.map((row) => row.test)).toEqual(
    ['2', '10'].map((input) => ({
      input,
      expected: '0\r\n',
      sample: false,
      weight: 1,
    })),
  )
  zip.file('A/x.in', '1').file('B/x.out', '2')
  expect((await readCases([await zipped(zip)])).rows).toEqual([])
})
for (const format of ['zip', 'xlsx'] as const) {
  test(`F29 ${format} preserves order, text, hidden status, weights and confirmed blanks`, async () => {
    const blob = await exportCases(cases, format)
    const result = await readCases([new File([blob], `data.${format}`)])
    expect(result.errors).toEqual([])
    expect(result.rows.map((r) => r.test)).toEqual(cases)
  })
}
test('F25 refuses invalid archives, nested archives, unsafe names and too many entries', async () => {
  const big = new JSZip()
  for (let n = 0; n < 301; n++) big.file(`${n}.in`, '1')
  for (const bad of [
    file('bad.zip'),
    await zipped(new JSZip().file('../01.in', '1').file('01.out', '2')),
    await zipped(new JSZip().file('test.zip', 'x')),
    await zipped(big),
  ]) {
    const result = await readCases([bad])
    expect(result.errors.length).toBeGreaterThan(0)
    expect(result.rows).toEqual([])
  }
})
test('F28 refuses formulas and identifies invalid rows', async () => {
  const workbook = new Excel.Workbook()
  const sheet = workbook.addWorksheet('TestCases')
  sheet.addRow(['Input', 'Output', 'Trọng số'])
  sheet.addRow([{ formula: '1+1', result: 2 }, '2', 1])
  sheet.addRow(['3', '3', -1])
  const result = await readCases([new File([await workbook.xlsx.writeBuffer()], 'bad.xlsx')])
  expect(result.rows).toEqual([])
  expect(result.errors.join(' ')).toMatch(/dòng 2/i)
  expect(result.errors.join(' ')).toMatch(/dòng 3/i)
})
test('F28 refuses lossy export and suggests ZIP', async () => {
  await expect(exportCases([{ ...cases[0], input: 'a'.repeat(32768) }], 'xlsx')).rejects.toThrow(/zip/i)
})

test('F23–24/28 downloadable templates agree on inputs and grading', async () => {
  async function template(name: string) {
    const bytes = await readFile(new URL('../public/templates/' + name, import.meta.url))
    return new File([new Uint8Array(bytes)], name)
  }
  const pair = await readCases([await template('01.in'), await template('01.out')])
  expect(pair.rows[0].test).toEqual({
    input: '2 3',
    expected: '5',
    sample: false,
    weight: 1,
  })
  for (const ext of ['zip', 'xlsx']) {
    const result = await readCases([await template('mau-test-case.' + ext)])
    expect(result.errors).toEqual([])
    expect(result.rows.map((r) => r.test)).toEqual(
      ['2 3', '-8 3', '0 0', '100 200', '-100 -200'].map((input, i) => ({
        input,
        expected: ['5', '-5', '0', '300', '-300'][i],
        sample: i < 2,
        weight: 1,
      })),
    )
  }
})

test('F27 accepts 100 and rejects 101, nulls, mixed imports and invalid UTF-8', async () => {
  const files = Array.from({ length: 100 }, (_, n) => [file(n + '.in'), file(n + '.out')]).flat()
  expect((await readCases(files)).rows).toHaveLength(100)
  for (const batch of [
    [...files, file('x.in'), file('x.out')],
    [file('a.in', '\0'), file('a.out')],
    [file('a.xlsx'), file('b.zip')],
    [new File([new Uint8Array([255])], 'a.in'), file('a.out')],
  ]) {
    const result = await readCases(batch)
    expect(result.errors.length).toBeGreaterThan(0)
    expect(result.rows).toEqual([])
  }
})
test('F25 rejects invalid metadata instead of silently publishing a hidden test', async () => {
  const zip = new JSZip()
    .file('x.in', '1')
    .file('x.out', '1')
    .file(
      'metadata.json',
      JSON.stringify({
        version: 1,
        tests: [{ name: 'y', sample: true, weight: 1 }],
      }),
    )
  const result = await readCases([await zipped(zip)])
  expect(result.errors.join(' ')).toContain('metadata.json')
  expect(result.rows).toEqual([])
})
test('F28 ordinary two-column workbooks default to hidden weight 1', async () => {
  const book = new Excel.Workbook()
  const sheet = book.addWorksheet('TestCases')
  sheet.addRows([
    ['Input', 'Output'],
    ['0001\n123', 0],
    ['1e10', '01/02/2026'],
  ])
  const result = await readCases([new File([await book.xlsx.writeBuffer()], 'book.xlsx')])
  expect(result.rows.map((r) => r.test)).toEqual([
    { input: '0001\n123', expected: '0', weight: 1, sample: false },
    { input: '1e10', expected: '01/02/2026', weight: 1, sample: false },
  ])
})
