import type { Metadata } from "next";
import { PostForm } from "@/components/post-form";
import { needViewer } from "@/lib/guard";

export const metadata: Metadata = { title: "Post an event" };
export default async function Page() {
  await needViewer("/post");
  return <PostForm id={null} />;
}
