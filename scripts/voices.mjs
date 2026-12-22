// Prints what each voice has to read: one line per clip, with its direction. node scripts/voices.mjs [speaker]
import { allLines } from '../src/script.js';
const L = allLines();
const one = process.argv[2];
let n = 0, chars = 0;
for (const who in L) {
  const text = L[who].map((l) => `[${l.how}] ${l.es}`).join(' [long pause]\n\n');
  n += L[who].length; chars += text.length;
  if (!one) console.log(who.padEnd(9), String(L[who].length).padStart(3), 'lines', String(text.length).padStart(5), 'characters with directions');
  else if (one === who) console.log(text);
}
if (!one) console.log('total', n, 'lines', chars, 'characters');
