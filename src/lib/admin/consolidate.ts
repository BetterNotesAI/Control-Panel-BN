import "server-only";
import { audit } from "./storage-audit";
import { duplicateGroups } from "./duplicate-groups";
import { getSupabaseAdminClient } from "@/lib/supabase/service-role";

type Upload = Awaited<ReturnType<typeof audit>>["linked"][number];
const bucket = "document-attachments";
const tables = ["folder_inputs","document_attachments"] as const;

async function content(file: Upload) {
  const storage = getSupabaseAdminClient().storage.from(bucket);
  const info = await storage.info(file.path);
  if (!info.data?.version || info.data.id !== file.id) throw new Error("Missing file version");
  const {data,error} = await storage.download(file.path);
  if (error || data.size !== file.bytes) throw new Error("Cannot verify upload");
  return {bytes: Buffer.from(await data.arrayBuffer()), version: info.data.version};
}

async function references(path: string) {
  const db = getSupabaseAdminClient();
  const links = await Promise.all(tables.map(async table => {
    const {data,error} = await db.from(table).select("id,user_id").eq("storage_path",path);
    if (error) throw new Error("Cannot verify references");
    return data as unknown as {id:string;user_id:string}[];
  }));
  return links.flat();
}

async function merge(keep: Upload, old: Upload, original: Awaited<ReturnType<typeof content>>) {
  const owner = keep.path.split("/")[0];
  if (keep.path === old.path || !old.path.startsWith(owner+"/")) return false;
  const [a,b] = await Promise.all([references(keep.path), references(old.path)]);
  if (!a.length || !b.length || [...a,...b].some(link=>link.user_id !== owner)) return false;
  const copy = await content(old);
  if (!original.bytes.equals(copy.bytes)) return false;
  const db = getSupabaseAdminClient();
  // Never delete metadata. A unique constraint conflict leaves both physical files intact.
  for (const table of tables) {
    const {error} = await db.from(table)
      .update({storage_path: keep.path})
      .eq("user_id",owner).eq("storage_path",old.path);
    if (error) return false;
  }
  const [retained,remaining] = await Promise.all([references(keep.path),references(old.path)]);
  const ids = new Set(retained.map(r=>r.id));
  if (remaining.length || ![...a,...b].every(r=>ids.has(r.id))) return false;
  const storage = db.storage.from(bucket);
  // Recheck identity after the relink, before removing only the redundant object.
  const [current, redundant] = await Promise.all([storage.info(keep.path), storage.info(old.path)]);
  if (current.error || redundant.error || current.data.id !== keep.id || redundant.data.id !== old.id) return false;
  if (current.data.version !== original.version || redundant.data.version !== copy.version) return false;
  const result = await storage.remove([old.path]);
  return !result.error && result.data.length === 1;
}

export async function consolidate() {
  const started = Date.now();
  const {linked} = await audit();
  let saved = 0, merged = 0, skipped = 0, checkedBytes = 0;
  const groups = duplicateGroups(linked);
  for (const [keep,...copies] of groups) {
    if (Date.now() - started > 230000 || checkedBytes > 800000000) break;
    checkedBytes += keep.bytes;
    const bytes = await content(keep);
    for (const copy of copies) {
      if (Date.now() - started > 230000 || checkedBytes > 800000000) break;
      checkedBytes += copy.bytes;
      if (await merge(keep,copy,bytes)) {
        merged++;
        saved+=copy.bytes;
      } else skipped++;
    }
  }
  return {merged,saved,skipped,groups:groups.length};
}
