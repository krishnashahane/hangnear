# Security

## Report a problem

Please use **Security → Report a vulnerability** on this repository, not a public issue.

## How hangnear is protected

| Area | What is in place |
|---|---|
| Access | Guests can look: the calendar, map, search, events, places and cities. Saving, joining, following, reporting, posting, inviting, voting, profiles, chats, guest lists and shared albums need an account, and the server checks that for every change and every private page; the sign-up window in the app is only a courtesy. What guests are sent leaves out hosts' names (unless checked) and every account number. One address can open 400 pages a minute, and guests together can only have so many new areas looked up a day. What a guest was about to do before signing up is kept in their own tab, never in a link, so a link can't act for a new member. Only the server can reach the database. You can only edit or delete your own events. The reports page answers "not found" to everyone but the site owner. |
| Moderation | Swear words, sexual words and slurs are refused in event text and names, including common disguises, and using one signs the person out everywhere and locks the account for two minutes. Events are public on the internet as soon as they are posted. The same words are refused in group chats. Members can report an event and the owner can take it down. Three open reports from accounts at least a day old hide an event until the owner decides. The poster can delete a taken-down event but not change it back. |
| People | Blocking works both ways and is applied in the database queries: events, profiles, chats, guest lists, friend requests and invites. "Down?" invites only go between friends, once per friend and event, which the database enforces; a muted friend's invites are dropped without telling them. Emails are never shown. Matching contacts only finds members who agreed to it and confirmed their address, is limited to 10 tries a day, and stores nothing. |
| Invite links | A "Down?" link is 144 random bits and shows a first name and the event, which is public already. Only its maker sees the answers. It stops working when they turn it off or the event ends, and answers are limited by link and address. |
| Plans, crews and bills | Only the people asked can open them, and the server checks that on every read and change. You can only add friends. The plan is locked while votes are counted, so it's confirmed once. Blocking someone removes you both from what you share. |
| Home safe | Only the one friend chosen sees it. No location is asked for. If that friend blocks you or deletes their account, you're told that nobody is watching. |
| Checks | The site owner decides by hand, with two-step sign-in on. We refuse to collect identity documents, and the note is erased once it's decided. Women-only and students-only rules are applied by the server when joining and posting. |
| Guest lists and chat | Only the host sees the guest list and can check people in. Only the host and people who are going can read or write in the chat, which closes a day after the event. Joining locks the event, so the last spot can't be given twice, and each ticket works once. |
| Albums and ratings | Only the host and people who went can see or add photos: those checked in at the door, or everyone on the list if nobody was. Only people the host checked in can rate, and the host can't rate their own event. The author, host and owner can remove a photo, which also erases the file. |
| Notifications | Messages only go to the push services run by browser makers, from a fixed list, so our server can't be pointed at another address. Links in them always stay on hangnear. The reminder timer needs a secret, compared in constant time. |
| Email | Optional. Reset links work once, for 30 minutes, and sign out every device; the answer is the same whether or not an account exists. Opening a link changes nothing until a button is pressed. Mail always travels encrypted. Once email is on, posting, chatting and friend requests need a confirmed address. |
| Two-step sign-in | Codes from an authenticator app (RFC 6238). Each works once, tries are limited, and there are ten recovery codes kept only as keyed hashes. The check sits where sessions are made, so a way in that forgets it is refused. Reports, moderation and owner tools don't open without it. |
| Permissions | One policy file decides who may do what, and refuses anything it doesn't list. Members, moderators and the owner have different abilities; far-reaching ones need a sign-in from the last half hour, and nobody decides a report about themselves. |
| Stored secrets | Authenticator secrets are locked with AES-256-GCM, each under its own key, tied to its account so it can't be copied to another. Those keys are locked by one that is replaced every 90 days, which is locked by a root key kept only in the host's secret store. |
| Audit log | Sign-ins, privileged actions and refusals go in a log the database won't change or delete. Each line includes a hash of the last, the end is signed with Ed25519, and signatures are copied to GitHub's public job logs, so rewriting history shows. Anyone can fetch the latest at `/api/audit`. |
| Watching | Hourly counts of failed sign-ins, sign-ups, refusals and limits are compared with the past week, and the owner is alerted to spikes. People are told about sign-ins from a new browser and about password guessing. |
| Emergencies | The owner can pause every change, sign everyone out and replace keys, from the app or a trusted computer. See [the threat model](THREAT-MODEL.md). |
| Backups | Locked with X25519, RSA-4096 and ML-KEM-1024 together: all three private keys are needed, and none of them is on a server. A restore is tested on every change. |
| Accounts | Passwords are hashed with Argon2id (64 MB, 3 passes); older scrypt hashes are replaced at the next sign-in. Sessions live in the database, use HttpOnly cookies, and end on sign-out. Changing a password signs out other devices. |
| Guessing and spam | Sign-in, sign-up, posting, uploads, reports, saves, joining, messages, friend requests, invites, follows and blocks are all limited, using counters shared by every server. |
| Input | Everything is checked against strict rules. Links must be `https`. Database queries are parameterised. Text is never treated as HTML. |
| Browser | A Content Security Policy with a new key per page blocks injected scripts. Framing is refused and HTTPS is enforced. |
| Other websites | Changes are refused unless they come from hangnear itself. |
| Uploads | JPG, PNG and WebP only, up to 4 MB, always redrawn on the server, which strips location and hidden data. |
| Outside services | Only our server talks to Wikipedia and the address service, at fixed addresses, with a time limit, and never with a name, email or visitor address. Answers are treated as untrusted text and kept, and each service has limits per minute and per day shared by everyone, so nobody can use hangnear to flood them or fill the database. |
| Privacy | Exact location never leaves the device; “Explore around me” sends an area rounded to about 1 km. The chosen place stays in a cookie, not in the account. No advertising or tracking. People can download or erase their data. |
| Supply chain | Locked dependency versions, automatic update checks, and build steps pinned to exact versions. |

The account library's own web endpoints are not exposed, so there is no way around the limits above.

## Audit, 26 December 2026

Tested against a production build with two members, a signed-out visitor and the owner. The attack tests are in `tests/e2e/attack.spec.ts` and run on every change. They replay real requests as other people, forge requests from another site, and try hostile uploads, copied cookies, password guessing and script injection.

Found and fixed:

1. Someone could change their display name after approval and show unreviewed text on a public event. This was fixed by sending events back to review. Events have since stopped needing approval, so it no longer applies.
2. Changing a password also signed out the device making the change. It now signs out only the others.
3. Missing or hidden events showed the right message but answered with status 200. They now answer 404.
4. A development-only dependency had a known weakness. It is pinned to a fixed version.
5. The security policy skipped some addresses that merely looked like static files. Those rules are now exact.
6. Signing out ignored server errors, so a failed sign-out could look successful. It now says you are still signed in.
7. Losing the connection while saving replaced the page with an error screen. The page now stays, with a short message.
8. A tap made just after a page appeared could do nothing. Early taps are now remembered and carried out. The small script that does this is fixed text and carries the page's own key.
9. After an update to hangnear, pages that were already open could no longer save, and blamed the connection. Updates now share one lasting key, and a page that is out of date reloads itself and keeps the draft.
10. Text typed while a page was still loading could be wiped, which left sign-up stuck. It is now kept.

## Known limits

- **Home safe is not an emergency service.** The timer runs about every 15 minutes, can be late or fail, and tells the friend by notification only.
- **Checks are one person's judgement.** Someone could deceive the owner, so a women-only or students-only event is not a guarantee about who comes.
- **A host decides who counts as checked in**, so they could leave out someone who would rate them badly.
- **"Paid" on a split bill is only what people say.** hangnear never sees the payment.
- **Until a mail account is connected** (`SMTP_URL`, `MAIL_FROM`), email addresses are not verified and there is no emailed password reset. The owner can reset a password with `pnpm admin password`.
- **Sign-up reveals little but not nothing.** A failed sign-up suggests the address may already have an account. Closing this fully needs email verification.
- **Nobody checks events before they appear.** The word filter can be dodged with new spellings and can't judge photos. A scam or a rude post stays up until someone reports it and the owner acts. Posting is limited to 20 saves a day for each account.
- **Wikimedia sees visitors' internet addresses** when photos of famous places load from it.
- **Searching for famous places worldwide** sends the typed words to Wikipedia, only when someone presses the button. Searches further away never look at host names for a guest, and leave out blocked and hidden events. Recent searches stay in the browser and are cleared on signing out.
- **Street search depends on a free public service** that can be slow, refuse requests or go away. `GEOCODER_URL` can point to another copy. Searching cities, regions and countries does not depend on it.
- **Two-step sign-in is optional for members**, and app codes can be phished by a convincing fake site. Passkeys would be stronger.
- **Someone who controls the hosting account controls everything**, including the root key. Protect the Vercel, Neon and GitHub accounts with two-step sign-in too.
- **The log shows tampering; it doesn't prevent it.** A database administrator could switch off its protection, but the change wouldn't match the signatures already published.
- **Backups are made by hand** with `pnpm admin backup`. They leave out photo files, which stay in the photo store.
- **The lattice library (ML-KEM) hasn't had an independent audit**, so it is only ever used together with X25519 and RSA. HTTPS and signatures here are not claimed to resist quantum computers.
- **All testing so far was done by the project itself.** Nobody independent has audited or attacked it.
- **Public pages are public.** Blocking someone hides your events from their account, not from their signed-out browser, and search engines can keep copies for a while.
- **Photos have unguessable public addresses**, so anyone given the address can open one without an account.
- **Inline style attributes are allowed**, because the map and animations need them. Inline scripts are not.
- No audit can prove software is completely safe. An independent review is worthwhile before handling payments or sensitive data.
