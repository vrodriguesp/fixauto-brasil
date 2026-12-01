// E2E LOCAL: etiquetas da analise IA viram linhas do orcamento (dono 01/12; Clarity do pedido 100172: a oficina
// CARVEX, em russo, clicava nas etiquetas "pecas afetadas" na tela "Enviar orcamento" e nada acontecia).
//  A  /oficina/orcamento/<id> (et 1280 com traducao simulada, ru 390): etiquetas sao <button aria-pressed>, dica visivel;
//     clicar = linha com o texto da etiqueta e preco VAZIO (nunca o valor da IA); de novo = a mesma linha sai;
//     duas etiquetas e tirar a 1a; texto editado solta a etiqueta (2o clique nao apaga o texto da oficina);
//     com preco digitado o 2o clique nao apaga (foco no preco); teclado (Enter/Espaco) e foco visivel;
//     nada gravado antes de enviar; sem rolagem lateral
//  B  etiqueta + preco + data + enviar -> orcamento gravado com a linha (texto da etiqueta, preco digitado)
//  C  fora do formulario as etiquetas continuam texto: pedido da oficina (DamageAnalysis) e pagina do motorista
//   SITE=http://localhost:3141 node etiquetas-ia-orcamento.mjs <apps/web/.env.local>
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { escolherCheckin } from './ajuda-checkin.mjs';
const req = createRequire(import.meta.url);
const { createClient } = req('@supabase/supabase-js');
const { chromium } = req('playwright-core');
const env = Object.fromEntries(fs.readFileSync(process.argv[2], 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#'))
  .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]));
if (!/localhost|127.0.0.1/.test(env.NEXT_PUBLIC_SUPABASE_URL || '')) throw new Error('TESTE LOCAL: o banco configurado nao e o local - parado para nao tocar a producao');
const SITE = process.env.SITE || 'http://localhost:3100';
if (!/localhost|127.0.0.1/.test(SITE)) throw new Error('TESTE LOCAL: SITE precisa ser local');
const AQUI = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(AQUI, '../../../../resultados/etiquetas-ia');
fs.mkdirSync(OUT, { recursive: true });
const WEBMSG = path.resolve(AQUI, '../../messages');
const msgWeb = (l) => {
  const base = JSON.parse(fs.readFileSync(`${WEBMSG}/${l}.json`, 'utf8'));
  for (const area of ['cliente', 'oficina', 'misc', 'auth']) Object.assign(base, JSON.parse(fs.readFileSync(`${WEBMSG}/${l}.${area}.json`, 'utf8')));
  return (k) => String(k.split('.').reduce((o, p) => o?.[p], base) ?? `??${k}`);
};
const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const tag = crypto.randomBytes(3).toString('hex');
const senha = 'Etiq-' + crypto.randomBytes(5).toString('hex') + 'A1';
let falhas = 0, oks = 0;
const ok = (n, c, x = '') => { if (!c) falhas++; else oks++; console.log(`${c ? 'ok  ' : 'FALHA'} ${n}${!c && x ? ' - ' + String(x).replace(/\s+/g, ' ').slice(0, 300) : ''}`); };
const contas = new Set(); const sols = new Set(); const oficinas = new Set();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const HORARIO = Object.fromEntries(['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'].map((k) => [k, { aberto: true, inicio: '08:00', fim: '18:00' }]));

// a analise como a do pedido 100172 (russo) + uma estimativa (que NUNCA pode virar preco da linha)
const PECAS = ['Провести замену масла и фильтров', 'Воздушный фильтр и салонный фильтр', 'Моторное масло'];
const ET = { 'Провести замену масла и фильтров': 'Vahetada õli ja filtrid', 'Воздушный фильтр и салонный фильтр': 'Õhufilter ja salongifilter', 'Моторное масло': 'Mootoriõli', 'Плановое ТО: масло и фильтры.': 'Plaaniline hooldus: õli ja filtrid.' };
const ANALISE = { resumo: 'Плановое ТО: масло и фильтры.', severidade: 'leve', pecas_afetadas: PECAS, checklist_inspecao: ['Проверить уровень масла'],
  estimativa_custo: { min: 120, max: 180, pecas_min: 70, pecas_max: 100, mao_obra_min: 50, mao_obra_max: 80, horas_min: 1, horas_max: 1.5 }, confianca: 0.6,
  raw_response: { versao: 2, observacoes: ['Проверить свечи.'], perguntas_sugeridas: ['Какой пробег?'] } };

async function conta(email, perfil) {
  const { data, error } = await admin.auth.admin.createUser({ email, password: senha, email_confirm: true });
  if (error) throw new Error(error.message);
  contas.add(data.user.id);
  const { error: e2 } = await admin.from('profiles').upsert({ id: data.user.id, email, telefone: '+372 5999 7141', idioma: 'et', termos_aceitos_em: new Date().toISOString(), ...perfil });
  if (e2) throw new Error(e2.message);
  return data.user.id;
}
async function contexto(browser, largura, locale) {
  const c = await browser.newContext({ viewport: { width: largura, height: largura < 500 ? 844 : 900 }, isMobile: largura < 500, hasTouch: largura < 500, locale });
  await c.addInitScript(() => { try { localStorage.setItem('bipfix_cookie_consent', 'denied'); } catch {} });
  // sem DeepL nem IA de verdade: traducao simulada (et) e a rota da analise nao refaz nada
  await c.route('**/api/traduzir', async (r) => {
    const b = JSON.parse(r.request().postData() || '{}');
    await r.fulfill({ json: { traducoes: (b.textos || []).map((t) => (b.lingua === 'et' && ET[t] ? { texto: ET[t], origem: 'RU' } : { texto: null, origem: null })) } });
  });
  await c.route('**/api/analisar-dano', (r) => r.fulfill({ json: {} }));
  return c;
}
async function entrar(ctx, email, pre) {
  const p = await ctx.newPage();
  await p.goto(`${SITE}${pre}/login`, { waitUntil: 'networkidle' });
  await p.locator('form:has(#login-senha) input[type=email]').fill(email);
  await p.locator('#login-senha').fill(senha);
  await p.locator('form:has(#login-senha) button[type=submit]').click();
  await p.waitForURL((x) => /\/(oficina|cliente)(\/|$)/.test(x.pathname), { timeout: 30000 }).catch(() => {});
  await p.waitForLoadState('networkidle').catch(() => {});
  return p;
}
const esperar = async (p, id, ms = 20000) => { try { await p.getByTestId(id).first().waitFor({ timeout: ms }); return true; } catch { return false; } };
const descs = (p) => p.locator('[data-testid^="orc-item-desc-"]').evaluateAll((els) => els.map((e) => e.value));
const precos = (p) => p.locator('[id^="orc-item-valor-"]').evaluateAll((els) => els.map((e) => e.value));
const pressed = (p, k) => p.getByTestId(`ia-etiqueta-${k}`).getAttribute('aria-pressed');
const semRolagem = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

const browser = await chromium.launch({ executablePath: path.join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1223/chrome-win64/chrome.exe') });
try {
  // ---------- montagem ----------
  const cEmail = `etiq-cli-${tag}@example.test`;
  const cId = await conta(cEmail, { tipo: 'cliente', nome: 'Etiq Klient' });
  const oEmail = `etiq-of-${tag}@example.test`;
  const oPid = await conta(oEmail, { tipo: 'oficina', nome: 'Etiq Töökoda' });
  const { data: of, error: eOf } = await admin.from('oficinas').insert({ profile_id: oPid, nome_fantasia: `ETIQ Töökoda ${tag}`, endereco: 'Tartu mnt 50', cidade: 'Tallinn', estado: 'Harju', cep: '10115', pais: 'EE', latitude: 59.43, longitude: 24.77, raio_atendimento_km: 30, especialidades: ['mecanica'], ativa: true, horario_funcionamento: HORARIO }).select('id').single();
  if (eOf) throw new Error(eOf.message);
  oficinas.add(of.id);
  const { data: v } = await admin.from('veiculos').insert({ profile_id: cId, fipe_tipo: 'cars', fipe_marca: 'Kia', fipe_modelo: 'Ceed', fipe_ano: '2017', placa: `ET${tag.slice(0, 4).toUpperCase()}` }).select('id').single();
  const pedido = async () => {
    const { data, error } = await admin.from('solicitacoes').insert({ cliente_id: cId, veiculo_id: v.id, tipo: 'mecanica', descricao: `Etiquetas IA ${tag}`, urgencia: 'media', endereco: 'Tartu mnt 10, Tallinn', latitude: 59.43, longitude: 24.76, pais: 'EE', status: 'aberta' }).select('id, numero').single();
    if (error) throw new Error(error.message);
    sols.add(data.id);
    const { error: eA } = await admin.from('analise_dano').insert({ solicitacao_id: data.id, ...ANALISE });
    if (eA) throw new Error(eA.message);
    return data;
  };
  const s1 = await pedido();
  const orcamentosDe = async (sid) => (await admin.from('orcamentos').select('id, valor_total, status, itens:orcamento_itens(descricao, valor_unitario, quantidade, tipo)').eq('solicitacao_id', sid)).data || [];

  // ---------- A: etiquetas no formulario ----------
  for (const [lg, largura, textos] of [['et', 1280, PECAS.map((x) => ET[x])], ['ru', 390, PECAS]]) {
    const T = msgWeb(lg); const nome = `A ${lg} ${largura}`;
    const ctx = await contexto(browser, largura, lg === 'ru' ? 'ru-RU' : 'et-EE');
    const p = await entrar(ctx, oEmail, `/ee/${lg}`);
    const erros = []; p.on('pageerror', (e) => erros.push(e.message));
    await p.goto(`${SITE}/ee/${lg}/oficina/orcamento/${s1.id}`, { waitUntil: 'networkidle' });
    ok(`${nome}: etiquetas aparecem como botoes`, await esperar(p, 'ia-etiqueta-0') && (await p.locator('[data-testid="ia-etiquetas"] button[type="button"][aria-pressed]').count()) === 3);
    await sleep(800); // traducao simulada chega
    const rot0 = (await p.getByTestId('ia-etiqueta-0').innerText()).replace(/^[+✓]\s*/, '').trim();
    ok(`${nome}: texto da etiqueta na lingua da tela`, rot0 === textos[0], rot0);
    ok(`${nome}: dica "clique para adicionar"`, (await p.getByTestId('ia-etiquetas-dica').innerText()).trim() === T('oficinaEnviarOrcamento.iaEtiquetaDica'));
    ok(`${nome}: tudo desmarcado no inicio, 1 linha vazia`, (await pressed(p, 0)) === 'false' && (await pressed(p, 1)) === 'false' && JSON.stringify(await descs(p)) === '[""]');
    await p.getByTestId('ia-etiquetas').scrollIntoViewIfNeeded();
    await p.screenshot({ path: path.join(OUT, `${lg}_${largura}_01_inicio.png`) });

    // 1o clique: usa a linha vazia; texto = etiqueta; preco vazio (nunca o valor da IA)
    await p.getByTestId('ia-etiqueta-0').click(); await sleep(250);
    ok(`${nome}: clique -> linha com o texto da etiqueta`, JSON.stringify(await descs(p)) === JSON.stringify([textos[0]]), JSON.stringify(await descs(p)));
    ok(`${nome}: preco vazio (sem valor da IA)`, JSON.stringify(await precos(p)) === '[""]', JSON.stringify(await precos(p)));
    ok(`${nome}: etiqueta marcada (aria-pressed + ✓)`, (await pressed(p, 0)) === 'true' && (await p.getByTestId('ia-etiqueta-0').innerText()).trim().startsWith('✓'));
    await p.screenshot({ path: path.join(OUT, `${lg}_${largura}_02_marcada.png`) });
    // 2o clique: desfaz
    await p.getByTestId('ia-etiqueta-0').click(); await sleep(250);
    ok(`${nome}: 2o clique tira a linha (volta 1 linha vazia)`, JSON.stringify(await descs(p)) === '[""]' && (await pressed(p, 0)) === 'false', JSON.stringify(await descs(p)));

    // duas etiquetas, tira a 1a: so a 2a fica
    await p.getByTestId('ia-etiqueta-0').click(); await sleep(150);
    await p.getByTestId('ia-etiqueta-1').click(); await sleep(250);
    ok(`${nome}: duas etiquetas = duas linhas`, JSON.stringify(await descs(p)) === JSON.stringify([textos[0], textos[1]]), JSON.stringify(await descs(p)));
    await p.getByTestId('ia-etiqueta-0').click(); await sleep(250);
    ok(`${nome}: tirar a 1a deixa so a 2a`, JSON.stringify(await descs(p)) === JSON.stringify([textos[1]]) && (await pressed(p, 1)) === 'true' && (await pressed(p, 0)) === 'false', JSON.stringify(await descs(p)));

    // texto editado: a etiqueta solta; novo clique cria outra linha e nao apaga o texto da oficina
    await p.getByTestId('orc-item-desc-0').fill(`${textos[1]} + töö`); await sleep(200);
    ok(`${nome}: editar o texto desmarca a etiqueta`, (await pressed(p, 1)) === 'false');
    await p.getByTestId('ia-etiqueta-1').click(); await sleep(250);
    ok(`${nome}: clique depois de editar cria linha nova, a editada fica`, JSON.stringify(await descs(p)) === JSON.stringify([`${textos[1]} + töö`, textos[1]]), JSON.stringify(await descs(p)));
    await p.getByTestId('ia-etiqueta-1').click(); await sleep(250);
    ok(`${nome}: e o 2o clique so tira a linha nova`, JSON.stringify(await descs(p)) === JSON.stringify([`${textos[1]} + töö`]), JSON.stringify(await descs(p)));

    // com preco digitado o clique nao apaga; leva ao preco
    await p.getByTestId('ia-etiqueta-2').click(); await sleep(200);
    await p.locator('#orc-item-valor-1').fill('35'); await sleep(200);
    await p.getByTestId('ia-etiqueta-2').click(); await sleep(500);
    ok(`${nome}: com preco, 2o clique nao apaga e foca o preco`, JSON.stringify(await descs(p)) === JSON.stringify([`${textos[1]} + töö`, textos[2]]) && (await p.evaluate(() => document.activeElement?.id)) === 'orc-item-valor-1' && (await pressed(p, 2)) === 'true', JSON.stringify(await descs(p)));
    // o "Remover" normal da linha continua valendo e desmarca a etiqueta
    await p.locator('[data-testid="cartao-itens"] .space-y-4 > div').nth(1).locator('button', { hasText: T('oficinaEnviarOrcamento.remover') }).click(); await sleep(250);
    ok(`${nome}: "Remover" da linha tira e desmarca a etiqueta`, JSON.stringify(await descs(p)) === JSON.stringify([`${textos[1]} + töö`]) && (await pressed(p, 2)) === 'false');

    // teclado: Tab chega na etiqueta, Enter e Espaco alternam; foco visivel (anel)
    await p.getByTestId('ia-etiqueta-1').focus();
    await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Tab');
    ok(`${nome}: etiqueta alcancavel pelo teclado`, (await p.evaluate(() => document.activeElement?.getAttribute('data-testid'))) === 'ia-etiqueta-1');
    await p.keyboard.press('Enter'); await sleep(250);
    const aposEnter = await descs(p);
    await p.keyboard.press('Space'); await sleep(250);
    ok(`${nome}: Enter adiciona, Espaco tira`, JSON.stringify(aposEnter) === JSON.stringify([`${textos[1]} + töö`, textos[1]]) && JSON.stringify(await descs(p)) === JSON.stringify([`${textos[1]} + töö`]), JSON.stringify(aposEnter));
    const anel = await p.getByTestId('ia-etiqueta-1').evaluate((e) => getComputedStyle(e).boxShadow);
    ok(`${nome}: foco visivel (anel)`, !!anel && anel !== 'none', anel);

    ok(`${nome}: sem rolagem lateral`, await semRolagem(p));
    ok(`${nome}: nada gravado antes de enviar`, (await orcamentosDe(s1.id)).length === 0);
    ok(`${nome}: sem erro de JavaScript`, erros.length === 0, erros.join(' | '));
    await p.getByTestId('ia-etiquetas').scrollIntoViewIfNeeded();
    await p.screenshot({ path: path.join(OUT, `${lg}_${largura}_03_fim.png`), fullPage: largura < 500 });
    await ctx.close();
  }

  // ---------- B: enviar com a linha da etiqueta (ru 390, como a oficina do 100172 mas no celular) ----------
  {
    const ctx = await contexto(browser, 390, 'ru-RU');
    const p = await entrar(ctx, oEmail, '/ee/ru');
    await p.goto(`${SITE}/ee/ru/oficina/orcamento/${s1.id}`, { waitUntil: 'networkidle' });
    await esperar(p, 'ia-etiqueta-0');
    await p.getByTestId('ia-etiqueta-0').click(); await sleep(200);
    await p.locator('#orc-item-valor-0').fill('89'); await sleep(200);
    await escolherCheckin(p, { pre: 'ck', faixa: 'manha' }); await sleep(500);
    await p.getByTestId('enviar-orcamento').click();
    let os = [];
    for (let i = 0; i < 20 && !os.length; i++) { await sleep(500); os = await orcamentosDe(s1.id); }
    const it = os[0]?.itens || [];
    ok('B: orcamento enviado com a linha da etiqueta e o preco digitado', os.length === 1 && it.length === 1 && it[0].descricao === PECAS[0] && Number(it[0].valor_unitario) === 89 && Number(os[0].valor_total) === 89, JSON.stringify(os));
    await p.screenshot({ path: path.join(OUT, 'ru_390_04_enviado.png') });
    await ctx.close();
  }

  // ---------- C: fora do formulario, etiquetas continuam texto ----------
  {
    const ctx = await contexto(browser, 1280, 'et-EE');
    const p = await entrar(ctx, oEmail, '/ee/et');
    await p.goto(`${SITE}/ee/et/oficina/pedidos/${s1.id}`, { waitUntil: 'networkidle' });
    const temCartao = await esperar(p, 'analise-ia'); await sleep(800);
    const botoes = await p.locator('[data-testid="analise-ia"] button').evaluateAll((els) => els.map((e) => e.innerText));
    const txt = temCartao ? await p.getByTestId('analise-ia').innerText() : '';
    ok('C: pedido da oficina (DamageAnalysis): etiquetas sem botao', temCartao && txt.includes(ET[PECAS[0]]) && !botoes.some((b) => Object.values(ET).some((x) => b.includes(x)) || PECAS.some((x) => b.includes(x))) && (await p.locator('[data-testid^="ia-etiqueta-"]').count()) === 0, JSON.stringify(botoes));
    await ctx.close();
    const ctx2 = await contexto(browser, 390, 'et-EE');
    const p2 = await entrar(ctx2, cEmail, '/ee/et');
    await p2.goto(`${SITE}/ee/et/cliente/orcamentos/${s1.id}`, { waitUntil: 'networkidle' }); await sleep(1500);
    const bot2 = await p2.locator('button').evaluateAll((els) => els.map((e) => e.innerText));
    ok('C: pagina do motorista: nenhuma etiqueta clicavel', (await p2.locator('[data-testid^="ia-etiqueta-"]').count()) === 0 && !bot2.some((b) => PECAS.some((x) => b.includes(x)) || Object.values(ET).some((x) => b.includes(x))), JSON.stringify(bot2).slice(0, 300));
    ok('C: motorista ve a linha do orcamento como texto', (await p2.locator('body').innerText()).includes(PECAS[0]) || (await p2.locator('body').innerText()).includes(ET[PECAS[0]]));
    await p2.screenshot({ path: path.join(OUT, 'motorista_et_390.png'), fullPage: true });
    await ctx2.close();
  }
} catch (e) {
  falhas++; console.log('ERRO', e?.stack || e);
} finally {
  await browser.close();
  for (const sid of sols) {
    const { data: os } = await admin.from('orcamentos').select('id').eq('solicitacao_id', sid);
    for (const o of os || []) { await admin.from('orcamento_itens').delete().eq('orcamento_id', o.id); await admin.from('orcamento_disponibilidade').delete().eq('orcamento_id', o.id); }
    for (const t of ['mensagens', 'agenda', 'orcamentos', 'analise_dano', 'pedido_vistos', 'notificacoes']) await admin.from(t).delete().eq('solicitacao_id', sid).then(() => {}, () => {});
    await admin.from('solicitacoes').delete().eq('id', sid);
  }
  for (const id of oficinas) await admin.from('oficinas').delete().eq('id', id);
  for (const id of contas) { await admin.from('veiculos').delete().eq('profile_id', id); await admin.from('profiles').delete().eq('id', id); await admin.auth.admin.deleteUser(id); }
  console.log(`\n${oks} ok, ${falhas} falha(s)`);
  process.exit(falhas ? 1 : 0);
}
