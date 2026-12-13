import { Protected } from "@/components/auth/protected";
import { UserBehaviourPage } from "@/components/behaviour/behaviour-page";

export default async function UserBehaviourRoute({
  params,
}: {
  params: Promise<{ userId: string }>;
}) {
  const { userId } = await params;
  return (
    <Protected role="admin">
      <UserBehaviourPage userId={userId} />
    </Protected>
  );
}
