// Feedroom supplies dates only. The reviewed media, captions and publishing controls stay here.
import {listQueue,writeItem} from "../lib/queue.mjs";
import {pathToFileURL} from "node:url";
export function applyDates(rows, dates, write) {
  const updates = [], seen = new Set();
  for (const row of rows) {
    const next = dates[row.id];
    if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:00\.000Z$/.test(next) ||
        new Date(next).toISOString() !== next || next.slice(10) !== row.due_at.slice(10)) {
      throw Error("Unexpected Feedroom slot for " + row.id);
    }
    const key = row.kind + next.slice(0,10);
    if (seen.has(key)) throw Error("Duplicate daily slot: " + key);
    seen.add(key);
    if (row.after && dates[row.after] && (dates[row.after] >= next || dates[row.after].slice(0,10) !== next.slice(0,10))) {
      throw Error("Unexpected announcement date for " + row.id);
    }
    if (next !== row.due_at) updates.push({...row,due_at:next});
  }
  for(const entry of updates) write(entry);
  return updates.length;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if(!process.env.FEEDROOM_SYNC) throw Error("Missing Feedroom sync credential");
  const rows=listQueue().filter(x=>x.hand_picked && x.due_at && x.source==="calendar" && /^cal-[\d-]+(?:story|post-\d+)$/.test(x.id)).sort((a,b)=>a.id.localeCompare(b.id));
  let result;
  for(let attempt=0;attempt<3;attempt++){
    if(attempt) await new Promise(resolve=>setTimeout(resolve,3000*attempt));
    result=await fetch("https://feedroom-private.chifandcopt.workers.dev/robot/chifbay",{
    method:"PUT",redirect:"error",signal:AbortSignal.timeout(20000),
    headers:{Authorization:"Bearer "+process.env.FEEDROOM_SYNC,"Content-Type":"application/json"},
    body:JSON.stringify({rows})
  }).catch(()=>null);
    if(result && result.status<500) break;
  }
  if(!result)throw Error("Calendar sync unavailable");
  if(!result.ok)throw Error("Calendar sync failed: "+result.status);
  const {dates,rev}=await result.json();
  const changed=applyDates(rows,dates,writeItem);
  console.log("Feedroom revision %d, %d items, %d dates updated",rev,rows.length,changed);
}
