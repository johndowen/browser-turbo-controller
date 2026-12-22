export function apiRequestCounts(urls: string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const url of urls) {
    const { pathname, search } = new URL(url);
    if (!pathname.startsWith("/api/")) continue;
    const key = pathname + search;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

export function repeatedRequests(counts: Record<string, number>): string[] {
  return Object.entries(counts)
    .filter(([, count]) => count > 1)
    .map(([path, count]) => `${path} asked ${count} times`);
}
