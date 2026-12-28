import {readFileSync} from 'node:fs';
const banned=['crash-safe','zero loss','production ready','battle tested','never miss'];
let bad=0;
for(const f of ['README.md','docs/FULL-README.md']){
  const t=readFileSync(f,'utf8').toLowerCase();
  for(const b of banned) if(t.includes(b)){console.error(`${f}: banned claim "${b}"`);bad++;}
}
if(bad) process.exit(1);
console.log('claims ok');
