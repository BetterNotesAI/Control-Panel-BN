type FileRef = { path: string; bytes: number; etag: string; modified: string; mime: string; id: string };
const ownerId = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

export function duplicateGroups<T extends FileRef>(items: T[], now = Date.now()) {
  const groups = new Map<string,T[]>();
  for (const item of items) {
    const [owner, directory, name, extra] = item.path.split("/");
    if (extra !== undefined || !ownerId.test(owner) || !name || !item.id || !item.etag) continue;
    if (!(item.bytes > 0 && item.bytes <= 50 * 1024 * 1024)) continue;
    // Keep active uploads and recently issued upload URLs out of maintenance.
    if (!(Date.parse(item.modified) < now - 7 * 86400000)) continue;
    if (!(directory === "attachments" && /^[\w-]+\.\w+$/.test(name)) &&
        !(ownerId.test(directory) && name === "source.pdf")) continue;
    const key = JSON.stringify([owner, item.bytes, item.mime, name.split(".").pop(), item.etag]);
    const group = groups.get(key) ?? [];
    group.push(item);
    groups.set(key, group);
  }
  return [...groups.values()].filter(g => g.length > 1).map(group =>
    group.sort((a,b) => a.modified.localeCompare(b.modified) || a.path.localeCompare(b.path)));
}
