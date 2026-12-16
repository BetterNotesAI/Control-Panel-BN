import "server-only";
import { getSupabaseAdminClient } from "@/lib/supabase/service-role";

const inputs = "document-attachments";
const outputs = "documents-output";
const day = 86400000;
async function refs(table: "folder_inputs" | "document_attachments" | "document_versions" | "documents", field: "storage_path" | "pdf_storage_path" | "id") {
  const values = new Set<string>();
  const db = getSupabaseAdminClient();
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await db.from(table)
      .select(field === "id" ? "id" : "id," + field).order("id").range(offset, offset + 499);
    if (error || !data) throw new Error("Cannot verify " + table);
    for (const row of data as unknown as Record<string, string | null>[]) {
      const v = row[field];
      if (v) values.add(v.trim());
    }
    if (data.length < 500) return values;
  }
}
async function files(bucket: string) {
  const api = getSupabaseAdminClient().storage.from(bucket);
  const items = [];
  let cursor: string | undefined;
  do {
    const { data, error } = await api.listV2({ limit: 500, with_delimiter: false, cursor });
    if (error) throw new Error("Cannot list " + bucket);
    for (const item of data.objects) {
      const meta = item.metadata as unknown as Record<string, unknown> || {};
      items.push({ bucket, path: item.key || item.name, id: item.id, bytes: Number(meta.size),
        mime: String(meta.mimetype ?? ""), etag: String(meta.eTag || meta.etag || ""), modified: item.updated_at });
    }
    if (!data.hasNext) break;
    if (!data.nextCursor || cursor === data.nextCursor) throw new Error("Incomplete listing");
    cursor = data.nextCursor;
  } while (cursor);
  return items;
}

export async function audit() {
  const [attachments, pdfs] = await Promise.all([files(inputs),files(outputs)]);
  const [docs, folders, versions, ids] = await Promise.all([
    refs("document_attachments","storage_path"), refs("folder_inputs","storage_path"),
    refs("document_versions","pdf_storage_path"), refs("documents","id"),
  ]);
  const stats: Record<string,{files:number;bytes:number}> = {};
  const add = (key:string, bytes:number) => {
    const s = stats[key] ??= {files:0,bytes:0};
    s.files++; s.bytes+=bytes;
  };
  const stored = new Set(attachments.map(file => file.path));
  // generate-from-pdf creates paired virtual attachments for source and derived documents.
  const virtual = [...docs].filter(path => /^pdf-source\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(path));
  for (const path of virtual) docs.delete(path);
  stats["virtual PDF sources"] = {files: virtual.length, bytes: 0};
  const paths = new Set([...docs, ...folders]);
  stats["input missing paths"] = {files: [...paths].filter(path => !stored.has(path)).length, bytes: 0};
  for (const [table,links] of [["document_attachments",docs],["folder_inputs",folders]] as const) {
    const missing = [...links].filter(path => !stored.has(path));
    if (!missing.length) continue;
    const {data,error} = await getSupabaseAdminClient().from(table)
      .select("user_id,size_bytes,created_at,storage_path").in("storage_path",missing.slice(0,50));
    if (error) continue;
    for (const row of data as unknown as {user_id:string;size_bytes:number;created_at:string;storage_path:string}[]) {
      const match = attachments.some(file=>file.path.startsWith(row.user_id+"/") && file.bytes===Number(row.size_bytes));
      const age = Date.now()-Date.parse(row.created_at)>30*day ? "over 30d" : "recent";
      const type = row.storage_path.includes("/attachments/") ? "upload" : row.storage_path.endsWith("/source.pdf") ? "exam" : "other";
      add([table,"missing",type,age,match?"size match only":"no size match"].join(" "),Number(row.size_bytes)||0);
    }
  }
  const candidates = [];
  const seen = new Set<string>();
  for (const file of [...attachments,...pdfs]) {
    const {bucket,path,bytes,modified,etag} = file;
    if (!Number.isSafeInteger(bytes) || bytes < 0) throw new Error("Missing file size");
    const [owner,dir,name] = path.split("/");
    const age = (Date.now()-Date.parse(modified))/day;
    const match = docs.has(path)||folders.has(path)||versions.has(path);
    const kind = bucket === inputs ? "input" : "pdf";
    if (match) {
      add(kind+" linked",bytes);
      if (folders.has(path) && !docs.has(path)) add("project only",bytes);
      const key = [bucket,owner,etag,bytes].join(":");
      if (etag && seen.has(key)) add(kind+" possible duplicate",bytes);
      seen.add(key);
      continue;
    }
    const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
    const recognized = path.split("/").length===3 && uuid.test(owner) &&
      ((bucket===inputs && dir==="attachments" && uuid.test(name.split(".")[0]) && /^[\w.-]+$/.test(name))
       || (uuid.test(dir) && !ids.has(dir) && (bucket===inputs ? name==="source.pdf" : /^\d+\.pdf$/.test(name))));
    if (!recognized || !file.id || !(age>30)) {
      add(kind+(ids.has(dir)?" existing doc":age<=30?" recent":" other"),bytes);
      continue;
    }
    add(kind+" unlinked over 30d",bytes);
    candidates.push(file);
  }
  return {stats,candidates, linked: attachments.filter(f => docs.has(f.path) || folders.has(f.path))};
}
