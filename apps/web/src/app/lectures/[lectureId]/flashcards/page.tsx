import { redirect } from "next/navigation";

import { Protected } from "@/components/auth/protected";
import { StudyPage } from "@/components/materials/study-page";
import { STUDY_FEATURES } from "@/lib/features";

export default async function StudyRoute({ params }: { params: Promise<{ lectureId: string }> }) {
  const { lectureId } = await params;
  if (!STUDY_FEATURES) redirect(`/lectures/${lectureId}/materials`);
  return (
    <Protected>
      <StudyPage lectureId={lectureId} />
    </Protected>
  );
}
