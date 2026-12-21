import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import type { DB } from './db'
import type { User } from '../shared/model'
import { classInput, classFilters, membershipStatus } from '../shared/classes'
import { check } from './access'
import { getClassData } from './domain'
import { createClass, updateClass, archiveClass, listClasses, searchClasses } from './classes'
import { changeMembership, invitationChecks, listMembers, myRelations } from './memberships'

const id = z.coerce.number().int().positive().max(2147483647)
const params = z.object({ id })
const identifier = z.strictObject({
  code: z.string().trim().max(100).optional(),
  email: z.string().trim().max(254).optional(),
})
const empty = z.strictObject({})
const limited = { config: { rateLimit: { max: 60, timeWindow: 60000 } } }
export function registerClassRoutes(
  app: FastifyInstance,
  db: DB,
  current: (req: FastifyRequest) => Promise<User>,
) {
  const root = '/api/classes'
  const one = root + '/:id'
  app.get(root, async (req) => listClasses(db.q, await current(req)))
  app.get(root + '/search', limited, async (req) =>
    searchClasses(db.q, await current(req), classFilters.parse(req.query)),
  )
  app.get(one, async (req) => getClassData(db.q, await current(req), params.parse(req.params).id))
  app.post(root, async (req) => {
    const user = await current(req),
      input = classInput.parse(req.body)
    return db.transaction((q) => createClass(q, user, input))
  })
  app.post(one + '/update', async (req) => {
    const user = await current(req),
      input = classInput.parse(req.body)
    return db.transaction((q) => updateClass(q, user, params.parse(req.params).id, input))
  })
  app.post(one + '/archive', async (req) => {
    const user = await current(req)
    empty.parse(req.body ?? {})
    return db.transaction((q) => archiveClass(q, user, params.parse(req.params).id))
  })
  app.get(one + '/members', async (req) => {
    const user = await current(req),
      filters = classFilters.extend({ status: membershipStatus.optional() }).parse(req.query)
    return listMembers(db.q, user, params.parse(req.params).id, filters)
  })
  app.post(one + '/invite/preview', limited, async (req) => {
    const user = await current(req),
      { rows } = z.strictObject({ rows: z.array(identifier).min(1).max(500) }).parse(req.body)
    const result = await db.transaction((q) =>
      invitationChecks(q, user, params.parse(req.params).id, rows),
    )
    return result.map(({ message }) => ({ message }))
  })
  app.post(one + '/invite', limited, async (req) => {
    const user = await current(req),
      classId = params.parse(req.params).id,
      row = identifier.parse(req.body)
    check(!!(row.code || row.email), 'Nhập MSSV hoặc email.', 400)
    return db.transaction(async (q) => {
      const [result] = await invitationChecks(q, user, classId, [row])
      if (result.message !== null)
        throw Object.assign(Error(result.message), { statusCode: result.error })
      return changeMembership(q, user, classId, 'INVITE', result.studentId)
    })
  })
  const self = {
    join: 'REQUEST',
    cancel: 'CANCEL_REQUEST',
    leave: 'LEAVE',
    accept: 'ACCEPT',
    decline: 'DECLINE',
  } as const
  for (const [path, action] of Object.entries(self)) {
    const prefix = path === 'accept' || path === 'decline' ? '/api/invitations/:id' : one
    app.post(prefix + '/' + path, async (req) => {
      const user = await current(req)
      empty.parse(req.body ?? {})
      return db.transaction((q) => changeMembership(q, user, params.parse(req.params).id, action))
    })
  }
  const owner = {
    approve: 'APPROVE',
    reject: 'REJECT',
    remove: 'REMOVE',
    revoke: 'REVOKE_INVITATION',
  } as const
  for (const [path, action] of Object.entries(owner)) {
    app.post(one + '/members/:uid/' + path, async (req) => {
      const user = await current(req),
        args = params.extend({ uid: id }).parse(req.params)
      let reason: string | null = null
      if (path === 'reject' || path === 'remove')
        reason =
          z.strictObject({ reason: z.string().trim().max(500).nullish() }).parse(req.body ?? {})
            .reason || null
      else empty.parse(req.body ?? {})
      return db.transaction((q) => changeMembership(q, user, args.id, action, args.uid, reason))
    })
  }
  app.get('/api/invitations', async (req) => myRelations(db.q, await current(req), true))
  app.get('/api/join-requests', async (req) => myRelations(db.q, await current(req), false))
}
