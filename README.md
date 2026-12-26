# Shanghai

Scores and statistics for our Shanghai card games. Node.js, Hono and SQLite. There is no build step.

## Run it

You need Node.js 24 or later.

1. Install the packages: `npm install`
2. Copy `.env.example` to `.env`, and set `SHANGHAI_PASSCODE`.
3. Import the old games into an empty database: `npm run import -- data/sheet.csv`
4. Start the site: `npm run dev`
5. Open http://localhost:3000

`npm run dev` restarts the site when a file in `src/` or `public/` changes. After a change in `.env`, restart it yourself.

## Use it

Anyone can read the site. There are two passcodes in `.env`, and both use the same login page:

| Passcode | Rights |
|---|---|
| `SHANGHAI_PASSCODE` | Start games, add and correct scores |
| `SHANGHAI_ADMIN_PASSCODE` (optional) | The same, and delete games |

- **New game:** choose 3 to 5 players in seat order. The player in seat 1 deals first.
- **Score entry:** add the points of each round. The page shows who deals and who starts.
- **Jokers:** when you enter a round, you can also choose how many jokers each player got. If nobody counted, leave the choice at “–”.
- **Correct a round:** select the round number in the game table.
- **Game settings:** change the date or the first dealer, mark a player who left early, or abandon the game. An admin can also delete the game here.

## How the statistics work

The rules of the card game are on the Rules page of the site (`src/rules.ts`).

- The lowest total wins. If players tie, each of them gets a win.
- Exactly one player has 0 points in each round.
- If a player leaves early, the game does not count in their games, wins or averages. Their rounds still count in round statistics.
- Unfinished games do not count.
- Score entry records if each player placed their cards. For old games, `src/placing.ts` estimates it from the points.
- Joker statistics use only rounds where somebody counted the jokers. Old games have no counts.
- `src/ratings.ts` explains the skill rating (Elo) and the fair win rate.

The database stores only raw scores. `src/stats.ts` calculates everything else.

## Languages

The site is in English and Finnish. The text is in `src/i18n.ts`, and the rules of the game are in `src/rules.ts`. A visitor gets the language of their browser, until they choose one in the menu.

## Test it

Run `npm test` and `npm run typecheck`. The import test needs `data/sheet.csv` and `data/expected.json`. Git ignores `data/`, because it contains real names and scores.

## Install it on the Raspberry Pi

You need Docker with Compose, and the USB disk at `/mnt/usbdisk`.

1. On the Pi, get the code:
   ```sh
   git clone https://github.com/auttij/shanghai.git /opt/docker/shanghai
   cd /opt/docker/shanghai
   mkdir -p data /mnt/usbdisk/shanghai-backups
   cp .env.example .env && chmod 600 .env
   ```
2. Run `id -u` and `id -g`. If a result is not 1000, set `APP_UID` or `APP_GID` in `.env`. This user must own `data` and the backup folder.
3. Set `SHANGHAI_PASSCODE` in `.env`.
4. On the computer with the current data, stop the site. Then make a copy of the database and send it to the Pi:
   ```sh
   npm run backup
   scp data/backups/shanghai-<date>.db <user>@<pi>:/opt/docker/shanghai/data/shanghai.db
   ```
5. On the Pi, start the site: `docker compose up -d --build`
6. Check it: `curl -I http://127.0.0.1:3000`

### Open it to the internet

The tunnel connects from the Pi to Cloudflare, so the router needs no open ports. You need a domain that uses Cloudflare DNS.

1. In the Cloudflare dashboard, create a tunnel and copy its token.
2. Add a public hostname to the tunnel, with the service `http://shanghai:3000`.
3. Set `TUNNEL_TOKEN` in `.env`.
4. Run `docker compose --profile tunnel up -d`

### Update it

Run `git pull`, then `docker compose --profile tunnel up -d --build`.

### Backups

The site saves one backup per day to the USB disk and keeps the newest 60. To restore one, run `docker compose stop shanghai`, delete `data/shanghai.db-wal` and `data/shanghai.db-shm`, copy the backup over `data/shanghai.db`, and run `docker compose start shanghai`.
