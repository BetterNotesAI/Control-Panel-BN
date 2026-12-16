"use client";
import {useState} from "react";

export default function StoragePage(){
  const [busy,setBusy] = useState(false);
  const [rows,setRows] = useState<Record<string,{files:number;bytes:number}>>({});
  const size = (n:number) => (n/1000000).toFixed(2)+" MB";
  const [result,setResult] = useState("");
  async function run(merge:boolean){
    setBusy(true);
    setRows({});
    setResult("Checking storage…");
    try {
      const response=await fetch("/api/admin/storage-audit",merge?
        {method:"POST",headers:{"X-BN-Action":"consolidate"}}:{cache:"no-store"});
      const body=await response.json();
      if (!response.ok) setResult(body.error || "Check failed");
      else if (merge) setResult(`Removed ${body.merged} redundant copies and freed ${size(body.saved)}. Skipped ${body.skipped}. Run the audit to review remaining files.`);
      else {
        setRows(body);
        const missing = body["input missing paths"].files;
        setResult(missing ? `Missing attachment paths found (${missing}).` : "All document and project attachment paths were found.");
      }
    } catch {setResult("Request interrupted. Run the audit before retrying.");}
    finally {setBusy(false);}
  }
  return <main className="space-y-5">
    <h1 className="text-2xl font-semibold">Storage maintenance</h1>
    <p>Possible duplicates and project-only files are included in linked totals.</p>
    <p>Consolidation keeps one verified copy per owner, relinks documents and projects and removes redundant copies. Files modified within seven days are excluded.</p>
    <button className="rounded border p-3" disabled={busy} onClick={()=>run(false)}>Audit storage</button>
    <button className="ml-3 rounded border p-3" disabled={busy} onClick={()=>run(true)}>Consolidate identical uploads</button>
    <p role="status">{result}</p>
    {Object.keys(rows).length > 0 && <table className="w-full max-w-2xl text-right text-sm">
      <thead><tr><th className="text-left">Category</th><th>Files</th><th>Size</th></tr></thead>
      <tbody>{Object.entries(rows).map(([label,row])=>
        <tr key={label} className="border-t"><th className="py-2 text-left font-normal">{label.replace(/^input /,"Uploads · ").replace(/^pdf /,"PDFs · ")}</th>
          <td>{row.files}</td><td>{label.includes("missing") ? "—" : size(row.bytes)}</td></tr>)}</tbody>
    </table>}
  </main>;
}
