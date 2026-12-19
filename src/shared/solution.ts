import { z } from 'zod'

const name = z
  .string()
  .regex(/^[a-zA-Z][a-zA-Z0-9_]{0,47}$/)
  .refine(
    (v) =>
      !'Solution self class public private protected return new delete this if else for while do break continue switch case default try catch throw finally except raise assert import from in is not and or as def lambda pass yield global nonlocal with async await True False None true false null int float double long short bool void auto char const static signed unsigned struct union enum template typename operator sizeof using namespace virtual inline friend extern register volatile constexpr explicit export goto mutable noexcept nullptr static_assert thread_local typeid typedef alignas alignof asm decltype reinterpret_cast const_cast static_cast dynamic_cast wchar_t char16_t char32_t and_eq bitand bitor compl not_eq or_eq xor xor_eq'
        .split(' ')
        .includes(v),
  )
const type = z.enum(['int', 'int[]'])
export const signature = z
  .object({
    method: name,
    params: z.array(z.object({ name, type })).min(1).max(12),
    returns: type,
    unordered: z.boolean().default(false),
  })
  .refine((s) => new Set(s.params.map((p) => p.name)).size === s.params.length)
export type Signature = z.infer<typeof signature>
export const twoSum: Signature = {
  method: 'twoSum',
  params: [
    { name: 'nums', type: 'int[]' },
    { name: 'target', type: 'int' },
  ],
  returns: 'int[]',
  unordered: true,
}
export function templates(s: Signature) {
  const cpp = s.params.map((p) => (p.type === 'int' ? 'int ' : 'vector<int>& ') + p.name).join(', ')
  const py = s.params.map((p) => p.name + ': ' + (p.type === 'int' ? 'int' : 'list[int]')).join(', ')
  return {
    cpp: `class Solution {
public:
    ${s.returns === 'int' ? 'int' : 'vector<int>'} ${s.method}(${cpp}) {
        
    }
};`,
    py: `class Solution:
    def ${s.method}(self, ${py}) -> ${s.returns === 'int' ? 'int' : 'list[int]'}:
        `,
  }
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
