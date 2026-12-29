import JSZip from 'jszip'

const MiB = 1024 * 1024
export const archiveLimit = { zip: 10 * MiB, xlsx: 5 * MiB }
const expandedLimit = 16 * MiB

// JSZip normalizes paths and overwrites duplicate names. Inspect the directory before loading.
function directory(buffer: ArrayBuffer) {
  const view = new DataView(buffer)
  const u16 = (at: number) => view.getUint16(at, true)
  const u32 = (at: number) => view.getUint32(at, true)
  let end = buffer.byteLength - 22
  while (
    end >= Math.max(0, buffer.byteLength - 65557) &&
    (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== buffer.byteLength)
  )
    end--
  if (end < Math.max(0, buffer.byteLength - 65557) || u32(end + 4) !== 0) throw Error('Tệp nén không hợp lệ.')
  const count = u16(end + 10)
  if (!count || count > 300) throw Error('Tệp nén phải có từ 1 đến 300 mục.')
  let offset = u32(end + 16),
    total = 0
  const names = new Set<string>()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  for (let i = 0; i < count; i++) {
    if (offset + 46 > end || u32(offset) !== 0x02014b50 || u16(offset + 8) & 1)
      throw Error('Tệp nén hỏng hoặc có mật khẩu.')
    const length = u16(offset + 28)
    const name = decoder.decode(new Uint8Array(buffer, offset + 46, length)).normalize('NFC')
    if (!name || name.length > 512 || /[\\:\u0000-\u001f]|^\/|\/\/|(^|\/)\.{1,2}(\/|$)/.test(name))
      throw Error('Đường dẫn trong tệp nén không hợp lệ.')
    if (names.has(name)) throw Error(`Trùng tệp ${name}.`)
    names.add(name)
    total += u32(offset + 24)
    if (total > expandedLimit) throw Error('Dữ liệu giải nén vượt 16 MiB.')
    offset += 46 + length + u16(offset + 30) + u16(offset + 32)
  }
  if (offset !== end) throw Error('Danh mục tệp nén không hợp lệ.')
  return names
}

export async function unpack(file: File, format: 'zip' | 'xlsx') {
  if (file.size > archiveLimit[format]) throw Error(`${file.name}: vượt ${archiveLimit[format] / MiB} MiB.`)
  const bytes = await file.arrayBuffer()
  const names = directory(bytes)
  const zip = await JSZip.loadAsync(bytes)
  if (Object.keys(zip.files).length !== names.size) throw Error('Tên tệp nén bị trùng hoặc sai.')
  const files: File[] = []
  let total = 0
  for (const entry of Object.values(zip.files)) {
    const name = entry.name.normalize('NFC')
    if (!names.has(name) || (entry.unsafeOriginalName && entry.unsafeOriginalName !== entry.name))
      throw Error('Tên tệp nén không hợp lệ.')
    if (entry.dir) continue
    if (/\.(zip|xlsx|xlsm)$/i.test(name)) throw Error('Không hỗ trợ tệp nén lồng nhau.')
    if (!('internalStream' in entry) || typeof entry.internalStream !== 'function')
      throw Error('Không thể đọc tệp nén.')
    const stream: JSZip.JSZipStreamHelper<Uint8Array> = entry.internalStream('uint8array')
    const chunks: ArrayBuffer[] = []
    await new Promise<void>((resolve, reject) => {
      stream.on('data', (chunk) => {
        total += chunk.byteLength
        if (total > expandedLimit) {
          stream.pause()
          reject(Error('Dữ liệu giải nén vượt 16 MiB.'))
        } else chunks.push(new Uint8Array(chunk).buffer)
      })
      stream.on('error', reject)
      stream.on('end', () => resolve())
      stream.resume()
    })
    files.push(new File(chunks, name))
  }
  // Only verify checksums after bounding the actual decompressed size.
  await JSZip.loadAsync(bytes, { checkCRC32: true })
  return files
}
