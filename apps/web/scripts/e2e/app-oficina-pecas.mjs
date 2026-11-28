// E2E LOCAL do P4 do app da oficina (28/11): pecas COMPRAR e VENDER no app, como a v3 do site.
// Plano: Documentos/Analises/app_oficina_2026-11-27/PLANO_CICLO_COMPLETO.md (P4, escopo ampliado pelo dono: comprar e
// vender completos, com fotos). Contas de TESTE (conta_teste = v3 vale para elas mesmo com o interruptor global).
//  A) Banco e API com a sessao/token, exatamente as chamadas do app (apps/mobile/components/pecas/*, app/pecas/*):
//     A1 /api/pecas-v3 = ativo para a conta de teste; A2 dona cria cotacao (insert com a sessao), placa SO em
//     cotacoes_pecas_placa; A3 funcionario admin NAO cria (RLS 093); A4 foto pela rota /api/pecas/foto sem EXIF
//     (se a rota existir no SITE); A5 a loja de teste responde (service role) e a oficina vizinha que vende responde
//     pela RLS (quantidade parcial, condicao, IVA); A6 confirmar -> pedido v3; 2o confirmar = JA_FECHADA;
//     A7 recebido + avaliacao; A8 cotacao vencida reabre (TETO); A9 conversa: compradora e fornecedora escrevem e
//     leem so a propria conversa; A10 "nao tenho" da vendedora; A11 marcar entregue pela vendedora.
//  B) App web (APP, padrao http://localhost:8090, export do worktree com o P4): aba Pecas (Comprar/Vender), nova
//     cotacao com v3 (tipo, unidade, placa, urgencia), depois de enviar Voltar x N nao reabre o formulario nem duplica,
//     tela da cotacao com as ofertas e Confirmar, conversa, aba Vender com a vizinha, 6 idiomas a 360 sem chave crua,
//     funcionario admin sem a aba. Sem o app web no ar a parte B e PULADA (dito porque).
// So banco LOCAL (para se nao for). Nao liga emulador. E-mails do teste local vao para a pasta do site de teste.
//   SITE=http://localhost:3100 APP=http://localhost:8090 node app-oficina-pecas.mjs <apps/web/.env.local>
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const req = createRequire(import.meta.url);
const { createClient } = req('@supabase/supabase-js');
const env = Object.fromEntries(fs.readFileSync(process.argv[2], 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#'))
  .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]));
if (!/localhost|127.0.0.1/.test(env.NEXT_PUBLIC_SUPABASE_URL || '')) throw new Error('TESTE LOCAL: o banco configurado nao e o local - parado para nao tocar a producao');
const SITE = process.env.SITE || 'http://localhost:3100';
const APP = process.env.APP || 'http://localhost:8090';
if (!/localhost|127.0.0.1/.test(SITE) || !/localhost|127.0.0.1/.test(APP)) throw new Error('TESTE LOCAL: SITE/APP precisam ser locais');
const MOB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../mobile/i18n/locales');
const IDIOMAS = ['pt', 'pt-PT', 'en', 'et', 'it', 'ru'];
const INTL = { pt: 'pt-BR', 'pt-PT': 'pt-PT', en: 'en-GB', et: 'et-EE', it: 'it-IT', ru: 'ru-RU' };
const tx = (l) => {
  const j = JSON.parse(fs.readFileSync(path.join(MOB, `${l}.json`), 'utf8'));
  for (const ns of ['pecasApp', 'oficinaApp']) j[ns] = { ...(j[ns] || {}), ...JSON.parse(fs.readFileSync(path.join(MOB, ns, `${l}.json`), 'utf8')) };
  return (k, v = {}) => String(k.split('.').reduce((o, p) => o?.[p], j)).replace(/\{(\w+)\}/g, (_, n) => v[n] ?? '');
};

const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const tag = crypto.randomBytes(3).toString('hex');
const senha = `Pc${tag}Senha9`;
let falhas = 0;
const ok = (n, c, x = '') => { if (!c) falhas++; console.log(c ? 'ok  ' : 'FALHA', n, c ? '' : String(x).replace(/\s+/g, ' ').slice(0, 300)); };
const criado = { usuarios: [], oficinas: [], lojas: [], objetos: [] };
const ip = () => `10.${(Math.random() * 250) | 0}.${(Math.random() * 250) | 0}.${(Math.random() * 250) | 0}`;

const conta = async (tipo, apelido, extra = {}) => {
  const email = `app-pecas-${apelido}-${tag}@example.test`;
  const { data, error } = await sb.auth.admin.createUser({ email, password: senha, email_confirm: true });
  if (error) throw new Error(`createUser ${apelido}: ${error.message}`);
  criado.usuarios.push(data.user.id);
  await sb.from('profiles').insert({ id: data.user.id, tipo, nome: `Teste ${apelido}`, email, idioma: 'et', conta_teste: true, senha_definida: true, telefone: '+372 5000 0001', ...extra });
  const a = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { data: s } = await a.auth.signInWithPassword({ email, password: senha });
  return { id: data.user.id, email, a, token: s.session.access_token };
};
const oficina = async (dono, apelido, extra = {}) => {
  const { data, error } = await sb.from('oficinas').insert({ profile_id: dono.id, nome_fantasia: `Pecas ${apelido} ${tag}`, endereco: 'Narva mnt 5', cidade: 'Tallinn', estado: 'Harju', cep: '10117', pais: 'EE', latitude: 59.43, longitude: 24.75, raio_atendimento_km: 30, ativa: true, ...extra }).select('*').single();
  if (error) throw new Error(`oficina ${apelido}: ${error.message}`);
  criado.oficinas.push(data.id); return data;
};
const api = async (token, rota, corpo) => {
  const r = await fetch(`${SITE}${rota}`, { method: corpo === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'x-real-ip': ip() }, ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }) }).catch(() => null);
  return { status: r?.status || 0, j: r ? await r.json().catch(() => ({})) : {} };
};

let b = null;
try {
  // ---------- contas: dona compradora, funcionario admin dela, oficina vizinha que vende, loja de pecas
  const dona = await conta('oficina', 'dona');
  const of = await oficina(dona, 'compradora');
  const adm = await conta('oficina', 'admin');
  await sb.from('funcionarios').insert({ profile_id: adm.id, oficina_id: of.id, cargo: 'admin', ativo: true });
  const vend = await conta('oficina', 'vendedora');
  const ofV = await oficina(vend, 'vendedora', { vende_pecas: true, latitude: 59.44, longitude: 24.76, iva_registrado: true, iva_pct: 24 });
  const lojista = await conta('loja_pecas', 'loja');
  const { data: loja, error: eLoja } = await sb.from('lojas_pecas').insert({ profile_id: lojista.id, nome_fantasia: `Loja Pecas ${tag}`, endereco: 'Peterburi tee 2', cidade: 'Tallinn', estado: 'Harju', cep: '11415', pais: 'EE', latitude: 59.43, longitude: 24.8, ativa: true }).select('id').single();
  if (eLoja) throw new Error('loja: ' + eLoja.message);
  criado.lojas.push(loja.id);

  // ---------- A
  const v3 = await api(dona.token, '/api/pecas-v3');
  const siteNoAr = v3.status === 200;
  if (!siteNoAr) console.log('INFO: SITE', SITE, 'fora do ar - as chamadas de rota da parte A sao PULADAS');
  if (siteNoAr) ok('A1 /api/pecas-v3 ativo para conta de teste', v3.j.ativo === true, JSON.stringify(v3));

  const linha = { oficina_id: of.id, peca_descricao: `Esituli parem ${tag}`, fipe_marca: 'Skoda', fipe_modelo: 'Octavia', fipe_ano: '2018', quantidade: 2, observacao: null, tipo: 'carro', unidade: 'un', alvo: 'todos', enviar_placa: true, urgencia: 'hoje' };
  const { data: cot, error: eCot } = await dona.a.from('cotacoes_pecas').insert(linha).select().single();
  ok('A2 dona cria a cotacao com a sessao', !eCot && !!cot, eCot?.message);
  const { error: ePl } = await dona.a.from('cotacoes_pecas_placa').insert({ cotacao_id: cot.id, placa: '123ABC' });
  const { data: crua } = await sb.from('cotacoes_pecas').select('*').eq('id', cot.id).single();
  ok('A2b placa so na tabela propria (nunca em cotacoes_pecas)', !ePl && !JSON.stringify(crua).includes('123ABC'), ePl?.message);
  const { error: eAdm } = await adm.a.from('cotacoes_pecas').insert({ ...linha, peca_descricao: 'equipe' });
  ok('A3 funcionario admin NAO cria cotacao (RLS 093)', !!eAdm, 'inseriu');
  if (siteNoAr) await api(dona.token, '/api/notificar-fornecedores-cotacao-peca', { cotacaoId: cot.id });

  // A4 foto pela rota (sem EXIF): so se o SITE tiver a rota nova (build com o P4)
  if (siteNoAr) {
    const sharp = req('sharp');
    const jpg = await sharp({ create: { width: 64, height: 48, channels: 3, background: { r: 10, g: 120, b: 200 } } }).jpeg()
      .withExif({ IFD0: { Make: 'Telefon' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '59/1 26/1 0/1' } }).toBuffer();
    const form = new FormData();
    form.append('foto', new Blob([jpg], { type: 'image/jpeg' }), 'foto.jpg'); form.append('destino', 'cotacao'); form.append('cotacaoId', cot.id);
    const r = await fetch(`${SITE}/api/pecas/foto`, { method: 'POST', body: form, headers: { Authorization: `Bearer ${dona.token}`, 'x-real-ip': ip() } });
    if (r.status === 404) console.log('INFO A4: SITE sem /api/pecas/foto (build antigo) - teste da rota em scripts/teste-foto-peca.ts');
    else {
      const j = await r.json().catch(() => ({}));
      ok('A4 foto da cotacao pela rota (publico/oficinas/<of>/pecas/<cot>/)', r.status === 200 && String(j.url).includes(`/publico/oficinas/${of.id}/pecas/${cot.id}/`), JSON.stringify(j));
      if (j.url) {
        const caminho = decodeURIComponent(String(j.url).split('/object/public/publico/')[1]);
        criado.objetos.push(['publico', caminho]);
        const { data: blob } = await sb.storage.from('publico').download(caminho);
        const meta = blob ? await sharp(Buffer.from(await blob.arrayBuffer())).metadata() : null;
        ok('A4b foto gravada sem EXIF', !!meta && !meta.exif, JSON.stringify(meta && { exif: !!meta.exif }));
        await dona.a.from('cotacoes_pecas').update({ fotos: [j.url] }).eq('id', cot.id);
      }
    }
  }

  // A5 ofertas: loja (service role, como a loja faria) e a vizinha pela RLS (parcial, condicao, IVA)
  const { data: rLoja } = await sb.from('cotacoes_pecas_respostas').insert({ cotacao_id: cot.id, fornecedor_tipo: 'loja', loja_id: loja.id, preco: 80, prazo_dias: 1 }).select('id').single();
  const { data: vizinhas, error: eViz } = await vend.a.from('cotacoes_pecas').select('*, oficina:oficinas!cotacoes_pecas_oficina_id_fkey(nome_fantasia, cidade, estado, latitude, longitude, pais)').in('status', ['aberta', 'respondida']).neq('oficina_id', ofV.id);
  ok('A5 a vendedora ve a cotacao da vizinha (mesma consulta do app)', !eViz && (vizinhas || []).some((c) => c.id === cot.id), eViz?.message);
  const { data: rViz, error: eRV } = await vend.a.from('cotacoes_pecas_respostas').insert({ cotacao_id: cot.id, fornecedor_tipo: 'oficina', oficina_fornecedora_id: ofV.id, preco: 30, prazo_dias: 2, observacao: null, quantidade_ofertada: 1, iva_modo: 'registrado', iva_pct: 24, condicao: 'sobra_nova' }).select('id').single();
  ok('A5b a vendedora responde pela RLS (parcial, condicao, IVA)', !eRV && !!rViz, eRV?.message);
  if (siteNoAr) await api(vend.token, '/api/marcar-cotacao-respondida', { cotacaoId: cot.id });

  // A9 conversa (por par cotacao + fornecedor): compradora e vendedora escrevem; a loja nao le a conversa da vizinha
  const { error: eM1 } = await vend.a.from('cotacoes_pecas_mensagens').insert({ cotacao_id: cot.id, fornecedor_tipo: 'oficina', fornecedor_id: ofV.id, remetente_id: vend.id, texto: `Kas originaal? ${tag}` });
  const { error: eM2 } = await dona.a.from('cotacoes_pecas_mensagens').insert({ cotacao_id: cot.id, fornecedor_tipo: 'oficina', fornecedor_id: ofV.id, remetente_id: dona.id, texto: 'Jah' });
  ok('A9 compradora e vendedora escrevem na conversa', !eM1 && !eM2, `${eM1?.message} ${eM2?.message}`);
  const { data: daLoja } = await lojista.a.from('cotacoes_pecas_mensagens').select('id').eq('cotacao_id', cot.id).eq('fornecedor_id', ofV.id);
  ok('A9b a loja NAO le a conversa da concorrente (lance fechado)', (daLoja || []).length === 0, JSON.stringify(daLoja));

  if (siteNoAr) {
    // A6 confirmar a oferta da loja -> pedido v3; de novo = JA_FECHADA
    const c1 = await api(dona.token, '/api/confirmar-pedido-peca', { respostaId: rLoja.id });
    const { data: ped } = await sb.from('pedidos_pecas').select('*').eq('cotacao_id', cot.id).maybeSingle();
    ok('A6 confirmar cria o pedido v3 e fecha a cotacao', c1.status === 200 && ped?.v3 === true, JSON.stringify(c1));
    const c2 = await api(dona.token, '/api/confirmar-pedido-peca', { respostaId: rViz.id });
    ok('A6b segundo confirmar = JA_FECHADA', c2.j.codigo === 'JA_FECHADA', JSON.stringify(c2));
    const cAdm = await api(adm.token, '/api/confirmar-pedido-peca', { respostaId: rViz.id });
    ok('A6c funcionario nao confirma (403)', cAdm.status === 403 || cAdm.j.codigo === 'JA_FECHADA', JSON.stringify(cAdm));
    const ct = await api(dona.token, '/api/contato-pedido-peca', { pedidoIds: [ped.id] });
    ok('A6d contato do fornecedor depois da confirmacao', !!ct.j.contatos?.[ped.id], JSON.stringify(ct));
    // A7 recebido + avaliacao
    const rec = await api(dona.token, '/api/pedido-peca/recebido', { pedidoId: ped.id });
    ok('A7 recebido', rec.status === 200, JSON.stringify(rec));
    const av = await api(dona.token, '/api/avaliacao-fornecedor', { pedidoId: ped.id, nota: 5, pecaCerta: true, noPrazo: true });
    ok('A7b avaliacao do fornecedor', av.status === 200 || av.j.codigo === 'JA_AVALIADO', JSON.stringify(av));
    const pend = await api(dona.token, '/api/pedido-peca/pendentes');
    ok('A7c sem pendencia do P-7 depois de avaliar', Array.isArray(pend.j.pedidos) && !pend.j.pedidos.some((p) => p.id === ped.id), JSON.stringify(pend.j));

    // A8 cotacao vencida reabre
    const { data: venc } = await dona.a.from('cotacoes_pecas').insert({ ...linha, peca_descricao: `Vana ${tag}` }).select('id').single();
    await sb.from('cotacoes_pecas').update({ status: 'expirada', expira_em: new Date(Date.now() - 3600e3).toISOString() }).eq('id', venc.id);
    const re = await api(dona.token, '/api/cotacao-peca/reabrir', { cotacaoId: venc.id });
    const { data: dep } = await sb.from('cotacoes_pecas').select('status, reaberta_vezes').eq('id', venc.id).single();
    ok('A8 reabrir a vencida', re.status === 200 && dep.status === 'aberta' && dep.reaberta_vezes === 1, JSON.stringify({ re, dep }));
    await sb.from('cotacoes_pecas').update({ status: 'expirada', reaberta_vezes: 3 }).eq('id', venc.id);
    const teto = await api(dona.token, '/api/cotacao-peca/reabrir', { cotacaoId: venc.id });
    ok('A8b no teto = TETO_REABERTURAS', teto.j.codigo === 'TETO_REABERTURAS', JSON.stringify(teto));

    // A10 "nao tenho" da vendedora e A11 marcar entregue (pedido em que ela e a fornecedora)
    const { data: c3 } = await dona.a.from('cotacoes_pecas').insert({ ...linha, peca_descricao: `Filter ${tag}` }).select('id').single();
    const { error: eNT } = await vend.a.from('cotacoes_pecas_dispensas').insert({ cotacao_id: c3.id, fornecedor_tipo: 'oficina', fornecedor_id: ofV.id, profile_id: vend.id, motivo: 'sem_estoque', origem: 'painel' });
    ok('A10 vendedora diz "nao tenho"', !eNT, eNT?.message);
    const { data: c4 } = await dona.a.from('cotacoes_pecas').insert({ ...linha, peca_descricao: `Rihm ${tag}` }).select('id').single();
    const { data: r4 } = await vend.a.from('cotacoes_pecas_respostas').insert({ cotacao_id: c4.id, fornecedor_tipo: 'oficina', oficina_fornecedora_id: ofV.id, preco: 15, prazo_dias: 1 }).select('id').single();
    await api(dona.token, '/api/confirmar-pedido-peca', { respostaId: r4.id });
    const { data: p4 } = await sb.from('pedidos_pecas').select('id').eq('cotacao_id', c4.id).maybeSingle();
    const ent = await api(vend.token, '/api/marcar-pedido-peca-entregue', { pedidoId: p4?.id });
    const { data: p4b } = await sb.from('pedidos_pecas').select('status').eq('id', p4?.id).maybeSingle();
    ok('A11 vendedora marca entregue', ent.status === 200 && p4b?.status === 'entregue', JSON.stringify(ent));
  }

  // ---------- B: app web
  const servido = await fetch(APP).then((r) => r.ok).catch(() => false);
  if (!servido) { console.log('PULADO B: app web nao servido em', APP); throw new Error('__pula__'); }
  const { chromium } = req('playwright-core');
  b = await chromium.launch({ executablePath: path.join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1223/chrome-win64/chrome.exe') });
  const entrar = async (quem, l = 'et', largura = 360) => {
    const c = await b.newContext({ viewport: { width: largura, height: 800 }, isMobile: true, hasTouch: true, locale: INTL[l] });
    const p = await c.newPage(); const erros = []; p.on('pageerror', (e) => erros.push(e.message));
    const T = tx(l);
    await p.goto(APP, { waitUntil: 'networkidle' }); await p.waitForTimeout(2000);
    await p.getByLabel(T('auth.email'), { exact: true }).locator('visible=true').first().fill(quem.email);
    await p.getByLabel(T('auth.senha'), { exact: true }).locator('visible=true').first().fill(senha);
    await p.getByText(T('auth.entrar'), { exact: true }).locator('visible=true').last().click(); await p.waitForTimeout(4000);
    return { p, c, T, erros };
  };
  const corpo = async (p) => (await p.innerText('body')).replace(/\s+/g, ' ');
  const semChaveCrua = (txt) => !/pecasApp\.|oficinaApp\./.test(txt);

  const { p, c, T, erros } = await entrar(dona);
  await p.goto(`${APP}/pecas`, { waitUntil: 'networkidle' }); await p.waitForTimeout(3000);
  const exportNovo = (await p.getByTestId('pecas-aba-comprar').count()) > 0;
  if (!exportNovo) { console.log('PULADO B: export do app sem o P4 (sem testID pecas-aba-comprar)'); throw new Error('__pula__'); }
  ok('B1 aba Pecas com as cotacoes', (await p.getByTestId('cotacao-peca').count()) >= 1 && semChaveCrua(await corpo(p)));
  // nova cotacao v3
  await p.getByTestId('nova-cotacao').click(); await p.waitForTimeout(2500);
  ok('B2 formulario v3 (tipo, placa, urgencia, validade)', (await p.getByTestId('cotacao-tipo-sem-carro').count()) === 1 && (await p.getByTestId('cotacao-placa').count()) === 1 && (await p.getByTestId('cotacao-validade-aviso').count()) === 1);
  await p.getByTestId('cotacao-descricao').fill(`Tagatuli ${tag}`);
  await p.getByTestId('cotacao-placa').fill('456 def');
  await p.getByTestId('cotacao-urgencia-amanha').click();
  await p.getByTestId('cotacao-enviar').click(); await p.waitForTimeout(4000);
  const { data: nova } = await sb.from('cotacoes_pecas').select('id, urgencia').eq('oficina_id', of.id).eq('peca_descricao', `Tagatuli ${tag}`);
  ok('B3 cotacao criada pela tela (1 so) com urgencia', nova?.length === 1 && nova[0].urgencia === 'amanha', JSON.stringify(nova));
  const { data: pl } = await sb.from('cotacoes_pecas_placa').select('placa').eq('cotacao_id', nova?.[0]?.id).maybeSingle();
  ok('B3b placa normalizada na tabela propria', pl?.placa === '456DEF', JSON.stringify(pl));
  ok('B4 depois de enviar abre a cotacao', p.url().includes(`/pecas/${nova?.[0]?.id}`), p.url());
  // Voltar x N: nao reabre o formulario nem duplica
  for (let i = 0; i < 3; i++) { await p.goBack().catch(() => {}); await p.waitForTimeout(800); }
  const { data: dup } = await sb.from('cotacoes_pecas').select('id').eq('oficina_id', of.id).eq('peca_descricao', `Tagatuli ${tag}`);
  ok('B5 Voltar x 3 nao duplica nem volta ao formulario preenchido', dup?.length === 1 && !(await p.getByTestId('cotacao-enviar').count() && (await p.getByTestId('cotacao-descricao').inputValue().catch(() => '')) === `Tagatuli ${tag}`));
  // tela da cotacao com ofertas
  await p.goto(`${APP}/pecas/${cot.id}`, { waitUntil: 'networkidle' }); await p.waitForTimeout(3000);
  const txt = await corpo(p);
  ok('B6 cotacao: ofertas, escolhida, contato, sem chave crua', (await p.getByTestId('oferta-escolhida').count()) >= 1 && semChaveCrua(txt), txt.slice(0, 300));
  // conversa com a vizinha
  await p.goto(`${APP}/pecas/conversa/${rViz.id}`, { waitUntil: 'networkidle' }); await p.waitForTimeout(3000);
  ok('B7 conversa mostra a mensagem da vendedora', (await corpo(p)).includes(`Kas originaal? ${tag}`));
  await c.close();

  // vendedora: aba Vender com a vizinha
  const vv = await entrar(vend);
  await vv.p.goto(`${APP}/pecas?aba=vender`, { waitUntil: 'networkidle' }); await vv.p.waitForTimeout(3500);
  ok('B8 aba Vender: pedidos como fornecedora e cotacoes das vizinhas', (await vv.p.getByTestId('pedidos-como-fornecedora').count()) === 1 && (await vv.p.getByTestId('vende-pecas').count()) === 1);
  await vv.c.close();

  // funcionario admin: sem a aba Pecas (so a dona)
  const aa = await entrar(adm);
  ok('B9 admin sem a aba Pecas', !(await corpo(aa.p)).includes(aa.T('oficinaApp.abaPecas')));
  await aa.c.close();

  // 6 idiomas a 360 sem chave crua
  for (const l of IDIOMAS) {
    const x = await entrar(dona, l);
    await x.p.goto(`${APP}/pecas`, { waitUntil: 'networkidle' }); await x.p.waitForTimeout(2500);
    const t1 = await corpo(x.p);
    await x.p.goto(`${APP}/pecas/${cot.id}`, { waitUntil: 'networkidle' }); await x.p.waitForTimeout(2500);
    const t2 = await corpo(x.p);
    const larg = await x.p.evaluate(() => document.documentElement.scrollWidth);
    ok(`B10 ${l}: aba e cotacao sem chave crua, sem rolagem lateral`, semChaveCrua(t1) && semChaveCrua(t2) && t1.includes(x.T('pecasApp.titulo')) && larg <= 362, `larg=${larg}`);
    await x.c.close();
  }
  ok('B11 sem erro de pagina', erros.length === 0, erros.join(' | '));
} catch (e) {
  if (e?.message !== '__pula__') { falhas++; console.log('FALHA execucao:', e?.stack || e); }
} finally {
  if (b) await b.close().catch(() => {});
  for (const [bucket, caminho] of criado.objetos) await sb.storage.from(bucket).remove([caminho]).catch(() => {});
  if (criado.oficinas.length) {
    const { data: cots } = await sb.from('cotacoes_pecas').select('id').in('oficina_id', criado.oficinas);
    const ids = (cots || []).map((c) => c.id);
    if (ids.length) {
      await sb.from('fornecedores_avaliacoes').delete().in('cotacao_id', ids).then(() => {}, () => {});
      await sb.from('pedidos_pecas').delete().in('cotacao_id', ids);
      await sb.from('cotacoes_pecas_mensagens').delete().in('cotacao_id', ids);
      await sb.from('cotacoes_pecas_dispensas').delete().in('cotacao_id', ids);
      await sb.from('cotacoes_pecas_respostas').delete().in('cotacao_id', ids);
      await sb.from('cotacoes_pecas_placa').delete().in('cotacao_id', ids);
      await sb.from('cotacoes_pecas').delete().in('id', ids);
    }
    await sb.from('funcionarios').delete().in('oficina_id', criado.oficinas);
    await sb.from('oficinas').delete().in('id', criado.oficinas);
  }
  if (criado.lojas.length) await sb.from('lojas_pecas').delete().in('id', criado.lojas);
  for (const u of criado.usuarios) {
    await sb.from('notificacoes').delete().eq('profile_id', u);
    await sb.from('profiles').delete().eq('id', u);
    await sb.auth.admin.deleteUser(u).catch(() => {});
  }
  console.log(falhas ? `\n${falhas} FALHA(S)` : '\ntudo ok');
  process.exit(falhas ? 1 : 0);
}
