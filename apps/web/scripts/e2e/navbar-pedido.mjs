// "Kusi hinda / Узнать цену" no cabecalho da pagina do pedido (analise desistencia_ru_2911):
// ali nao e mais link (marcador da pagina atual) - utm fica na URL e o Voltar segue normal;
// nas outras paginas continua link que funciona. Chromium computador + WebKit iPhone.
// Uso: SITE=http://localhost:3140 node scripts/e2e/navbar-pedido.mjs
import path from 'node:path';
import { chromium, webkit, devices } from 'playwright-core';

// mesmos navegadores dos outros e2e (acesso-oficinas-lib.mjs)
const EXE = new Map([[chromium, path.join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1223/chrome-win64/chrome.exe')], [webkit, path.join(process.env.LOCALAPPDATA, 'ms-playwright/webkit-2388/Playwright.exe')]]);

const SITE = process.env.SITE || 'http://localhost:3140';
let ok = 0, falha = 0;
const conf = (cond, msg) => { if (cond) { ok++; console.log('  ok  ', msg); } else { falha++; console.log('  FALHA', msg); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function rodar(nome, tipo, opcoes, computador) {
  console.log(`\n== ${nome}`);
  const nav = await tipo.launch({ executablePath: EXE.get(tipo) });
  const ctx = await nav.newContext(opcoes);
  await ctx.addInitScript(() => { try { localStorage.setItem('bipfix_cookie_consent', 'denied'); } catch {} });
  const page = await ctx.newPage();
  const erros = [];
  // WebKit acusa como erro o fetch do catalogo cortado ao sair da pagina (Voltar no meio do carregamento);
  // o FipeAutocomplete ja trata (catch) - nao e falha deste teste
  page.on('pageerror', (e) => { if (!/vehicle-catalog.*access control checks/.test(String(e))) erros.push(String(e)); });

  for (const [home, pedido, rotulo] of [['/ee/ru', '/ee/ru/zayavka', 'Узнать цену'], ['/ee/et', '/ee/et/paring', 'Küsi hinda']]) {
    // 1) home: link funciona
    await page.goto(SITE + home, { waitUntil: 'networkidle' });
    const linkHome = page.locator(`nav a[href="${pedido}"]:visible`).first();
    conf(await linkHome.count() === 1, `${home}: "${rotulo}" e link visivel no cabecalho`);
    await linkHome.click();
    await page.waitForURL((u) => u.pathname === pedido, { timeout: 15000 }).catch(() => {});
    conf(new URL(page.url()).pathname === pedido, `${home}: clicar leva a ${pedido}`);

    // 2) pedido com utm: nao e link, clique nao navega, Voltar normal
    await page.goto(SITE + home, { waitUntil: 'networkidle' });
    await page.goto(SITE + pedido + '?utm_source=x&gclid=abc', { waitUntil: 'networkidle' });
    const hist0 = await page.evaluate(() => history.length);
    conf(await page.locator(`nav a[href^="${pedido}"]:not([hreflang]):visible`).count() === 0, `${pedido}: nenhum link visivel para a propria pagina no cabecalho`);
    const marcador = page.locator('[data-testid="nav-pagina-atual"]:visible');
    if (computador) {
      conf(await marcador.count() === 1, `${pedido}: marcador da pagina atual visivel`);
      conf(await marcador.getAttribute('aria-current') === 'page', `${pedido}: aria-current="page"`);
      conf((await marcador.innerText()).includes(rotulo), `${pedido}: texto "${rotulo}" mantido`);
      conf(await marcador.evaluate((el) => getComputedStyle(el).cursor) === 'default', `${pedido}: cursor normal`);
      await marcador.click();
      await sleep(1200);
    } else {
      conf(await marcador.count() === 0, `${pedido}: celular sem o item no cabecalho (barra de baixo some no pedido)`);
    }
    const u = new URL(page.url());
    conf(u.searchParams.get('utm_source') === 'x' && u.searchParams.get('gclid') === 'abc', `${pedido}: utm/gclid ficam na URL`);
    conf(await page.evaluate(() => history.length) === hist0, `${pedido}: historico sem entrada nova`);
    await page.goBack({ waitUntil: 'networkidle' });
    await sleep(500);
    conf(new URL(page.url()).pathname === home, `${pedido}: Voltar leva a ${home} (foi a ${new URL(page.url()).pathname})`);
  }
  conf(erros.length === 0, `sem erros de JS ${erros.join(' | ')}`);
  await nav.close();
}

await rodar('Chromium computador 1366x900', chromium, { viewport: { width: 1366, height: 900 } }, true);
await rodar('WebKit iPhone 13', webkit, { ...devices['iPhone 13'] }, false);
console.log(`\n${ok} ok / ${falha} falha`);
process.exit(falha ? 1 : 0);
