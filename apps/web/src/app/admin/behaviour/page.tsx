import { Protected } from "@/components/auth/protected";
import { BehaviourPage } from "@/components/behaviour/behaviour-page";

export default function BehaviourRoute() {
  return (
    <Protected role="admin">
      <BehaviourPage />
    </Protected>
  );
}
