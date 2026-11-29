// E2E LOCAL do "esqueci a senha" (dono 29/11, ponto 9: "algumas oficinas nao vao lembrar a senha"). So banco local e
// e-mails na pasta de teste (EMAIL_PASTA_TESTE) - nada real. Perfil de celular (WebKit iPhone 13 ou Chromium Pixel 7).
//  A motorista ET pelo APP: Unustasid parooli? -> e-mail -> link (site, /ee/et/reset-password, sem slug em portugues)
//    -> senha nova -> entra no app com ela; o mesmo link de novo = "vencido ou ja usado" + botao que abre o recuperar
//  B motorista RU pelo APP (app em russo, link /ee/ru/...)
//  C dona de oficina ET pelo SITE (login -> Unustasin parooli) -> link -> senha nova -> entra no APP da oficina
//  D oficina criada pelo admin (senha que ninguem sabe, senha_definida=false, idioma RU) pelo SITE em russo -> entra no app
//  E pedido repetido do mesmo e-mail (app e site): mensagem "ja enviamos ha pouco", nada de "enviado" falso
//  F limite por IP (10/h): mensagem "tentativas demais" (no fim, porque trava o IP ate reiniciar o servidor)
//   SITE=http://localhost:3104 APP=http://localhost:8098 node senha-2911.mjs <apps/web/.env.local> [webkit|chromium]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const req = createRequire(import.meta.url);
const { createClient } = req('@supabase/supabase-js');
const { webkit, chromium, devices } = req('playwright-core');
const env = Object.fromEntries(fs.readFileSync(process.argv[2], 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#'))
  .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]));
if (!/localhost|127.0.0.1/.test(env.NEXT_PUBLIC_SUPABASE_URL || '')) throw new Error('NAO E O BANCO LOCAL');
const PASTA = env.EMAIL_PASTA_TESTE; if (!PASTA) throw new Error('sem EMAIL_PASTA_TESTE: os e-mails sairiam de verdade');
const SITE = process.env.SITE || 'http://localhost:3104';
const APP = process.env.APP || 'http://localhost:8098';
const MOTOR = process.argv[3] === 'chromium' ? 'chromium' : 'webkit';
const OUT = `C:/Users/vitor/Documents/Sites - Progetos/fixauto-brasil/Documentos/Analises/app_ciclo_2026-11-28/fix_app/senha-2911/${MOTOR}`;
fs.mkdirSync(OUT, { recursive: true });
const MOB = path.resolve('../../../mobile/i18n/locales');
const J = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const APPT = { et: { ...J(`${MOB}/et.json`), fixApp: J(`${MOB}/fixApp/et.json`) }, ru: { ...J(`${MOB}/ru.json`), fixApp: J(`${MOB}/fixApp/ru.json`) } };
const WEBT = { et: { ...J('../../messages/et.json'), ...J('../../messages/et.auth.json') }, ru: { ...J('../../messages/ru.json'), ...J('../../messages/ru.auth.json') } };
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const anon = () => createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
let ok = 0, falhas = 0;
const confere = (n, c, x = '') => { if (c) ok++; else falhas++; console.log(`${c ? 'ok   ' : 'FALHA'} [${MOTOR}] ${n}${!c && x !== '' ? ' - ' + String(x).slice(0, 240) : ''}`); };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- contas temporarias ----------
const tag = Date.now().toString().slice(-6);
const criadas = [];
async function conta({ email, idioma, tipo, oficina = false, semSenha = false, termos = true }) {
  const senha = semSenha ? `Aleat-${Math.random().toString(36).slice(2)}-${tag}` : `Antiga-${tag}`;
  const { data, error } = await sb.auth.admin.createUser({ email, password: senha, email_confirm: true });
  if (error) throw new Error(error.message);
  const id = data.user.id; criadas.push(id);
  const { error: eP } = await sb.from('profiles').upsert({ id, email, tipo, nome: `Senha ${idioma.toUpperCase()}`, idioma, ativo: true, senha_definida: !semSenha, conta_teste: false, ...(termos ? { termos_aceitos_em: new Date().toISOString() } : {}) });
  if (eP) throw new Error('perfil ' + eP.message);
  if (oficina) {
    const { error: eO } = await sb.from('oficinas').insert({ profile_id: id, nome_fantasia: `[SENHA ${tag}] Töökoda`, endereco: 'Tallinn', cidade: 'Tallinn', estado: 'Harju', cep: '10111', latitude: 59.43, longitude: 24.75, pais: 'EE', ativa: true });
    if (eO) console.log('(oficina:', eO.message, ')');
  }
  return { id, email, senha, idioma };
}
const A = await conta({ email: `senha-et-${tag}@example.test`, idioma: 'et', tipo: 'cliente' });
const B = await conta({ email: `senha-ru-${tag}@example.test`, idioma: 'ru', tipo: 'cliente' });
const C = await conta({ email: `senha-dona-${tag}@example.test`, idioma: 'et', tipo: 'oficina', oficina: true });
const D = await conta({ email: `senha-admin-${tag}@example.test`, idioma: 'ru', tipo: 'oficina', oficina: true, semSenha: true, termos: false });

// e-mail mais novo para o endereco (pasta de teste), espera ate 15 s
async function emailDe(endereco, depois) {
  const nome = endereco.replace(/[^a-z0-9@._-]/gi, '_');
  for (let i = 0; i < 30; i++) {
    const fs_ = fs.readdirSync(PASTA).filter((f) => f.endsWith(`_${nome}.html`) && Number(f.split('_')[0]) >= depois).sort();
    if (fs_.length) return { n: fs_.length, html: fs.readFileSync(`${PASTA}/${fs_[fs_.length - 1]}`, 'utf8') };
    await espera(500);
  }
  return { n: 0, html: '' };
}
const linkDoEmail = (html) => (html.match(/href="([^"]*reset-password[^"]*)"/) || [])[1]?.replace(/&amp;/g, '&') || '';
const quantosEmails = (endereco, depois) => fs.readdirSync(PASTA).filter((f) => f.endsWith(`_${endereco.replace(/[^a-z0-9@._-]/gi, '_')}.html`) && Number(f.split('_')[0]) >= depois).length;

const motor = MOTOR === 'chromium' ? chromium : webkit;
const perfil = MOTOR === 'chromium' ? devices['Pixel 7'] : devices['iPhone 13'];
const browser = await motor.launch(MOTOR === 'chromium' ? { executablePath: path.join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1223/chrome-win64/chrome.exe') } : {});
const nova = async (lang) => {
  const c = await browser.newContext({ ...perfil, locale: lang === 'ru' ? 'ru-RU' : 'et-EE', timezoneId: 'Europe/Tallinn' });
  // o build aponta NEXT_PUBLIC_SITE_URL para :3100 (o servidor compartilhado, que o teste nao toca): o link do e-mail e
  // aberto no :3104 com o MESMO caminho
  await c.route('http://localhost:3100/**', (r) => r.abort());
  await c.addInitScript(() => { try { localStorage.setItem('bipfix_cookie_consent', 'denied'); } catch {} });
  const p = await c.newPage(); p.erros = []; p.on('pageerror', (e) => p.erros.push(e.message)); return { c, p };
};
const visivel = (loc) => loc.locator('visible=true');

// ---------- app: pedir o link ----------
async function pedirNoApp(p, conta_, lang) {
  const T = APPT[lang];
  await p.goto(APP, { waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
  await visivel(p.getByText(T.auth.esqueciSenha, { exact: true })).first().click(); await p.waitForTimeout(1200);
  await visivel(p.getByLabel(T.auth.email, { exact: true })).first().fill(conta_.email);
  await visivel(p.getByText(T.common.enviar, { exact: true })).last().click(); await p.waitForTimeout(2500);
  return (await p.getByTestId('esqueci-enviado').innerText().catch(() => '')) || (await p.getByTestId('esqueci-limite').innerText().catch(() => ''));
}
async function entrarNoApp(p, conta_, senha, lang) {
  const T = APPT[lang];
  await p.goto(APP, { waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
  await visivel(p.getByLabel(T.auth.email, { exact: true })).first().fill(conta_.email);
  await visivel(p.getByLabel(T.auth.senha, { exact: true })).first().fill(senha);
  await visivel(p.getByText(T.auth.entrar, { exact: true })).last().click(); await p.waitForTimeout(6000);
  return p.locator('body').innerText();
}
// ---------- site: abrir o link e gravar a senha nova ----------
async function trocarNoSite(p, link, senha, lang) {
  const T = WEBT[lang];
  await p.goto(link.replace(/^https?:\/\/[^/]+/, SITE), { waitUntil: 'networkidle' }); await p.waitForTimeout(3000);
  const url = p.url();
  await p.locator('#c1fd9-1').fill(senha); await p.locator('#c1fd9-2').fill(senha);
  // conta sem os termos aceitos (criada pelo admin): a pagina pede o aceite junto
  const termos = p.locator('input[type="checkbox"]');
  p.pediuTermos = (await termos.count()) > 0;
  if (p.pediuTermos) await termos.first().check();
  await p.getByRole('button', { name: T.resetPassword.salvarNovaSenha }).click(); await p.waitForTimeout(2500);
  const fim = await p.getByTestId('reset-pode-app').innerText().catch(() => '');
  return { url, fim };
}
const semPortugues = (u) => !/\/(br\/pt|pt\/pt)\/|redefinir|senha|esqueci|cliente\/orcamentos/.test(new URL(u).pathname);

try {
  // ===== A: motorista ET pelo app =====
  {
    const { c, p } = await nova('et');
    const t0 = Date.now() - 1000;
    const tela = await pedirNoApp(p, A, 'et');
    confere('A app ET: "Unustasid parooli?" -> envio confirmado (com a dica da pasta de spam)', tela.includes(APPT.et.auth.linkEnviado) && tela.includes(APPT.et.fixApp.senhaSpam), tela);
    await p.screenshot({ path: `${OUT}/A1-app-enviado.jpg`, type: 'jpeg', quality: 55 });
    const em = await emailDe(A.email, t0);
    const link = linkDoEmail(em.html);
    confere('A e-mail na pasta de teste, em estoniano', em.n === 1 && /Parool|parool/.test(em.html), em.html.slice(0, 200));
    confere('A link abre /ee/et/reset-password (sem slug em portugues, com token)', /\/ee\/et\/reset-password\?token_hash=.+&type=recovery$/.test(link) && semPortugues(link), link);
    // E: mesmo e-mail de novo (app) -> "ja enviamos ha pouco", e nenhum e-mail a mais
    await p.goto(APP, { waitUntil: 'networkidle' });
    const tela2 = await pedirNoApp(p, A, 'et');
    confere('E app ET: pedido repetido -> "Saatsime sellele aadressile lingi just äsja..."', tela2.includes(APPT.et.fixApp.senhaJaEnviada), tela2);
    await p.screenshot({ path: `${OUT}/E1-app-ja-enviado.jpg`, type: 'jpeg', quality: 55 });
    confere('E nenhum e-mail a mais', quantosEmails(A.email, t0) === 1);
    // abre o link no "celular" (outro contexto = navegador do telefone, app instalado ou nao: o link e do site)
    const { c: c2, p: s } = await nova('et');
    const nova1 = `Nova-${tag}-a`;
    const r = await trocarNoSite(s, link, nova1, 'et');
    confere('A link abriu a pagina "Uus parool" no idioma certo', /\/ee\/et\/reset-password/.test(r.url), r.url);
    confere('A senha gravada: "Nüüd saad uue parooliga sisse logida ka BipFixi äpis."', r.fim.includes(WEBT.et.resetPassword.podeEntrarApp), r.fim);
    await s.screenshot({ path: `${OUT}/A2-site-senha-nova.jpg`, type: 'jpeg', quality: 55 });
    // o mesmo link de novo: vencido/usado -> mensagem clara + botao que abre o "recuperar a senha"
    const { c: c3, p: s3 } = await nova('et');
    await s3.goto(link.replace(/^https?:\/\/[^/]+/, SITE), { waitUntil: 'networkidle' }); await s3.waitForTimeout(4000);
    const inv = await s3.getByTestId('reset-link-invalido').innerText().catch(() => '');
    confere('A link ja usado: "See link on aegunud või juba kasutatud." + "Küsi uus link"', inv.includes(WEBT.et.resetPassword.linkExpirado) && inv.includes(WEBT.et.resetPassword.solicitarNovo), inv);
    await s3.screenshot({ path: `${OUT}/A3-link-usado.jpg`, type: 'jpeg', quality: 55 });
    await s3.getByTestId('reset-pedir-novo').click(); await s3.waitForTimeout(3000);
    const abriu = await s3.getByRole('button', { name: WEBT.et.login.enviarLinkRecuperacao }).count();
    confere('A "Küsi uus link" abre o login JA em "Taasta parool"', abriu === 1 && /login|logi/.test(s3.url()), s3.url());
    // link vencido de verdade (token invalido)
    await s3.goto(`${SITE}/ee/et/reset-password?token_hash=pg_vencido_${tag}&type=recovery`, { waitUntil: 'networkidle' }); await s3.waitForTimeout(4000);
    confere('A link vencido/invalido: mesma mensagem clara', await s3.getByTestId('reset-link-invalido').count() === 1);
    // durante a verificacao NAO aparece mais "link vencido"
    const { error: eL } = await anon().auth.signInWithPassword({ email: A.email, password: A.senha });
    confere('A senha antiga nao entra mais', !!eL);
    const corpo = await entrarNoApp(p, A, nova1, 'et');
    confere('A entra no APP com a senha nova', corpo.includes('Tere') && !corpo.includes(APPT.et.auth.esqueciSenha), corpo.slice(0, 120));
    confere('A sem erro de pagina', p.erros.length + s.erros.length + s3.erros.length === 0, [...p.erros, ...s.erros, ...s3.erros].join(' | '));
    await c.close(); await c2.close(); await c3.close();
  }
  // ===== B: motorista RU pelo app =====
  {
    const { c, p } = await nova('ru');
    const t0 = Date.now() - 1000;
    const tela = await pedirNoApp(p, B, 'ru');
    confere('B app RU: "Забыли пароль?" -> envio confirmado em russo', tela.includes(APPT.ru.auth.linkEnviado) && tela.includes(APPT.ru.fixApp.senhaSpam), tela);
    const em = await emailDe(B.email, t0);
    const link = linkDoEmail(em.html);
    confere('B e-mail em russo, link /ee/ru/reset-password', /[а-яА-Я]/.test(em.html) && /\/ee\/ru\/reset-password\?token_hash=/.test(link) && semPortugues(link), link);
    const { c: c2, p: s } = await nova('ru');
    const r = await trocarNoSite(s, link, `Nova-${tag}-b`, 'ru');
    confere('B senha gravada (pagina em russo)', r.fim.includes(WEBT.ru.resetPassword.podeEntrarApp), r.fim);
    await s.screenshot({ path: `${OUT}/B-site-ru.jpg`, type: 'jpeg', quality: 55 });
    const corpo = await entrarNoApp(p, B, `Nova-${tag}-b`, 'ru');
    confere('B entra no APP (RU) com a senha nova', !corpo.includes(APPT.ru.auth.esqueciSenha) && corpo.length > 50, corpo.slice(0, 120));
    await c.close(); await c2.close();
  }
  // ===== C: dona de oficina ET pelo site, entra no app da oficina =====
  async function pedirNoSite(s, conta_, lang) {
    const T = WEBT[lang];
    await s.goto(`${SITE}/ee/${lang}/login`, { waitUntil: 'networkidle' }); await s.waitForTimeout(1500);
    await s.getByText(T.login.esqueciSenha, { exact: true }).first().click(); await s.waitForTimeout(500);
    await s.locator('#c0862-1').fill(conta_.email);
    await s.getByRole('button', { name: T.login.enviarLinkRecuperacao }).click(); await s.waitForTimeout(2500);
    return { enviado: await s.getByTestId('esqueci-enviado').innerText().catch(() => ''), ja: await s.getByTestId('esqueci-ja-enviado').innerText().catch(() => ''), erro: await s.locator('[role="alert"]').allInnerTexts().catch(() => []) };
  }
  {
    const { c, p: s } = await nova('et');
    const t0 = Date.now() - 1000;
    const r1 = await pedirNoSite(s, C, 'et');
    confere('C site ET (oficina): "Unustasin parooli" -> enviado', r1.enviado.includes(WEBT.et.login.senhaEnviadaTitulo) || r1.enviado.length > 20, JSON.stringify(r1));
    await s.screenshot({ path: `${OUT}/C1-site-enviado.jpg`, type: 'jpeg', quality: 55 });
    const r2 = await pedirNoSite(s, C, 'et');
    confere('E site: pedido repetido -> "ja enviamos ha pouco"', r2.ja.includes(WEBT.et.login.esqueciJaEnviado), JSON.stringify(r2));
    await s.screenshot({ path: `${OUT}/E2-site-ja-enviado.jpg`, type: 'jpeg', quality: 55 });
    const em = await emailDe(C.email, t0);
    const link = linkDoEmail(em.html);
    confere('C 1 e-mail so, link /ee/et/reset-password', quantosEmails(C.email, t0) === 1 && /\/ee\/et\/reset-password\?token_hash=/.test(link), link);
    const { c: c2, p: s2 } = await nova('et');
    const r = await trocarNoSite(s2, link, `Nova-${tag}-c`, 'et');
    confere('C senha nova gravada', r.fim.length > 10, r.fim);
    const { c: c3, p } = await nova('et');
    const corpo = await entrarNoApp(p, C, `Nova-${tag}-c`, 'et');
    confere('C dona entra no APP da oficina com a senha nova', !corpo.includes(APPT.et.auth.esqueciSenha) && corpo.length > 50, corpo.slice(0, 150));
    await p.screenshot({ path: `${OUT}/C2-app-oficina.jpg`, type: 'jpeg', quality: 55 });
    await c.close(); await c2.close(); await c3.close();
  }
  // ===== D: oficina criada pelo admin (ninguem sabe a senha, senha_definida=false), em russo =====
  {
    const { c, p: s } = await nova('ru');
    const t0 = Date.now() - 1000;
    const r1 = await pedirNoSite(s, D, 'ru');
    confere('D site RU: conta sem senha conhecida pede o link', r1.enviado.length > 20, JSON.stringify(r1));
    const em = await emailDe(D.email, t0);
    const link = linkDoEmail(em.html);
    confere('D e-mail em russo, link /ee/ru/reset-password', /\/ee\/ru\/reset-password\?token_hash=/.test(link), link);
    const { c: c2, p: s2 } = await nova('ru');
    const r = await trocarNoSite(s2, link, `Nova-${tag}-d`, 'ru');
    confere('D senha definida (com o aceite dos termos na mesma tela)', r.fim.length > 10 && s2.pediuTermos === true, r.fim);
    await espera(1000);
    const { data: pf } = await sb.from('profiles').select('senha_definida').eq('id', D.id).single();
    confere('D profiles.senha_definida virou true (nao pede "crie a senha" de novo)', pf?.senha_definida === true, JSON.stringify(pf));
    const { c: c3, p } = await nova('ru');
    const corpo = await entrarNoApp(p, D, `Nova-${tag}-d`, 'ru');
    confere('D entra no APP da oficina (RU) com a senha nova', !corpo.includes(APPT.ru.auth.esqueciSenha) && corpo.length > 50, corpo.slice(0, 150));
    await c.close(); await c2.close(); await c3.close();
  }
  // ===== F: limite por IP (10 por hora) =====
  {
    for (let i = 0; i < 12; i++) await fetch(`${SITE}/api/esqueci-senha`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: `ninguem-${tag}-${i}@example.test` }) });
    const { c, p } = await nova('et');
    const tela = await pedirNoApp(p, { email: `outro-${tag}@example.test` }, 'et');
    confere('F app: tentativas demais -> "Liiga palju katseid. Proovi hiljem uuesti."', tela.includes(APPT.et.fixApp.senhaLimite), tela);
    await p.screenshot({ path: `${OUT}/F-app-limite.jpg`, type: 'jpeg', quality: 55 });
    const { c: c2, p: s } = await nova('ru');
    const r = await pedirNoSite(s, { email: `outro2-${tag}@example.test` }, 'ru');
    confere('F site RU: tentativas demais -> mensagem em russo', r.erro.some((x) => x.includes(WEBT.ru.login.esqueciLimite)), JSON.stringify(r));
    await c.close(); await c2.close();
  }
} catch (e) { falhas++; console.log('FALHA execucao', e.message); } finally {
  await browser.close();
  for (const id of criadas) {
    await sb.from('oficinas').delete().eq('profile_id', id);
    await sb.from('profiles').delete().eq('id', id);
    await sb.auth.admin.deleteUser(id).catch(() => {});
  }
}
console.log(`\n${ok} ok, ${falhas} falha(s)`);
process.exit(falhas ? 1 : 0);
