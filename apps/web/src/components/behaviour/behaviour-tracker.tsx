"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

import { clickProperties, sitePage } from "@/lib/behaviour";
import { useTrack } from "@/lib/track";
import { useActiveTime } from "@/lib/use-active-time";
import { useOptionalAnalytics } from "@/lib/analytics-context";

/** Records every click and the active time on each page. Mounted only for users who
 * agreed (ADR 0032); the server checks the agreement again. */
export function BehaviourTracker() {
  const pathname = usePathname();
  const analytics = useOptionalAnalytics();
  const track = useTrack();

  useActiveTime(pathname, true, (seconds) =>
    track("page.viewed", { page: sitePage(pathname), seconds }),
  );

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const properties = clickProperties(event, pathname);
      if (properties) analytics?.track("ui.clicked", properties);
    };
    // Capture: clicks count even when a component stops them from bubbling.
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [analytics, pathname]);

  return null;
}
