import { config } from './config.js'
import { createApp } from './app.js'

process.on('uncaughtException', (err) => {
  console.error('uncaughtException', err)
  process.exit(1)
})

process.on('unhandledRejection', (reason) => {
  console.error('unhandledRejection', reason)
  process.exit(1)
})

const { server } = await createApp()
server.listen(config.port, () => console.log(`Listening on port ${config.port}`))
