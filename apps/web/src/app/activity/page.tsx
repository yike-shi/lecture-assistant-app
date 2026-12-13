import { redirect } from "next/navigation";

import { ActivityPage } from "@/components/analytics/activity-page";
import { Protected } from "@/components/auth/protected";
import { STUDY_FEATURES } from "@/lib/features";

export default function MyActivityPage() {
  if (!STUDY_FEATURES) redirect("/");
  return (
    <Protected>
      <ActivityPage />
    </Protected>
  );
}
