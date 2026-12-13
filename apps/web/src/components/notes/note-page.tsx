"use client";

import type { SharedNoteDetail } from "@lecture-assistant/api-client";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useMe } from "@/lib/auth/session";
import { isNotFound } from "@/lib/courses";
import { useSharedNote, useSharedNotePage } from "@/lib/shared-notes";
import { useTrack, useTrackOnce } from "@/lib/track";
import { useActiveTime } from "@/lib/use-active-time";

/** /notes/[noteId]: read a note inside the site, page by page (ADR 0032). */
export function NotePage({ noteId }: { noteId: string }) {
  const t = useTranslations("sharedNotes");
  const te = useTranslations("errors");
  const tg = useTranslations("auth.guard");
  const { data: me } = useMe();
  const note = useSharedNote(noteId);

  if (note.isPending || !me) return <p role="status">{t("loading")}</p>;
  if (note.isError) {
    return isNotFound(note.error) ? (
      <div>
        <h1 className="mb-2 text-2xl font-semibold">{tg("notFoundTitle")}</h1>
        <p className="text-muted-foreground">{tg("notFoundBody")}</p>
      </div>
    ) : (
      <Alert tone="error">{te("generic")}</Alert>
    );
  }
  return (
    <article className="mx-auto flex max-w-4xl flex-col gap-4">
      <header className="flex flex-col gap-1">
        <p>
          <Link href="/" className="text-sm underline underline-offset-4">
            {t("back")}
          </Link>
        </p>
        <h1 className="text-2xl font-semibold">{note.data.course_title}</h1>
        <p className="text-muted-foreground">{note.data.title}</p>
      </header>
      {/* The question is above, in the page frame (see Protected). */}
      {me.tracking_consent === null ? (
        <Alert>{t("answerFirst")}</Alert>
      ) : (
        <Reader note={note.data} recording={me.tracking_consent} />
      )}
    </article>
  );
}

function Reader({ note, recording }: { note: SharedNoteDetail; recording: boolean }) {
  const t = useTranslations("sharedNotes");
  const track = useTrack();
  const pages = useRef<(HTMLElement | null)[]>([]);
  const [current, setCurrent] = useState(1);

  useTrackOnce("note.opened", {}, recording, { note: note.id });
  useActiveTime(`${note.id}/${current}`, recording, (seconds) =>
    track("note.page_read", { note: note.id, page: current, seconds }),
  );

  useEffect(() => {
    // The page being read is the one across the middle of the window.
    const update = () => {
      const middle = window.innerHeight / 2;
      let page = 1;
      pages.current.forEach((element, index) => {
        if (element && element.getBoundingClientRect().top <= middle) page = index + 1;
      });
      setCurrent(page);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  const show = (page: number) =>
    pages.current[page - 1]?.scrollIntoView({ block: "start", behavior: "auto" });

  return (
    <>
      <ol className="flex flex-col gap-4">
        {note.pages.map((text, index) => (
          <li
            key={index}
            ref={(element) => {
              pages.current[index] = element;
            }}
            data-note={note.id}
            data-note-page={index + 1}
            className="scroll-mt-4"
          >
            <PageImage noteId={note.id} page={index + 1} total={note.page_count} text={text} />
          </li>
        ))}
      </ol>
      <nav
        aria-label={t("pageNavigation")}
        className="sticky bottom-4 z-10 flex items-center gap-2 self-center rounded-lg border bg-card p-2 shadow-md"
      >
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("previous")}
          data-track="note.previous"
          disabled={current <= 1}
          onClick={() => show(current - 1)}
        >
          <ChevronUp aria-hidden="true" />
        </Button>
        <span className="text-sm tabular-nums">
          {t("pageOf", { page: current, total: note.page_count })}
        </span>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("next")}
          data-track="note.next"
          disabled={current >= note.page_count}
          onClick={() => show(current + 1)}
        >
          <ChevronDown aria-hidden="true" />
        </Button>
      </nav>
    </>
  );
}

/** One page, loaded shortly before it scrolls into view. */
function PageImage({
  noteId,
  page,
  total,
  text,
}: {
  noteId: string;
  page: number;
  total: number;
  text: string;
}) {
  const t = useTranslations("sharedNotes");
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(page <= 2);
  const image = useSharedNotePage(noteId, page, near);
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (near || !box.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setNear(true);
      },
      { rootMargin: "1500px 0px" },
    );
    observer.observe(box.current);
    return () => observer.disconnect();
  }, [near]);

  useEffect(() => {
    if (!image.data) return;
    const next = URL.createObjectURL(image.data);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the URL must be revoked with the effect
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [image.data]);

  return (
    <div
      ref={box}
      className="flex aspect-[210/297] w-full items-center justify-center overflow-hidden rounded-md border bg-muted"
    >
      {image.isError ? (
        <div className="flex flex-col items-center gap-3 p-4">
          <p role="alert">{t("pageFailed", { page })}</p>
          <Button variant="outline" onClick={() => void image.refetch()}>
            {t("retry")}
          </Button>
        </div>
      ) : url ? (
        // eslint-disable-next-line @next/next/no-img-element -- a blob URL, nothing to optimise
        <img
          src={url}
          alt={t("pageOf", { page, total })}
          className="h-full w-full object-contain"
        />
      ) : (
        <p className="text-muted-foreground">{t("loadingPage", { page })}</p>
      )}
      {/* The text of the page, for screen readers. */}
      <p className="sr-only">{text}</p>
    </div>
  );
}
