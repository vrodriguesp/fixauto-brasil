// Telas do APP (web exportado) por cargo - reteste 28/11 B12/B6/PB13: o mecanico nao abre pedido-oficina,
// orcamento nem pecas (aviso, /r/ ou link direto); o /r/ dele leva ao servico do carro DELE ou a Hoje.
// A dona continua abrindo tudo. Usa os pedidos [CICLO] semeados (AMBIENTE.md); nao grava nada.
//   APP=http://localhost:8097 SITE=http://localhost:3102 node app-mecanico-acesso.mjs <apps/web/.env.local>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const req = createRequire(import.meta.url);
const { createClient } = req('@supabase/supabase-js');
const { chromium } = req('playwright-core');
const env = Object.fromEntries(fs.readFileSync(process.argv[2], 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#'))
  .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]));
if (!/localhost|127.0.0.1/.test(env.NEXT_PUBLIC_SUPABASE_URL || '')) throw new Error('TESTE LOCAL: o banco configurado nao e o local');
const APP = process.env.APP || 'http://localhost:8097';
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const ET = JSON.parse(fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../mobile/i18n/locales/et.json'), 'utf8'));

let ok = 0, falhas = 0;
const confere = (nome, cond, extra = '') => { if (cond) ok++; else falhas++; console.log(`${cond ? 'ok   ' : 'FALHA'} ${nome}${extra ? ' - ' + String(extra).slice(0, 200) : ''}`); };
const OFICINA = '30b657d1-dece-4f0b-b4c4-2df34d1de177';
const { data: mart } = await sb.from('profiles').select('id').eq('email', 'mecanico.teste@bipfix.test').single();
const { data: fMart } = await sb.from('funcionarios').select('id').eq('profile_id', mart.id).eq('oficina_id', OFICINA).single();
const { data: sols } = await sb.from('solicitacoes').select('id, numero, descricao, agenda(id, funcionario_id, oficina_id)').like('descricao', '[CICLO%');
const doMart = (sols || []).find((s) => (s.agenda || []).some((a) => a.funcionario_id === fMart.id && a.oficina_id === OFICINA));
const semMart = (sols || []).find((s) => (s.agenda || []).length && (s.agenda || []).every((a) => a.funcionario_id !== fMart.id));
const novo = (sols || []).find((s) => s.descricao.startsWith('[CICLO novo]'));
const { data: cot } = await sb.from('cotacoes_pecas').select('id').eq('oficina_id', OFICINA).order('created_at', { ascending: false }).limit(1).maybeSingle();
if (!doMart || !semMart || !novo) throw new Error('pedidos [CICLO] nao encontrados: rode semear-ciclo.mjs');
const agMart = doMart.agenda.find((a) => a.funcionario_id === fMart.id).id;

const browser = await chromium.launch({ executablePath: path.join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1223/chrome-win64/chrome.exe') });
const entrar = async (email, senha) => {
  const c = await browser.newContext({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true, locale: 'et-EE' });
  const p = await c.newPage();
  await p.goto(APP, { waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
  await p.getByLabel(ET.auth.email, { exact: true }).locator('visible=true').first().fill(email);
  await p.getByLabel(ET.auth.senha, { exact: true }).locator('visible=true').first().fill(senha);
  await p.getByText(ET.auth.entrar, { exact: true }).locator('visible=true').last().click();
  await p.waitForTimeout(5000);
  return { c, p };
};
const abrir = async (p, rota) => { await p.goto(`${APP}${rota}`, { waitUntil: 'networkidle' }); await p.waitForTimeout(3500); };
const tem = async (p, id) => (await p.getByTestId(id).locator('visible=true').count()) > 0;

try {
  const { c: cM, p: m } = await entrar('mecanico.teste@bipfix.test', 'MecanicoTeste2026');
  await abrir(m, `/pedido-oficina/${novo.id}`);
  confere('B12 mecanico em /pedido-oficina: tela "so a dona ou admin"', await tem(m, 'pedido-oficina-sem-permissao'));
  confere('B12 ... sem preco nem descricao do pedido na tela', !(await m.locator('body').innerText()).includes(novo.descricao.slice(0, 20)));
  await abrir(m, `/orcamento/${novo.id}`);
  confere('B6 mecanico em /orcamento: tela "so a dona ou admin"', await tem(m, 'orcamento-sem-permissao'));
  await abrir(m, '/pecas');
  confere('PB13 mecanico em /pecas (link direto): bloqueado', await tem(m, 'pecas-sem-permissao'));
  if (cot) {
    await abrir(m, `/pecas/${cot.id}`);
    confere('PB13 mecanico em /pecas/<cotacao>: bloqueado', await tem(m, 'cotacao-sem-permissao'));
  }
  await abrir(m, `/r/${doMart.numero}`);
  confere('B6 /r/ do carro DELE leva ao servico do carro', m.url().includes(`/servico/${agMart}`), m.url());
  await abrir(m, `/r/${semMart.numero}`);
  confere('B6 /r/ de carro que nao e dele leva a Hoje (nunca ao orcamento)', /\/hoje/.test(m.url()) && !m.url().includes('/orcamento/'), m.url());
  await abrir(m, `/pedido-oficina/${novo.id}`);
  await m.getByTestId('pedido-oficina-sem-permissao-hoje').locator('visible=true').first().click(); await m.waitForTimeout(2500);
  confere('botao da tela bloqueada leva a Hoje', /\/hoje/.test(m.url()), m.url());
  // caminhos do mecanico depois da 123 (sem orcamentos, agenda so dos carros dele): Hoje, servico, conversa
  const agOutro = semMart.agenda[0].id;
  await abrir(m, '/hoje');
  const txtHoje = await m.locator('body').innerText();
  confere('123: Hoje do mecanico abre (tela-hoje) com o carro dele', await tem(m, 'tela-hoje') && !/Unmatched|Application error/.test(txtHoje));
  await abrir(m, `/servico/${agMart}`);
  confere('123: servico do carro DELE abre (carro e estado na tela)', (await tem(m, 'servico-carro')) && !(await tem(m, 'servico-nao-encontrado')));
  confere('123: ... sem "Ver pedido" (precos) para o mecanico', !(await tem(m, 'servico-ver-pedido')));
  await abrir(m, `/servico/${agOutro}`);
  confere('123: servico de carro de OUTRO = nao encontrado', await tem(m, 'servico-nao-encontrado'));
  await abrir(m, `/conversa/${doMart.id}?oficina=${OFICINA}`);
  const txtConv = await m.locator('body').innerText();
  confere('123: conversa do carro dele abre sem erro', !/Application error|Unmatched/.test(txtConv) && txtConv.length > 20, txtConv.slice(0, 80));
  await cM.close();

  const { c: cD, p: d } = await entrar('meister.teste@bipfix.test', 'MeisterTeste2026');
  await abrir(d, `/pedido-oficina/${novo.id}`);
  confere('PODE: dona abre /pedido-oficina normalmente', !(await tem(d, 'pedido-oficina-sem-permissao')) && (await d.locator('body').innerText()).length > 100);
  await abrir(d, `/orcamento/${novo.id}`);
  confere('PODE: dona abre o formulario do orcamento', !(await tem(d, 'orcamento-sem-permissao')));
  await abrir(d, '/pecas');
  confere('PODE: dona abre Pecas', !(await tem(d, 'pecas-sem-permissao')));
  await abrir(d, `/r/${novo.numero}`);
  confere('PODE: /r/ da dona continua indo ao orcamento', d.url().includes(`/orcamento/${novo.id}`), d.url());
  await cD.close();

  const { c: cA, p: a } = await entrar('equipe-admin.teste@bipfix.test', 'EquipeAdmin2026');
  await abrir(a, `/pedido-oficina/${novo.id}`);
  confere('PODE: admin abre /pedido-oficina (como no site)', !(await tem(a, 'pedido-oficina-sem-permissao')));
  await cA.close();

  // ---------- SITE: o mesmo bloqueio para quem digita o endereco (components/oficina/GuardaMecanico.tsx)
  const SITE = process.env.SITE || 'http://localhost:3102';
  const noSite = async (email, senha) => {
    const c = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'et-EE' });
    const p = await c.newPage();
    await p.goto(`${SITE}/ee/et/login`, { waitUntil: 'networkidle' });
    await p.fill('input[type=email]', email); await p.fill('input[type=password]', senha); await p.click('button[type=submit]');
    await p.waitForTimeout(4000);
    return { c, p };
  };
  const pagina = async (p, cam) => { await p.goto(`${SITE}/ee/et${cam}`, { waitUntil: 'networkidle' }); await p.waitForTimeout(2500); return (await p.getByTestId('mecanico-sem-acesso').count()) > 0; };
  const { c: sM, p: sm } = await noSite('mecanico.teste@bipfix.test', 'MecanicoTeste2026');
  confere('site: mecanico em /oficina/pedidos/<id> bloqueado', await pagina(sm, `/oficina/pedidos/${novo.id}`));
  confere('site: ... sem a descricao do pedido na tela', !(await sm.locator('body').innerText()).includes(novo.descricao.slice(0, 20)));
  confere('site: mecanico em /oficina/orcamento/<id> bloqueado', await pagina(sm, `/oficina/orcamento/${novo.id}`));
  confere('site: mecanico em /oficina/pecas bloqueado', await pagina(sm, '/oficina/pecas'));
  confere('site PODE: mecanico abre Hoje', !(await pagina(sm, '/oficina/hoje')));
  confere('site PODE: mecanico abre Agenda', !(await pagina(sm, '/oficina/agenda')));
  await sM.close();
  const { c: sD, p: sd } = await noSite('meister.teste@bipfix.test', 'MeisterTeste2026');
  confere('site PODE: dona abre /oficina/pedidos/<id>', !(await pagina(sd, `/oficina/pedidos/${novo.id}`)) && (await sd.locator('main').innerText()).length > 200);
  confere('site PODE: dona abre /oficina/pecas', !(await pagina(sd, '/oficina/pecas')));
  await sD.close();
  const { c: sA, p: sa } = await noSite('equipe-admin.teste@bipfix.test', 'EquipeAdmin2026');
  confere('site PODE: admin abre /oficina/pedidos/<id>', !(await pagina(sa, `/oficina/pedidos/${novo.id}`)));
  await sA.close();
} catch (e) {
  falhas++; console.log('FALHA (erro no teste)', e.stack || e.message);
} finally {
  await browser.close();
  console.log(`\n${ok} ok, ${falhas} falhas`);
  process.exit(falhas ? 1 : 0);
}
