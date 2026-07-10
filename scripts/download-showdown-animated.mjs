import { mkdir, readFile, writeFile, access } from 'node:fs/promises';
import path from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const DATA = path.join(ROOT, 'public/data/pokemon.json');
const DIR = path.join(ROOT, 'public/assets/pokemon/showdown');
const CONCURRENCY = Number(process.env.CONCURRENCY || 12);

async function exists(f){ try{ await access(f); return true; }catch{return false;} }
const sleep = ms => new Promise(r => setTimeout(r, ms));
function showdownName(name){
  return name.toLowerCase()
    .replace(/^mr-mime$/, 'mrmime').replace(/^mime-jr$/, 'mimejr').replace(/^mr-rime$/, 'mrrime')
    .replace(/^nidoran-f$/, 'nidoranf').replace(/^nidoran-m$/, 'nidoranm')
    .replace(/^farfetchd$/, 'farfetchd').replace(/^sirfetchd$/, 'sirfetchd')
    .replace(/^type-null$/, 'typenull').replace(/^jangmo-o$/, 'jangmoo').replace(/^hakamo-o$/, 'hakamoo').replace(/^kommo-o$/, 'kommoo')
    .replace(/^tapu-/, 'tapu')
    .replace(/-female$/, 'f').replace(/-male$/, 'm')
    .replace(/[^a-z0-9]/g, '');
}
async function download(url, file, attempts=3){
  if(await exists(file)) return true;
  for(let i=1;i<=attempts;i++){
    try{
      const res = await fetch(url, { headers: { 'user-agent': 'pet-paradise-showdown-assets/0.1' }});
      if(!res.ok) throw new Error(String(res.status));
      const buf = Buffer.from(await res.arrayBuffer());
      if(buf.length < 50 || !buf.subarray(0,3).equals(Buffer.from('GIF'))) throw new Error('not gif');
      await writeFile(file, buf); return true;
    }catch(e){ if(i===attempts) return false; await sleep(300*i); }
  }
  return false;
}
async function mapLimit(items, limit, fn){
  let idx=0; const out=[];
  await Promise.all(Array.from({length: limit}, async()=>{ while(idx<items.length){ const i=idx++; out[i]=await fn(items[i], i); if((i+1)%100===0) console.log(`progress ${i+1}/${items.length}`); }}));
  return out;
}
await mkdir(DIR,{recursive:true});
const pokemon = JSON.parse(await readFile(DATA,'utf8'));
const results = await mapLimit(pokemon, CONCURRENCY, async p => {
  const slug = showdownName(p.name);
  const file = path.join(DIR, `${p.id}.gif`);
  const ok = await download(`https://play.pokemonshowdown.com/sprites/ani/${slug}.gif`, file);
  if(ok) p.sprites.showdown = `/assets/pokemon/showdown/${p.id}.gif`;
  p.sprites.animatedBest = p.sprites.showdown || p.sprites.animated || p.sprites.icon;
  return { id:p.id, name:p.name, slug, ok };
});
await writeFile(DATA, JSON.stringify(pokemon,null,2));
const ok = results.filter(r=>r.ok).length;
await writeFile(path.join(ROOT,'public/data/showdown-asset-report.json'), JSON.stringify({ generatedAt:new Date().toISOString(), ok, total:results.length, failed:results.filter(r=>!r.ok) }, null, 2));
console.log(JSON.stringify({ ok, total: results.length, failed: results.length-ok }, null, 2));
