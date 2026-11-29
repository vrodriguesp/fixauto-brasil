// Reconfere no WebKit (perfil iPhone 13) os 5 bugs do teste Safari 29/11
// (Documentos/Analises/app_ciclo_2026-11-28/teste_safari_2911): B1 export web sem "Keyboard.metrics is not a function"
// em /nova-solicitacao e /solicitacao/<id>; B2 1 carro ja escolhido e "o que falta" na tela; B3 #avaliar rola ate o
// bloco; B4 estrelas do site >= 44 px; B5 estrelas do app com papel/rotulo; viewport-fit=cover no site. So LOCAL.
//   SITE=http://localhost:3102 APP=http://localhost:8097 node fix-safari-2911.mjs <apps/web/.env.local>
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const req = createRequire(import.meta.url);
const { createClient } = req('@supabase/supabase-js');
const { webkit, devices } = req('playwright-core');
const env = Object.fromEntries(fs.readFileSync(process.argv[2], 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#'))
  .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]));
if (!/localhost|127.0.0.1/.test(env.NEXT_PUBLIC_SUPABASE_URL || '')) throw new Error('NAO E O BANCO LOCAL');
const SITE = process.env.SITE || 'http://localhost:3102';
const APP = process.env.APP || 'http://localhost:8097';
const BASE = 'C:/Users/vitor/Documents/Sites - Progetos/fixauto-brasil/Documentos/Analises/app_ciclo_2026-11-28';
const OUT = `${BASE}/fix_app/safari`;
fs.mkdirSync(OUT, { recursive: true });
const ET = JSON.parse(fs.readFileSync(path.resolve('../../../mobile/i18n/locales/et.json'), 'utf8'));
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
let ok = 0, falhas = 0;
const confere = (n, c, x = '') => { if (c) ok++; else falhas++; console.log(`${c ? 'ok   ' : 'FALHA'} ${n}${!c && x !== '' ? ' - ' + String(x).slice(0, 200) : ''}`); };
// motorista temporario com UM carro e um pedido concluido sem avaliacao (apagado no fim)
const tag = Date.now().toString().slice(-6);
const conta = { email: `fixsafari-${tag}@example.test`, senha: `FixSafari-${tag}` };
const { data: novo, error: eU } = await sb.auth.admin.createUser({ email: conta.email, password: conta.senha, email_confirm: true, user_metadata: { nome: 'Fix Safari', tipo: 'cliente' } });
if (eU) throw new Error(eU.message);
conta.id = novo.user.id;
await new Promise((r) => setTimeout(r, 800));
{ const { error: eP } = await sb.from('profiles').upsert({ id: conta.id, email: conta.email, tipo: 'cliente', nome: 'Fix Safari', idioma: 'et', ativo: true, senha_definida: true, conta_teste: false }); if (eP) throw new Error('perfil ' + eP.message); }
const { data: carro, error: eC } = await sb.from('veiculos').insert({ profile_id: conta.id, fipe_tipo: 'cars', fipe_marca: 'Škoda', fipe_modelo: 'Fabia', fipe_ano: '2015', placa: 'FIX123' }).select().single();
if (eC) throw new Error('veiculo ' + eC.message);
const { data: pedido, error: eS } = await sb.from('solicitacoes').insert({ cliente_id: conta.id, veiculo_id: carro.id, tipo: 'mecanica', descricao: '[FIXSAFARI] teste', urgencia: 'media', latitude: 59.43, longitude: 24.75, endereco: 'Tallinn', pais: 'EE', status: 'aceita' }).select('id, numero').single();
if (eS) throw new Error('pedido ' + eS.message);
// orcamento aceito da Kesklinna (o bloco de avaliacao so aparece com a oficina escolhida)
const { error: eO } = await sb.from('orcamentos').insert({ solicitacao_id: pedido.id, oficina_id: '30b657d1-dece-4f0b-b4c4-2df34d1de177', valor_total: 100, prazo_dias: 1, validade: new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10), status: 'aceito' });
if (eO) throw new Error('orcamento ' + eO.message);
const { data: carros } = await sb.from('veiculos').select('id, fipe_marca').eq('profile_id', conta.id);
const browser = await webkit.launch();
const perfil = devices['iPhone 13'];
try {
  // ---------- app ----------
  const ctx = await browser.newContext({ ...perfil, locale: 'et-EE' });
  const p = await ctx.newPage();
  const erros = []; p.on('pageerror', (e) => erros.push(e.message));
  await p.goto(APP, { waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
  await p.getByLabel(ET.auth.email, { exact: true }).locator('visible=true').first().fill(conta.email);
  await p.getByLabel(ET.auth.senha, { exact: true }).locator('visible=true').first().fill(conta.senha);
  await p.getByText(ET.auth.entrar, { exact: true }).locator('visible=true').last().click();
  await p.waitForTimeout(5000);
  await p.goto(`${APP}/nova-solicitacao`, { waitUntil: 'networkidle' }); await p.waitForTimeout(4000);
  confere('B1 app /nova-solicitacao sem erro de pagina (Keyboard.metrics)', !erros.some((e) => /Keyboard\.metrics/.test(e)) && (await p.getByTestId('nova-enviar').count()) === 1, erros.join(' | ') || (await p.locator('body').innerText()).slice(0, 200));
  await p.screenshot({ path: `${OUT}/B1-nova-solicitacao.jpg`, type: 'jpeg', quality: 60 });
  const nCarros = (carros || []).filter((c) => c.fipe_marca).length;
  if (nCarros === 1) {
    const marcado = await p.locator('[aria-checked="true"], [aria-selected="true"]').count();
    confere('B2 com 1 carro: ele ja vem escolhido', marcado >= 1, `marcados=${marcado}`);
  } else console.log(`(B2 pre-selecao nao conferida: a conta tem ${nCarros} carros)`);
  const opac = await p.getByTestId('nova-enviar').evaluate((el) => getComputedStyle(el).opacity);
  confere('B2 botao apagado enquanto falta algo (opacity 0.5)', Number(opac) < 0.6, opac);
  await p.getByTestId('nova-enviar').click(); await p.waitForTimeout(800);
  const falta = await p.getByTestId('nova-faltando').innerText().catch(() => '');
  confere('B2 Enviar sem preencher: diz o que falta (servico e local)', falta.includes(ET.novaSolicitacao.passoServico) && falta.includes(ET.novaSolicitacao.passoLocal), falta);
  if (nCarros === 1) confere('B2 o carro (unico) nao aparece no que falta', !falta.includes(ET.novaSolicitacao.passoVeiculo), falta);
  await p.screenshot({ path: `${OUT}/B2-nova-o-que-falta.jpg`, type: 'jpeg', quality: 60 });
  erros.length = 0;
  // agora o servico termina (a avaliacao pendente so depois: ela trava o pedido novo)
  await sb.from('solicitacoes').update({ status: 'concluida' }).eq('id', pedido.id);
  await p.goto(`${APP}/solicitacao/${pedido.id}`, { waitUntil: 'networkidle' }); await p.waitForTimeout(4000);
  const corpo = await p.locator('body').innerText();
  confere('B1 app /solicitacao/<id> sem erro de pagina', !erros.some((e) => /Keyboard\.metrics/.test(e)) && corpo.includes(String(pedido.numero)), erros.join(' | ') || corpo.slice(0, 120));
  await p.screenshot({ path: `${OUT}/B1-solicitacao.jpg`, type: 'jpeg', quality: 60 });
  if (await p.getByTestId('estrela-4').count()) {
    const r = await p.getByTestId('estrela-4').evaluate((el) => ({ role: el.getAttribute('role'), label: el.getAttribute('aria-label'), w: el.getBoundingClientRect().width, h: el.getBoundingClientRect().height }));
    confere('B5 app: estrela com papel "radio", rotulo com o numero e 44 px', r.role === 'radio' && /4/.test(r.label || '') && r.w >= 44 && r.h >= 44, JSON.stringify(r));
  } else console.log('(B5: o pedido desta conta nao esta concluido - as estrelas nao aparecem)');
  await ctx.close();

  // ---------- site ----------
  const c2 = await browser.newContext({ ...perfil, locale: 'et-EE' });
  const s = await c2.newPage();
  await s.goto(`${SITE}/ee/et`, { waitUntil: 'domcontentloaded' });
  const vp = await s.locator('meta[name="viewport"]').getAttribute('content');
  confere('viewport-fit=cover no site', /viewport-fit=cover/.test(vp || ''), vp);
  const larg = await s.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  confere('site sem rolagem lateral depois do viewport-fit', larg <= 1, larg);
  const { data: concl } = await sb.from('solicitacoes').select('id, avaliacoes(id)').eq('cliente_id', conta.id).eq('status', 'concluida');
  const alvo = (concl || []).find((x) => !(x.avaliacoes || []).length);
  if (alvo) {
    await s.goto(`${SITE}/ee/et/login`, { waitUntil: 'networkidle' });
    await s.locator('input[type="email"]').first().fill(conta.email);
    await s.locator('input[type="password"]').first().fill(conta.senha);
    await s.locator('input[type="password"]').first().press('Enter');
    await s.waitForTimeout(6000);
    await s.goto(`${SITE}/ee/et/cliente/orcamentos/${alvo.id}#avaliar`, { waitUntil: 'networkidle' }); await s.waitForTimeout(3500);
    // o bloco subiu (a pagina rolou) e esta na metade de cima da tela (no fim da pagina o navegador nao rola mais)
    const r3 = await s.evaluate(() => { const el = document.getElementById('avaliar'); return el ? { topo: el.getBoundingClientRect().top, y: window.scrollY, h: window.innerHeight, max: document.documentElement.scrollHeight - window.innerHeight } : null; });
    confere('B3 #avaliar: a pagina rola ate o bloco de avaliacao', !!r3 && r3.y > 50 && r3.topo >= -5 && (r3.topo < r3.h * 0.5 || r3.y >= r3.max - 2), JSON.stringify(r3));
    const tam = await s.locator('#avaliar [role="radio"]').first().evaluate((el) => { const r = el.getBoundingClientRect(); return { w: r.width, h: r.height }; }).catch(() => null);
    confere('B4 estrela do site com area de toque >= 44 px', !!tam && tam.w >= 44 && tam.h >= 44, JSON.stringify(tam));
    const larg2 = await s.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    confere('B4 estrelas maiores sem rolagem lateral', larg2 <= 1, larg2);
    await s.screenshot({ path: `${OUT}/B3-B4-avaliar.jpg`, type: 'jpeg', quality: 60 });
  } else console.log('(B3/B4: a conta nao tem pedido concluido sem avaliacao)');
  await c2.close();
} catch (e) { falhas++; console.log('FALHA execucao', e.message); } finally {
  await browser.close();
  await sb.from('solicitacoes').delete().eq('id', pedido.id);
  await sb.from('veiculos').delete().eq('profile_id', conta.id);
  await sb.auth.admin.deleteUser(conta.id).catch(() => {});
}
console.log(`\n${ok} ok, ${falhas} falha(s)`);
process.exit(falhas ? 1 : 0);
