import express from 'express'
import { createServer } from 'http'
import { Server } from 'socket.io'
import cors from 'cors'

import { config } from './config.js'
import type { ClientToServerEvents, ServerToClientEvents, AppServer } from './types.js'
import { createRestRouter } from './controllers/rest.js'
import { registerSocketHandlers } from './controllers/socket.js'
import { setupMiddleware } from './middleware/index.js'

export function createApp(): {
  app: express.Application
  io: AppServer
  server: ReturnType<typeof createServer>
} {
  const app = express()
  const server = createServer(app)

  const io: AppServer = new Server<ClientToServerEvents, ServerToClientEvents>(server, {
    cors: { origin: config.corsOrigin, methods: ['GET', 'POST'] },
  })

  app.use(cors({ origin: config.corsOrigin }))
  app.use(express.json())
  app.use('/', createRestRouter(io))

  setupMiddleware(io)
  io.on('connection', socket => registerSocketHandlers(io, socket))

  return { app, io, server }
}
