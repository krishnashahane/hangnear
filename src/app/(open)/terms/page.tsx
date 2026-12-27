import type { Metadata } from "next";

export const metadata: Metadata = { title: "Terms" };
export default function Page() {
  return (
    <div className="narrow legal">
      <h1>Terms</h1>
      <p>Last updated 27 December 2026.</p>
      <h2>Posting events</h2>
      <ul>
        <li>Post only real events that you run or have permission to share.</li>
        <li>Get the time, place and price right, and update them if they change.</li>
        <li>Use photos you took or are allowed to share.</li>
        <li>Don&apos;t post private home addresses or other people&apos;s personal details.</li>
      </ul>
      <h2>Not allowed</h2>
      <p>Swearing, sexual content, scams, hate, harassment, sexual services, illegal activity, anything that puts people in danger, or attempts to break or misuse the site. Using a word that isn&apos;t allowed signs you out and locks your account for 2 minutes.</p>
      <h2>Going to events</h2>
      <p>If you can&apos;t come after all, leave the list so someone on the waitlist gets your spot. Your ticket is yours alone and works once.</p>
      <h2>Tickets</h2>
      <p>Some hosts sell tickets on hangnear. The host runs the event and is responsible for it. Razorpay takes the payment, and hangnear keeps a small part of the price. The host is paid after the event.</p>
      <p>You get all your money back if you leave at least a day before the start, if the host changes the event after you paid and you leave before it starts, or if the event is cancelled or taken down. If you leave later than that, the ticket isn&apos;t refunded.</p>
      <h2>Reports</h2>
      <p>Events are public as soon as they are posted, and nobody checks them first. We don&apos;t run these events or check the people behind them. If something looks wrong, use Report on the event. We can remove any event. An event reported by several people is hidden until we have looked at it. You can also block anyone.</p>
      <h2>Staying safe</h2>
      <p>Meet in public places, tell someone where you are going, and be careful before paying anyone in advance. In an emergency, call the local emergency number.</p>
      <h2>Your content</h2>
      <p>What you post stays yours. You let us show it on hangnear until you delete it.</p>
      <h2>No promises</h2>
      <p>hangnear is provided as it is. Details can be wrong or change, so check with the organiser or venue before you travel.</p>
    </div>
  );
}
