"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useId } from "react";

import { useSubmit } from "@/components/auth/use-submit";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useAuth, useMe } from "@/lib/auth/session";

function useConsent() {
  const { client } = useAuth();
  const queryClient = useQueryClient();
  const { pending, error, run } = useSubmit();
  const answer = (value: boolean) =>
    run(async () => {
      const { data, error: failure } = await client.PATCH("/api/v1/me", {
        body: { tracking_consent: value },
      });
      if (!data) return failure ?? {};
      queryClient.setQueryData(["me"], data);
      return undefined;
    });
  return { pending, error, answer };
}

/** Asked once, on the first page after signing in: may we record what you do here? */
export function ConsentQuestion() {
  const t = useTranslations("consent");
  const te = useTranslations("errors");
  const headingId = useId();
  const { pending, error, answer } = useConsent();
  return (
    <section
      aria-labelledby={headingId}
      className="mb-6 flex max-w-3xl flex-col gap-3 rounded-lg border-2 border-primary bg-card p-4"
    >
      <p id={headingId} className="font-semibold">
        {t("title")}
      </p>
      <p className="text-sm">{t("what")}</p>
      <p className="text-sm">{t("choice")}</p>
      {error && <Alert tone="error">{te(error)}</Alert>}
      <div className="flex flex-wrap gap-2">
        <Button disabled={pending} onClick={() => void answer(true)} data-track="consent.agree">
          {t("agree")}
        </Button>
        <Button variant="outline" disabled={pending} onClick={() => void answer(false)}>
          {t("refuse")}
        </Button>
      </div>
    </section>
  );
}

/** Change the answer later, on the settings page. */
export function ConsentSettings() {
  const t = useTranslations("consent");
  const te = useTranslations("errors");
  const headingId = useId();
  const { data: me } = useMe();
  const { pending, error, answer } = useConsent();
  if (!me) return null;
  const recording = me.tracking_consent === true;
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h2 id={headingId} className="text-lg font-semibold">
        {t("settingsTitle")}
      </h2>
      <p className="text-sm text-muted-foreground">{t("what")}</p>
      <p role="status" className="text-sm font-medium">
        {recording ? t("on") : t("off")}
      </p>
      {error && <Alert tone="error">{te(error)}</Alert>}
      <Button
        variant="outline"
        className="self-start"
        disabled={pending}
        data-track="consent.change"
        onClick={() => void answer(!recording)}
      >
        {recording ? t("stop") : t("start")}
      </Button>
    </section>
  );
}
