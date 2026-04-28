import type { AppServer } from '../types.js'
import { connectionMiddleware } from './connection.js'

export function setupMiddleware(io: AppServer): void {
  io.use(connectionMiddleware)
}
