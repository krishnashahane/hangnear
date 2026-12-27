"use server";

import { cookies } from "next/headers";
import { isLang } from "./say";

/** Remembers a language on this device. Works signed out too, and changes nothing else. */
export async function setLang(to: string) {
  if (isLang(to)) (await cookies()).set("lang", to, { path: "/", maxAge: 31_536_000, sameSite: "lax", httpOnly: true, secure: process.env.VERCEL === "1" });
}
