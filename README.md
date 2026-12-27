# hangnear

Things to do around you, on a calendar and a map, in any country, city, town or street in the world.

**Live:** https://hangnear.vercel.app

- Calendar, map, explore and search, sharing one set of filters
- Phone layout with a tab bar; on a PC the list sits beside a live map
- Search understands phrases such as "free this weekend"
- Friends, follows and blocking; friends can see what you're into, if you let them
- Say you're going, with limited spots, a waitlist, QR tickets and door check-in
- Repeating events, and a group chat that closes a day after the event
- Reminders a day and an hour before, and when an event changes or is cancelled
- Photo memories and ratings from people who were there, and a badge for checked hosts
- Trip planning by city and dates, and weekend picks based on what you like
- Email confirmation and password reset, once a mail account is connected
- Anyone can look around: calendar, map, search, events and places. Saving, joining, posting, chat and the rest need a free account, and a tap made before signing up is finished afterwards
- Pubs, bars and monuments all over the world, from OpenStreetMap
- "Down?": ask a friend along to an event; they answer yes or no, and can mute you
- Any member can post an event and it is public straight away; members can report one, several reports hide it, and the owner decides
- Swear words, sexual words and slurs can't be posted, and using one locks the account for two minutes
- About 238,000 cities and towns, searchable in any alphabet, plus street search and a map you can tap anywhere
- Times and prices are always in the event's own time zone and currency
- No invented events or numbers. The places are real, with [credited photos](https://hangnear.vercel.app/credits)

## Run it

You need Node 22 or newer and pnpm.

```sh
pnpm install
cp .env.example .env.local     # then fill in APP_SECRET, and the two keys from: pnpm admin security-keys
pnpm test-db                   # throwaway in-memory database, leave running
pnpm dev                       # in a second terminal
```

## Test it

```sh
pnpm typecheck && pnpm lint && pnpm test
pnpm build && pnpm start       # with the test database running
pnpm exec playwright install chromium webkit
pnpm e2e
pnpm e2e:security              # on its own: it pauses the app and signs everyone out
```

## Owner tools

With `DATABASE_URL` set to the real database:

```sh
pnpm admin migrate             # apply database changes
pnpm admin world               # load or refresh the world list (needs unzip)
pnpm admin people              # newest accounts and their ids
pnpm admin owner <id>          # let one account handle reports
pnpm admin password <id>       # reset a forgotten password
```

## How it is built

Next.js, React, Postgres (Drizzle), Better Auth, MapLibre with OpenFreeMap and a satellite view from MapTiler, and Vercel Blob. Cities come from GeoNames, famous places from Wikipedia, pubs, bars and monuments from OpenStreetMap through OpenFreeMap, and street search from Photon.

| Folder | What is in it |
|---|---|
| `src/app` | Pages, routes and styles |
| `src/components` | Interface |
| `src/lib` | Rules, data access, accounts, search and dates |
| `src/db` | Schema and migrations |
| `src/data` | Hand-written places with sources and licences |
| `tests` | Unit, end-to-end, attack and link tests |

Security notes are in [SECURITY.md](SECURITY.md) and [THREAT-MODEL.md](THREAT-MODEL.md).
