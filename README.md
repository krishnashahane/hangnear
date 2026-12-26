# hangnear

Things to do around you, on a calendar and a map. Pune, Mumbai, Bengaluru and Delhi.

**Live:** https://hangnear.vercel.app

- Calendar, map, explore and search, sharing one set of filters
- Phone layout with a tab bar; on a PC the list sits beside a live map
- Search understands phrases such as "free this weekend"
- You need a free account to look around
- Any member can post an event; the site owner reads each one before it goes public
- No invented events or numbers. The places are real, with [credited photos](https://hangnear.vercel.app/credits)

## Run it

You need Node 22 or newer and pnpm.

```sh
pnpm install
cp .env.example .env.local     # then fill in APP_SECRET
pnpm test-db                   # throwaway in-memory database, leave running
pnpm dev                       # in a second terminal
```

## Test it

```sh
pnpm typecheck && pnpm lint && pnpm test
pnpm build && pnpm start       # with the test database running
pnpm exec playwright install chromium webkit
pnpm e2e
```

## Owner tools

With `DATABASE_URL` set to the real database:

```sh
pnpm admin migrate             # apply database changes
pnpm admin people              # newest accounts and their ids
pnpm admin owner <id>          # give one account the review queue
pnpm admin password <id>       # reset a forgotten password
```

## How it is built

Next.js, React, Postgres (Drizzle), Better Auth, MapLibre with OpenFreeMap, and Vercel Blob.

| Folder | What is in it |
|---|---|
| `src/app` | Pages, routes and styles |
| `src/components` | Interface |
| `src/lib` | Rules, data access, accounts, search and dates |
| `src/db` | Schema and migrations |
| `src/data` | Real places with sources and licences |
| `tests` | Unit, end-to-end, attack and link tests |

Security notes are in [SECURITY.md](SECURITY.md).
