import { Protected } from "@/components/auth/protected";
import { NotePage } from "@/components/notes/note-page";

export default async function NoteRoute({ params }: { params: Promise<{ noteId: string }> }) {
  const { noteId } = await params;
  return (
    <Protected>
      <NotePage noteId={noteId} />
    </Protected>
  );
}
