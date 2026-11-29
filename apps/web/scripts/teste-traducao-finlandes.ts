// Traducao do chat: estoniano curto nunca "do finlandes" (dono 29/11). DeepL SIMULADO (fetch falso), sem cache
// (guardar=false) e sem banco: o DeepL de verdade chuta FI para "Tere", "Auto on valmis"...
//   cd apps/web && npx tsx scripts/teste-traducao-finlandes.ts
process.env.DEEPL_API_KEY = 'falsa:fx';
delete process.env.DEEPL_GLOSSARIO_ID;

type Corpo = { text: string[]; target_lang: string; source_lang?: string };
const chamadas: Corpo[] = [];
// DeepL falso: sem source_lang detecta FI em qualquer texto latino (o pior caso); com source_lang devolve "[ORIGEM>ALVO] texto"
globalThis.fetch = (async (_url: string, init: { body: string }) => {
  const b = JSON.parse(init.body) as Corpo;
  chamadas.push(b);
  const translations = b.text.map((t) => {
    const cir = /[Ѐ-ӿ]/.test(t);
    const det = b.source_lang || (cir ? 'RU' : 'FI');
    return { detected_source_language: det, text: det === b.target_lang.split('-')[0] ? t : `[${det}>${b.target_lang}] ${t}` };
  });
  return new Response(JSON.stringify({ translations }), { status: 200, headers: { 'Content-Type': 'application/json' } });
}) as unknown as typeof fetch;

let total = 0, falhas = 0;
const ok = (nome: string, c: unknown, extra?: unknown) => { total++; if (!c) falhas++; console.log(`${c ? 'ok  ' : 'FALHA'} ${nome}${c ? '' : ` -> ${JSON.stringify(extra)}`}`); };

async function main() {
  const { traduzirTextos } = await import('../src/lib/deepl');

  // quem le em russo: estoniano curto vai com source_lang ET (sem passar pelo "finlandes")
  const curtas = ['Tere', 'Jah, sobib', 'Auto on valmis', 'Millal saab?'];
  chamadas.length = 0;
  const ru = await traduzirTextos(curtas, 'ru', false);
  curtas.forEach((t, i) => ok(`ru le "${t}": origem ET`, ru[i].origem === 'ET' && ru[i].texto === `[ET>RU] ${t}`, ru[i]));
  ok('nenhuma chamada sem origem para as frases curtas', chamadas.every((c) => c.source_lang === 'ET'), chamadas);

  // quem le em estoniano: nao traduz (ja e estoniano), origem ET
  chamadas.length = 0;
  const et = await traduzirTextos(curtas, 'et', false);
  curtas.forEach((t, i) => ok(`et le "${t}": sem traducao`, et[i].texto === null && et[i].origem === 'ET', et[i]));
  ok('... e sem chamada ao DeepL', chamadas.length === 0, chamadas);

  // texto sem sinal (o DeepL detecta) que volta "FI": refaz com origem ET, nunca mostra "do finlandes"
  chamadas.length = 0;
  const [semSinal] = await traduzirTextos(['Kuidagi nii, okei'], 'en', false);
  ok('detectado FI vira ET na origem', semSinal.origem === 'ET', semSinal);
  ok('... traduzido de novo com source_lang ET', semSinal.texto === '[ET>EN-GB] Kuidagi nii, okei', semSinal);
  ok('... 2 chamadas: auto e depois ET', chamadas.length === 2 && !chamadas[0].source_lang && chamadas[1].source_lang === 'ET', chamadas);
  chamadas.length = 0;
  const [semSinalEt] = await traduzirTextos(['Kuidagi nii, okei'], 'et', false);
  ok('quem le em ET e o DeepL diz FI: sem traducao (mesma lingua)', semSinalEt.texto === null && semSinalEt.origem === 'ET', semSinalEt);

  // a segunda chamada (source_lang ET) falha: devolve sem traducao e NAO grava no cache (revisao Fable 29/11)
  const fetchBom = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: { body: string }) => {
    if ((JSON.parse(init.body) as Corpo).source_lang) throw new Error('timeout simulado');
    return fetchBom(url, init as RequestInit);
  }) as unknown as typeof fetch;
  // cache falso: cliente admin com URL/chave de mentira e .from('traducoes') trocado (nenhum acesso ao banco)
  process.env.NEXT_PUBLIC_SUPABASE_URL ||= 'http://127.0.0.1:1';
  process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'falsa';
  const upserts: unknown[] = [];
  const { getSupabaseAdmin } = await import('../src/lib/supabase-admin');
  const cliente = getSupabaseAdmin() as unknown as { from: (t: string) => unknown };
  const fromBom = cliente.from;
  cliente.from = (t: string) =>
    t === 'traducoes'
      ? { select: () => ({ in: async () => ({ data: [], error: null }) }), upsert: async (l: unknown[]) => { upserts.push(...l); return { error: null }; } }
      : fromBom.call(cliente, t);
  const [falhou] = await traduzirTextos(['Kuidagi nii, okei'], 'en', true);
  ok('retry ET falhou: sem traducao "do finlandes"', falhou.texto === null, falhou);
  ok('... e nada gravado no cache para esse texto', upserts.length === 0, upserts);
  cliente.from = fromBom;
  globalThis.fetch = fetchBom;

  // controles RU/EN
  chamadas.length = 0;
  const [r1, r2] = await traduzirTextos(['Да, подходит', 'When can I come?'], 'et', false);
  ok('RU curto para quem le ET: origem RU', r1.origem === 'RU' && r1.texto === '[RU>ET] Да, подходит', r1);
  ok('EN curto para quem le ET: origem EN', r2.origem === 'EN' && r2.texto === '[EN>ET] When can I come?', r2);
  const [r3] = await traduzirTextos(['Да, подходит'], 'ru', false);
  ok('RU para quem le RU: sem traducao', r3.texto === null, r3);

  console.log(`\n${total - falhas}/${total} ok`);
  process.exit(falhas ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
