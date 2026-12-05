// E2E LOCAL dos botoes de IA no app (28/11, dono: "o botao do IA nao tinha no app, isto tem que ter!").
// O app usa as MESMAS rotas do site com o token no header; aqui as chamadas sao exatamente as do app
// (components/oficina/AnaliseIA.tsx, ImportarOrcamento.tsx, components/AudioMensagem.tsx, app/conversa/[id].tsx).
// O Gemini e FALSO (servidor neste script, porta 3299): o site de teste tem de rodar em DESENVOLVIMENTO com
//   GEMINI_API_KEY=teste-local GEMINI_URL_TESTE=http://127.0.0.1:3299 npx next dev -p 3200
// (com build de producao a variavel e ignorada - lib/gemini.ts). Nada vai para o Google.
//  A) API: sem login = 401 nas 3 rotas; analise (SEM_FOTOS, feita, guardada sem custo, refeita quando o pedido muda,
//     IA_OCUPADA com a fila de modelos, outro motorista = 403, a oficina le pela RLS como o app); leitura do
//     orcamento (foto com tipo, foto SEM tipo = tipo pelo conteudo, GIF = TIPO_ARQUIVO, > 10 MB = ARQUIVO_GRANDE,
//     motorista = 403, ocupada = IA_OCUPADA); transcricao (motorista e oficina, cache, estranho = 403, erro grava
//     'erro' e tentar de novo funciona).
//  B) App web (APP, padrao http://localhost:8091, export do worktree app-ia servido com SITE=:3200): oficina abre o
//     pedido -> "Analisar com IA" -> cartao com estimativa/perguntas; formulario do orcamento com o resumo da IA e
//     "Escolher da galeria" preenchendo os itens; chat da oficina com as perguntas sugeridas (tocar poe na caixa);
//     motorista toca "Transcrever" no audio. 6 idiomas a 360 sem chave crua. Sem o app web no ar a parte B e PULADA.
// So banco LOCAL. Nao liga emulador. Sem e-mail/SMS de verdade (ambiente local grava em pasta).
//   SITE=http://localhost:3200 APP=http://localhost:8091 node app-ia.mjs <apps/web/.env.local>
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const req = createRequire(import.meta.url);
const { createClient } = req('@supabase/supabase-js');
const env = Object.fromEntries(fs.readFileSync(process.argv[2], 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#'))
  .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]));
if (!/localhost|127.0.0.1/.test(env.NEXT_PUBLIC_SUPABASE_URL || '')) throw new Error('TESTE LOCAL: o banco configurado nao e o local - parado para nao tocar a producao');
const SITE = process.env.SITE || 'http://localhost:3200';
const APP = process.env.APP || 'http://localhost:8091';
if (!/localhost|127.0.0.1/.test(SITE) || !/localhost|127.0.0.1/.test(APP)) throw new Error('TESTE LOCAL: SITE/APP precisam ser locais');
const AQUI = path.dirname(fileURLToPath(import.meta.url));
const MOB = path.resolve(AQUI, '../../../mobile/i18n/locales');
const OUT = path.resolve(AQUI, '../../../../../resultados/app-ia-2811');
fs.mkdirSync(OUT, { recursive: true });
const IDIOMAS = ['pt', 'pt-PT', 'en', 'et', 'it', 'ru'];
const tx = (l) => {
  const j = JSON.parse(fs.readFileSync(path.join(MOB, `${l}.json`), 'utf8'));
  for (const ns of fs.readdirSync(MOB, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name)) j[ns] = { ...(j[ns] || {}), ...JSON.parse(fs.readFileSync(path.join(MOB, ns, `${l}.json`), 'utf8')) };
  return (k, v = {}) => String(k.split('.').reduce((o, p) => o?.[p], j)).replace(/\{(\w+)\}/g, (_, n) => v[n] ?? '');
};

// ---------- Gemini falso
const chamadas = []; // { modelo, tipo }
let ocupado = false;
const RESPOSTAS = {
  analise: () => ({ resumo: 'Esistange kriimustus ja mõlk paremal.', severidade: 'grave', estimativa_custo: { pecas_min: 120, pecas_max: 180, mao_obra_min: 80, mao_obra_max: 120, horas_min: 2, horas_max: 3 }, observacoes: ['Kontrolli parkimisandureid.'], perguntas_sugeridas: ['Kas parkimisandurid töötavad?', 'Kas esituli on terve?'], pecas_afetadas: ['Esistange', 'Kinnitused'], checklist_inspecao: ['Kinnitused', 'Andurid', 'Värvitoon'], confianca: 0.7 }),
  orcamento: () => ({ itens: [{ descricao: 'Esistange värvimine', tipo: 'mao_de_obra', quantidade: 1, valor_unitario: 180.5 }, { descricao: 'Kinnitusklambrid', tipo: 'peca', quantidade: 4, valor_unitario: 3.25 }], prazo_dias: 2, garantia_dias: 180, observacoes: 'Pakkumine kehtib 30 päeva', total: 193.5 }),
};
const gemini = http.createServer((rq, rs) => {
  const b = []; rq.on('data', (c) => b.push(c)); rq.on('end', () => {
    const corpo = JSON.parse(Buffer.concat(b).toString('utf8') || '{}');
    const texto = (corpo.contents?.[0]?.parts || []).map((p) => p.text || '').join(' ');
    const tipo = /Transcribe this audio/.test(texto) ? 'audio' : /orcamento de oficina mecanica/.test(texto) ? 'orcamento' : 'analise';
    const modelo = (rq.url.match(/models\/([^:]+):/) || [])[1];
    chamadas.push({ modelo, tipo, chave: rq.headers['x-goog-api-key'] });
    if (ocupado) { rs.writeHead(503, { 'content-type': 'application/json' }); rs.end(JSON.stringify({ error: { code: 503, message: 'The model is overloaded' } })); return; }
    const saida = tipo === 'audio' ? 'Tere, auto on valmis homme.' : JSON.stringify(RESPOSTAS[tipo]());
    rs.writeHead(200, { 'content-type': 'application/json' });
    rs.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: saida }] } }], modelVersion: `${modelo}-falso` }));
  });
});
await new Promise((ok, erro) => gemini.listen(3299, '127.0.0.1', ok).on('error', erro));

const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const tag = crypto.randomBytes(3).toString('hex');
const senha = `Ia${tag}Senha9`;
let falhas = 0;
const ok = (n, c, x = '') => { if (!c) falhas++; console.log(c ? 'ok  ' : 'FALHA', n, c ? '' : String(x).replace(/\s+/g, ' ').slice(0, 300)); };
const criado = { usuarios: [], oficinas: [], sols: [], objetos: [] };
const ip = () => `10.${(Math.random() * 250) | 0}.${(Math.random() * 250) | 0}.${(Math.random() * 250) | 0}`;
const conta = async (tipo, apelido, extra = {}) => {
  const email = `app-ia-${apelido}-${tag}@example.test`;
  const { data, error } = await sb.auth.admin.createUser({ email, password: senha, email_confirm: true });
  if (error) throw new Error(`createUser ${apelido}: ${error.message}`);
  criado.usuarios.push(data.user.id);
  const { error: e2 } = await sb.from('profiles').insert({ id: data.user.id, tipo, nome: `Teste ${apelido}`, email, idioma: 'et', conta_teste: true, senha_definida: true, telefone: '+372 5000 0002', ...extra });
  if (e2) throw new Error(`profile ${apelido}: ${e2.message}`);
  const a = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { data: s } = await a.auth.signInWithPassword({ email, password: senha });
  return { id: data.user.id, email, a, token: s.session.access_token };
};
const HORARIO = Object.fromEntries(['seg', 'ter', 'qua', 'qui', 'sex'].map((k) => [k, { aberto: true, inicio: '08:00', fim: '18:00' }]).concat([['sab', { aberto: false }], ['dom', { aberto: false }]]));
const oficinaDe = async (dono, nome) => {
  const { data, error } = await sb.from('oficinas').insert({ profile_id: dono.id, nome_fantasia: `${nome} ${tag}`, endereco: 'Pärnu mnt 10', cidade: 'Tallinn', estado: 'Harju', cep: '10148', pais: 'EE', latitude: 59.43, longitude: 24.75, ativa: true, raio_atendimento_km: 50, horario_funcionamento: HORARIO }).select('*').single();
  if (error) throw new Error(error.message);
  criado.oficinas.push(data.id); return data;
};
const novaSol = async (cli, vId, extra = {}) => {
  const { data, error } = await sb.from('solicitacoes').insert({ cliente_id: cli.id, veiculo_id: vId, tipo: 'funilaria', descricao: `Esistange kriimustatud ${tag}`, urgencia: 'media', latitude: 59.43, longitude: 24.75, endereco: 'Tallinn', status: 'aberta', pais: 'EE', ...extra }).select('id, numero').single();
  if (error) throw new Error(error.message);
  criado.sols.push(data.id); return data;
};
// a mesma chamada do app: apiFetch (JSON + Bearer) / multipart do ImportarOrcamento
const api = async (token, rota, corpo) => {
  const r = await fetch(`${SITE}${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), 'x-real-ip': ip() }, body: JSON.stringify(corpo) }).catch(() => null);
  return { status: r?.status || 0, j: r ? await r.json().catch(() => ({})) : {} };
};
const lerOrc = async (token, blob, nome = 'orcamento.jpg') => {
  const form = new FormData();
  form.append('arquivo', blob, nome); form.append('idioma', 'et');
  const r = await fetch(`${SITE}/api/ler-orcamento`, { method: 'POST', body: form, headers: { 'x-bipfix-origem': 'app', ...(token ? { Authorization: `Bearer ${token}` } : {}), 'x-real-ip': ip() } }).catch(() => null);
  return { status: r?.status || 0, j: r ? await r.json().catch(() => ({})) : {} };
};
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00]), crypto.randomBytes(200), Buffer.from([0xff, 0xd9])]);
const WAV = (() => { const n = 8000; const b = Buffer.alloc(44 + n); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40); return b; })();
const audioMsg = async (solId, ofId, remetente) => {
  const caminho = `audio/${solId}/${ofId}/ia-${crypto.randomBytes(4).toString('hex')}.wav`;
  const { error: eUp } = await sb.storage.from('damage-photos').upload(caminho, WAV, { contentType: 'audio/wav' });
  if (eUp) throw new Error('upload audio: ' + eUp.message);
  criado.objetos.push(['damage-photos', caminho]);
  const url = `${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/damage-photos/${caminho}`;
  const { data, error } = await sb.from('mensagens').insert({ solicitacao_id: solId, oficina_id: ofId, remetente_id: remetente, texto: '[Áudio]', tipo: 'audio', audio_url: url, audio_duracao_segundos: 3 }).select('id').single();
  if (error) throw new Error('mensagem audio: ' + error.message);
  return data.id;
};

let b = null;
try {
  const dona = await conta('oficina', 'dona');
  const of = await oficinaDe(dona, 'IA Töökoda');
  const cli = await conta('cliente', 'cliente');
  const outro = await conta('cliente', 'outro');
  const { data: v } = await sb.from('veiculos').insert({ profile_id: cli.id, fipe_tipo: 'cars', fipe_marca: 'Skoda', fipe_modelo: 'Octavia', fipe_ano: '2018', placa: `IA${tag.slice(0, 4).toUpperCase()}` }).select('id').single();

  const vivo = await fetch(`${SITE}/api/analisar-dano`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).catch(() => null);
  if (!vivo) throw new Error(`SITE ${SITE} fora do ar (rodar o next dev com GEMINI_URL_TESTE, ver o cabecalho)`);

  // ================= A) API
  const s0 = await novaSol(cli, v.id);
  const a401 = await Promise.all([api(null, '/api/analisar-dano', { solicitacao_id: s0.id }), lerOrc(null, new Blob([JPG], { type: 'image/jpeg' })), api(null, '/api/transcrever-audio', { mensagemId: crypto.randomUUID() })]);
  ok('A1 sem login: 401 nas 3 rotas de IA', a401.every((r) => r.status === 401), a401.map((r) => r.status).join());

  const sVazio = await novaSol(cli, v.id, { tipo: 'outro', descricao: '' });
  const rVazio = await api(dona.token, '/api/analisar-dano', { solicitacao_id: sVazio.id, idioma: 'et' });
  ok('A2 pedido "outro" sem texto nem foto: SEM_FOTOS (a tela diz o texto do site)', rVazio.status === 404 && rVazio.j.codigo === 'SEM_FOTOS', JSON.stringify(rVazio));

  let n0 = chamadas.length;
  const r1 = await api(dona.token, '/api/analisar-dano', { solicitacao_id: s0.id, idioma: 'et' });
  const an = r1.j.analise;
  ok('A3 "Analisar com IA" pela oficina (Bearer): analise com estimativa, perguntas e checklist', r1.status === 200 && an?.severidade === 'grave' && an?.estimativa_custo?.min === 200 && an?.estimativa_custo?.max === 300 && an?.raw_response?.perguntas_sugeridas?.length === 2 && an?.checklist_inspecao?.length === 3, JSON.stringify(r1).slice(0, 300));
  ok('A3b 1 chamada ao Gemini, 1o modelo da fila (gemini-2.5-flash), chave no cabecalho', chamadas.length - n0 === 1 && chamadas.at(-1).modelo === 'gemini-2.5-flash' && chamadas.at(-1).chave === 'teste-local', JSON.stringify(chamadas.slice(n0)));
  n0 = chamadas.length;
  const r2 = await api(dona.token, '/api/analisar-dano', { solicitacao_id: s0.id, idioma: 'et' });
  ok('A4 abrir de novo: a mesma analise, sem gastar o Gemini (como o site)', r2.status === 200 && r2.j.analise?.id === an?.id && chamadas.length === n0, `${r2.status} ${chamadas.length - n0}`);
  const { data: viaRls, error: eRls } = await dona.a.from('analise_dano').select('*').eq('solicitacao_id', s0.id).maybeSingle();
  ok('A5 a oficina le a analise guardada pela RLS (o que o app faz ao abrir o pedido e o chat)', !eRls && viaRls?.id === an?.id && viaRls?.raw_response?.perguntas_sugeridas?.[0] === 'Kas parkimisandurid töötavad?', eRls?.message);
  await sb.from('solicitacoes').update({ descricao: `Esistange ja esituli ${tag}` }).eq('id', s0.id);
  n0 = chamadas.length;
  const r3 = await api(dona.token, '/api/analisar-dano', { solicitacao_id: s0.id, idioma: 'et' });
  ok('A6 o motorista mudou o texto: a abertura seguinte refaz (1 chamada)', r3.status === 200 && chamadas.length - n0 === 1, `${r3.status} ${chamadas.length - n0}`);
  const rOutro = await api(outro.token, '/api/analisar-dano', { solicitacao_id: s0.id });
  ok('A7 outro motorista: 403', rOutro.status === 403, rOutro.status);
  const sOc = await novaSol(cli, v.id, { descricao: `Pidurid kriuksuvad ${tag}`, tipo: 'mecanica' });
  ocupado = true; n0 = chamadas.length;
  const rOc = await api(dona.token, '/api/analisar-dano', { solicitacao_id: sOc.id, idioma: 'et' });
  const modelos = [...new Set(chamadas.slice(n0).map((c) => c.modelo))];
  ocupado = false;
  ok('A8 Gemini ocupado (plano gratis): IA_OCUPADA 503 depois de tentar a fila de modelos (reserva mantida)', rOc.status === 503 && rOc.j.codigo === 'IA_OCUPADA' && modelos.length >= 2 && modelos[0] === 'gemini-2.5-flash', `${rOc.status} ${JSON.stringify(rOc.j)} ${modelos}`);
  const rOc2 = await api(dona.token, '/api/analisar-dano', { solicitacao_id: sOc.id, idioma: 'et' });
  ok('A8b "Tentar novamente" depois: analise feita', rOc2.status === 200 && !!rOc2.j.analise, rOc2.status);

  // leitura do orcamento por foto
  n0 = chamadas.length;
  const l1 = await lerOrc(dona.token, new Blob([JPG], { type: 'image/jpeg' }));
  ok('A9 foto do orcamento (tipo image/jpeg): itens, prazo, garantia e observacoes', l1.status === 200 && l1.j.itens?.length === 2 && l1.j.itens[0].valor_unitario === 180.5 && l1.j.prazo_dias === 2 && l1.j.garantia_dias === 180 && /30/.test(l1.j.observacoes), JSON.stringify(l1).slice(0, 300));
  ok('A9b leitura: 1o modelo da fila (gemini-3.5-flash-lite desde 05/12)', chamadas.length - n0 === 1 && chamadas.at(-1).modelo === 'gemini-3.5-flash-lite' && chamadas.at(-1).tipo === 'orcamento');
  const l2 = await lerOrc(dona.token, new Blob([JPG]), 'foto');
  ok('A10 foto que chega SEM tipo (celular): o tipo sai do conteudo e le', l2.status === 200 && l2.j.itens?.length === 2, JSON.stringify(l2).slice(0, 200));
  const l3 = await lerOrc(dona.token, new Blob([Buffer.from('GIF89a\x01\x00\x01\x00')]), 'x.gif');
  ok('A11 arquivo que nao e foto/PDF: TIPO_ARQUIVO', l3.status === 400 && l3.j.codigo === 'TIPO_ARQUIVO', JSON.stringify(l3));
  const l4 = await lerOrc(dona.token, new Blob([Buffer.concat([JPG, Buffer.alloc(10 * 1024 * 1024)])], { type: 'image/jpeg' }));
  ok('A12 mais de 10 MB: ARQUIVO_GRANDE (texto "grande" do site)', l4.status === 400 && l4.j.codigo === 'ARQUIVO_GRANDE', JSON.stringify(l4));
  const l5 = await lerOrc(cli.token, new Blob([JPG], { type: 'image/jpeg' }));
  ok('A13 motorista nao usa a leitura de orcamento: 403', l5.status === 403, l5.status);
  ocupado = true;
  const l6 = await lerOrc(dona.token, new Blob([JPG], { type: 'image/jpeg' }));
  ocupado = false;
  ok('A14 leitura com o Gemini ocupado: IA_OCUPADA ("ocupada" na tela)', l6.status === 503 && l6.j.codigo === 'IA_OCUPADA', JSON.stringify(l6));

  // transcricao do audio (motorista e oficina)
  const m1 = await audioMsg(s0.id, of.id, dona.id);
  n0 = chamadas.length;
  const t1 = await api(cli.token, '/api/transcrever-audio', { mensagemId: m1 });
  const { data: msg1 } = await sb.from('mensagens').select('transcricao, transcricao_status').eq('id', m1).single();
  ok('A15 motorista toca "Transcrever" no audio da oficina: texto + status concluida no banco', t1.status === 200 && t1.j.transcricao === 'Tere, auto on valmis homme.' && msg1?.transcricao_status === 'concluida', JSON.stringify(t1));
  ok('A15b transcricao: 1o modelo da fila do audio (gemini-3.5-flash)', chamadas.length - n0 === 1 && chamadas.at(-1).modelo === 'gemini-3.5-flash' && chamadas.at(-1).tipo === 'audio');
  n0 = chamadas.length;
  const t2 = await api(dona.token, '/api/transcrever-audio', { mensagemId: m1 });
  ok('A16 oficina pede a mesma: volta do banco sem gastar o Gemini', t2.status === 200 && t2.j.transcricao === t1.j.transcricao && chamadas.length === n0);
  const t3 = await api(outro.token, '/api/transcrever-audio', { mensagemId: m1 });
  ok('A17 quem nao e da conversa: 403', t3.status === 403, t3.status);
  const m2 = await audioMsg(s0.id, of.id, cli.id);
  ocupado = true;
  const t4 = await api(dona.token, '/api/transcrever-audio', { mensagemId: m2 });
  ocupado = false;
  const { data: msg2 } = await sb.from('mensagens').select('transcricao_status').eq('id', m2).single();
  ok('A18 Gemini ocupado: erro e status "erro" no banco (botao "Erro. Tentar novamente?")', t4.status >= 500 && !t4.j.transcricao && msg2?.transcricao_status === 'erro', `${t4.status} ${msg2?.transcricao_status}`);
  const t5 = await api(dona.token, '/api/transcrever-audio', { mensagemId: m2 });
  ok('A18b tentar de novo: transcreve', t5.status === 200 && !!t5.j.transcricao, JSON.stringify(t5));

  // ================= B) app web
  const appNoAr = await fetch(APP).then((r) => r.ok).catch(() => false);
  if (!appNoAr) { console.log(`INFO: APP ${APP} fora do ar - parte B PULADA (export do worktree app-ia + servir-app-web.mjs PORTA=8091 SITE=${SITE})`); throw new Error('__pula__'); }
  const { chromium } = req('playwright-core');
  b = await chromium.launch({ executablePath: path.join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1223/chrome-win64/chrome.exe') });
  const erros = [];
  const INTL = { pt: 'pt-BR', 'pt-PT': 'pt-PT', en: 'en-GB', et: 'et-EE', it: 'it-IT', ru: 'ru-RU' };
  const abrir = async (conta, idioma = 'et', largura = 390) => {
    const c = await b.newContext({ viewport: { width: largura, height: 844 }, locale: INTL[idioma], deviceScaleFactor: 2, isMobile: true, hasTouch: true, extraHTTPHeaders: { 'x-real-ip': ip() } });
    await c.route('**/api/traduzir', (r) => r.fulfill({ json: { traducoes: [] } }));
    const p = await c.newPage();
    p.on('pageerror', (e) => erros.push(`${idioma}: ${e.message}`));
    const T = tx(idioma);
    await p.goto(APP, { waitUntil: 'networkidle' }); await p.waitForTimeout(2000);
    await p.getByLabel(T('auth.email'), { exact: true }).locator('visible=true').first().fill(conta.email);
    await p.getByLabel(T('auth.senha'), { exact: true }).locator('visible=true').first().fill(senha);
    await p.getByText(T('auth.entrar'), { exact: true }).locator('visible=true').last().click(); await p.waitForTimeout(4500);
    return { c, p };
  };
  await sb.from('profiles').update({ idioma: 'et' }).eq('id', dona.id);
  const T = tx('et');
  // pedido novo sem analise: o botao aparece e funciona
  const sB = await novaSol(cli, v.id, { descricao: `Tagumine stange mõlkis ${tag}` });
  const { c: cO, p: pO } = await abrir(dona);
  await pO.goto(`${APP}/pedido-oficina/${sB.id}`, { waitUntil: 'networkidle' }); await pO.waitForTimeout(2500);
  const btn = pO.getByTestId('btn-analisar-ia');
  ok('B1 tela do pedido da oficina: "Analisar com IA" (texto do site)', await btn.isVisible().catch(() => false) && (await btn.innerText()).includes(T('iaApp.da_analisarComIA')), await pO.locator('body').innerText().catch(() => ''));
  await pO.screenshot({ path: path.join(OUT, 'b1-botao-et-390.png'), fullPage: true });
  await btn.click(); await pO.waitForTimeout(4000);
  const cartao = pO.getByTestId('analise-ia');
  const txtCartao = await cartao.innerText().catch(() => '');
  ok('B2 depois do toque: cartao com resumo, severidade, estimativa, perguntas', txtCartao.includes('Esistange kriimustus') && txtCartao.includes(T('iaApp.da_severidadeGrave')) && txtCartao.includes(T('iaApp.da_estimativaCusto')) && txtCartao.includes('Kas parkimisandurid'), txtCartao);
  await pO.getByTestId('ia-checklist').click(); await pO.waitForTimeout(400);
  ok('B2b checklist abre (3 itens)', (await cartao.innerText()).includes('Värvitoon'));
  await pO.screenshot({ path: path.join(OUT, 'b2-analise-et-390.png'), fullPage: true });

  // formulario do orcamento: resumo da IA + leitura por foto da galeria
  await pO.goto(`${APP}/orcamento/${sB.id}`, { waitUntil: 'networkidle' }); await pO.waitForTimeout(2500);
  ok('B3 formulario do orcamento: resumo da IA e cartao "ja tem o orcamento pronto?"', await pO.getByTestId('ia-resumo-orcamento').isVisible().catch(() => false) && await pO.getByTestId('importar-orcamento').isVisible().catch(() => false));
  const arqJpg = path.join(OUT, 'orcamento-teste.jpg'); fs.writeFileSync(arqJpg, JPG);
  const [seletor] = await Promise.all([pO.waitForEvent('filechooser', { timeout: 8000 }).catch(() => null), pO.getByTestId('importar-galeria').click()]);
  if (seletor) { await seletor.setFiles(arqJpg); await pO.waitForTimeout(5000); }
  const desc0 = await pO.getByTestId('item-desc-0').inputValue().catch(() => '');
  const val0 = await pO.getByTestId('item-valor-0').inputValue().catch(() => '');
  ok('B4 "Escolher da galeria" -> itens preenchidos pela IA + aviso "confira"', !!seletor && desc0 === 'Esistange värvimine' && val0 === '180,5' && await pO.getByTestId('importar-ok').isVisible().catch(() => false), `${!!seletor} ${desc0} ${val0}`);
  ok('B4b total com os itens lidos (180,50 + 4 x 3,25)', (await pO.getByTestId('total').innerText().catch(() => '')).replace(/\s/g, '').includes('193,50'), await pO.getByTestId('total').innerText().catch(() => ''));
  await pO.screenshot({ path: path.join(OUT, 'b4-orcamento-lido-et-390.png'), fullPage: true });

  // chat da oficina: perguntas sugeridas (sem orcamento ainda)
  await pO.goto(`${APP}/conversa/${sB.id}?oficina=${of.id}`, { waitUntil: 'networkidle' }); await pO.waitForTimeout(3000);
  const perg = pO.getByTestId('perguntas-ia');
  ok('B5 chat da oficina antes do orcamento: perguntas sugeridas pela IA', await perg.isVisible().catch(() => false) && (await perg.innerText()).includes(T('iaApp.msg_perguntasSugeridasIA')), await pO.locator('body').innerText().catch(() => ''));
  await pO.getByTestId('pergunta-ia-0').click(); await pO.waitForTimeout(400);
  const caixa = await pO.locator('textarea').first().inputValue().catch(() => '');
  ok('B6 tocar na pergunta poe na caixa e esconde a faixa', caixa === 'Kas parkimisandurid töötavad?' && !(await perg.isVisible().catch(() => false)), caixa);
  await pO.screenshot({ path: path.join(OUT, 'b6-chat-oficina-et-390.png') });
  await cO.close();

  // motorista: "Transcrever" no audio da oficina (6 idiomas, 360 px, sem chave crua)
  const m3 = await audioMsg(sB.id, of.id, dona.id);
  for (const l of IDIOMAS) {
    await sb.from('profiles').update({ idioma: l }).eq('id', cli.id);
    await sb.from('mensagens').update({ transcricao: null, transcricao_status: null }).eq('id', m3); // cada idioma comeca sem transcricao
    const Tl = tx(l);
    const { c, p } = await abrir(cli, l, 360);
    await p.goto(`${APP}/conversa/${sB.id}?oficina=${of.id}`, { waitUntil: 'networkidle' }); await p.waitForTimeout(3000);
    const bt = p.getByTestId('audio-transcrever');
    const txt = await bt.innerText().catch(() => '');
    ok(`B7 ${l}: motorista ve "${Tl('iaApp.au_transcribe')}" no audio`, txt.includes(Tl('iaApp.au_transcribe')), txt || (await p.locator('body').innerText().catch(() => '')).slice(0, 200));
    await bt.click().catch(() => {}); await p.waitForTimeout(3000);
    const tr = await p.getByTestId('audio-transcricao').innerText().catch(() => '');
    ok(`B8 ${l}: transcricao aparece`, tr.includes('Tere, auto on valmis homme.'), tr);
    const corpo = await p.locator('body').innerText().catch(() => '');
    ok(`B9 ${l}: sem chave crua (iaApp.)`, !/iaApp\.|da_|au_trans/.test(corpo), corpo.match(/.{0,30}(iaApp\.|da_|au_trans).{0,30}/)?.[0]);
    if (l === 'ru' || l === 'et') await p.screenshot({ path: path.join(OUT, `b8-transcricao-${l}-360.png`) });
    await c.close();
  }
  // oficina nos 6 idiomas a 360: cartao da analise sem chave crua e sem estourar a largura
  for (const l of IDIOMAS) {
    await sb.from('profiles').update({ idioma: l }).eq('id', dona.id);
    const { c, p } = await abrir(dona, l, 360);
    await p.goto(`${APP}/pedido-oficina/${sB.id}`, { waitUntil: 'networkidle' }); await p.waitForTimeout(3000);
    const corpo = await p.getByTestId('analise-ia').innerText().catch(() => '');
    const larg = await p.evaluate(() => document.documentElement.scrollWidth);
    ok(`B10 ${l}: cartao da analise com o titulo traduzido, sem chave crua, sem rolagem lateral`, corpo.includes(tx(l)('iaApp.da_titulo')) && !/iaApp\.|da_/.test(corpo) && larg <= 362, `${larg} ${corpo.slice(0, 120)}`);
    if (l === 'ru') await p.screenshot({ path: path.join(OUT, 'b10-analise-ru-360.png'), fullPage: true });
    await c.close();
  }
  ok('B11 sem erro de pagina', erros.length === 0, erros.join(' | '));
} catch (e) {
  if (e?.message !== '__pula__') { falhas++; console.log('FALHA execucao:', e?.stack || e); }
} finally {
  if (b) await b.close().catch(() => {});
  gemini.close();
  for (const [bucket, caminho] of criado.objetos) await sb.storage.from(bucket).remove([caminho]).catch(() => {});
  if (criado.sols.length) {
    await sb.from('mensagens').delete().in('solicitacao_id', criado.sols);
    await sb.from('analise_dano').delete().in('solicitacao_id', criado.sols);
    await sb.from('pedido_vistos').delete().in('solicitacao_id', criado.sols).then(() => {}, () => {});
    await sb.from('orcamentos').delete().in('solicitacao_id', criado.sols);
    await sb.from('solicitacoes').delete().in('id', criado.sols);
  }
  if (criado.oficinas.length) await sb.from('oficinas').delete().in('id', criado.oficinas);
  for (const u of criado.usuarios) {
    await sb.from('notificacoes').delete().eq('profile_id', u);
    await sb.from('veiculos').delete().eq('profile_id', u);
    await sb.from('profiles').delete().eq('id', u);
    await sb.auth.admin.deleteUser(u).catch(() => {});
  }
  console.log(falhas ? `\n${falhas} FALHA(S)` : '\ntudo ok');
  process.exit(falhas ? 1 : 0);
}
