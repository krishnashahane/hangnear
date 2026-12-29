import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Privacy" };
export default function Page() {
  return (
    <div className="narrow legal">
      <h1>Privacy</h1>
      <p>Last updated 28 December 2026. The short version: we keep what the app needs to work, and nothing to track you.</p>
      <h2>What we store</h2>
      <ul>
        <li><b>Your account:</b> name, email address and a scrambled (hashed) password we can&apos;t read.</li>
        <li><b>What you do here:</b> events and photos you post, events you mark as interested or say you&apos;re going to, group chat messages and reactions, and reports you send.</li>
        <li><b>People:</b> your friends and friend requests, who and what you follow, who you block, whose invites you mute, and &ldquo;Down?&rdquo; invites with their answers, crews, plans and bills you share.</li>
        <li><b>Sign-in sessions:</b> a random key and your browser type, for up to 30 days.</li>
        <li><b>Attempt counts:</b> a scrambled form of your internet address, email or account number, used to stop password guessing, spam and bulk copying. Old counts are cleared.</li>
      </ul>
      <h2>What others can see</h2>
      <p>Anyone on the internet can open an event you post, without an account: its title, photo, description, time, venue, address, price and link. Search engines can list it and may keep a copy for a while after you delete it. Your name isn&apos;t on that public page unless we have checked you as a host. Someone you blocked could still read the public page while signed out.</p>
      <p>You can look around hangnear without an account. Guests see public events and places, how many people are interested or going, and the names of hosts we have checked. They never see other names, chats, guest lists, shared albums or profiles. The one exception is a &ldquo;Down?&rdquo; link, which shows the first name of the member who made it to anyone they send it to.</p>
      <p>Members also see your name on events you post. Your email is never shown. People see how many are interested in or going to an event, not who, with two exceptions: friends can see what you&apos;re into, unless you turn that off in your account, and an event&apos;s host sees the names on its guest list. Group chat messages and reactions are seen by the host and everyone who is going. People you block can&apos;t see you, and we don&apos;t tell them. The site owner can read reports.</p>
      <h2>Finding friends</h2>
      <p>If you choose contacts from your phone, we compare their email addresses with members who agreed to be found and confirmed their address. We do that once and don&apos;t save the addresses. You are only found this way if you turn on &ldquo;Let contacts find me&rdquo;.</p>
      <p>If you say you&apos;re free tonight, your friends see that until 3 in the morning, then it&apos;s gone. When you vote on events, everyone who opens that vote sees your name and what you picked. A &ldquo;Down?&rdquo; invite goes to the one friend you pick, who sees your name and the event, and you see their yes or no. If someone has muted your invites, we don&apos;t tell you. Invites are deleted with the event. Votes are deleted about a month after they start, once their events are over.</p>
      <p>If you answer a &ldquo;Down?&rdquo; link without an account, we keep the first name you type and your yes or no, and show them only to the person who sent the link. A cookie on that page lets you change your answer; we store it scrambled. Answers are deleted with the link or the event.</p>
      <h2>Crews, plans and going alone</h2>
      <p>Everyone in a crew sees who is in it and its plans. Everyone asked to a plan sees who else was asked and what they picked. Plans are deleted 90 days after the evening, or after a year if a crew made them. If you join a small group for people going alone, only the people in that group see it, and it&apos;s gone when you leave the event.</p>
      <h2>Home safe</h2>
      <p>The one friend you pick sees what you wrote, when you mean to be home, and whether you said you&apos;re back. Nobody else does, and we don&apos;t track where you are. It is deleted about a week after it ends. Messages are sent by software and can be late or fail, so this isn&apos;t an emergency service.</p>
      <h2>Being checked</h2>
      <p>If you ask to be checked as a host, for a place you run, or for women-only or students-only events, the site owner reads your name, email address and what you wrote. What you wrote is erased once it&apos;s decided. We never ask for identity documents. That you were checked for women-only or students-only events is never shown to other members, though going to such an event may tell the people there.</p>
      <h2>Splitting a bill</h2>
      <p>Your UPI ID, the amounts and who paid are seen only by the friends on that bill. They are deleted with the bill, after 3 months at most. Payments happen in your own UPI app; we never see or handle them.</p>
      <h2>Location</h2>
      <p>&ldquo;Show distances from me&rdquo; uses your location on your device only. &ldquo;Explore around me&rdquo; sends us your area, rounded to about 1 km, and it is kept in a cookie on your device, not in your account. Until you choose a place, we guess your city from your internet address and don&apos;t store that guess. The map does load tiles for the area you are looking at from OpenFreeMap, which can see your internet address and that area.</p>
      <h2>Other services</h2>
      <p>Photos of famous places load from Wikimedia, which can see your internet address. Pubs, bars and monuments are read by our own server from OpenFreeMap, which only sees that someone looked at an area. When you press &ldquo;Search streets and addresses&rdquo;, or type a venue and address for an event, our server passes the words you typed and your rough area to Photon, without your name or address. We keep the words and the answer for about 30 days, not linked to you, so we don&apos;t have to ask again. &ldquo;Search famous places worldwide&rdquo; works the same way with Wikipedia, and only sends the words. The searches shown under &ldquo;Lately, on this device&rdquo; stay in your browser, are never sent to us, and go when you sign out or press &ldquo;Forget these&rdquo;.</p>
      <h2>Posters</h2>
      <p>When you fill in an event from a poster, our own server reads the words in the picture. The reader doesn&apos;t keep the picture or send it to anyone. The same picture becomes your event photo unless you change it.</p>
      <h2>Tickets</h2>
      <p>You pay on Razorpay&apos;s own page, so we never see your card or UPI details. We keep what was bought, the price and the payment&apos;s number. If you delete your account, that record stays without your name, because sales have to be accounted for.</p>
      <h2>View counts</h2>
      <p>Hosts see how many times their event was opened each day, never by whom. To count each person once, we keep a scrambled code for about a day that we can&apos;t turn back into a name or address. Pictures you share of an event are made on your own device.</p>
      <h2>Reminders and email</h2>
      <p>If you turn on reminders, your browser gives us an address for sending them, which goes through your browser maker (Google, Apple, Mozilla or Microsoft). The message is encrypted on the way. Turning reminders off or signing out removes it. Notifications in the app are cleared after 60 days. We only email you to confirm your address and about your password.</p>
      <p>The weekend email only comes if you turn it on. We remember the town and language you chose for it, and every email has a link that stops it.</p>
      <h2>After an event</h2>
      <p>The shared album can be seen only by the host and people who went. A rating shows your name on the host&apos;s profile. You can remove your photos, and deleting your account removes both.</p>
      <h2>Keeping accounts safe</h2>
      <p>A cookie lets us recognise browsers you have signed in from, so we can warn you about a new one. We keep a security log of things like sign-ins and password changes under a code instead of your name. It can&apos;t be edited, so it stays after you delete your account, but by then nothing links the code to you. If you turn on two-step sign-in, its secret is stored encrypted.</p>
      <h2>Photos</h2>
      <p>We redraw every photo you upload, which removes hidden details such as where it was taken. A photo&apos;s web address is long and random, but anyone who has it can open the photo without signing in.</p>
      <h2>Cookies</h2>
      <p>One keeps you signed in and one remembers the place you are exploring. One is set only if you answer a &ldquo;Down?&rdquo; link. Your browser also remembers whether you chose the map or satellite view. If you tap something that needs an account, that one tap is remembered in the open tab for up to half an hour, so we can finish it once you&apos;re in. There are no advertising or tracking cookies.</p>
      <h2>Who helps us run this</h2>
      <p>Vercel hosts the site and photos, Neon hosts the database, and OpenFreeMap provides the map.{process.env.NEXT_PUBLIC_MAPTILER_KEY && " MapTiler provides its satellite view, so when that is on it sees your IP address and which part of the map you look at."} Vercel also keeps short-term technical logs. Directions open in Google Maps only when you tap them.</p>
      <h2>Your choices</h2>
      <p>You can download your data or delete your account at any time from <Link className="link" href="/account">your account</Link>. Deleting erases your account, events, photos, messages, friends and lists straight away. A group chat closes a day after its event. Copies may stay in our providers&apos; backups and caches for a short time.</p>
      <h2>Questions</h2>
      <p>Open an issue on <a className="link" href="https://github.com/krishnashahane/hangnear/issues" target="_blank" rel="noopener noreferrer">our GitHub page</a>. Issues are public, so please don&apos;t include private details.</p>
    </div>
  );
}
