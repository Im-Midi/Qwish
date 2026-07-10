import { mkdir, writeFile, access } from 'node:fs/promises';
import path from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const PUBLIC = path.join(ROOT, 'public');
const DATA_DIR = path.join(PUBLIC, 'data');
const ICON_DIR = path.join(PUBLIC, 'assets/pokemon/icons');
const ANIM_DIR = path.join(PUBLIC, 'assets/pokemon/animated');
const CRY_DIR = path.join(PUBLIC, 'assets/pokemon/cries');
const TOTAL = Number(process.env.POKEMON_TOTAL || 1025);
const CONCURRENCY = Number(process.env.CONCURRENCY || 18);

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function exists(file) { try { await access(file); return true; } catch { return false; } }

async function fetchJson(url, attempts = 6) {
  let last;
  for (let i = 1; i <= attempts; i++) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': 'pet-paradise-local-assets/0.2' } });
      if (res.ok) return res.json();
      last = new Error(`${res.status} ${res.statusText}: ${url}`);
    } catch (err) { last = err; }
    await sleep(500 * i);
  }
  throw last;
}

async function download(url, file, attempts = 4) {
  if (await exists(file)) return true;
  for (let i = 1; i <= attempts; i++) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': 'pet-paradise-local-assets/0.2' } });
      if (!res.ok) throw new Error(`${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 20) throw new Error('empty asset');
      await writeFile(file, buf);
      return true;
    } catch {
      if (i === attempts) return false;
      await sleep(400 * i);
    }
  }
  return false;
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: limit }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
      if ((i + 1) % 50 === 0) console.log(`progress ${i + 1}/${items.length}`);
    }
  });
  await Promise.all(workers);
  return results;
}

function title(s) { return s.split('-').map(x => x ? x[0].toUpperCase() + x.slice(1) : x).join(' '); }
function idFromUrl(url) { return Number(url.replace(/\/$/, '').split('/').pop()); }
function englishFlavor(species) {
  const entry = species.flavor_text_entries?.find(e => e.language?.name === 'en');
  return entry ? entry.flavor_text.replace(/[\f\n\r]+/g, ' ') : '';
}
function chainToArray(node, out = []) {
  if (!node) return out;
  const nextDetails = node.evolves_to?.[0]?.evolution_details?.[0] || null;
  out.push({ id: idFromUrl(node.species.url), name: node.species.name, displayName: title(node.species.name), minLevelToNext: nextDetails?.min_level ?? null, triggerToNext: nextDetails?.trigger?.name ?? null, itemToNext: nextDetails?.item?.name ?? null });
  if (node.evolves_to?.[0]) chainToArray(node.evolves_to[0], out);
  return out;
}
function evolutionRequirement(details = {}) {
  return { trigger: details.trigger?.name || null, minLevel: details.min_level ?? null, item: details.item?.name || null, heldItem: details.held_item?.name || null, minHappiness: details.min_happiness ?? null, minBeauty: details.min_beauty ?? null, minAffection: details.min_affection ?? null, timeOfDay: details.time_of_day || null, knownMove: details.known_move?.name || null, knownMoveType: details.known_move_type?.name || null, location: details.location?.name || null, gender: details.gender ?? null, needsOverworldRain: details.needs_overworld_rain || false, relativePhysicalStats: details.relative_physical_stats ?? null, partySpecies: details.party_species?.name || null, partyType: details.party_type?.name || null, tradeSpecies: details.trade_species?.name || null, turnUpsideDown: details.turn_upside_down || false };
}
function chainToTree(node, incomingRequirement = null) {
  return { id: idFromUrl(node.species.url), name: node.species.name, displayName: title(node.species.name), requirement: incomingRequirement, evolvesTo: (node.evolves_to || []).map(child => chainToTree(child, evolutionRequirement(child.evolution_details?.[0] || {}))) };
}

async function main() {
  await Promise.all([mkdir(DATA_DIR, { recursive: true }), mkdir(ICON_DIR, { recursive: true }), mkdir(ANIM_DIR, { recursive: true }), mkdir(CRY_DIR, { recursive: true })]);
  console.log(`Fetching PokeAPI pokemon/species/evolution data for ${TOTAL} Pokémon...`);
  const ids = Array.from({ length: TOTAL }, (_, i) => i + 1);
  const evolutionCache = new Map();

  const records = await mapLimit(ids, CONCURRENCY, async id => {
    const [pokemon, species] = await Promise.all([fetchJson(`https://pokeapi.co/api/v2/pokemon/${id}`), fetchJson(`https://pokeapi.co/api/v2/pokemon-species/${id}`)]);
    const evoId = idFromUrl(species.evolution_chain.url);
    let evo = evolutionCache.get(evoId);
    if (!evo) { evo = await fetchJson(species.evolution_chain.url); evolutionCache.set(evoId, evo); }

    const iconUrl = `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${id}.png`;
    const animatedUrl = `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/versions/generation-v/black-white/animated/${id}.gif`;
    const cryUrl = pokemon.cries?.latest || pokemon.cries?.legacy || null;
    const [iconOk, animatedOk, cryOk] = await Promise.all([
      download(iconUrl, path.join(ICON_DIR, `${id}.png`)),
      id <= 649 ? download(animatedUrl, path.join(ANIM_DIR, `${id}.gif`)) : Promise.resolve(false),
      cryUrl ? download(cryUrl, path.join(CRY_DIR, `${id}.ogg`)) : Promise.resolve(false),
    ]);

    return {
      id, name: pokemon.name, displayName: title(pokemon.name), types: pokemon.types.map(t => t.type.name), height: pokemon.height / 10, weight: pokemon.weight / 10,
      abilities: pokemon.abilities.map(a => ({ name: a.ability.name, displayName: title(a.ability.name), hidden: a.is_hidden })),
      stats: Object.fromEntries(pokemon.stats.map(s => [s.stat.name, s.base_stat])), totalStats: pokemon.stats.reduce((sum, s) => sum + s.base_stat, 0),
      description: englishFlavor(species), genus: species.genera?.find(g => g.language?.name === 'en')?.genus || '', habitat: species.habitat?.name || null, color: species.color?.name || null, shape: species.shape?.name || null,
      evolutionChainId: evoId, evolution: chainToArray(evo.chain), evolutionTree: chainToTree(evo.chain),
      sprites: { icon: iconOk ? `/assets/pokemon/icons/${id}.png` : null, animated: animatedOk ? `/assets/pokemon/animated/${id}.gif` : (iconOk ? `/assets/pokemon/icons/${id}.png` : null) },
      cries: { latest: cryOk ? `/assets/pokemon/cries/${id}.ogg` : null },
    };
  });

  records.sort((a, b) => a.id - b.id);
  await writeFile(path.join(DATA_DIR, 'pokemon.json'), JSON.stringify(records, null, 2));

  console.log('Fetching item metadata for backpack rewards...');
  const itemList = await fetchJson('https://pokeapi.co/api/v2/item?limit=250');
  const items = await mapLimit(itemList.results, 12, async item => {
    const data = await fetchJson(item.url);
    const sprite = data.sprites?.default || null;
    let localSprite = null;
    if (sprite) {
      const dir = path.join(PUBLIC, 'assets/items');
      await mkdir(dir, { recursive: true });
      const target = path.join(dir, `${data.id}.png`);
      if (await download(sprite, target)) localSprite = `/assets/items/${data.id}.png`;
    }
    return { id: data.id, name: data.name, displayName: title(data.name), category: data.category?.name || 'misc', cost: data.cost, effect: data.effect_entries?.find(e => e.language?.name === 'en')?.short_effect || '', sprite: localSprite };
  });
  await writeFile(path.join(DATA_DIR, 'items.json'), JSON.stringify(items, null, 2));

  await writeFile(path.join(DATA_DIR, 'asset-manifest.json'), JSON.stringify({ generatedAt: new Date().toISOString(), source: ['https://pokedex.david-hckh.com/', 'https://pokeapi.co/', 'https://github.com/davidhckh/pokedex'], pokemonCount: records.length, itemCount: items.length, cryCount: records.filter(p => p.cries.latest).length, runtimeRemoteApiCalls: false, notes: 'All app reads use local /data/*.json and /assets files. Remote URLs are used only by this build-time downloader.' }, null, 2));

  console.log(`Done: ${records.length} Pokémon, ${items.length} items, ${records.filter(p => p.cries.latest).length} cries.`);
}

main().catch(err => { console.error(err); process.exit(1); });
