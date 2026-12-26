"use client";

import { Empty } from "@/components/cards";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return <div className="narrow"><h1 className="sr">Something went wrong</h1><Empty title="Something went wrong"><p>It&apos;s us, not you. Try again in a moment.</p><button type="button" className="btn" onClick={reset}>Try again</button></Empty></div>;
}
