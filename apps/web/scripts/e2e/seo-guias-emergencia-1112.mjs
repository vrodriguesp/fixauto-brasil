// E2E LOCAL do lote SEO + emergencia (11/12):
// A) /api/emergencia: e-mail com login pendente do pedido sem conta (so no auth, sem perfil) -> 409
//    CONTA_EXISTENTE (antes 500); e-mail novo -> conta criada e acidente registrado; perfil existente -> 409.
// B) Guias et/ru/en em 390 e 1280: convite do assunto logo depois da 1a parte (antes do 2o titulo),
//    destino certo (?servico=/?tema= ou /emergencia), sem transbordo, toque leva ao pedido e soma 1 no
//    funil guia_site/cta_<chave>_<idioma>; etapa fora da lista nao conta; title/description do guia de pneus.
// C) Lista de oficinas (titles et/ru/en) e cidade em russo ("Таллинн") na lista e num perfil; filtro da
//    lista por cidade continua com o valor salvo (?cidade=tallinn); o canonical dela e a lista geral desde
//    11/12 (lista Tallinn consolidada na geral, OK do dono - caminhoListaCidade em lib/seo-utils).
//   SITE=http://localhost:3100 node seo-guias-emergencia-1112.mjs <.env.local>
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { createRequire } from 'node:module';
const req = createRequire('C:/Users/vitor/Documents/Sites - Progetos/fixauto-brasil/apps/web/package.json');
const { createClient } = req('@supabase/supabase-js');
const { chromium } = createRequire(import.meta.url)('playwright-core');
const env = Object.fromEntries(fs.readFileSync(process.argv[2], 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#'))
  .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]));
if (!/localhost|127.0.0.1/.test(env.NEXT_PUBLIC_SUPABASE_URL || '')) throw new Error('TESTE LOCAL: o banco configurado nao e o local - parado para nao tocar a producao');
const SITE = process.env.SITE || 'http://localhost:3100';
const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
let falhas = 0;
const ok = (nome, cond, extra = '') => { if (!cond) falhas++; console.log(`${cond ? 'ok  ' : 'FALHA'} ${nome}${extra && !cond ? ' - ' + String(extra).replace(/\s+/g, ' ').slice(0, 300) : ''}`); };
const tag = crypto.randomBytes(3).toString('hex');
let ipN = 1;
const ip = () => `10.88.${Math.floor(ipN / 250)}.${(ipN++ % 250) + 1}`;
const contas = new Set();
const UA_PC = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const UA_CEL = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Tallinn' }).format(new Date());
const totalFunil = async (funil, etapa) => (await admin.from('funil_contagem').select('total').eq('funil', funil).eq('etapa', etapa).eq('dia', hoje).maybeSingle()).data?.total || 0;

const emergencia = async (email, nome = 'TESTE AUTOMATICO') => {
  const form = new FormData();
  form.append('dados', JSON.stringify({ nome, email, telefone: '', idioma: 'et', tipoAcidente: 'outro_causou', descricao: 'Teste e2e 11/12', endereco: 'Tallinn, Harju maakond', latitude: 59.437, longitude: 24.745 }));
  const r = await fetch(`${SITE}/api/emergencia`, { method: 'POST', body: form, headers: { 'x-real-ip': ip() } });
  return { status: r.status, d: await r.json().catch(() => ({})) };
};
const perfilDe = async (email) => (await admin.from('profiles').select('id').ilike('email', email).maybeSingle()).data;
const emergenciasDe = async (email) => (await admin.from('emergencias').select('id').ilike('email', email)).data || [];

let browser = null;
try {
  // ---------------- A) /api/emergencia ----------------
  // A1) login pendente do pedido sem conta (auth sem perfil)
  const ePend = `emg-pend-${tag}@example.test`;
  const form = new FormData();
  form.append('dados', JSON.stringify({
    origem: 'site', idioma: 'et', nome: 'TESTE AUTOMATICO', email: ePend, telefone: '', aceitouTermos: true,
    tipo: 'mecanica', descricao: 'Pidurid kriuksuvad', urgencia: 'media', endereco: 'Tallinn, Harju maakond', latitude: 59.437, longitude: 24.745, pais: 'EE',
    veiculo: { tipo: 'cars', marca: 'Toyota', modelo: 'Corolla', ano: '2019', codigo: null, placa: '123ABC' },
  }));
  const rP = await fetch(`${SITE}/api/pedido-sem-conta`, { method: 'POST', body: form, headers: { 'x-real-ip': ip() } });
  const dP = await rP.json().catch(() => ({}));
  ok('A1: pedido sem conta guardado (login pendente)', rP.ok && dP.pendenteId, `${rP.status} ${JSON.stringify(dP)}`);
  const { data: pend } = await admin.from('pedidos_pendentes').select('user_id').eq('id', dP.pendenteId).maybeSingle();
  if (pend) contas.add(pend.user_id);
  const { data: uPend } = pend ? await admin.auth.admin.getUserById(pend.user_id) : { data: null };
  ok('A1: conta so no auth (origem pedido_sem_conta, sem perfil)', uPend?.user?.user_metadata?.origem === 'pedido_sem_conta' && !(await perfilDe(ePend)));
  const r1 = await emergencia(ePend);
  ok('A1: emergencia com o mesmo e-mail -> 409 CONTA_EXISTENTE (antes 500)', r1.status === 409 && r1.d.codigo === 'CONTA_EXISTENTE', `${r1.status} ${JSON.stringify(r1.d)}`);
  ok('A1: nenhum acidente gravado e nenhum perfil criado', (await emergenciasDe(ePend)).length === 0 && !(await perfilDe(ePend)));
  ok('A1: pedido pendente continua guardado', !!(await admin.from('pedidos_pendentes').select('id').eq('id', dP.pendenteId).maybeSingle()).data);
  const r1b = await emergencia(ePend.toUpperCase());
  ok('A1: mesmo e-mail em maiusculas -> 409 CONTA_EXISTENTE', r1b.status === 409 && r1b.d.codigo === 'CONTA_EXISTENTE', `${r1b.status} ${JSON.stringify(r1b.d)}`);

  // A2) e-mail novo
  const eNovo = `emg-novo-${tag}@example.test`;
  const r2 = await emergencia(eNovo);
  const pNovo = await perfilDe(eNovo);
  if (pNovo) contas.add(pNovo.id);
  ok('A2: e-mail novo -> 200 com id e token, conta criada', r2.status === 200 && r2.d.id && r2.d.token && r2.d.contaCriada === true, `${r2.status} ${JSON.stringify(r2.d)}`);
  ok('A2: perfil criado e acidente ligado a ele', !!pNovo && (await admin.from('emergencias').select('profile_id').eq('id', r2.d.id).maybeSingle()).data?.profile_id === pNovo?.id);

  // A3) perfil existente (o mesmo da A2, agora com perfil)
  const r3 = await emergencia(eNovo);
  ok('A3: perfil existente -> 409 CONTA_EXISTENTE', r3.status === 409 && r3.d.codigo === 'CONTA_EXISTENTE', `${r3.status} ${JSON.stringify(r3.d)}`);
  ok('A3: so 1 acidente para o e-mail', (await emergenciasDe(eNovo)).length === 1);

  // ---------------- B) guias ----------------
  const msgs = (l) => JSON.parse(fs.readFileSync(new URL(`../../messages/${l}.misc.json`, import.meta.url), 'utf8'));
  const guia = (slug) => JSON.parse(fs.readFileSync(new URL(`../../content/guias/${slug}.json`, import.meta.url), 'utf8'));
  const PEDIDO = { et: '/ee/et/paring', ru: '/ee/ru/zayavka', en: '/ee/en/request' };
  const CASOS = [
    { slug: 'winter-tyres-estonia', chave: 'pneus', query: 'servico=pneu' },
    { slug: 'roadworthiness-inspection-estonia', chave: 'inspecao', query: 'servico=mecanica&tema=ulevaatus' },
    { slug: 'car-accident-estonia-what-to-do', chave: 'acidente', destino: 'emergencia' },
    { slug: 'compare-car-repair-quotes', chave: 'comparar', query: '', generico: true },
  ];
  browser = await chromium.launch({ executablePath: path.join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1223/chrome-win64/chrome.exe') });
  // aviso de cookies ja respondido (senao o fundo do aviso cobre a pagina em 390)
  const novoCtx = browser.newContext.bind(browser);
  browser.newContext = async (o) => { const c = await novoCtx(o); await c.addInitScript(() => { try { localStorage.setItem('bipfix_cookie_consent', 'denied'); } catch {} }); return c; };
  // o endereco do pedido em ingles: confere pelo proprio site (rota traduzida)
  {
    const pg = await (await browser.newContext({ userAgent: UA_PC })).newPage();
    await pg.goto(`${SITE}/ee/en/guides/winter-tyres-estonia`).catch(() => {});
    const href = await pg.getByTestId('guia-cta-meio-botao').getAttribute('href').catch(() => null);
    if (href) PEDIDO.en = href.split('?')[0];
    await pg.context().close();
  }
  for (const c of CASOS) {
    const g = guia(c.slug);
    for (const l of ['et', 'ru', 'en']) {
      const v = g.versoes[l];
      if (!v) continue;
      const textos = c.generico ? msgs(l).guias.ctaMeio : v.ctaMeio;
      for (const w of [390, 1280]) {
        const n = `B ${c.chave} ${l} ${w}`;
        const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, userAgent: w < 600 ? UA_CEL : UA_PC, extraHTTPHeaders: { 'x-real-ip': ip() } });
        const page = await ctx.newPage();
        const erros = [];
        page.on('pageerror', (e) => erros.push(e.message));
        const url = `${SITE}/ee/${l}/${l === 'et' ? 'juhendid' : l === 'ru' ? 'stati' : 'guides'}/${v.slug || g.slug}`;
        const resp = await page.goto(url, { waitUntil: 'networkidle' });
        ok(`${n}: pagina 200`, resp?.status() === 200, `${url} -> ${resp?.status()}`);
        const box = page.getByTestId('guia-cta-meio');
        const info = await page.evaluate(() => {
          const el = document.querySelector('[data-testid="guia-cta-meio"]');
          const h2s = Array.from(document.querySelectorAll('article h2'));
          const btn = document.querySelector('[data-testid="guia-cta-meio-botao"]');
          const r = btn?.getBoundingClientRect();
          const cor = btn ? getComputedStyle(btn).color : '';
          return {
            n: document.querySelectorAll('[data-testid="guia-cta-meio"]').length,
            depois1: !!el && !!h2s[0] && !!(h2s[0].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING),
            antes2: !!el && !!h2s[1] && !!(el.compareDocumentPosition(h2s[1]) & Node.DOCUMENT_POSITION_FOLLOWING),
            texto: el?.textContent || '',
            href: btn?.getAttribute('href') || '',
            btn: r ? { x: r.left, dir: r.right, alt: r.height } : null,
            cor,
            larguraDoc: document.documentElement.scrollWidth,
            larguraJanela: window.innerWidth,
          };
        });
        ok(`${n}: 1 convite, depois do 1o titulo e antes do 2o`, info.n === 1 && info.depois1 && info.antes2, JSON.stringify(info));
        ok(`${n}: textos do assunto`, info.texto.includes(textos.titulo) && info.texto.includes(textos.texto) && info.texto.includes(textos.botao), info.texto);
        const destinoOk = c.destino === 'emergencia'
          ? /^\/ee\/(et|ru|en)\/[^?]+$/.test(info.href) && !info.href.startsWith(PEDIDO[l])
          : info.href === PEDIDO[l] + (c.query ? `?${c.query}` : '');
        ok(`${n}: destino ${info.href}`, destinoOk, info.href);
        ok(`${n}: botao inteiro na tela, >= 44 px, texto branco; sem transbordo`, info.btn && info.btn.x >= 0 && info.btn.dir <= info.larguraJanela && info.btn.alt >= 44 && info.cor === 'rgb(255, 255, 255)' && info.larguraDoc <= info.larguraJanela, JSON.stringify(info));
        if (w === 390 && l === 'ru' && c.chave === 'pneus') await box.screenshot({ path: 'C:/Users/vitor/Documents/Sites - Progetos/fixauto-brasil/Documentos/_teste_local/resultados/guia_cta_ru_390.png' }).catch(() => {});
        if (w === 1280 && l === 'et' && c.chave === 'inspecao') await box.screenshot({ path: 'C:/Users/vitor/Documents/Sites - Progetos/fixauto-brasil/Documentos/_teste_local/resultados/guia_cta_et_1280.png' }).catch(() => {});
        // toque conta +1 (so numa largura por guia/idioma, para nao depender de corrida entre as duas)
        if (w === 390 || c.chave === 'pneus') {
          const etapa = `cta_${c.chave}_${l}`;
          const antes = await totalFunil('guia_site', etapa);
          await page.getByTestId('guia-cta-meio-botao').click();
          await page.waitForURL((u) => !u.pathname.includes(v.slug || g.slug), { timeout: 15000 }).catch(() => {});
          await page.waitForTimeout(1200);
          const depois = await totalFunil('guia_site', etapa);
          ok(`${n}: toque leva ao destino e conta +1 em guia_site/${etapa}`, !page.url().includes(v.slug || g.slug) && depois === antes + 1, `${page.url()} ${antes}->${depois}`);
        }
        ok(`${n}: sem erro de JS`, erros.length === 0, erros.join(' | '));
        await ctx.close();
      }
    }
  }
  // headless (robo) e aparelho do admin nao contam; etapa fora da lista nao conta
  {
    const etapa = 'cta_pneus_et';
    const antes = await totalFunil('guia_site', etapa);
    const ctxR = await browser.newContext({ viewport: { width: 390, height: 900 } }); // UA HeadlessChrome
    const pR = await ctxR.newPage();
    await pR.goto(`${SITE}/ee/et/juhendid/talverehvid-eestis`, { waitUntil: 'networkidle' });
    await pR.getByTestId('guia-cta-meio-botao').click(); await pR.waitForTimeout(1500);
    await ctxR.close();
    const ctxA = await browser.newContext({ viewport: { width: 390, height: 900 }, userAgent: UA_CEL });
    const pA = await ctxA.newPage();
    await pA.goto(`${SITE}/ee/et/juhendid/talverehvid-eestis`, { waitUntil: 'networkidle' });
    await pA.evaluate(() => localStorage.setItem('bipfix_sem_clarity', '1'));
    await pA.getByTestId('guia-cta-meio-botao').click(); await pA.waitForTimeout(1500);
    await ctxA.close();
    ok('B: headless e aparelho do admin nao contam', (await totalFunil('guia_site', etapa)) === antes);
    const rx = await fetch(`${SITE}/api/funil`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': UA_PC, 'x-real-ip': ip() }, body: JSON.stringify({ funil: 'guia_site', etapa: 'cta_inexistente_et' }) });
    ok('B: etapa fora da lista -> 200 e nao grava', rx.status === 200 && (await totalFunil('guia_site', 'cta_inexistente_et')) === 0);
  }
  // title/description do guia de pneus (et) e dos outros idiomas intactos
  {
    const ctx = await browser.newContext({ userAgent: UA_PC });
    const page = await ctx.newPage();
    await page.goto(`${SITE}/ee/et/juhendid/talverehvid-eestis`);
    const t = await page.title();
    const d = await page.locator('meta[name="description"]').getAttribute('content');
    ok('B: title et do guia de pneus', t === 'Talverehvide kohustus 2026/27: kuupäevad, erandid ja trahv | BipFix', t);
    ok('B: description et do guia de pneus', d === 'Talverehvid on kohustuslikud 1.12.2026–1.03.2027. Kas lamellrehv sobib, mis saab kaskost vale rehviga ja millal tuleb naastrehvid alt võtta? Kuupäevad ühes tabelis.', d);
    ok('B: data "atualizado" do guia de pneus nao mudou', guia('winter-tyres-estonia').atualizado === '2026-10-09');
    await ctx.close();
  }

  // ---------------- C) lista de oficinas e cidade em russo ----------------
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 900 }, userAgent: UA_CEL });
    const page = await ctx.newPage();
    const TIT = {
      et: ['/ee/et/tookojad', 'Autoremonditöökojad Tallinnas: teenused ja hinnapakkumine | BipFix'],
      ru: ['/ee/ru/avtoservisy', 'Автосервисы в Таллинне: услуги, адреса и смета онлайн | BipFix'],
      en: ['/ee/en/repair-shops', 'Car repair shops in Tallinn: services and quotes | BipFix'],
    };
    for (const [l, [p, tit]] of Object.entries(TIT)) {
      await page.goto(SITE + p, { waitUntil: 'networkidle' });
      ok(`C: title da lista ${l}`, (await page.title()) === tit, await page.title());
    }
    // ru: cartoes e filtro com "Таллинн", sem "Tallinn" visivel; o valor do filtro continua "tallinn"
    await page.goto(`${SITE}/ee/ru/avtoservisy`, { waitUntil: 'networkidle' });
    const ru = await page.evaluate(() => ({
      cartoes: Array.from(document.querySelectorAll('ul li a p')).map((p) => p.textContent || ''),
      opcoes: Array.from(document.querySelectorAll('select[name="cidade"] option')).map((o) => [o.value, o.textContent]),
      texto: document.body.innerText,
      larg: document.documentElement.scrollWidth, jan: window.innerWidth,
    }));
    ok('C: ru lista - cidade "Таллинн" nos cartoes', ru.cartoes.some((t) => t.startsWith('Таллинн')), ru.cartoes.slice(0, 3).join(' | '));
    ok('C: ru lista - nenhum "Tallinn" em letras latinas na pagina', !/Tallinn/.test(ru.texto), (ru.texto.match(/.{0,40}Tallinn.{0,40}/) || [''])[0]);
    ok('C: ru filtro - opcao "Таллинн" com valor tallinn', ru.opcoes.some(([v, t]) => v === 'tallinn' && /^Таллинн \(\d+\)$/.test(t)), JSON.stringify(ru.opcoes));
    ok('C: ru lista sem transbordo em 390', ru.larg <= ru.jan);
    // lista por cidade: filtro pelo valor salvo, title com Таллинн, canonical = lista geral (11/12)
    await page.goto(`${SITE}/ee/ru/avtoservisy?cidade=tallinn`, { waitUntil: 'networkidle' });
    const can = await page.locator('link[rel="canonical"]').getAttribute('href');
    ok('C: ru ?cidade=tallinn - title "Автосервисы: Таллинн"', (await page.title()) === 'Автосервисы: Таллинн | BipFix', await page.title());
    ok('C: ru ?cidade=tallinn - canonical = lista geral', can === 'https://bipfix.com/ee/ru/avtoservisy', can);
    ok('C: ru ?cidade=tallinn - filtro acha oficinas', (await page.locator('a[href*="/ee/ru/avtoservisy/"]').count()) > 0);
    // perfil de uma oficina de Tallinn: ru com Таллинн (title, description, texto), et com Tallinn
    const href = await page.locator('a[href*="/ee/ru/avtoservisy/"]').first().getAttribute('href');
    await page.goto(SITE + href, { waitUntil: 'networkidle' });
    const tRu = await page.title();
    const dRu = await page.locator('meta[name="description"]').getAttribute('content');
    const txtRu = await page.evaluate(() => document.body.innerText);
    const ld = await page.evaluate(() => Array.from(document.querySelectorAll('script[type="application/ld+json"]')).map((s) => s.textContent).join(' '));
    ok('C: ru perfil - title com "Таллинн"', /Таллинн/.test(tRu) && !/Tallinn/.test(tRu), tRu);
    ok('C: ru perfil - description com "Таллинн"', /Таллинн/.test(dRu || '') && !/Tallinn/.test(dRu || ''), dRu);
    ok('C: ru perfil - texto "Таллинн, Harjumaa"', txtRu.includes('Таллинн, Harjumaa'), (txtRu.match(/.{0,40}(Таллинн|Tallinn).{0,40}/) || [''])[0]);
    ok('C: ru perfil - dados estruturados com o valor salvo (addressLocality Tallinn)', /"addressLocality":"Tallinn"/.test(ld), ld.slice(0, 200));
    const hrefEt = href.replace('/ee/ru/avtoservisy/', '/ee/et/tookojad/');
    await page.goto(SITE + hrefEt, { waitUntil: 'networkidle' });
    ok('C: et perfil - continua "Tallinn"', /Tallinn/.test(await page.title()) && !/Таллинн/.test(await page.evaluate(() => document.body.innerText)), await page.title());
    await ctx.close();
  }
  await browser.close();
} catch (e) {
  falhas++;
  console.log('FALHA excecao', e.stack || e.message);
} finally {
  await browser?.close().catch(() => {});
  for (const id of contas) {
    const { data: emgs } = await admin.from('emergencias').select('id').eq('profile_id', id);
    const { data: sols } = await admin.from('solicitacoes').select('id').eq('cliente_id', id);
    for (const e of emgs || []) {
      for (const t of ['emergencia_outro_veiculo', 'emergencia_fotos', 'emergencia_mensagens', 'emergencia_oficinas_notificadas']) await admin.from(t).delete().eq('emergencia_id', e.id);
      await admin.from('notificacoes').delete().eq('dados->>emergencia_id', e.id);
      await admin.from('emergencias').update({ solicitacao_id: null }).eq('id', e.id);
    }
    for (const s of sols || []) {
      for (const t of ['solicitacao_fotos', 'mensagens', 'orcamentos']) await admin.from(t).delete().eq('solicitacao_id', s.id);
      await admin.from('notificacoes').delete().eq('dados->>solicitacao_id', s.id);
      await admin.from('solicitacoes').delete().eq('id', s.id);
    }
    for (const e of emgs || []) await admin.from('emergencias').delete().eq('id', e.id);
    await admin.from('veiculos').delete().eq('profile_id', id);
    await admin.from('pedidos_pendentes').delete().eq('user_id', id);
    await admin.from('notificacoes').delete().eq('profile_id', id);
    await admin.from('profiles').delete().eq('id', id);
    await admin.auth.admin.deleteUser(id).catch(() => {});
  }
  console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTUDO OK');
}
