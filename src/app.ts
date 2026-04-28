import express from 'express'
import { createServer } from 'http'
import { Server } from 'socket.io'
import cors from 'cors'
import helmet from 'helmet'
import { createClient } from 'redis'
import { createAdapter } from '@socket.io/redis-adapter'

import { config } from './config.js'
import type { ClientToServerEvents, ServerToClientEvents, AppServer } from './types.js'
import { createRestRouter } from './controllers/rest.js'
import { registerSocketHandlers } from './controllers/socket.js'
import { setupMiddleware } from './middleware/index.js'

export async function createApp(): Promise<{
  app: express.Application
  io: AppServer
  server: ReturnType<typeof createServer>
}> {
  const app = express()
  const server = createServer(app)

  const io: AppServer = new Server<ClientToServerEvents, ServerToClientEvents>(server, {
    cors: { origin: config.corsOrigin, methods: ['GET', 'POST'] },
  })

  if (config.redis) {
    const { host, port, password, keyPrefix } = config.redis
    const pubClient = createClient({ socket: { host, port }, password })
    const subClient = pubClient.duplicate()

    pubClient.on('error', (err: Error) => console.error('Redis pub client error:', err))
    subClient.on('error', (err: Error) => console.error('Redis sub client error:', err))

    await Promise.all([pubClient.connect(), subClient.connect()])
    console.log('Redis adapter connected')

    io.adapter(createAdapter(pubClient, subClient, { key: keyPrefix }))
  }

  app.use(helmet())
  app.use(cors({ origin: config.corsOrigin }))
  app.use(express.json())
  app.use('/', createRestRouter(io))

  setupMiddleware(io)
  io.on('connection', socket => registerSocketHandlers(io, socket))

  return { app, io, server }
}
