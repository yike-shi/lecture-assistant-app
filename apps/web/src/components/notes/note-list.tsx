"use client";

import { FileText } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";

import { useSharedNotes } from "@/lib/shared-notes";

/** The notes every user can read, on the home page. Nothing when there are none. */
export function NoteList() {
  const t = useTranslations("sharedNotes");
  const format = useFormatter();
  const notes = useSharedNotes();
  const items = notes.data?.items ?? [];
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="shared-notes-heading" className="flex flex-col gap-3">
      <h2 id="shared-notes-heading" className="text-lg font-semibold">
        {t("title")}
      </h2>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((note) => (
          <li key={note.id}>
            <Link
              href={`/notes/${note.id}`}
              className="flex h-full gap-3 rounded-lg border p-4 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
            >
              <FileText aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
              <span className="flex min-w-0 flex-col gap-1">
                <span className="font-medium">{note.course_title}</span>
                <span className="text-sm">{note.title}</span>
                <span className="text-sm text-muted-foreground">
                  {format.dateTime(new Date(note.lecture_date), {
                    dateStyle: "long",
                    timeZone: "UTC",
                  })}{" "}
                  · {t("pages", { count: note.page_count })}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
