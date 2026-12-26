import { serve } from '@hono/node-server'
import { createApp } from './app.ts'
import { scheduleBackups } from './backup.ts'
import { openDb } from './db.ts'

const passcode = process.env.SHANGHAI_PASSCODE || undefined
const db = openDb(process.env.DB_PATH ?? 'data/shanghai.db')
if (process.env.BACKUP_DIR) scheduleBackups(db, process.env.BACKUP_DIR)

// Only this machine can connect by default. Set HOST=0.0.0.0 in a container.
const hostname = process.env.HOST ?? '127.0.0.1'

serve({ fetch: createApp(db, passcode).fetch, port: Number(process.env.PORT ?? 3000), hostname }, (info) => {
  console.log(`Shanghai runs at http://localhost:${info.port}`)
  if (!passcode) console.log('SHANGHAI_PASSCODE is not set, so the site is read-only.')
})
