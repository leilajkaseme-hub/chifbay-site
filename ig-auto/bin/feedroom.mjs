// Feedroom supplies dates only. The reviewed media, captions and publishing controls stay here.
import {readFileSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {listQueue,writeItem,readLedger} from "../lib/queue.mjs";
import {pathToFileURL} from "node:url";
const madeiraTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Atlantic/Madeira", hourCycle: "h23", hour: "2-digit", minute: "2-digit", second: "2-digit",
});
export function applyDates(rows, dates, write) {
  const updates = [], seen = new Set();
  for (const row of rows) {
    const next = dates[row.id];
    if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:00\.000Z$/.test(next) ||
        new Date(next).toISOString() !== next || madeiraTime.format(Date.parse(next)) !== madeiraTime.format(Date.parse(row.due_at))) {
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
    body:JSON.stringify({rows,posted:readLedger().filter(x=>x.ok && x.id?.startsWith("fr-")).map(x=>x.id)})
  }).catch(()=>null);
    if(result && result.status<500) break;
  }
  if(!result)throw Error("Calendar sync unavailable");
  if(!result.ok)throw Error("Calendar sync failed: "+result.status);
  const {dates,rev,uploads=[]}=await result.json();
  if(process.env.RUNNER_TEMP) writeFileSync(join(process.env.RUNNER_TEMP,"feedroom-slots.json"),JSON.stringify(uploads),{mode:0o600});
  const changed=applyDates(rows,dates,writeItem);
  console.log("Private Feedroom slots: %d",uploads.length);
  console.log("Feedroom revision %d, %d items, %d dates updated",rev,rows.length,changed);
}

// Only timing and opaque IDs enter the runner before selection. No upload goes into git.
export function privateSlots(kind) {
  if(!process.env.FEEDROOM_SYNC) return [];
  const slots=JSON.parse(readFileSync(join(process.env.RUNNER_TEMP,"feedroom-slots.json"),"utf8"));
  return slots.filter(x=>x.kind===kind && /^fr-[a-f0-9-]{36}$/i.test(x.id)).map(({id,due_at})=>({
    id,due_at,kind,source:"feedroom",hand_picked:true,instagram_only:true,origin:"Feedroom",angle:"Instagram"
  }));
}

export async function fetchUpload({id,due_at}) {
  const r=await fetch("https://feedroom-private.chifandcopt.workers.dev/handoff/chifbay",{
    method:"PUT",redirect:"error",signal:AbortSignal.timeout(20000),
    headers:{Authorization:"Bearer "+process.env.FEEDROOM_SYNC,"Content-Type":"application/json"},
    body:JSON.stringify({id,due_at})
  });
  if(!r.ok) throw Error("Feedroom media unavailable ("+r.status+")");
  const data=await r.json();
  for(const url of [data.url,...data.slides.map(s=>s.url)]) {
    if(!/^https:\/\/feedroom-private\.chifandcopt\.workers\.dev\/delivery\/[a-f0-9-]{36}$/.test(url)) throw Error("Invalid media URL");
    if(process.env.GITHUB_ACTIONS) console.log("::add-mask::"+url);
  }
  return data;
}
