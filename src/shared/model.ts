import { signature } from './solution'
import { z } from 'zod'
export type User = {
  id: number
  code: string
  name: string
  email: string
  status: string
  role: string
  temporary: boolean
  reason?: string
}
const text = z.string().max(65536),
  num = z.int().nonnegative(),
  flag = z.boolean()
export const problem = z.object({
  id: num,
  slug: z.string().regex(/^[a-z0-9-]{1,80}$/),
  title: z.string().trim().min(1).max(180),
  status: z.enum(['DRAFT', 'PUBLIC', 'PRIVATE', 'ARCHIVED']),
  difficulty: z.enum(['Dễ', 'Trung bình', 'Khó']),
  tags: text,
  statement: text,
  time: num.min(100).max(10000),
  memory: num.min(32).max(1024),
  languages: z.array(z.enum(['cpp', 'py'])).min(1),
  cpp: text,
  py: text,
  exact: flag,
  solution: signature.optional(),
  tests: z
    .array(z.object({ input: text, expected: text, sample: flag, weight: num.max(100000) }))
    .max(100),
})
export type Problem = z.infer<typeof problem> & { solved?: string; rate?: number }
export type Case = Problem['tests'][number]
export const assignment = z.object({
  id: num,
  title: z.string().trim().min(1).max(180),
  status: z.enum(['DRAFT', 'ASSIGNED', 'ARCHIVED']),
  open: num,
  due: num,
  end: num,
  penalty: num.max(100),
  limit: num,
  last: flag,
  delay: flag,
  review: flag,
  rank: flag,
  anonymous: flag,
  live: flag,
  items: z.array(z.object({ pid: num, max: z.number().positive().max(10000) })).max(100),
})
export type Assignment = z.infer<typeof assignment>
export type Result = {
  index: number
  verdict: string
  hidden: boolean
  ms?: number
  kb?: number
  stdout?: string
  error?: string
  input?: string
  expected?: string
}
export type Job = {
  id: number
  uid: number
  pid: number
  aid: number | null
  name: string
  title: string
  kind: string
  source: string
  language: string
  created: number
  late: boolean
  penalty: number
  maximum: number
  status: string
  progress?: string
  verdict?: string
  score?: number
  output?: string
  results: Result[]
  snapshot: Problem
}
export const initialProblem: Problem = {
  id: 0,
  title: '',
  slug: '',
  difficulty: 'Dễ',
  tags: '',
  statement: '',
  status: 'DRAFT',
  time: 1000,
  memory: 256,
  languages: ['cpp', 'py'],
  cpp: '#include <iostream>\nusing namespace std;\n\nint main() {\n    \n    return 0;\n}',
  py: '\n',
  tests: [],
  exact: false,
}
export const initialAssignment: Assignment = {
  id: 0,
  title: '',
  status: 'DRAFT',
  open: 0,
  due: 0,
  end: 0,
  penalty: 20,
  limit: 0,
  last: false,
  delay: false,
  review: true,
  rank: false,
  anonymous: true,
  live: false,
  items: [],
}
export function phase(a: Assignment, t = Date.now()) {
  return a.status === 'DRAFT'
    ? 'Bản nháp'
    : a.status === 'ARCHIVED'
      ? 'Lưu trữ'
      : t < a.open
        ? 'Sắp mở'
        : t < a.due
          ? 'Đang mở'
          : t < (a.end || a.due)
            ? 'Nộp muộn'
            : 'Đã đóng'
}
export const published = (a: Assignment, t = Date.now()) => !a.delay || t >= (a.end || a.due)
export function chosen(jobs: Job[], last: boolean) {
  return jobs
    .filter((j) => j.score != null)
    .sort((a, b) => (last ? b.id - a.id : b.score! - a.score! || a.id - b.id))[0]
}
export const scoreText = (x?: number | null) =>
  x == null ? '—' : Number(x.toFixed(2)).toLocaleString('vi-VN')
export const lang = (l: string) => (l === 'cpp' ? 'C++' : 'Python')
export const labels: Record<string, string> = {
  ACTIVE: 'Hoạt động',
  LOCKED: 'Đã khóa',
  REJECTED: 'Từ chối',
  PENDING: 'Chờ duyệt',
  DRAFT: 'Bản nháp',
  PUBLIC: 'Công khai',
  PRIVATE: 'Riêng tư',
  ARCHIVED: 'Lưu trữ',
  ASSIGNED: 'Đã giao',
  AC: 'Accepted',
  WA: 'Sai đáp án',
  CE: 'Lỗi biên dịch',
  RE: 'Lỗi thực thi',
  TLE: 'Quá thời gian',
  MLE: 'Quá bộ nhớ',
  SYSTEM_ERROR: 'Lỗi hệ thống',
  HELD: 'Đã nhận',
  RUNNING: 'Đang chấm',
  QUEUED: 'Chờ chấm',
}
