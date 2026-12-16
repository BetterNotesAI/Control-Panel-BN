"use client";
import {useState} from "react";

export default function StoragePage(){
  const [busy,setBusy] = useState(false);
  const [result,setResult] = useState("");
  async function run(merge:boolean){
    setBusy(true);
    setResult("Checking storage…");
    try {
      const response=await fetch("/api/admin/storage-audit",merge?
        {method:"POST",headers:{"X-BN-Action":"consolidate"}}:{cache:"no-store"});
      const body=await response.json();
      setResult(response.ok ? JSON.stringify(body,null,2) : body.error || "Check failed");
    } catch {setResult("Request interrupted. Run the audit before retrying.");}
    finally {setBusy(false);}
  }
  return <main className="space-y-5">
    <h1 className="text-2xl font-semibold">Storage maintenance</h1>
    <p>Audit totals are in bytes. Possible duplicates and project-only files are included in linked totals.</p>
    <p>Consolidation keeps one verified copy per owner, relinks documents and projects and removes redundant copies. Files modified within seven days are excluded.</p>
    <button className="rounded border p-3" disabled={busy} onClick={()=>run(false)}>Audit storage</button>
    <button className="ml-3 rounded border p-3" disabled={busy} onClick={()=>run(true)}>Consolidate identical uploads</button>
    <pre role="status">{result}</pre>
  </main>;
}
