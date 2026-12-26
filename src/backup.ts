import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { backup } from 'node:sqlite'
import type { DatabaseSync } from 'node:sqlite'
import { openDb } from './db.ts'

const KEEP = 60
const NAME = /^shanghai-\d{4}-\d{2}-\d{2}\.db$/

/** Writes one backup per day and keeps the newest 60. Returns the new file, or null if today's file exists. */
export async function backUp(db: DatabaseSync, dir: string, date = new Date()): Promise<string | null> {
  const file = join(dir, `shanghai-${date.toISOString().slice(0, 10)}.db`)
  if (existsSync(file)) return null
  // Rename at the end, so that an interrupted backup never looks complete.
  const partial = `${file}.partial`
  rmSync(partial, { force: true })
  await backup(db, partial)
  renameSync(partial, file)
  const old = readdirSync(dir).filter((name) => NAME.test(name)).sort().slice(0, -KEEP)
  for (const name of old) rmSync(join(dir, name))
  return file
}

/** Checks every hour, so a backup is also made after the Pi was off at night. */
export function scheduleBackups(db: DatabaseSync, dir: string): void {
  const run = () =>
    backUp(db, dir).then(
      (file) => file && console.log(`Backup saved: ${file}`),
      (error) => console.error('Backup failed:', error),
    )
  run()
  setInterval(run, 60 * 60 * 1000)
}

if (import.meta.main) {
  const dir = process.env.BACKUP_DIR ?? 'data/backups'
  mkdirSync(dir, { recursive: true })
  const file = await backUp(openDb(process.env.DB_PATH ?? 'data/shanghai.db'), dir)
  console.log(file ? `Backup saved: ${file}` : `Today's backup already exists in ${dir}`)
}
