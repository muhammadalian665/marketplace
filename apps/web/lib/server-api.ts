import "server-only";

/**
 * Server-side reads for server-rendered public pages (ADR-003). Calls the API directly
 * at API_URL (read at request time); no cookies are sent, so only public data is used.
 */
export async function serverGet<T>(path: string, revalidateSeconds = 60): Promise<T | null> {
  const base = process.env.API_URL ?? "http://localhost:4000";
  const res = await fetch(`${base}/api/v1${path}`, { headers: { accept: "application/json" }, next: { revalidate: revalidateSeconds } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`API ${res.status} for ${path}`);
  return (await res.json()) as T;
}
