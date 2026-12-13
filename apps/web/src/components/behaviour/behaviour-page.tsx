"use client";

import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import Link from "next/link";
import { useState } from "react";

import { Table } from "@/components/analytics/parts";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth/session";
import { isNotFound, unwrap } from "@/lib/courses";

const EXPORTS = [
  ["users", "exportUsers"],
  ["visits", "exportVisits"],
  ["pages", "exportPages"],
  ["events", "exportEvents"],
] as const;
type ExportKind = (typeof EXPORTS)[number][0];

function useLabels() {
  const t = useTranslations("behaviour");
  const format = useFormatter();
  return {
    duration: (seconds: number) =>
      t("duration", { minutes: Math.floor(seconds / 60), seconds: seconds % 60 }),
    time: (value: string | null) =>
      value
        ? format.dateTime(new Date(value), { dateStyle: "short", timeStyle: "medium" })
        : t("never"),
    consent: (value: boolean | null) =>
      value === null ? t("consentNone") : value ? t("consentYes") : t("consentNo"),
  };
}

/** /admin/behaviour: every user with visits, active time and clicks (ADR 0032). */
export function BehaviourPage() {
  const t = useTranslations("behaviour");
  const te = useTranslations("errors");
  const label = useLabels();
  const { client } = useAuth();
  const [failed, setFailed] = useState(false);
  const report = useQuery({
    queryKey: ["admin", "behaviour"],
    queryFn: () => unwrap(client.GET("/api/v1/admin/behaviour")),
  });

  async function download(kind: ExportKind) {
    setFailed(false);
    try {
      const { data, response } = await client.GET("/api/v1/admin/behaviour/export", {
        params: { query: { kind } },
        parseAs: "blob",
      });
      if (!response.ok || !((data as unknown) instanceof Blob)) throw new Error("export failed");
      const url = URL.createObjectURL(data as unknown as Blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${kind}.csv`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      setFailed(true);
    }
  }

  return (
    <div className="flex max-w-6xl flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="max-w-prose text-sm text-muted-foreground">{t("intro")}</p>
      </header>
      <section aria-labelledby="export-heading" className="flex flex-col gap-2">
        <h2 id="export-heading" className="font-semibold">
          {t("exportTitle")}
        </h2>
        <div className="flex flex-wrap gap-2">
          {EXPORTS.map(([kind, key]) => (
            <Button key={kind} variant="outline" onClick={() => void download(kind)}>
              <Download aria-hidden="true" />
              {t(key)}
            </Button>
          ))}
        </div>
        {failed && <Alert tone="error">{t("exportFailed")}</Alert>}
      </section>
      {report.isPending ? (
        <p role="status">{t("loading")}</p>
      ) : report.isError ? (
        <Alert tone="error">{te("generic")}</Alert>
      ) : (
        <Table
          caption={t("users")}
          empty={t("noUsers")}
          head={[
            t("name"),
            t("email"),
            t("consent"),
            t("visits"),
            t("time"),
            t("clicks"),
            t("notes"),
            t("last"),
          ]}
          rows={report.data.users.map((user) => ({
            key: user.id,
            cells: [
              <Link
                key="name"
                href={`/admin/behaviour/${user.id}`}
                className="underline underline-offset-4"
              >
                {user.full_name || user.email}
              </Link>,
              user.email,
              label.consent(user.tracking_consent),
              user.visits,
              label.duration(user.seconds),
              user.clicks,
              user.notes,
              label.time(user.last_active_at),
            ],
          }))}
        />
      )}
    </div>
  );
}

/** /admin/behaviour/[userId]: one user's notes, visits and latest clicks. */
export function UserBehaviourPage({ userId }: { userId: string }) {
  const t = useTranslations("behaviour");
  const te = useTranslations("errors");
  const tg = useTranslations("auth.guard");
  const label = useLabels();
  const { client } = useAuth();
  const detail = useQuery({
    queryKey: ["admin", "behaviour", userId],
    queryFn: () =>
      unwrap(
        client.GET("/api/v1/admin/behaviour/users/{user_id}", {
          params: { path: { user_id: userId } },
        }),
      ),
  });

  if (detail.isPending) return <p role="status">{t("loading")}</p>;
  if (detail.isError) {
    return isNotFound(detail.error) ? (
      <h1 className="text-2xl font-semibold">{tg("notFoundTitle")}</h1>
    ) : (
      <Alert tone="error">{te("generic")}</Alert>
    );
  }
  const { user, notes, visits, clicks } = detail.data;
  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <header className="flex flex-col gap-1">
        <p>
          <Link href="/admin/behaviour" className="text-sm underline underline-offset-4">
            {t("back")}
          </Link>
        </p>
        <h1 className="text-2xl font-semibold">{user.full_name || user.email}</h1>
        <p className="text-sm text-muted-foreground">
          {user.email} · {t("consent")}: {label.consent(user.tracking_consent)}
        </p>
      </header>

      <section aria-labelledby="notes-heading" className="flex flex-col gap-3">
        <h2 id="notes-heading" className="text-lg font-semibold">
          {t("notesTitle")}
        </h2>
        {notes.length === 0 && <p className="text-muted-foreground">{t("noNotes")}</p>}
        {notes.map((note) => {
          const longest = Math.max(1, ...note.pages.map((page) => page.seconds));
          return (
            <div key={note.note_id} className="flex flex-col gap-2 rounded-lg border bg-card p-4">
              <h3 className="font-semibold">{note.course_title}</h3>
              <p className="text-sm text-muted-foreground">
                {note.title} ·{" "}
                {t("opened", { count: note.opened, time: label.duration(note.seconds) })}
              </p>
              <ul className="flex flex-col gap-1 text-sm">
                {Array.from({ length: note.page_count }, (_, index) => {
                  const seconds = note.pages.find((page) => page.page === index + 1)?.seconds ?? 0;
                  return (
                    <li key={index} className="grid grid-cols-[5rem_1fr_6rem] items-center gap-2">
                      <span>{t("page", { page: index + 1 })}</span>
                      <span aria-hidden="true" className="h-3 rounded-sm bg-muted">
                        <span
                          className="block h-3 rounded-sm bg-[var(--chart)]"
                          style={{ width: `${(seconds / longest) * 100}%` }}
                        />
                      </span>
                      <span className="text-right tabular-nums">{label.duration(seconds)}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </section>

      <Table
        caption={t("visitsTitle")}
        empty={t("noVisits")}
        head={[t("start"), t("last"), t("time"), t("clicks")]}
        rows={visits.map((visit, index) => ({
          key: String(index),
          cells: [
            label.time(visit.started_at),
            label.time(visit.last_active_at),
            label.duration(visit.seconds),
            visit.clicks,
          ],
        }))}
      />
      <div className="flex flex-col gap-2">
        <Table
          caption={t("clicksTitle")}
          empty={t("noClicks")}
          head={[t("when"), t("where"), t("target")]}
          rows={clicks.map((click, index) => ({
            key: String(index),
            cells: [
              label.time(click.occurred_at),
              click.note && click.note_page
                ? t("whereNote", { note: click.note, page: click.note_page })
                : click.page,
              click.target,
            ],
          }))}
        />
        <p className="text-sm text-muted-foreground">{t("clicksIntro")}</p>
      </div>
    </div>
  );
}
