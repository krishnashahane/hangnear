# Threat model

What could go wrong, what is in place, and what is left. This describes risks being reduced, not removed.

## What matters most

1. Accounts, passwords and emails
2. Who is going where and when, friends, and private chats: knowing where someone will be can put them in danger
3. The owner's powers
4. Trust that events and hosts are real

## Who might attack

Bots and spammers · someone targeting one person (an ex, a stalker) · a dishonest host or guest · a thief with a leaked database or backup · someone who gets into the owner's account · a hostile package

## Where trust changes

Nothing is trusted because of where it comes from. Each crossing is checked again:

browser → server (session, origin, limits, strict input) · server action → data (ownership or policy) · server → database (its own password, encrypted) · server → outside services (fixed addresses, untrusted answers) · server → backup (locked so the server can't reopen it)

## Threats (STRIDE)

| Threat | In place | What is left |
|---|---|---|
| **Pretending**: stolen or guessed passwords | Argon2id, limits for each address and account, warnings, two-step sign-in | Optional for members; codes can be phished |
| **Pretending**: stolen session cookie | HttpOnly, Secure, SameSite; ends on password change; far-reaching actions need a recent sign-in | A cookie stolen by malware works until it ends |
| **Tampering** with data in requests | Ownership checked on the server, strict input, parameterised queries | |
| **Tampering** with stored secrets | AES-256-GCM tied to the account; any change makes it unreadable | |
| **Denying** an action | Chained, signed log with copies outside our servers | Up to about 15 minutes, or longer if GitHub is late, before the newest lines are signed |
| **Leaking**: database copied | Hashed passwords, locked secrets, no exact locations | Names, emails, events, chats, plans, home times and UPI IDs are readable in the live database |
| **Leaking**: backup copied, now or kept until quantum computers exist | X25519 + RSA-4096 + ML-KEM-1024 | Losing the private keys loses the backups |
| **Leaking**: finding out who has an account | Same answers and timing for resets and sign-in | A failed sign-up is a hint |
| **Blocking** the service | Limits, size caps, pause switch | A large flood depends on the host's protection |
| **Gaining powers** | One policy, refuse by default, two-step sign-in for staff | Whoever controls hosting controls everything |
| **Stalking** | Two-way blocks, only hosts see guest lists, activity sharing can be turned off | A host sees who is coming to their event; a "Down?" link shows a first name to anyone it is passed to |
| **Lying** to get into a women-only or students-only event | Checked by the owner, applied by the server, can be taken back | It rests on one person's judgement |
| **Relying** on Home safe in real danger | Says plainly that it isn't an emergency service, and warns if nobody is watching | Alerts can be late or fail |
| **Hostile package** | Locked versions, pinned build steps, audits, strict page policy | New attacks on known packages |

## Keys

| Key | Kept | Replaced |
|---|---|---|
| Root (`VAULT_ROOT`) | Host's secret store, plus one offline copy | By hand: turn two-step sign-in off and on for everyone |
| Vault keys | Database, locked by the root | Automatically every 90 days, or at once with "Sign everyone out" |
| One per secret | Beside the secret, locked by a vault key | When the secret changes |
| Log signing (Ed25519) | Host's secret store | By hand; put the old public key in `AUDIT_OLD_PUBLIC_KEYS` |
| Backup private keys | Offline only, in two places | Once a year, keeping old ones as long as their backups |

## If there is a break-in

1. **Contain.** Security → Pause, or `pnpm admin lockdown on`. Then "Sign everyone out".
2. **Keep evidence.** Run `pnpm admin backup` before changing anything. Compare the log with the signatures in GitHub's job logs.
3. **Close the hole.** Change the database password, `APP_SECRET`, `CRON_SECRET` and photo token at the host. Release the fix.
4. **Tell people.** Say what happened, what was taken and what to do, plainly and soon. The law may set deadlines: India's CERT-In asks for reports within 6 hours, and the GDPR gives 72. Get legal advice.
5. **Recover.** If data was damaged, restore a checked backup into a new, empty database.
6. **Learn.** Add a test that would have caught it, and update this page.
