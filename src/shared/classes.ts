import { z } from 'zod'
import type { Assignment, Job, Problem, User } from './model'

export const classInput = z.strictObject({
  name: z.string().trim().min(2).max(150),
  code: z.string().trim().min(3).max(30).toUpperCase().optional(),
  description: z.string().max(2000).default(''),
  semester: z.string().trim().max(100).nullable().default(null),
  visibility: z.enum(['DISCOVERABLE', 'INVITE_ONLY']).default('DISCOVERABLE'),
})
export type ClassInput = z.infer<typeof classInput>
export type ClassVisibility = ClassInput['visibility']
export type ClassStatus = 'ACTIVE' | 'ARCHIVED'
export type Classroom = ClassInput & {
  id: number
  code: string
  ownerId: number
  status: ClassStatus
  createdAt: number
  updatedAt: number
}
export const membershipStatus = z.enum([
  'REQUESTED',
  'INVITED',
  'ACTIVE',
  'REJECTED',
  'DECLINED',
  'CANCELLED',
  'REMOVED',
  'LEFT',
])
export type MembershipStatus = z.infer<typeof membershipStatus>
export type MembershipAction =
  | 'REQUEST'
  | 'CANCEL_REQUEST'
  | 'APPROVE'
  | 'REJECT'
  | 'INVITE'
  | 'REVOKE_INVITATION'
  | 'ACCEPT'
  | 'DECLINE'
  | 'REMOVE'
  | 'LEAVE'
export type ClassMembership = {
  classId: number
  studentId: number
  status: MembershipStatus
  reason: string | null
  requestedAt: number | null
  invitedAt: number | null
  joinedAt: number | null
  updatedAt: number
}
export type ClassSummary = Omit<Classroom, 'ownerId' | 'createdAt' | 'updatedAt'> & {
  instructorName: string
  memberCount: number
  requestedCount?: number
  invitedCount?: number
  membershipStatus: MembershipStatus | null
}
export const classFilters = z.object({
  query: z.string().trim().max(150).default(''),
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
})
export type ClassFilters = z.infer<typeof classFilters>
export type MemberFilters = ClassFilters & { status?: MembershipStatus }
export type ClassSearchResult = Pick<ClassFilters, 'page' | 'pageSize'> & {
  items: ClassSummary[]
  total: number
}
export type ClassMemberView = ClassMembership & {
  code: string
  name: string
  email: string
}
export type StudentIdentifier = { email: string; code?: string } | { code: string; email?: string }
export type ClassData = {
  classroom: Classroom &
    Pick<ClassSummary, 'instructorName' | 'memberCount' | 'requestedCount' | 'invitedCount'>
  assignments: Assignment[]
  problems: Problem[]
  users: User[]
  jobs: Partial<Job>[]
  attemptsUsed: Record<number, Record<number, number>>
  ranks: Record<string, unknown>
}
export type ClassGradeRow = {
  studentId: number
  assignmentId: number
  name: string
  code: string
  total: number
  items: {
    pid: number
    submissionId: number | null
    score: number
    latestStatus: 'NONE' | 'PENDING' | 'RUNNING' | 'SYSTEM_ERROR' | 'GRADED'
  }[]
}
