// Every request gets an ID (returned in the X-Request-Id header and written in every log line) (PR-2).
import { randomUUID } from 'node:crypto'

export default defineEventHandler((event) => {
  const id = randomUUID()
  event.context.requestId = id
  event.context.startedAt = Date.now()
  setResponseHeader(event, 'X-Request-Id', id)
})
