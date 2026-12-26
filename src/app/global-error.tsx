"use client";

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return <html lang="en-IN"><body><main><h1>Something went wrong</h1><p>Please try again in a moment.</p><button type="button" onClick={reset}>Try again</button></main></body></html>;
}
