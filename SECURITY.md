# Security

## Report a problem

Please use **Security → Report a vulnerability** on this repository, not a public issue.

## How hangnear is protected

| Area | What is in place |
|---|---|
| Access | Nothing inside the app opens without an account; signed-out visitors only get sign-in, sign-up, the policies and photo credits. Every change checks who is asking on the server. You can only edit or delete your own events. The review queue answers "not found" to everyone but the site owner. |
| Review | New and edited events, and events whose poster changes their name, stay private until approved. An approval only counts for the exact version that was read. |
| Accounts | Passwords are hashed with scrypt. Sessions live in the database, use HttpOnly cookies, and end on sign-out. Changing a password signs out other devices. |
| Guessing and spam | Sign-in, sign-up, posting, uploads, reports and saves are all limited, using counters shared by every server. |
| Input | Everything is checked against strict rules. Links must be `https`. Database queries are parameterised. Text is never treated as HTML. |
| Browser | A Content Security Policy with a new key per page blocks injected scripts. Framing is refused and HTTPS is enforced. |
| Other websites | Changes are refused unless they come from hangnear itself. |
| Uploads | JPG, PNG and WebP only, up to 4 MB, always redrawn on the server, which strips location and hidden data. |
| Privacy | Location never leaves the device. No advertising or tracking. People can download or erase their data. |
| Supply chain | Locked dependency versions, automatic update checks, and build steps pinned to exact versions. |

The account library's own web endpoints are not exposed, so there is no way around the limits above.

## Audit, 26 December 2026

Tested against a production build with two members, a signed-out visitor and the owner. The attack tests are in `tests/e2e/attack.spec.ts` and run on every change. They replay real requests as other people, forge requests from another site, and try hostile uploads, copied cookies, password guessing and script injection.

Found and fixed:

1. Someone could change their display name after approval and show unreviewed text on a public event. A name change now sends their events back to review.
2. Changing a password also signed out the device making the change. It now signs out only the others.
3. Missing or hidden events showed the right message but answered with status 200. They now answer 404.
4. A development-only dependency had a known weakness. It is pinned to a fixed version.
5. The security policy skipped some addresses that merely looked like static files. Those rules are now exact.
6. Signing out ignored server errors, so a failed sign-out could look successful. It now says you are still signed in.
7. Losing the connection while saving replaced the page with an error screen. The page now stays, with a short message.
8. A tap made just after a page appeared could do nothing. Early taps are now remembered and carried out. The small script that does this is fixed text and carries the page's own key.

## Known limits

- **Email addresses are not verified, and there is no emailed password reset**, because no email provider is connected. The owner can reset a password with `pnpm admin password`.
- **Sign-up reveals little but not nothing.** A failed sign-up suggests the address may already have an account. Closing this fully needs email verification.
- **No two-step sign-in**, including for the owner. Use a long, unique password for that account.
- **Photos have unguessable public addresses**, so anyone given the address can open one before its event is approved.
- **Inline style attributes are allowed**, because the map and animations need them. Inline scripts are not.
- No audit can prove software is completely safe. An independent review is worthwhile before handling payments or sensitive data.
