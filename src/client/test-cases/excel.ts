import Excel from 'exceljs'
import JSZip from 'jszip'
import { archiveLimit, unpack } from './archive'
import { message, preview, type Test } from './pairs'

const headers = ['STT', 'Input', 'Output', 'Trọng số', 'Loại test', 'Input rỗng', 'Output rỗng']
const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const invalidXML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/

function data(value: Excel.CellValue) {
  if (value == null) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'number' && Number.isSafeInteger(value) && Math.abs(value) < 1e15) return String(value)
  throw Error('Hãy dùng ô Văn bản, không dùng công thức, liên kết, ngày tháng hoặc số mất chính xác.')
}

function empty(value: string, field: string) {
  if (!field) return undefined
  if (value !== '' || field !== 'Có') throw Error('Chỉ đánh dấu “Có” cho ô thực sự rỗng.')
  return true
}

export async function readWorkbook(file: File) {
  const parts = await unpack(file, 'xlsx')
  const clean = new JSZip()
  for (const part of parts) {
    if (/^xl\/(externalLinks|embeddings|vbaProject)/i.test(part.name))
      throw Error('Không hỗ trợ liên kết ngoài hoặc macro.')
    if (!/\.(xml|rels)$/i.test(part.name)) continue
    const xml = await part.text()
    if (/<!DOCTYPE|<!ENTITY|TargetMode\s*=\s*["']External/i.test(xml))
      throw Error('Không hỗ trợ liên kết ngoài hoặc khai báo XML mở rộng.')
    if (
      /^xl\/worksheets\/sheet\d+\.xml$/i.test(part.name) &&
      ((xml.match(/<row\b/g)?.length ?? 0) > 1000 || (xml.match(/<c\b/g)?.length ?? 0) > 10000)
    )
      throw Error('Bảng tính quá lớn. Chỉ nhập tối đa 100 test.')
    clean.file(part.name, xml)
  }
  const book = new Excel.Workbook()
  await book.xlsx.load(await clean.generateAsync({ type: 'arraybuffer' }))
  const sheet =
    book.getWorksheet('TestCases') ?? (book.worksheets.length === 1 ? book.worksheets[0] : undefined)
  if (!sheet) throw Error('Không tìm thấy trang TestCases.')
  const columns = new Map<string, number>()
  sheet.getRow(1).eachCell((cell, index) => {
    const key = data(cell.value).trim().normalize('NFC').toLowerCase()
    if (columns.has(key)) throw Error(`Trùng cột ${key}.`)
    columns.set(key, index)
  })
  for (const field of ['input', 'output'])
    if (!columns.has(field)) throw Error(`Thiếu cột ${field} trên dòng 1.`)
  const result = preview()
  sheet.eachRow((row, n) => {
    if (n === 1) return
    try {
      const values = headers.map((h) => {
        const col = columns.get(h.toLowerCase())
        return col ? data(row.getCell(col).value) : ''
      })
      if (values.every((v) => v === '')) return
      const [, input, expected, w, kind, ei, eo] = values
      const weight = w.trim() ? Number(w) : 1
      if (!/^\d*$/.test(w.trim()) || weight > 100000)
        throw Error('Trọng số phải là số nguyên từ 0 đến 100000.')
      const type = kind.trim().normalize('NFC').toLowerCase()
      if (!['', 'mẫu', 'ẩn'].includes(type)) throw Error('Loại test phải là Mẫu hoặc Ẩn.')
      if ([input, expected].some((v) => v.length > 32767 || invalidXML.test(v)))
        throw Error('Dữ liệu không phù hợp Excel. Hãy dùng ZIP.')
      const test: Test = { input, expected, weight, sample: type === 'mẫu' }
      if (empty(input, ei)) test.emptyInput = true
      if (empty(expected, eo)) test.emptyOutput = true
      result.rows.push({ name: `Dòng ${n}`, test })
    } catch (error) {
      result.errors.push(`Dòng ${n}: ${message(error)}`)
    }
  })
  if (result.rows.length > 100) result.errors.push('Mỗi đề có tối đa 100 test.')
  if (!result.rows.length && !result.errors.length) result.errors.push('Bảng không có test nào.')
  if (result.errors.length) result.rows = []
  return result
}

export async function writeWorkbook(tests: Test[]) {
  const book = new Excel.Workbook()
  const sheet = book.addWorksheet('TestCases', {
    views: [{ state: 'frozen', ySplit: 1 }],
  })
  sheet.columns = headers.map((header, i) => ({
    header,
    width: [8, 38, 38, 15, 15, 18, 18][i],
  }))
  for (const col of [2, 3]) {
    sheet.getColumn(col).numFmt = '@'
    sheet.getColumn(col).alignment = { wrapText: true, vertical: 'top' }
  }
  sheet.getRow(1).eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF3343A5' },
    }
  })
  for (const [i, t] of tests.entries()) {
    if (
      [t.input, t.expected].some(
        (v) => v.length > 32767 || invalidXML.test(v) || /\r|_x[0-9a-f]{4}_/i.test(v),
      )
    )
      throw Error(`Test ${i + 1}: Excel không thể giữ nguyên nội dung. Hãy xuất ZIP.`)
    sheet.addRow([
      i + 1,
      t.input,
      t.expected,
      t.weight,
      t.sample ? 'Mẫu' : 'Ẩn',
      t.emptyInput ? 'Có' : '',
      t.emptyOutput ? 'Có' : '',
    ])
  }
  for (let n = 2; n <= 101; n++) {
    sheet.getCell('D' + n).dataValidation = {
      type: 'whole',
      operator: 'between',
      formulae: [0, 100000],
      allowBlank: true,
      showErrorMessage: true,
      error: 'Nhập số nguyên 0–100000.',
    }
    sheet.getCell('E' + n).dataValidation = {
      type: 'list',
      formulae: ['"Mẫu,Ẩn"'],
      allowBlank: true,
      showErrorMessage: true,
      error: 'Chọn Mẫu hoặc Ẩn.',
    }
  }
  const guide = book.addWorksheet('Hướng dẫn')
  guide.getColumn(1).width = 110
  for (const line of [
    'Mỗi dòng là một test. Thứ tự theo dòng, STT chỉ để tham khảo. Tối đa 100 test.',
    'Dùng định dạng Văn bản cho Input và Output để giữ số 0 đầu, số lớn, ngày và ký hiệu =. Không dùng công thức.',
    'Alt + Enter để xuống dòng trong ô. Tối đa 32767 ký tự mỗi ô. Với dữ liệu dài hơn hãy dùng ZIP.',
    'Trọng số nguyên 0–100000, mặc định 1. Loại Mẫu hiển thị cho sinh viên; mặc định Ẩn.',
    'Nếu cố ý để trống, ghi Có ở cột rỗng tương ứng hoặc xác nhận trong bước xem trước.',
    'Nếu lỗi, kiểm tra tên cột Input, Output, trọng số và định dạng ô. Không chia sẻ đáp án ẩn.',
  ])
    guide.addRow([line])
  const blob = new Blob([await book.xlsx.writeBuffer()], { type: mime })
  if (blob.size > archiveLimit.xlsx) throw Error('Excel vượt 5 MiB. Hãy xuất ZIP.')
  return blob
}
