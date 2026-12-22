import { readFileSync, readdirSync } from 'node:fs';
const f = readdirSync('/tmp/cprof').filter(x=>x.endsWith('.cpuprofile')).sort().pop();
const p = JSON.parse(readFileSync('/tmp/cprof/'+f));
const self = new Map(); const dt = p.timeDeltas; const byId = new Map(p.nodes.map(n=>[n.id,n]));
p.samples.forEach((id,i)=>{ const n=byId.get(id); const k=n.callFrame.functionName+' '+n.callFrame.url.split('/').pop()+':'+n.callFrame.lineNumber; self.set(k,(self.get(k)||0)+dt[i]);});
const tot=[...self.values()].reduce((a,b)=>a+b,0);
[...self].sort((a,b)=>b[1]-a[1]).slice(0,22).forEach(([k,v])=>console.log((v/tot*100).toFixed(1)+'%',k));
