/** Tiny fetch wrapper for client components: JSON in/out with readable errors. */
export async function api<T = unknown>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, headers, ...rest } = init ?? {};
  const res = await fetch(url, {
    ...rest,
    headers: { ...(json !== undefined ? { "Content-Type": "application/json" } : {}), ...headers },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const issues = (data as { issues?: { path: string; message: string }[] }).issues;
    throw new Error(issues?.length ? `${issues[0].path ? issues[0].path + ": " : ""}${issues[0].message}` : ((data as { error?: string }).error ?? `Request failed (${res.status})`));
  }
  return data as T;
}
