import type { H3Event } from 'h3'
import { useDb } from './db'
import { isLocalRequest, setupComplete } from './auth'

/** Setup routes: only from 127.0.0.1, and only until the first run is complete. */
export function guardSetup(event: H3Event) {
  if (!isLocalRequest(event)) throw createError({ statusCode: 403, statusMessage: 'Setup can only be done on the computer running the system.' })
  if (setupComplete(useDb())) throw createError({ statusCode: 409, statusMessage: 'Setup is already complete. An administrator can change settings after signing in.' })
}
