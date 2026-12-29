<div align="center">

<img src="public/icon-192.png" width="72" alt="">

# hangnear

**Find things to do near you, on a calendar and a map, anywhere in the world.**

[**Open hangnear**](https://hangnear.vercel.app) · [Releases](https://github.com/krishnashahane/hangnear/releases) · [Container image](https://github.com/krishnashahane/hangnear/pkgs/container/hangnear) · [Security](SECURITY.md)

[![Checks](https://github.com/krishnashahane/hangnear/actions/workflows/checks.yml/badge.svg?branch=main)](https://github.com/krishnashahane/hangnear/actions/workflows/checks.yml)

</div>

![The map of London, with museums, landmarks and pubs beside a list](docs/map.webp)

Browse free, with no account. Sign up to save, join, post or ask a friend along.

Events are only ever added by the people who use hangnear. It never invents events, people or numbers, so a new area starts empty until someone posts there. Places are real, from Wikipedia and OpenStreetMap. A pub or monument with no free photo shows one of another place of the same kind, and says so.

## What it does

<img src="docs/explore-phone.webp" width="250" align="right" alt="Explore in Mumbai on a phone">

**Find something**
- Calendar, map, explore and search, all sharing one set of filters
- Search that understands "friday evening", "under 500", "31 december" and "pubs in mumbai", in English, Hindi, Marathi and Spanish. It forgives typing slips, looks further away, and always offers a next step
- About 238,000 cities and towns, searchable in any alphabet, plus streets
- Landmarks, pubs, bars and monuments around the world
- "Tonight near me": the next few hours on one screen, and who's going
- Times and prices in the event's own time zone and currency

**Go together**
- "Down?": ask a friend to an event, and they answer yes or no. Friends without an account answer from a WhatsApp link
- Plan an evening: pick friends and a date, vote on up to three real options, and it's on once enough of you say yes
- Crews: a regular group with its own calendar and a "when are we meeting?" nudge
- Going solo: meet up to four others who are also going alone
- Split the bill by UPI in India, straight between friends
- Friends, follows, group votes and "Free tonight?"
- A group chat for each event, which closes a day after it ends
- Limited spots, a waitlist, QR tickets and check-in at the door
- Reminders, and a message when plans change

**Host something**
- Post in a few steps, or fill in the form from a photo of a poster
- Repeating events, a guest list and turnout numbers
- Copy a past event to a new date, message everyone going, and see who comes back
- Pubs, cafés and halls can claim their page and post weekly nights
- A shared album for everyone who went, and ratings only from people checked in at the door

**Stay safe**
- "Home safe": one friend is told if you don't say you're home. It isn't an emergency service, and alerts can be late
- Women-only and students-only events, for people the site owner has checked
- Blocking, muting and reports; three separate reports hide an event until it is checked
- A word filter for event text, names and chat
- Two-step sign-in, and a download or full deletion of your data at any time

It works on phones and computers, in English, Hindi, Marathi and Spanish.

<br clear="right">

![The front page](docs/home.webp)

### Built, but switched off on the live site

| Feature | What it is waiting for |
|---|---|
| Emailed password reset, email confirmation and the weekend email | A mail account |
| Satellite map | A MapTiler key |
| Ticket sales in rupees | A Razorpay account |

## Try it on your computer

You need [Docker](https://docs.docker.com/get-started/get-docker/). In an empty folder on macOS or Linux:

```sh
curl -fLO https://github.com/krishnashahane/hangnear/releases/latest/download/compose.yaml

# Make your own secrets, once. Keep this file private.
docker run --rm ghcr.io/krishnashahane/hangnear node admin.mjs security-keys > .env
echo "APP_SECRET=$(openssl rand -base64 48)" >> .env

docker compose up --detach --wait app
docker compose run --rm setup node admin.mjs world   # loads the world's towns, once
```

Then open http://localhost:3000. `docker compose down` stops it and keeps your data.

> [!IMPORTANT]
> The image is for trying hangnear on your own computer. Its secure cookies and visitor limits rely on Vercel, where the real site runs, so don't put the image on the open internet as it is.

## Work on the code

You need Node 22 or newer and pnpm.

```sh
pnpm install
cp .env.example .env.local     # then fill in APP_SECRET, and the two keys from: pnpm admin security-keys
pnpm test-db                   # throwaway in-memory database, leave running
pnpm dev                       # in a second terminal
```

Every setting is explained in [.env.example](.env.example).

### Test it

```sh
pnpm typecheck && pnpm lint && pnpm test
pnpm build && pnpm start       # with the test database running
pnpm exec playwright install chromium webkit
pnpm e2e
pnpm e2e:security              # on its own: it pauses the app and signs everyone out
```

Every change goes through the same checks on GitHub, in Chrome and Safari at phone and computer sizes, before it can be merged.

### Owner tools

With `DATABASE_URL` set to the real database:

```sh
pnpm admin migrate             # apply database changes
pnpm admin world               # load or refresh the world list (needs unzip)
pnpm admin people              # newest accounts and their ids
pnpm admin owner <id>          # let one account handle reports
pnpm admin password <id>       # reset a forgotten password
pnpm admin backup <folder>     # save a locked backup
```

The full list is at the top of [scripts/admin.ts](scripts/admin.ts).

## How it is built

Next.js and React, Postgres with Drizzle, Better Auth, MapLibre and Vercel Blob.

| Folder | What is in it |
|---|---|
| `src/app` | Pages, routes and styles |
| `src/components` | Interface |
| `src/lib` | Rules, data access, accounts, search and dates |
| `src/db` | Schema and migrations |
| `src/data` | Hand-written places with sources and licences |
| `scripts` | Owner tools and the test database |
| `tests` | Unit, end-to-end, attack and link tests |

## Security

[SECURITY.md](SECURITY.md) lists what is in place and what is not, and [THREAT-MODEL.md](THREAT-MODEL.md) covers what could go wrong. Nobody independent has audited hangnear. Found a problem? Please [report it privately](https://github.com/krishnashahane/hangnear/security/advisories/new), not in a public issue.

## Credits

- Maps: [OpenFreeMap](https://openfreemap.org), © [OpenMapTiles](https://openmaptiles.org), data from [OpenStreetMap](https://www.openstreetmap.org/copyright)
- Cities and towns: [GeoNames](https://www.geonames.org), CC BY 4.0
- Street search: [Photon](https://photon.komoot.io)
- Famous places: Wikipedia and Wikimedia Commons, with each photographer and licence named on the place's page or under [photo credits](https://hangnear.vercel.app/credits), including for the photos in the pictures above

## Using this code

You are welcome to read the code. It has no open-source licence yet, so please ask before reusing it. The map data, photos and packages keep their own licences.
