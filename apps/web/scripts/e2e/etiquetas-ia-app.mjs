// E2E LOCAL do APP (export web) - etiquetas da analise IA no formulario "Enviar orcamento" da oficina (dono 01/12,
// pedido 100172). Mesma regra do site (packages/shared/etiquetas-ia.ts), tela app/orcamento/[id].tsx + ResumoIA.
//  E1  etiquetas = botoes (role=button, aria-selected=false, "+"), dica iaApp.orc_etiquetaDica
//  E2  toque = usa a linha vazia inicial: texto da etiqueta, preco VAZIO, etiqueta com check
//  E3  2o toque = linha sai, volta 1 linha em branco
//  E4  duas etiquetas -> 2 linhas; tirar a 1a mantem a 2a marcada
//  E5  com preco digitado o 2o toque NAO apaga (linha fica, com o preco, visivel na tela)
//  E6  editar o texto da linha solta a etiqueta; novo toque cria OUTRA linha
//  E7  "Remover" (lixeira) da linha ligada desmarca a etiqueta
//  E8  nada gravado antes de enviar; E9 enviar -> orcamento no banco com o texto da etiqueta e o preco digitado
//  E10 360 px em 6 idiomas: dica traduzida, sem chave crua, sem rolagem lateral; ru 360 toque funciona
//  E11 sem pageerror / console.error
//  Ajustes do dono 01/12 (tarde): F1 nada vermelho ao abrir; F2 etiqueta na linha vazia mantem tipo/quantidade;
//  F3 preco vazio da linha em vermelho + texto iaApp.orc_faltaPrecoLinha, some ao preencher; F4 com preco o 2o toque
//  poe o FOCO no preco; F5 preco "abc" = sem preco (2o toque tira a linha); F6 nota iaApp.orc_iaSemPrecoNota so com
//  etiqueta sem preco; E9 enviar com etiqueta sem preco + linha manual sem preco -> a etiqueta sai, a manual vai a 0 EUR;
//  E12 3 etiquetas sem preco -> bloqueio de sempre (oficina.erroItemValor), nada gravado; so 1 com preco -> 1 linha
//  E13 QA visual 01/12: etiqueta >= 40 px; 360x740 a linha nova cai abaixo da tela -> aviso iaApp.orc_iaLinhaAdicionadaAbaixo
//      (nao rola sozinho; toque leva a linha e foca o preco; some em ~6 s); tela alta com a linha a vista -> sem aviso
// So banco LOCAL; SITE/APP locais; nada de e-mail/SMS real (contas @example.test, ambiente grava em pasta).
//   SITE=http://localhost:3250 APP=http://localhost:8098 node etiquetas-ia-app.mjs <apps/web/.env.local> [chromium|webkit]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const req = createRequire(import.meta.url);
const { createClient } = req('@supabase/supabase-js');
const { chromium, webkit } = req('playwright-core');
const MOTOR = process.argv[3] === 'webkit' ? 'webkit' : 'chromium';
const env = Object.fromEntries(fs.readFileSync(process.argv[2], 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#'))
  .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]));
if (!/^http:\/\/(localhost|127\.0\.0\.1)/.test(env.NEXT_PUBLIC_SUPABASE_URL || '')) throw new Error('TESTE LOCAL: o banco configurado nao e o local - parado para nao tocar a producao');
const SITE = process.env.SITE || 'http://localhost:3250';
const APP = process.env.APP || 'http://localhost:8098';
if (!/^http:\/\/(localhost|127\.0\.0\.1)/.test(SITE) || !/^http:\/\/(localhost|127\.0\.0\.1)/.test(APP)) throw new Error('TESTE LOCAL: SITE/APP precisam ser locais');
const AQUI = path.dirname(fileURLToPath(import.meta.url));
const MOB = path.resolve(AQUI, '../../../mobile/i18n/locales');
const OUT = path.join(process.env.OUT || path.resolve(AQUI, '../../../../resultados/etiquetas-ia-app'), process.argv[3] === 'webkit' ? 'webkit' : 'chromium');
fs.mkdirSync(OUT, { recursive: true });
const IDIOMAS = ['pt', 'pt-PT', 'en', 'et', 'it', 'ru'];
const INTL = { pt: 'pt-BR', 'pt-PT': 'pt-PT', en: 'en-GB', et: 'et-EE', it: 'it-IT', ru: 'ru-RU' };
const tx = (l) => {
  const j = JSON.parse(fs.readFileSync(path.join(MOB, `${l}.json`), 'utf8'));
  for (const ns of fs.readdirSync(MOB, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name)) j[ns] = { ...(j[ns] || {}), ...JSON.parse(fs.readFileSync(path.join(MOB, ns, `${l}.json`), 'utf8')) };
  return (k, v = {}) => String(k.split('.').reduce((o, p) => o?.[p], j)).replace(/\{(\w+)\}/g, (_, n) => v[n] ?? '');
};

const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const tag = crypto.randomBytes(3).toString('hex');
const senha = `Et${tag}Senha9`;
let falhas = 0, oks = 0;
const ok = (n, c, x = '') => { if (!c) falhas++; else oks++; console.log(c ? 'ok  ' : 'FALHA', n, c ? '' : String(x).replace(/\s+/g, ' ').slice(0, 300)); };
const criado = { usuarios: [], oficinas: [], sols: [] };
const ip = () => `10.${(Math.random() * 250) | 0}.${(Math.random() * 250) | 0}.${(Math.random() * 250) | 0}`;
const conta = async (tipo, apelido) => {
  const email = `etiq-app-${apelido}-${tag}@example.test`;
  const { data, error } = await sb.auth.admin.createUser({ email, password: senha, email_confirm: true });
  if (error) throw new Error(`createUser ${apelido}: ${error.message}`);
  criado.usuarios.push(data.user.id);
  const { error: e2 } = await sb.from('profiles').insert({ id: data.user.id, tipo, nome: `Teste ${apelido}`, email, idioma: 'et', conta_teste: true, senha_definida: true, telefone: '+372 5000 0003', termos_aceitos_em: new Date().toISOString() });
  if (e2) throw new Error(`profile ${apelido}: ${e2.message}`);
  return { id: data.user.id, email };
};
const HORARIO = Object.fromEntries(['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'].map((k) => [k, { aberto: true, inicio: '08:00', fim: '18:00' }]));
// pecas_afetadas em estoniano (idioma da oficina = sem traducao); a estimativa NUNCA pode virar preco
const PECAS = ['Esistange', 'Parkimisandurite kinnitused', 'Udutule raam'];
const ANALISE = { resumo: 'Esistange mõlk ja kriimustused.', severidade: 'moderado', pecas_afetadas: PECAS, checklist_inspecao: ['Kontrolli andureid'],
  estimativa_custo: { min: 120, max: 180, pecas_min: 70, pecas_max: 100, mao_obra_min: 50, mao_obra_max: 80, horas_min: 1, horas_max: 2 }, confianca: 0.6,
  raw_response: { versao: 2, observacoes: ['Värvitoon.'], perguntas_sugeridas: ['Kas andurid töötavad?'] } };

let b = null;
const erros = [];
try {
  const dona = await conta('oficina', 'dona');
  const { data: of, error: eOf } = await sb.from('oficinas').insert({ profile_id: dona.id, nome_fantasia: `ETIQ App Töökoda ${tag}`, endereco: 'Pärnu mnt 10', cidade: 'Tallinn', estado: 'Harju', cep: '10148', pais: 'EE', latitude: 59.43, longitude: 24.75, ativa: true, raio_atendimento_km: 50, especialidades: ['funilaria', 'mecanica'], horario_funcionamento: HORARIO }).select('id').single();
  if (eOf) throw new Error(eOf.message);
  criado.oficinas.push(of.id);
  const cli = await conta('cliente', 'cliente');
  const { data: v } = await sb.from('veiculos').insert({ profile_id: cli.id, fipe_tipo: 'cars', fipe_marca: 'Skoda', fipe_modelo: 'Octavia', fipe_ano: '2018', placa: `EA${tag.slice(0, 4).toUpperCase()}` }).select('id').single();
  const novoPedido = async () => {
    const { data, error } = await sb.from('solicitacoes').insert({ cliente_id: cli.id, veiculo_id: v.id, tipo: 'funilaria', descricao: `Esistange mõlkis ${tag}`, urgencia: 'media', latitude: 59.43, longitude: 24.75, endereco: 'Tallinn', status: 'aberta', pais: 'EE' }).select('id, numero').single();
    if (error) throw new Error(error.message);
    criado.sols.push(data.id);
    const { error: eA } = await sb.from('analise_dano').insert({ solicitacao_id: data.id, ...ANALISE });
    if (eA) throw new Error('analise: ' + eA.message);
    return data;
  };
  const s1 = await novoPedido();

  const appNoAr = await fetch(APP).then((r) => r.ok).catch(() => false);
  if (!appNoAr) throw new Error(`APP ${APP} fora do ar`);
  b = MOTOR === 'webkit' ? await webkit.launch() : await chromium.launch({ executablePath: path.join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1223/chrome-win64/chrome.exe') });
  console.log('INFO motor:', MOTOR);
  const abrir = async (idioma = 'et', largura = 390, altura = 844) => {
    const c = await b.newContext({ viewport: { width: largura, height: altura }, locale: INTL[idioma], timezoneId: 'Europe/Tallinn', deviceScaleFactor: 2, isMobile: true, hasTouch: true, extraHTTPHeaders: { 'x-real-ip': ip() } });
    await c.route('**/api/traduzir', (r) => r.fulfill({ json: { traducoes: [] } }));
    const p = await c.newPage();
    p.on('pageerror', (e) => erros.push(`${idioma}/${largura} pageerror: ${e.message}`));
    p.on('console', (m) => { if (m.type() === 'error') erros.push(`${idioma}/${largura} console.error: ${m.text().slice(0, 200)}`); });
    const T = tx(idioma);
    await p.goto(APP, { waitUntil: 'networkidle' }); await p.waitForTimeout(2000);
    await p.getByLabel(T('auth.email'), { exact: true }).locator('visible=true').first().fill(dona.email);
    await p.getByLabel(T('auth.senha'), { exact: true }).locator('visible=true').first().fill(senha);
    await p.getByText(T('auth.entrar'), { exact: true }).locator('visible=true').last().click(); await p.waitForTimeout(4500);
    return { c, p };
  };
  const irOrc = async (p, sid) => { await p.goto(`${APP}/orcamento/${sid}`, { waitUntil: 'networkidle' }); await p.getByTestId('ia-etiquetas').waitFor({ timeout: 20000 }).catch(() => {}); await p.waitForTimeout(800); };
  const descs = (p) => p.locator('[data-testid^="item-desc-"]').evaluateAll((els) => els.map((e) => e.value));
  const precos = (p) => p.locator('[data-testid^="item-valor-"]:not([data-testid^="item-valor-erro"]):not([data-testid^="item-valor-falta"])').evaluateAll((els) => els.map((e) => e.value));
  // RN-web 0.21 nao poe aria-selected/aria-pressed no Pressable role=button (igual aos outros chips do formulario:
  // tipo, garantia, validade); no celular o accessibilityState vai ao leitor de tela. Aqui o estado e o visual: check + fundo indigo-600
  const marcada = (p, k) => p.getByTestId(`ia-etiqueta-${k}`).evaluate((e) => e.innerText.trim().startsWith('✓') && getComputedStyle(e).backgroundColor === 'rgb(79, 70, 229)');
  const textoEtq = (p, k) => p.getByTestId(`ia-etiqueta-${k}`).innerText();
  const tocar = async (p, k) => { await p.getByTestId(`ia-etiqueta-${k}`).click(); await p.waitForTimeout(350); };
  const semRolagem = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  const falta = async (p, i) => ((await p.getByTestId(`item-valor-falta-${i}`).count()) ? (await p.getByTestId(`item-valor-falta-${i}`).innerText()).trim() : null);
  const nota = async (p) => ((await p.getByTestId('nota-ia-sem-preco').count()) ? (await p.getByTestId('nota-ia-sem-preco').innerText()).trim() : null);
  const bordaVermelha = (p, i) => p.getByTestId(`item-valor-${i}`).evaluate((e) => getComputedStyle(e).borderTopColor === 'rgb(248, 113, 113)');
  const escolherData = async (p) => {
    let dias = p.locator('[data-testid^="dia-"]');
    if (!(await dias.count())) { await p.getByTestId('mes-seguinte').click().catch(() => {}); await p.waitForTimeout(400); dias = p.locator('[data-testid^="dia-"]'); }
    await dias.first().scrollIntoViewIfNeeded(); await dias.first().click(); await p.waitForTimeout(400);
    await p.locator('[data-testid^="faixa-"]').locator('visible=true').first().click(); await p.waitForTimeout(400);
  };
  const estado = async (p) => JSON.stringify({ d: await descs(p), v: await precos(p), m: [await marcada(p, 0), await marcada(p, 1), await marcada(p, 2)] });

  // ================= et 390
  const T = tx('et');
  const { c, p } = await abrir('et', 390);
  await irOrc(p, s1.id);
  const n = await p.locator('[data-testid^="ia-etiqueta-"]:not([data-testid="ia-etiquetas-dica"])').count();
  const roles = await p.locator('[data-testid^="ia-etiqueta-"]:not([data-testid="ia-etiquetas-dica"])').evaluateAll((els) => els.map((e) => `${e.getAttribute('role')}|${e.getAttribute('aria-selected')}|${e.tagName}`));
  const dica = await p.getByTestId('ia-etiquetas-dica').innerText().catch(() => '');
  const t0 = await textoEtq(p, 0).catch(() => '');
  ok('E1 3 etiquetas tocaveis (role=button, nao marcadas, "+") com a dica iaApp.orc_etiquetaDica', n === 3 && roles.every((r) => r.startsWith('button|')) && dica === T('iaApp.orc_etiquetaDica') && /^\+\s*Esistange/.test(t0), `${n} ${roles} | ${dica} | ${t0}`);
  ok('E1b cursor de mao (pointer) na etiqueta', (await p.getByTestId('ia-etiqueta-0').evaluate((e) => getComputedStyle(e).cursor)) === 'pointer');
  ok('E1c comeca com 1 linha em branco', (await estado(p)) === JSON.stringify({ d: [''], v: [''], m: [false, false, false] }), await estado(p));
  await p.getByTestId('ia-resumo-orcamento').screenshot({ path: path.join(OUT, 'e1-etiquetas-et-390.png') });

  ok('F1 ao abrir: nada vermelho, sem texto "falta", sem nota', (await falta(p, 0)) === null && (await nota(p)) === null && !(await bordaVermelha(p, 0)));
  // F2: tipo "Varuosa" e quantidade 2 na linha vazia, depois a etiqueta: ficam (revisao Fable 3)
  const chip = (nomeTipo) => p.getByTestId('item-0').getByRole('button', { name: T(`oficina.tipoItem_${nomeTipo}`), exact: true });
  await chip('peca').click(); await p.waitForTimeout(200);
  await p.getByTestId('item-qtd-0').getByRole('button').last().click(); await p.waitForTimeout(200);
  ok('F1b mexer so no tipo/qtd da linha vazia nao pinta o preco', (await falta(p, 0)) === null);
  await tocar(p, 0);
  const bgPeca = await chip('peca').evaluate((e) => getComputedStyle(e).backgroundColor);
  const bgMao = await chip('mao_de_obra').evaluate((e) => getComputedStyle(e).backgroundColor);
  ok('F2 etiqueta na linha vazia mantem tipo "Varuosa" e quantidade 2', bgPeca !== bgMao && bgMao === 'rgb(255, 255, 255)' && (await p.getByTestId('item-qtd-0').innerText()).includes('2'), `${bgPeca} ${bgMao} ${await p.getByTestId('item-qtd-0').innerText()}`);
  ok('F3 linha da etiqueta sem preco: preco vermelho + texto "falta o preco"', await bordaVermelha(p, 0) && (await falta(p, 0)) === T('iaApp.orc_faltaPrecoLinha'), await falta(p, 0));
  ok('F6 nota perto do Enviar visivel', (await nota(p)) === `ⓘ ${T('iaApp.orc_iaSemPrecoNota')}`, await nota(p));
  await p.getByTestId('nota-ia-sem-preco').scrollIntoViewIfNeeded();
  await p.screenshot({ path: path.join(OUT, 'f6-nota-et-390.png') });
  await tocar(p, 0);
  ok('F2b 2o toque tira a linha (volta a linha em branco padrao, sem vermelho, sem nota)', (await falta(p, 0)) === null && (await nota(p)) === null && (await p.getByTestId('item-qtd-0').innerText()).includes('1'));
  await tocar(p, 0);
  ok('E2 toque: usa a linha vazia -> texto da etiqueta, preco VAZIO, etiqueta marcada', (await estado(p)) === JSON.stringify({ d: ['Esistange'], v: [''], m: [true, false, false] }), await estado(p));
  ok('E2b etiqueta marcada mostra o check', /^✓\s*Esistange/.test(await textoEtq(p, 0)), await textoEtq(p, 0));
  ok('E2c total continua 0,00 (estimativa da IA nunca vira preco)', /^0,00/.test((await p.getByTestId('total').innerText()).replace(/\s/g, '')), await p.getByTestId('total').innerText());
  await p.screenshot({ path: path.join(OUT, 'e2-tocou-et-390.png'), fullPage: true });

  await tocar(p, 0);
  ok('E3 2o toque: a linha sai, volta 1 linha em branco, etiqueta desmarcada', (await estado(p)) === JSON.stringify({ d: [''], v: [''], m: [false, false, false] }), await estado(p));

  await tocar(p, 0); await tocar(p, 1);
  ok('E4 duas etiquetas: 2 linhas na ordem do toque, as duas marcadas', (await estado(p)) === JSON.stringify({ d: ['Esistange', 'Parkimisandurite kinnitused'], v: ['', ''], m: [true, true, false] }), await estado(p));
  await p.screenshot({ path: path.join(OUT, 'e4-duas-et-390.png'), fullPage: true });
  await tocar(p, 0);
  ok('E4b tirar a 1a: sobra so a 2a, ainda marcada', (await estado(p)) === JSON.stringify({ d: ['Parkimisandurite kinnitused'], v: [''], m: [false, true, false] }), await estado(p));

  // E5 preco digitado
  await p.getByTestId('item-valor-0').fill('45');
  await p.evaluate(() => window.scrollTo(0, 0));
  await p.getByTestId('ia-etiqueta-1').scrollIntoViewIfNeeded();
  const topoAntes = await p.getByTestId('item-0').evaluate((e) => Math.round(e.getBoundingClientRect().top));
  await tocar(p, 1); await p.waitForTimeout(800);
  const topoDepois = await p.getByTestId('item-0').evaluate((e) => Math.round(e.getBoundingClientRect().top));
  const visivel = topoDepois !== topoAntes && topoDepois >= 0 && topoDepois < 400;
  console.log(`INFO E5 topo da linha antes/depois do 2o toque: ${topoAntes} -> ${topoDepois}`);
  ok('E5 com preco digitado, 2o toque NAO apaga (linha e preco ficam, etiqueta continua marcada)', (await estado(p)) === JSON.stringify({ d: ['Parkimisandurite kinnitused'], v: ['45'], m: [false, true, false] }), await estado(p));
  ok('E5b o toque ROLA ate a linha com preco (fica no alto da tela)', visivel, `${topoAntes} -> ${topoDepois}`);
  ok('F4 com preco o 2o toque poe o FOCO no preco (= site)', (await p.evaluate(() => document.activeElement?.getAttribute('data-testid'))) === 'item-valor-0', await p.evaluate(() => document.activeElement?.getAttribute('data-testid')));
  ok('F3b preco preenchido: sai o vermelho e o texto, sem nota', (await falta(p, 0)) === null && !(await bordaVermelha(p, 0)) && (await nota(p)) === null);
  // F5: "abc" no preco da etiqueta = sem preco: o 2o toque tira a linha
  await tocar(p, 2);
  await p.getByTestId('item-valor-1').fill('abc'); await p.waitForTimeout(250);
  ok('F5 preco "abc": aviso de valor invalido na linha + nota', (await p.getByTestId('item-valor-erro-1').count()) === 1 && (await nota(p)) !== null);
  await tocar(p, 2);
  ok('F5b preco "abc" conta como sem preco: 2o toque tira a linha', (await estado(p)) === JSON.stringify({ d: ['Parkimisandurite kinnitused'], v: ['45'], m: [false, true, false] }), await estado(p));
  await p.screenshot({ path: path.join(OUT, 'e5-com-preco-et-390.png') });

  // E6 editar o texto solta a etiqueta
  await tocar(p, 2);
  ok('E6a 3a etiqueta: linha nova no fim (a linha com preco nao e substituida)', (await estado(p)) === JSON.stringify({ d: ['Parkimisandurite kinnitused', 'Udutule raam'], v: ['45', ''], m: [false, true, true] }), await estado(p));
  await p.getByTestId('item-desc-1').fill('Udutule raam + värvimine');
  await p.waitForTimeout(300);
  ok('E6b texto editado: etiqueta desmarca', (await estado(p)) === JSON.stringify({ d: ['Parkimisandurite kinnitused', 'Udutule raam + värvimine'], v: ['45', ''], m: [false, true, false] }), await estado(p));
  await tocar(p, 2);
  ok('E6c novo toque cria OUTRA linha (o texto da oficina fica)', (await estado(p)) === JSON.stringify({ d: ['Parkimisandurite kinnitused', 'Udutule raam + värvimine', 'Udutule raam'], v: ['45', '', ''], m: [false, true, true] }), await estado(p));

  // E7 Remover da linha ligada
  await p.getByTestId('item-2').getByRole('button', { name: T('oficina.remover'), exact: true }).click(); await p.waitForTimeout(350);
  ok('E7 "Remover" da linha ligada: linha sai e a etiqueta desmarca', (await estado(p)) === JSON.stringify({ d: ['Parkimisandurite kinnitused', 'Udutule raam + värvimine'], v: ['45', ''], m: [false, true, false] }), await estado(p));

  // linha com preco da etiqueta 0 + preco da linha editada
  await tocar(p, 0);
  await p.getByTestId('item-valor-2').fill('60,5');
  await p.getByTestId('item-valor-1').fill('30');
  await p.waitForTimeout(300);
  ok('E7b estado final antes de enviar', (await estado(p)) === JSON.stringify({ d: ['Parkimisandurite kinnitused', 'Udutule raam + värvimine', 'Esistange'], v: ['45', '30', '60,5'], m: [true, true, false] }), await estado(p));
  const tot = (await p.getByTestId('total').innerText()).replace(/\s/g, '');
  ok('E7c total = 45 + 30 + 60,50 = 135,50', tot.includes('135,50'), tot);
  ok('E7d sem rolagem lateral a 390', await semRolagem(p));

  await tocar(p, 2);
  await p.getByRole('button', { name: T('oficina.adicionarItem'), exact: true }).click(); await p.waitForTimeout(300);
  await p.getByTestId('item-desc-4').fill('Kontroll'); await p.waitForTimeout(250);
  ok('F6b etiqueta sem preco + linha manual sem preco: as duas vermelhas, nota visivel', (await falta(p, 3)) !== null && (await falta(p, 4)) !== null && (await nota(p)) !== null);
  const { data: antes } = await sb.from('orcamentos').select('id').eq('solicitacao_id', s1.id);
  ok('E8 nada gravado antes de enviar', (antes || []).length === 0, JSON.stringify(antes));

  // E9 data + faixa + enviar
  await escolherData(p);
  await p.screenshot({ path: path.join(OUT, 'e9-antes-de-enviar-et-390.png'), fullPage: true });
  await p.getByTestId('enviar-orcamento').click();
  await p.locator('[data-testid="orcamento-enviado"], [data-testid="orcamento-gravado-sem-aviso"], [data-testid="erro-envio"]').first().waitFor({ timeout: 20000 }).catch(() => {});
  await p.waitForTimeout(1000);
  const telaOk = await p.getByTestId('orcamento-enviado').isVisible().catch(() => false);
  await p.screenshot({ path: path.join(OUT, 'e9-enviado-et-390.png') });
  const { data: orcs } = await sb.from('orcamentos').select('id, status, valor_total, itens:orcamento_itens(descricao, valor_unitario, quantidade, tipo)').eq('solicitacao_id', s1.id);
  const it = (orcs?.[0]?.itens || []).map((x) => [x.descricao, Number(x.valor_unitario), Number(x.quantidade)]).sort((a, z) => a[0].localeCompare(z[0]));
  ok('E9 enviado: tela "orcamento-enviado"', telaOk, (await p.locator('body').innerText().catch(() => '')).slice(0, 300));
  ok('E9b banco: 1 orcamento, total 135,5; etiqueta sem preco ("Udutule raam") FORA; linha manual "Kontroll" a 0 como antes', orcs?.length === 1 && orcs[0].status === 'enviado' && Number(orcs[0].valor_total) === 135.5
    && JSON.stringify(it) === JSON.stringify([['Esistange', 60.5, 1], ['Kontroll', 0, 1], ['Parkimisandurite kinnitused', 45, 1], ['Udutule raam + värvimine', 30, 1]]), JSON.stringify(orcs));
  ok('E9c nenhum campo "ia" foi para o banco', !JSON.stringify(orcs).includes('"ia"'));
  await c.close();

  // ================= E12 et 390: so etiquetas sem preco = bloqueio de sempre; 3 etiquetas e 1 preco = 1 linha
  {
    const s3 = await novoPedido();
    const { c: c3, p: p3 } = await abrir('et', 390);
    await irOrc(p3, s3.id);
    for (const k of [0, 1, 2]) await tocar(p3, k);
    await escolherData(p3);
    await p3.getByTestId('enviar-orcamento').click(); await p3.waitForTimeout(1200);
    const { data: o3a } = await sb.from('orcamentos').select('id').eq('solicitacao_id', s3.id);
    ok('E12 3 etiquetas sem preco: bloqueio de sempre (oficina.erroItemValor), nada gravado, linhas ficam', (await p3.getByTestId('erro-valor').innerText().catch(() => '')) === T('oficina.erroItemValor') && (o3a || []).length === 0 && (await descs(p3)).length === 3, await p3.getByTestId('erro-valor').innerText().catch(() => '-'));
    await p3.screenshot({ path: path.join(OUT, 'e12-bloqueio-et-390.png'), fullPage: true });
    await p3.getByTestId('item-valor-0').fill('50'); await p3.waitForTimeout(300);
    ok('E12b preco so na 1a: some o erro, as outras continuam vermelhas, nota visivel', (await p3.getByTestId('erro-valor').count()) === 0 && (await falta(p3, 1)) !== null && (await nota(p3)) !== null);
    await p3.getByTestId('enviar-orcamento').click();
    await p3.locator('[data-testid="orcamento-enviado"], [data-testid="orcamento-gravado-sem-aviso"], [data-testid="erro-envio"]').first().waitFor({ timeout: 20000 }).catch(() => {});
    const { data: o3 } = await sb.from('orcamentos').select('id, valor_total, itens:orcamento_itens(descricao, valor_unitario, quantidade)').eq('solicitacao_id', s3.id);
    ok('E12c enviado sem bloquear: exatamente 1 linha (Esistange 50), etiquetas sem preco fora', o3?.length === 1 && Number(o3[0].valor_total) === 50 && o3[0].itens.length === 1 && o3[0].itens[0].descricao === 'Esistange' && Number(o3[0].itens[0].valor_unitario) === 50, JSON.stringify(o3));
    await c3.close();
  }

  // ================= E13 et 360x740: alvo de toque e aviso "linha adicionada abaixo" (QA visual 01/12)
  {
    const s4 = await novoPedido();
    const { c: c4, p: p4 } = await abrir('et', 360, 740);
    await irOrc(p4, s4.id);
    const alt = await p4.locator('[data-testid^="ia-etiqueta-"]:not([data-testid="ia-etiquetas-dica"])').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
    ok('E13 etiqueta com alvo de toque >= 40 px', alt.length === 3 && alt.every((h) => h >= 40), JSON.stringify(alt));
    const aviso = p4.getByTestId('ia-linha-adicionada');
    const naTela = (id) => p4.getByTestId(id).evaluate((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; });
    const topoEtq = () => p4.getByTestId('ia-etiqueta-0').evaluate((e) => Math.round(e.getBoundingClientRect().top));
    ok('E13b ao abrir: sem aviso', (await aviso.count()) === 0);
    const y0 = await topoEtq();
    await tocar(p4, 0); await p4.waitForTimeout(300);
    ok('E13c linha nova abaixo da tela -> aviso iaApp.orc_iaLinhaAdicionadaAbaixo, a tela nao rolou', !(await naTela('item-valor-0')) && (await aviso.count()) === 1 && (await aviso.innerText()).trim() === T('iaApp.orc_iaLinhaAdicionadaAbaixo') && (await topoEtq()) === y0, `${await aviso.count()} ${y0} ${await topoEtq()}`);
    const hAv = (await aviso.count()) ? await aviso.evaluate((e) => Math.round(e.getBoundingClientRect().height)) : 0;
    ok('E13d aviso com alvo de toque >= 40 px, sem rolagem lateral', hAv >= 40 && await semRolagem(p4), String(hAv));
    await p4.screenshot({ path: path.join(OUT, 'e13-aviso-et-360x740.png') });
    await aviso.click(); await p4.waitForTimeout(1000);
    ok('E13e tocar no aviso: leva a linha, foco no preco, aviso some', (await p4.evaluate(() => document.activeElement?.getAttribute('data-testid'))) === 'item-valor-0' && await naTela('item-valor-0') && (await aviso.count()) === 0, await p4.evaluate(() => document.activeElement?.getAttribute('data-testid')));
    await p4.screenshot({ path: path.join(OUT, 'e13-na-linha-et-360x740.png') });
    await p4.getByTestId('ia-etiquetas').scrollIntoViewIfNeeded(); await p4.waitForTimeout(300);
    await tocar(p4, 0); await p4.waitForTimeout(300);
    ok('E13f toque que TIRA a linha: sem aviso', (await aviso.count()) === 0 && JSON.stringify(await descs(p4)) === '[""]');
    await tocar(p4, 1); await p4.waitForTimeout(300);
    const voltou = (await aviso.count()) === 1;
    await p4.waitForTimeout(6400);
    ok('E13g nova linha: aviso de novo e some sozinho (~6 s)', voltou && (await aviso.count()) === 0);
    await c4.close();
    const { c: c5, p: p5 } = await abrir('et', 390, 1600);
    await irOrc(p5, s4.id);
    await tocar(p5, 0); await p5.waitForTimeout(300);
    ok('E13h tela alta com a linha a vista: sem aviso', await p5.getByTestId('item-valor-0').evaluate((e) => e.getBoundingClientRect().bottom <= innerHeight) && (await p5.getByTestId('ia-linha-adicionada').count()) === 0);
    await c5.close();
    const { data: o4 } = await sb.from('orcamentos').select('id').eq('solicitacao_id', s4.id);
    ok('E13i nada gravado', (o4 || []).length === 0);
  }

  // ================= 6 idiomas a 360 (dica traduzida, sem chave crua, sem rolagem lateral) + ru: toque funciona
  const s2 = await novoPedido();
  for (const l of IDIOMAS) {
    await sb.from('profiles').update({ idioma: l }).eq('id', dona.id);
    const Tl = tx(l);
    const { c: cl, p: pl } = await abrir(l, 360);
    await irOrc(pl, s2.id);
    const d = await pl.getByTestId('ia-etiquetas-dica').innerText().catch(() => '');
    const corpo = await pl.getByTestId('ia-resumo-orcamento').innerText().catch(() => '');
    ok(`E10 ${l} 360: dica traduzida, sem chave crua, sem rolagem lateral`, d === Tl('iaApp.orc_etiquetaDica') && !/iaApp\.|orc_/.test(corpo) && await semRolagem(pl), `${d} | ${corpo.slice(0, 120)}`);
    if (l === 'ru' || l === 'pt') {
      await tocar(pl, 1);
      const e = await estado(pl);
      ok(`E10b ${l} 360: toque adiciona a linha e marca`, e === JSON.stringify({ d: ['Parkimisandurite kinnitused'], v: [''], m: [false, true, false] }) && await semRolagem(pl), e);
      await pl.getByTestId('ia-resumo-orcamento').screenshot({ path: path.join(OUT, `e10-${l}-360-etiquetas.png`) });
      await pl.screenshot({ path: path.join(OUT, `e10-${l}-360.png`), fullPage: true });
    }
    await cl.close();
  }
  const { data: s2orc } = await sb.from('orcamentos').select('id').eq('solicitacao_id', s2.id);
  ok('E10c tocar e sair sem enviar nao grava nada', (s2orc || []).length === 0);
  ok('E11 sem pageerror / console.error', erros.length === 0, erros.join(' | '));
} catch (e) {
  falhas++; console.log('FALHA execucao:', e?.stack || e);
} finally {
  if (b) await b.close().catch(() => {});
  if (erros.length) fs.writeFileSync(path.join(OUT, 'erros-console.txt'), erros.join('\n'));
  if (criado.sols.length) {
    const { data: orcs } = await sb.from('orcamentos').select('id').in('solicitacao_id', criado.sols);
    for (const x of orcs || []) for (const t of ['orcamento_itens', 'orcamento_disponibilidade', 'comissao_lancamento', 'orcamento_revisoes']) await sb.from(t).delete().eq('orcamento_id', x.id).then(() => {}, () => {});
    for (const t of ['mensagens', 'analise_dano', 'pedido_vistos', 'notificacoes', 'orcamentos']) await sb.from(t).delete().in('solicitacao_id', criado.sols).then(() => {}, () => {});
    await sb.from('solicitacoes').delete().in('id', criado.sols);
  }
  if (criado.oficinas.length) await sb.from('oficinas').delete().in('id', criado.oficinas);
  for (const u of criado.usuarios) {
    await sb.from('notificacoes').delete().eq('profile_id', u);
    await sb.from('veiculos').delete().eq('profile_id', u);
    await sb.from('profiles').delete().eq('id', u);
    await sb.auth.admin.deleteUser(u).catch(() => {});
  }
  console.log(`\n${oks} ok, ${falhas} falha(s)`);
  process.exit(falhas ? 1 : 0);
}
