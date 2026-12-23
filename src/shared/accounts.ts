import { z } from 'zod'

const code = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9_-]{1,30}$/)
export const password = z.string().min(8).max(128)
export const email = z.string().trim().toLowerCase().pipe(z.email())
export const profileUpdate = z.strictObject({ name: z.string().trim().min(2).max(100), email }).partial()
const account = { name: z.string().trim().min(2).max(100), email, password }
export const registration = z.discriminatedUnion('role', [
  z.strictObject({ ...account, role: z.literal('student'), code }),
  z.strictObject({
    ...account,
    role: z.literal('instructor'),
    code: z.preprocess(
      (v) => (typeof v === 'string' && !v.trim() ? null : v),
      code.nullish().transform((v) => v ?? null),
    ),
  }),
])
export type Registration = z.infer<typeof registration>
export type ProfileUpdate = z.infer<typeof profileUpdate>
export type AccountStatus = 'ACTIVE' | 'LOCKED'
export type UserRole = Registration['role']
type Account = { id: number; name: string; email: string; temporary: boolean; status: AccountStatus }
export type StudentUser = Account & { role: 'student'; code: string }
export type InstructorUser = Account & { role: 'instructor'; code: string | null }
export type User = StudentUser | InstructorUser
