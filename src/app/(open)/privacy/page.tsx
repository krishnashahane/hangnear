import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Privacy" };
export default function Page() {
  return (
    <div className="narrow legal">
      <h1>Privacy</h1>
      <p>Last updated 26 December 2026. The short version: we keep what the app needs to work, and nothing to track you.</p>
      <h2>What we store</h2>
      <ul>
        <li><b>Your account:</b> name, email address and a scrambled (hashed) password we can&apos;t read.</li>
        <li><b>What you do here:</b> events and photos you post, events you mark as interested, and reports you send.</li>
        <li><b>Sign-in sessions:</b> a random key and your browser type, for up to 30 days.</li>
        <li><b>Attempt counts:</b> a scrambled form of your internet address, email or account number, used to stop password guessing and spam. Old counts are cleared.</li>
      </ul>
      <h2>What others can see</h2>
      <p>Your name appears on events you post. Your email never does. People see how many are interested in an event, not who. The site owner can read events waiting for review, and reports.</p>
      <h2>Location</h2>
      <p>If you share your location, it is used on your device to show distances and is never sent to us. The map does load tiles for the area you are looking at from OpenFreeMap, which can see your internet address and that area.</p>
      <h2>Photos</h2>
      <p>We redraw every photo you upload, which removes hidden details such as where it was taken. A photo&apos;s web address is long and random, but anyone who has it can open the photo, even before the event is approved.</p>
      <h2>Cookies</h2>
      <p>One keeps you signed in and one remembers your city. There are no advertising or tracking cookies.</p>
      <h2>Who helps us run this</h2>
      <p>Vercel hosts the site and photos, Neon hosts the database, and OpenFreeMap provides the map. Vercel also keeps short-term technical logs. Directions open in Google Maps only when you tap them.</p>
      <h2>Your choices</h2>
      <p>You can download your data or delete your account at any time from <Link className="link" href="/account">your account</Link>. Deleting erases your account, events, photos and saved list straight away. Copies may stay in our providers&apos; backups and caches for a short time.</p>
      <h2>Questions</h2>
      <p>Open an issue on <a className="link" href="https://github.com/krishnashahane/hangnear/issues" target="_blank" rel="noopener noreferrer">our GitHub page</a>. Issues are public, so please don&apos;t include private details.</p>
    </div>
  );
}
