"use client";
/** Browse and search every note; open one to see its card back and manage its cards. */
import Link from "next/link";
import { NoteBrowser } from "@/components/cards/note-browser";

export default function BrowsePage() {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold">Notes</h1>
        <Link href="/cards" className="-mr-2 inline-flex min-h-11 min-w-11 items-center justify-center px-2 text-base font-semibold text-accent-ink">Back</Link>
      </div>
      <NoteBrowser />
    </div>
  );
}
