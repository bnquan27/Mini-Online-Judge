type ValueType = 'int' | 'int[]'
export type Signature = {
  method: string
  params: { name: string; type: ValueType }[]
  returns: ValueType
  unordered: boolean
}
function integer(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= -2147483648 && v <= 2147483647
}
function value(raw: string, kind: Signature['returns']) {
  try {
    const v: unknown = JSON.parse(raw)
    if (kind === 'int') return integer(v) ? v : undefined
    if (Array.isArray(v) && v.every(integer)) return v
  } catch {
    return undefined
  }
}
export function argumentsFor(s: Signature, input: string) {
  const lines = input.trim().split('\n')
  if (lines.length !== s.params.length) return
  const args = []
  for (const [i, p] of s.params.entries()) {
    const arg = value(lines[i], p.type)
    if (arg === undefined) return
    args.push(arg)
  }
  return args
}
export function normalized(s: Signature, raw: string) {
  const v = value(raw, s.returns)
  if (Array.isArray(v) && s.unordered) v.sort((a, b) => a - b)
  return JSON.stringify(v)
}
