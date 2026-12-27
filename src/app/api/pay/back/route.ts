import { redirect } from "next/navigation";
import { address, allow } from "@/lib/limit";
import { settle } from "@/lib/tickets";
import { id as idSchema } from "@/lib/validate";

/** Where people land after paying. What the address says is ignored; Razorpay is asked instead. */
export async function GET(request: Request) {
  const id = idSchema.safeParse(new URL(request.url).searchParams.get("order"));
  let event: string | null = null;
  if (id.success && await allow("pay-back", await address(), 30, 600)) event = await settle(id.data).catch((e) => { console.error("payment not checked", e instanceof Error ? e.message : "unknown"); return null; });
  redirect(event ? `/e/${event}` : "/account");
}
