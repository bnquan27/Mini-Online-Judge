import { languages, names, type Language } from './languages'
import type { Signature } from './solution'
import { z } from 'zod'
export type User = {
  id: number
  code: string | null
  name: string
  email: string
  status: string
  role: 'student' | 'instructor'
  temporary: boolean
  reason?: string
}
export const requestByteLimit = 16_000_000
const text = z.string().max(65536),
  num = z.int().nonnegative(),
  flag = z.boolean()
export const problem = z.object({
  id: num,
  slug: z.string().regex(/^[a-z0-9-]{1,80}$/),
  title: z.string().trim().min(1).max(180),
  status: z.enum(['DRAFT', 'PUBLIC', 'PRIVATE', 'ARCHIVED']),
  publishPublic: z.boolean().optional(),
  classIds: z
    .array(z.int().positive())
    .refine((ids) => new Set(ids).size === ids.length)
    .optional(),
  difficulty: z.enum(['Dễ', 'Trung bình', 'Khó']),
  tags: text,
  statement: text,
  time: num.min(100).max(10000),
  memory: num.min(32).max(1024),
  languages: z
    .array(z.enum(languages))
    .min(1)
    .max(languages.length)
    .refine((v) => new Set(v).size === v.length),
  cpp: text,
  py: text,
  c: text.default(''),
  rs: text.default(''),
  go: text.default(''),
  cs: text.default(''),
  js: text.default(''),
  ts: text.default(''),
  java: text.default(''),
  exact: flag,

  tests: z
    .array(
      z.object({
        input: text,
        expected: text,
        emptyInput: z.literal(true).optional(),
        emptyOutput: z.literal(true).optional(),
        sample: flag,
        weight: num.max(100000),
      }),
    )
    .max(100),
})
export type Problem = z.infer<typeof problem> & {
  ownerId?: number
  authorName?: string
  practiceAllowed?: boolean
  solved?: string
  rate?: number
}
export type Case = Problem['tests'][number]
export const assignment = z.object({
  classId: z.int().positive(),
  id: num,
  title: z.string().trim().min(1).max(180),
  status: z.enum(['DRAFT', 'ASSIGNED', 'ARCHIVED']),
  open: num.max(8640000000000000),
  due: num.max(8640000000000000),
  end: num.max(8640000000000000),
  penalty: num.max(100),
  limit: num,
  last: flag,
  delay: flag,
  review: flag,
  rank: flag,
  anonymous: flag,
  live: flag,
  items: z
    .array(
      z.object({
        pid: num,
        language: z.enum(languages).optional(),
        max: z.number().positive().max(10000),
      }),
    )
    .max(100),
})
export type Assignment = z.infer<typeof assignment> & {
  closedAt?: number
  publishAt?: number
  closeReason?: string
}
export const noticeCategory = z.enum(['class', 'assignment', 'grade', 'system'])
export const invitationTitle = 'Bạn được mời tham gia lớp'
export type Notice = {
  classId?: number | null
  announcement?: boolean
  id: number
  category: z.infer<typeof noticeCategory>
  title: string
  body: string
  created: number
  read: boolean
}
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
  language: Language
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
  snapshot: Problem & { solution?: Signature }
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
  languages: [...languages],
  c: '',
  rs: '',
  go: '',
  cs: '',
  js: '',
  ts: '',
  java: '',
  cpp: '',
  py: '',
  tests: [],
  exact: false,
}
export const initialAssignment: Assignment = {
  classId: 0,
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
export const closesAt = (a: Assignment) => a.closedAt ?? (a.end || a.due)
export function phase(a: Assignment, t = Date.now()) {
  return a.status === 'DRAFT'
    ? 'Bản nháp'
    : a.status === 'ARCHIVED'
      ? 'Lưu trữ'
      : t < a.open
        ? 'Sắp mở'
        : t >= closesAt(a)
          ? 'Đã đóng'
          : t < a.due
            ? 'Đang mở'
            : 'Nộp muộn'
}
export const published = (a: Assignment, t = Date.now()) => !a.delay || t >= (a.publishAt ?? closesAt(a))
export function chosen<T extends { id: number; score?: number; status: string }>(jobs: T[], last: boolean) {
  return jobs
    .filter((j): j is T & { score: number } => j.score != null)
    .sort((a, b) => (last ? b.id - a.id : b.score! - a.score! || a.id - b.id))[0]
}
export function scoreChange(job: Job, jobs: Job[]) {
  if (job.kind !== 'SUBMIT' || job.score == null) return
  const previous = jobs.filter(
    (j) =>
      j.id < job.id && j.kind === 'SUBMIT' && j.uid === job.uid && j.pid === job.pid && j.aid === job.aid,
  )
  const best = chosen(previous, false)?.score
  if (best != null) return Number((job.score - best).toFixed(2))
}
export const scoreText = (x?: number | null) =>
  x == null ? '—' : Number(x.toFixed(2)).toLocaleString('vi-VN')
export const lang = (l: string) => names[l as Language] ?? l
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
