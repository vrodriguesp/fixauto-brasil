// Idioma da CONTA x idioma da URL (pendencia 29/11): abrir /ee/et logado so muda a lingua da pagina; o idioma
// salvo no perfil (e-mails, SMS, push) so muda quando a pessoa ESCOLHE no seletor. Conta propria @example.test
// com idioma ru, navegador em russo (aparece a sugestao "Открыть на русском" no /ee/et). Apaga tudo no fim.
//   SITE=http://localhost:3105 node idioma-conta-url.mjs <apps/web/.env.local>
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
const req = createRequire(import.meta.url);
const { createClient } = req('@supabase/supabase-js');
const { chromium } = req('playwright-core');
const env = Object.fromEntries(fs.readFileSync(process.argv[2], 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#'))
  .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]));
if (!/localhost|127.0.0.1/.test(env.NEXT_PUBLIC_SUPABASE_URL || '')) throw new Error('TESTE LOCAL: o banco configurado nao e o local');
const SITE = process.env.SITE || 'http://localhost:3105';
if (!/localhost|127.0.0.1/.test(SITE)) throw new Error('TESTE LOCAL: SITE nao e local');
const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

let ok = 0, falhas = 0;
const confere = (nome, cond, extra = '') => { if (cond) ok++; else falhas++; console.log(`${cond ? 'ok   ' : 'FALHA'} ${nome}${extra ? ' - ' + String(extra).slice(0, 200) : ''}`); };
const tag = crypto.randomBytes(3).toString('hex');
const email = `idioma-url-${tag}@example.test`;
const senha = `IdiomaUrl${tag}Senha1`;
let uid = null;
const idiomaDaConta = async () => (await admin.from('profiles').select('idioma').eq('id', uid).single()).data?.idioma;

let browser;
try {
  const { data } = await admin.auth.admin.createUser({ email, password: senha, email_confirm: true });
  uid = data.user.id;
  await admin.from('profiles').upsert({ id: uid, tipo: 'cliente', nome: 'TESTE IDIOMA URL', email, idioma: 'ru', senha_definida: true });

  browser = await chromium.launch({ executablePath: path.join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1223/chrome-win64/chrome.exe') });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ru-RU' });
  await ctx.addInitScript(() => { try { localStorage.setItem('bipfix_cookie_consent', 'denied'); } catch {} });
  const page = await ctx.newPage();
  // entra pelo site em russo (a lingua da conta)
  await page.goto(`${SITE}/ee/ru/login`, { waitUntil: 'networkidle' });
  await page.fill('input[type=email]', email);
  await page.fill('input[type=password]', senha);
  await page.click('button[type=submit]');
  await page.waitForURL(/cliente/, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(1500);
  confere('login ok (painel do cliente)', /cliente/.test(page.url()), page.url());
  confere('conta continua ru depois do login', (await idiomaDaConta()) === 'ru');

  // visita /ee/et (home e painel) logado: a pagina fica em estoniano, a conta NAO muda
  for (const caminho of ['/ee/et', '/ee/et/cliente/dashboard', '/ee/en/cliente/dashboard']) {
    await page.goto(`${SITE}${caminho}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(2500);
    const lang = await page.getAttribute('html', 'lang');
    confere(`${caminho}: pagina na lingua da URL (html lang=${lang})`, lang?.startsWith(caminho.split('/')[2]));
    confere(`${caminho}: conta continua ru`, (await idiomaDaConta()) === 'ru', await idiomaDaConta());
  }

  // fechar a sugestao de idioma ("Открыть на русском" x) no /ee/et nao e escolher estoniano para a conta
  await page.goto(`${SITE}/ee/et`, { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.removeItem('bipfix_sugestao_idioma_fechada'); } catch {} });
  await page.reload({ waitUntil: 'networkidle' });
  const fechar = page.getByRole('button', { name: 'Закрыть' });
  const temSugestao = (await fechar.count()) > 0;
  confere('/ee/et com navegador em russo mostra a sugestao', temSugestao);
  if (temSugestao) { await fechar.first().click(); await page.waitForTimeout(2000); }
  confere('fechar a sugestao: conta continua ru', (await idiomaDaConta()) === 'ru', await idiomaDaConta());

  // escolha EXPLICITA no seletor: a conta muda
  await page.goto(`${SITE}/ee/ru/cliente/dashboard`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  await page.locator('button[aria-haspopup="true"]').filter({ has: page.locator('span', { hasText: /^RU$/ }) }).first().click();
  await page.locator('a[hreflang="et-EE"]:visible').first().click();
  await page.waitForURL(/\/ee\/et\//, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(2000);
  confere('seletor RU -> ET: pagina em /ee/et', /\/ee\/et\//.test(page.url()), page.url());
  confere('seletor RU -> ET: conta passa a et', (await idiomaDaConta()) === 'et', await idiomaDaConta());
  // e abrir /ee/ru de novo (link) nao volta a conta para ru
  await page.goto(`${SITE}/ee/ru/cliente/dashboard`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(2500);
  confere('depois, abrir /ee/ru por link: conta continua et', (await idiomaDaConta()) === 'et', await idiomaDaConta());
} catch (e) {
  falhas++; console.log('FALHA execucao -', e.message);
} finally {
  await browser?.close().catch(() => {});
  if (uid) { await admin.from('profiles').delete().eq('id', uid); await admin.auth.admin.deleteUser(uid); }
  console.log(`\n${ok} ok, ${falhas} falha(s)`);
  process.exit(falhas ? 1 : 0);
}
