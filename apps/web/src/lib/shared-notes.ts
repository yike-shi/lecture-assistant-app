"use client";

import { useQuery } from "@tanstack/react-query";

import { useAuth } from "@/lib/auth/session";
import { ApiError, unwrap } from "@/lib/courses";

export function useSharedNotes() {
  const { client } = useAuth();
  return useQuery({
    queryKey: ["shared-notes"],
    queryFn: () => unwrap(client.GET("/api/v1/shared-notes")),
  });
}

export function useSharedNote(noteId: string) {
  const { client } = useAuth();
  return useQuery({
    queryKey: ["shared-notes", noteId],
    queryFn: () =>
      unwrap(
        client.GET("/api/v1/shared-notes/{note_id}", { params: { path: { note_id: noteId } } }),
      ),
  });
}

/** One page image. Images need the access token, so they cannot be plain `<img>` URLs. */
export function useSharedNotePage(noteId: string, page: number, enabled: boolean) {
  const { client } = useAuth();
  return useQuery({
    queryKey: ["shared-notes", noteId, "pages", page],
    enabled,
    staleTime: Infinity,
    queryFn: async (): Promise<Blob> => {
      const { data, response, error } = await client.GET(
        "/api/v1/shared-notes/{note_id}/pages/{page}",
        { params: { path: { note_id: noteId, page } }, parseAs: "blob" },
      );
      if (!response.ok || !(data instanceof Blob)) throw new ApiError(response.status, error);
      return data;
    },
  });
}
