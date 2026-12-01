"use client";

import { useQuery } from "@tanstack/react-query";
import { decodeId } from "@/lib/utils/idToken";

/**
 * Turns the token in the URL back into the real id (decryption happens in the browser).
 * `status`: "loading" while decrypting, "invalid" if the token is not a valid one for this entity, "ready" with `id` otherwise.
 */
export function useDecodedId(entity: string, token: string) {
  const q = useQuery({ queryKey: ["id-token", entity, token], queryFn: () => decodeId(entity, token), staleTime: Infinity, gcTime: 60_000 });
  if (q.isPending) return { status: "loading" as const, id: null };
  return q.data ? { status: "ready" as const, id: q.data } : { status: "invalid" as const, id: null };
}
