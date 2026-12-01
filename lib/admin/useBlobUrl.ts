"use client";

import { useEffect, useState } from "react";

export interface BlobPreview {
  status: "loading" | "ready" | "missing";
  url: string | null;
  type: string;
}

/**
 * Turns "a way to get a file" into a temporary object URL for previews, and frees it again.
 * `load` must be stable (wrap it in useCallback / pass a module function) or the file is fetched on every render; pass null for "no file".
 * `cacheKey` identifies the file (e.g. "employee:7:signature"): when it changes the preview is reloaded.
 */
export function useBlobUrl(load: (() => Promise<Blob>) | null, cacheKey: string): BlobPreview {
  const [done, setDone] = useState<{ key: string } & Omit<BlobPreview, "status"> & { ok: boolean }>({ key: "", url: null, type: "", ok: false });

  useEffect(() => {
    if (!load) return;
    let cancelled = false;
    let created: string | null = null;
    load()
      .then((blob) => {
        if (cancelled) return;
        created = URL.createObjectURL(blob);
        setDone({ key: cacheKey, url: created, type: blob.type, ok: true });
      })
      .catch(() => {
        if (!cancelled) setDone({ key: cacheKey, url: null, type: "", ok: false });
      });
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [load, cacheKey]);

  if (!load) return { status: "missing", url: null, type: "" };
  if (done.key !== cacheKey) return { status: "loading", url: null, type: "" };
  return done.ok ? { status: "ready", url: done.url, type: done.type } : { status: "missing", url: null, type: "" };
}
