"use client";

import { useEffect, useRef } from "react";

import { useOptionalAnalytics } from "@/lib/analytics-context";
import { createActiveTimer } from "@/lib/behaviour";

const REPORT_MS = 15_000;
const ACTIVITY = ["pointerdown", "pointermove", "keydown", "scroll", "wheel", "touchstart"];

/** Calls `report(seconds)` with the active seconds spent while `key` stays the same: every
 * 15 s, when the tab is hidden, and when `key` changes or the component goes away. */
export function useActiveTime(key: string, enabled: boolean, report: (seconds: number) => void) {
  const analytics = useOptionalAnalytics();
  const latest = useRef(report);
  useEffect(() => {
    latest.current = report;
  });

  useEffect(() => {
    if (!enabled) return;
    const send = latest.current; // the callback of this key, also in the cleanup below
    const timer = createActiveTimer(
      () => performance.now(),
      document.visibilityState === "visible",
    );
    const flush = () => {
      const seconds = timer.take();
      if (seconds > 0) send(seconds);
    };
    const onActivity = () => timer.activity();
    const onVisibility = () => {
      timer.setVisible(document.visibilityState === "visible");
      if (document.visibilityState === "hidden") {
        flush();
        analytics?.flushWithBeacon(); // the page may never come back
      }
    };
    const onLeave = () => {
      flush();
      analytics?.flushWithBeacon();
    };
    const interval = setInterval(flush, REPORT_MS);
    for (const name of ACTIVITY) window.addEventListener(name, onActivity, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onLeave);
    return () => {
      flush();
      clearInterval(interval);
      for (const name of ACTIVITY) window.removeEventListener(name, onActivity);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onLeave);
    };
  }, [analytics, enabled, key]);
}
