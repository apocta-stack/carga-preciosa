import { Round } from '../src/Round.js';
import { Autopilot } from '../src/Autopilot.js';
import { SURFACE_NAMES } from '../src/config.js';
const skill = +(process.argv[2] ?? 0.6);
for (const [seed,direction] of [[100,'up'],[100,'down'],[137,'up'],[174,'down'],[211,'down']]) {
const r = new Round({ seed, direction });
const bot = new Autopilot(r, skill);
console.log('--', seed, direction);
const log=[]; let ev='';
r.bus.on('impact', e=>{ if(e.v>1.5) ev+=` HIT${e.v.toFixed(1)}g${e.group}`; });
r.bus.on('land', e=>{ ev+=` LAND${e.air.toFixed(2)}`; });
let peakS=0, peakV=0;
r.bus.on('fall', ({p}) => ev+=` FALL:${p.type}`);
r.bus.on('slip', ({p}) => ev+=` slip`);
for (let i=0;i<120*150 && !r.finished;i++){ r.step(1/120, bot.update(1/120)); const t=r.truck, q=r.passengers.list.find(p=>p.state==='riding');
 if(q){ const a=t.body.quaternion.inverse().vmult(q.acc); peakS=Math.max(peakS,Math.hypot(a.x,a.z)/9.8); if(Math.abs(a.y/9.8-1)>Math.abs(peakV-1)) peakV=a.y/9.8; }
 if (i%60===0){ if(ev) console.log(`t${(i/120).toFixed(1)} s${r.s.toFixed(0)} ${r.road.kind[Math.round(r.s)]} lat${r.lat.toFixed(1)}/${r.road.hw[Math.round(r.s)].toFixed(1)} v${t.speed.toFixed(1)} up${t.up.y.toFixed(2)} ${SURFACE_NAMES[t.surface]} side${peakS.toFixed(2)} vert${peakV.toFixed(1)} n${r.passengers.aboard} min${Math.min(1,...r.passengers.list.filter(p=>p.state==='riding').map(p=>p.stability)).toFixed(2)}${ev}`); ev=''; peakS=0; peakV=1; } }
}
