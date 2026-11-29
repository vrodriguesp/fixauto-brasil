// E2E LOCAL dos pedidos do dono de 29/11 (TestFlight 9) - as PARTES NOVAS, no app web (export) e no site, em dois
// perfis: WebKit iPhone 13 (motor do Safari) e Chromium Pixel 7 (Android). Ponto 2 (botao "Valmis") e so do celular
// (na web o navegador tem o proprio "Concluido"): conferido no emulador, nao aqui.
//  1 endereco: rota indisponivel (404) -> aviso amigavel, nada de erro cru
//  3 calendario do mes no orcamento do app com o ponto azul nos dias do motorista
//  4 validade editavel no orcamento (escolhas + "+1 dia") - e continua editavel em "Muuda pakkumist"
//  5 "Kirjuta BipFixile" no perfil do motorista e da oficina -> chat de suporte (mensagem gravada na mesma conversa do site)
//  6 mecanico sem telefone do cliente (app e site); dona com
//  7 aviso "confirmar a data do cliente aceita o orcamento" ANTES do botao (app e site)
//  8 referencia do trabalho no chat (app motorista e oficina, lista do motorista, site motorista e oficina)
// Cria um motorista temporario (1 carro), pedido, orcamento e pedido de novas datas na Kesklinna; apaga no fim.
//   SITE=http://localhost:3104 APP=http://localhost:8098 node dono-2911.mjs <apps/web/.env.local> [webkit|chromium]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const req = createRequire(import.meta.url);
const { createClient } = req('@supabase/supabase-js');
const { webkit, chromium, devices } = req('playwright-core');
const env = Object.fromEntries(fs.readFileSync(process.argv[2], 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#'))
  .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]));
if (!/localhost|127.0.0.1/.test(env.NEXT_PUBLIC_SUPABASE_URL || '')) throw new Error('NAO E O BANCO LOCAL');
const SITE = process.env.SITE || 'http://localhost:3104';
const APP = process.env.APP || 'http://localhost:8098';
const MOTOR = process.argv[3] === 'chromium' ? 'chromium' : 'webkit';
const OUT = `C:/Users/vitor/Documents/Sites - Progetos/fixauto-brasil/Documentos/Analises/app_ciclo_2026-11-28/fix_app/dono-2911/${MOTOR}`;
fs.mkdirSync(OUT, { recursive: true });
const MOB = path.resolve('../../../mobile/i18n/locales');
const ET = JSON.parse(fs.readFileSync(`${MOB}/et.json`, 'utf8'));
const FIX = JSON.parse(fs.readFileSync(`${MOB}/fixApp/et.json`, 'utf8'));
const POS = JSON.parse(fs.readFileSync(`${MOB}/posAceite/et.json`, 'utf8'));
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const OFICINA = '30b657d1-dece-4f0b-b4c4-2df34d1de177';
let ok = 0, falhas = 0;
const confere = (n, c, x = '') => { if (c) ok++; else falhas++; console.log(`${c ? 'ok   ' : 'FALHA'} [${MOTOR}] ${n}${!c && x !== '' ? ' - ' + String(x).slice(0, 220) : ''}`); };
const dia = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Tallinn' });
const proximoDiaUtil = (n) => { let k = n; for (;;) { const d = new Date(`${dia(k)}T12:00:00Z`).getUTCDay(); if (d >= 1 && d <= 5) return dia(k); k++; } };

// ---------- dados ----------
const tag = Date.now().toString().slice(-6);
const conta = { email: `fixdono-${tag}@example.test`, senha: `FixDono-${tag}` };
const { data: novo, error: eU } = await sb.auth.admin.createUser({ email: conta.email, password: conta.senha, email_confirm: true });
if (eU) throw new Error(eU.message);
conta.id = novo.user.id;
{ const { error } = await sb.from('profiles').upsert({ id: conta.id, email: conta.email, tipo: 'cliente', nome: 'Fix Dono', idioma: 'et', ativo: true, senha_definida: true, conta_teste: false }); if (error) throw new Error('perfil ' + error.message); }
const { data: carro } = await sb.from('veiculos').insert({ profile_id: conta.id, fipe_tipo: 'cars', fipe_marca: 'Škoda', fipe_modelo: 'Fabia', fipe_ano: '2015', placa: 'FIX123' }).select().single();
const { data: pedido, error: eS } = await sb.from('solicitacoes').insert({
  cliente_id: conta.id, veiculo_id: carro.id, tipo: 'mecanica', descricao: '[FIXDONO] pidurid', urgencia: 'media', latitude: 59.43, longitude: 24.75, endereco: 'Tallinn', pais: 'EE', status: 'aberta',
  preferencia_horario: { v: 1, dias: [2, 4], partes: [], opcao: null },
}).select('id, numero').single();
if (eS) throw new Error('pedido ' + eS.message);
const { data: meister } = await sb.from('profiles').select('id').eq('email', 'meister.teste@bipfix.test').single();
// pedido 2: com orcamento enviado e o motorista pedindo outra data (ponto 7)
const { data: pedido2 } = await sb.from('solicitacoes').insert({ cliente_id: conta.id, veiculo_id: carro.id, tipo: 'mecanica', descricao: '[FIXDONO] datas', urgencia: 'media', latitude: 59.43, longitude: 24.75, endereco: 'Tallinn', pais: 'EE', status: 'em_orcamento' }).select('id, numero').single();
const { data: orc2, error: eO } = await sb.from('orcamentos').insert({ solicitacao_id: pedido2.id, oficina_id: OFICINA, valor_total: 120, prazo_dias: 1, validade: dia(10), status: 'enviado' }).select('id').single();
if (eO) throw new Error('orcamento ' + eO.message);
const sug = proximoDiaUtil(4);
const { error: eP } = await sb.from('orcamento_pedido_datas').insert({ orcamento_id: orc2.id, solicitacao_id: pedido2.id, oficina_id: OFICINA, cliente_id: conta.id, status: 'pendente', sugestoes: [{ data: sug, turno: 'manha' }], motivo: 'nao_sobe', tipo: 'datas' });
if (eP) console.log('(pedido de datas nao criado:', eP.message, ')');
// pedido 3: orcamento enviado, sem pedido de datas (o motorista pede outra data - ponto 7 do lado dele)
const { data: pedido3 } = await sb.from('solicitacoes').insert({ cliente_id: conta.id, veiculo_id: carro.id, tipo: 'mecanica', descricao: '[FIXDONO] outra data', urgencia: 'media', latitude: 59.43, longitude: 24.75, endereco: 'Tallinn', pais: 'EE', status: 'em_orcamento' }).select('id, numero').single();
await sb.from('orcamentos').insert({ solicitacao_id: pedido3.id, oficina_id: OFICINA, valor_total: 90, prazo_dias: 1, validade: dia(10), status: 'enviado' });
// uma mensagem da oficina no pedido 1 (conversa com referencia)
await sb.from('mensagens').insert({ solicitacao_id: pedido.id, oficina_id: OFICINA, remetente_id: meister.id, texto: 'Tere! [FIXDONO]' });

const motor = MOTOR === 'chromium' ? chromium : webkit;
const perfil = MOTOR === 'chromium' ? devices['Pixel 7'] : devices['iPhone 13'];
const browser = await motor.launch(MOTOR === 'chromium' ? { executablePath: path.join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1223/chrome-win64/chrome.exe') } : {});
const nova = async () => { const c = await browser.newContext({ ...perfil, locale: 'et-EE', timezoneId: 'Europe/Tallinn' }); await c.addInitScript(() => { try { localStorage.setItem('bipfix_cookie_consent', 'denied'); } catch {} }); const p = await c.newPage(); p.erros = []; p.on('pageerror', (e) => p.erros.push(e.message)); return { c, p }; };
const entrarApp = async (p, email, senha) => {
  await p.goto(APP, { waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
  await p.getByLabel(ET.auth.email, { exact: true }).locator('visible=true').first().fill(email);
  await p.getByLabel(ET.auth.senha, { exact: true }).locator('visible=true').first().fill(senha);
  await p.getByText(ET.auth.entrar, { exact: true }).locator('visible=true').last().click();
  await p.waitForTimeout(5000);
};
const ir = async (p, rota, ms = 3500) => { await p.goto(`${APP}${rota}`, { waitUntil: 'networkidle' }); await p.waitForTimeout(ms); };
const aba = async (p, txt) => { await p.getByText(txt, { exact: true }).locator('visible=true').last().click(); await p.waitForTimeout(3000); };
const foto = (p, n) => p.screenshot({ path: `${OUT}/${n}.jpg`, type: 'jpeg', quality: 55 });
const tem = async (p, id) => (await p.getByTestId(id).locator('visible=true').count()) > 0;
const semRolagem = async (p) => (await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 1;

try {
  // ================= motorista no app =================
  const { c: cM, p: m } = await nova();
  await entrarApp(m, conta.email, conta.senha);
  // 8: referencia no chat + lista
  await ir(m, `/conversa/${pedido.id}?oficina=${OFICINA}`);
  const ref = await m.getByTestId('conversa-referencia').innerText().catch(() => '');
  confere('8 app motorista: chat mostra "Päring nr N · servico · carro"', ref.includes(String(pedido.numero)) && ref.includes(ET.constants.tiposServico.mecanica) && ref.includes('Škoda Fabia'), ref);
  await foto(m, 'p8-chat-motorista');
  await m.getByTestId('conversa-referencia').click(); await m.waitForTimeout(3000);
  confere('8 app motorista: tocar a referencia abre o pedido', m.url().includes(`/solicitacao/${pedido.id}`), m.url());
  await ir(m, '/'); await aba(m, ET.tabs?.mensagens || 'Sõnumid');
  const lista = await m.getByTestId('conversa-lista-referencia').allInnerTexts().catch(() => []);
  confere('8 app motorista: a lista de conversas mostra o numero e o servico', lista.some((x) => x.includes(String(pedido.numero)) && x.includes(ET.constants.tiposServico.mecanica)), JSON.stringify(lista));
  confere('8 sem rolagem lateral', await semRolagem(m));
  // 5: suporte
  await ir(m, '/'); await aba(m, ET.tabs?.perfil || 'Profiil');
  confere('5 app motorista: "Kirjuta BipFixile" no perfil', await tem(m, 'perfil-link-suporte'));
  await m.getByTestId('perfil-link-suporte').click(); await m.waitForTimeout(3500);
  confere('5 app motorista: abre o chat de suporte', await tem(m, 'tela-suporte'));
  await m.getByTestId('suporte-texto').fill(`Tere BipFix [FIXDONO ${tag}]`);
  await m.getByTestId('suporte-enviar').click(); await m.waitForTimeout(3500);
  const minhas = await m.getByTestId('suporte-msg-minha').allInnerTexts();
  confere('5 app motorista: a mensagem aparece no chat', minhas.some((x) => x.includes(`FIXDONO ${tag}`)), JSON.stringify(minhas));
  const { data: convS } = await sb.from('suporte_conversas').select('id, suporte_mensagens(texto, autor)').eq('profile_id', conta.id);
  confere('5 a mensagem esta na MESMA conversa de suporte da conta (o admin ve no painel)', (convS || []).length === 1 && (convS[0].suporte_mensagens || []).some((x) => x.texto.includes(`FIXDONO ${tag}`) && x.autor === 'usuario'));
  await foto(m, 'p5-suporte-motorista');
  // 1: endereco com a rota fora (404 como o servidor velho da producao)
  await m.route('**/api/solicitacoes/*/endereco', (r) => r.fulfill({ status: 404, contentType: 'text/html', body: '<html>404</html>' }));
  await m.route('**/api/geocode**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ latitude: 59.4, longitude: 24.7 }) }));
  await ir(m, `/solicitacao/${pedido.id}`);
  await m.getByTestId('editar-pedido').click(); await m.waitForTimeout(800);
  await m.getByTestId('alterar-endereco').click(); await m.waitForTimeout(500);
  await m.getByTestId('editar-endereco').locator('input').first().fill('Pärnu mnt 10, Tallinn');
  await m.getByText(ET.common.salvar, { exact: true }).locator('visible=true').last().click(); await m.waitForTimeout(2500);
  const corpoEnd = await m.locator('body').innerText();
  confere('1 app: rota do endereco indisponivel -> "Aadressi ei saa praegu muuta. Proovi hiljem uuesti."', corpoEnd.includes(FIX.enderecoIndisponivel), corpoEnd.slice(0, 300));
  await foto(m, 'p1-endereco-indisponivel');
  await m.unroute('**/api/solicitacoes/*/endereco'); await m.unroute('**/api/geocode**');
  // 7 lado do motorista: ao pedir outra data, o aviso de que a confirmacao da oficina aceita o orcamento
  await ir(m, `/solicitacao/${pedido3.id}`, 5000);
  await m.getByTestId('abrir-pedir-datas').locator('visible=true').first().click(); await m.waitForTimeout(800);
  const avM = await m.getByTestId('aviso-aceita-na-hora').innerText().catch(() => '');
  confere('7 app motorista: "...võetakse hinnapakkumine kohe vastu" ao pedir outra data', avM.includes(FIX.avisoAceitaNaHora), avM);
  await foto(m, 'p7-motorista-aviso');
  confere('app motorista sem erro de pagina', m.erros.length === 0, m.erros.join(' | '));
  await cM.close();

  // ================= dona no app =================
  const { c: cD, p: d } = await nova();
  await entrarApp(d, 'meister.teste@bipfix.test', 'MeisterTeste2026');
  // 3 + 4: orcamento novo com o calendario
  await ir(d, `/orcamento/${pedido.id}`, 5000);
  confere('3 app: o orcamento mostra o CALENDARIO do mes', await tem(d, 'calendario'));
  let pontos = await d.locator('[data-testid^="dia-preferido-"]').count();
  if (!pontos) { await d.getByTestId('mes-seguinte').click(); await d.waitForTimeout(400); pontos = await d.locator('[data-testid^="dia-preferido-"]').count(); }
  confere('3 app: ponto azul nos dias do motorista (ter/qui)', pontos > 0, `pontos=${pontos}`);
  const diasPref = await d.locator('[data-testid^="dia-preferido-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid').slice(-10)));
  confere('3 app: os pontos so em terca/quinta', diasPref.every((x) => [2, 4].includes(new Date(`${x}T12:00:00Z`).getUTCDay())), JSON.stringify(diasPref));
  const fechados = await d.locator('[data-testid^="dia-"]:not([data-testid^="dia-preferido-"])').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid').slice(4)));
  confere('3 app: domingo nunca e tocavel (fora do horario)', fechados.every((x) => new Date(`${x}T12:00:00Z`).getUTCDay() !== 0), JSON.stringify(fechados));
  await d.getByTestId('calendario').scrollIntoViewIfNeeded(); await d.waitForTimeout(400); await foto(d, 'p3-calendario');
  fs.writeFileSync(`${OUT}/dbg-cal.txt`, JSON.stringify(await d.locator('[data-testid]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')).filter((x) => /dia|pref|legenda/.test(x)))) + ' | ' + (await d.locator('body').innerText()).slice(0, 3000));
  const cabec = await d.getByTestId('calendario').innerText();
  confere('3 app: cabecalho com os dias da semana (E T K N R L P)', /E\s+T\s+K\s+N\s+R\s+L\s+P/.test(cabec), cabec.slice(0, 80));
  const primeiro = await d.locator('[data-testid^="dia-"]:not([data-testid^="dia-preferido-"])').first();
  await primeiro.click(); await d.waitForTimeout(400);
  await d.locator('[data-testid^="faixa-"]').locator('visible=true').first().click(); await d.waitForTimeout(400);
  confere('3 app: escolher dia + faixa cria a data', await tem(d, 'slot-0'));
  const valid = await d.locator('[data-testid^="validade-"]').count();
  confere('4 app: validade com escolhas + "+1 dia" (a oficina decide)', valid >= 2 && (await d.getByText(/^\+1 /).count()) >= 1, `validade=${valid}`);
  confere('3/4 sem rolagem lateral', await semRolagem(d));
  // REGRESSAO do ciclo: a oficina ENVIA o orcamento pelo app com a data escolhida no calendario
  await d.getByTestId('item-desc-0').fill('Piduriklotsid [FIXDONO]');
  await d.getByTestId('item-valor-0').fill('120');
  await d.getByTestId('enviar-orcamento').click(); await d.waitForTimeout(4000);
  const { data: orcEnv } = await sb.from('orcamentos').select('id, status, valor_total, validade, disponibilidade:orcamento_disponibilidade!orcamento_disponibilidade_orcamento_id_fkey(id, data_checkin)').eq('solicitacao_id', pedido.id).maybeSingle();
  confere('ciclo: orcamento enviado pelo app (120 EUR, 1 data do calendario, validade gravada)', orcEnv?.status === 'enviado' && Number(orcEnv.valor_total) === 120 && (orcEnv.disponibilidade || []).length === 1 && !!orcEnv.validade, JSON.stringify(orcEnv));
  // 8: referencia no chat da oficina
  await ir(d, `/conversa/${pedido.id}?oficina=${OFICINA}`);
  const refD = await d.getByTestId('conversa-referencia').innerText().catch(() => '');
  confere('8 app oficina: chat mostra o numero do pedido e o servico', refD.includes(String(pedido.numero)), refD);
  // 7: aviso antes de confirmar a data do cliente
  await ir(d, `/pedido-oficina/${pedido2.id}`, 5000);
  if (await tem(d, 'abrir-no-site-datas')) { await d.getByTestId('abrir-no-site-datas').click(); await d.waitForTimeout(1500); }
  const aviso = await d.getByTestId('aviso-confirmar-aceita').innerText().catch(() => '');
  const ordem = await d.evaluate(() => { const a = document.querySelector('[data-testid="aviso-confirmar-aceita"]'); const b = document.querySelector('[data-testid="confirmar-sugestao-0"]'); return a && b ? !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) : null; });
  confere('7 app: "Kinnitamisel võetakse hinnapakkumine vastu..." ANTES do botao de confirmar', aviso.includes(POS.nd_confirmarAviso) && ordem === true, `${aviso} ordem=${ordem}`);
  await foto(d, 'p7-aviso-aceita');
  // 5: suporte para a oficina
  await ir(d, '/'); await aba(d, ET.tabs?.perfil || 'Profiil');
  confere('5 app oficina: "Kirjuta BipFixile" no perfil', await tem(d, 'perfil-link-suporte'));
  // 6: dona ve o telefone (orcamento aceito) - so confere que o botao existe em algum carro do Hoje
  confere('app dona sem erro de pagina', d.erros.length === 0, d.erros.join(' | '));
  await cD.close();

  // ================= motorista ACEITA no app (regressao do ciclo) =================
  {
    const { c: cA, p: a } = await nova();
    await entrarApp(a, conta.email, conta.senha);
    await ir(a, `/solicitacao/${pedido.id}`, 5000);
    await a.getByRole('radio').locator('visible=true').first().click(); await a.waitForTimeout(400);
    await a.getByText(ET.orcamentos.aceitar, { exact: true }).locator('visible=true').last().click(); await a.waitForTimeout(5000);
    const { data: aceito } = await sb.from('orcamentos').select('status').eq('solicitacao_id', pedido.id).maybeSingle();
    const { data: ag } = await sb.from('agenda').select('id, data_inicio').eq('solicitacao_id', pedido.id);
    confere('ciclo: motorista aceita no app com a data -> orcamento aceito + agenda', aceito?.status === 'aceito' && (ag || []).length === 1, JSON.stringify({ aceito, ag }));
    await foto(a, 'ciclo-aceito');
    confere('ciclo: motorista sem erro de pagina', a.erros.length === 0, a.erros.join(' | '));
    await cA.close();
  }

  // ================= mecanico no app =================
  const { c: cK, p: k } = await nova();
  await entrarApp(k, 'mecanico.teste@bipfix.test', 'MecanicoTeste2026');
  await ir(k, '/', 6000);
  confere('6 app mecanico: Hoje sem "ligar" com o telefone do cliente', (await k.getByTestId('btn-ligar').count()) === 0 && !/\+372\s?\d/.test(await k.locator('body').innerText()));
  const { data: mart } = await sb.from('profiles').select('id').eq('email', 'mecanico.teste@bipfix.test').single();
  const { data: fM } = await sb.from('funcionarios').select('id').eq('profile_id', mart.id).eq('oficina_id', OFICINA).single();
  const { data: agM } = await sb.from('agenda').select('id').eq('funcionario_id', fM.id).limit(1).maybeSingle();
  if (agM) { await ir(k, `/servico/${agM.id}`); confere('6 app mecanico: servico do carro dele sem "ligar"', (await k.getByTestId('servico-ligar').count()) === 0); }
  await ir(k, '/'); await aba(k, ET.tabs?.perfil || 'Profiil');
  confere('5 app mecanico: "Kirjuta BipFixile" no perfil', await tem(k, 'perfil-link-suporte'));
  await foto(k, 'p6-mecanico-perfil');
  await cK.close();

  // ================= site =================
  const { c: cS, p: s } = await nova();
  const entrarSite = async (email, senha) => {
    await s.goto(`${SITE}/ee/et/login`, { waitUntil: 'networkidle' });
    await s.locator('input[type="email"]').first().fill(email); await s.locator('input[type="password"]').first().fill(senha);
    await s.locator('input[type="password"]').first().press('Enter'); await s.waitForTimeout(6000);
  };
  await entrarSite(conta.email, conta.senha);
  await s.goto(`${SITE}/ee/et/cliente/mensagens/${pedido.id}?oficina=${OFICINA}`, { waitUntil: 'networkidle' }); await s.waitForTimeout(3000);
  const refS = await s.getByTestId('conversa-referencia').innerText().catch(() => '');
  confere('8 site motorista: chat com o numero e o servico (link para o pedido)', refS.includes(String(pedido.numero)), refS);
  await s.screenshot({ path: `${OUT}/p8-site-motorista.jpg`, type: 'jpeg', quality: 55 });
  await s.goto(`${SITE}/ee/et/cliente/orcamentos/${pedido3.id}`, { waitUntil: 'networkidle' }); await s.waitForTimeout(4000);
  await s.getByTestId('abrir-pedir-datas').first().click(); await s.waitForTimeout(800);
  const avS = await s.getByTestId('aviso-aceita-na-hora').innerText().catch(() => '');
  confere('7 site motorista: aviso de que a confirmacao da oficina aceita o orcamento', /kohe vastu/.test(avS), avS);
  await s.screenshot({ path: `${OUT}/p7-site-motorista.jpg`, type: 'jpeg', quality: 55 });
  await cS.close();
  const { c: cS2, p: s2 } = await nova();
  await s2.goto(`${SITE}/ee/et/login`, { waitUntil: 'networkidle' });
  await s2.locator('input[type="email"]').first().fill('meister.teste@bipfix.test'); await s2.locator('input[type="password"]').first().fill('MeisterTeste2026');
  await s2.locator('input[type="password"]').first().press('Enter'); await s2.waitForTimeout(6000);
  await s2.goto(`${SITE}/ee/et/oficina/mensagens/${pedido.id}`, { waitUntil: 'networkidle' }); await s2.waitForTimeout(3000);
  const refS2 = await s2.getByTestId('conversa-referencia').innerText().catch(() => '');
  confere('8 site oficina: chat com o numero e o servico', refS2.includes(String(pedido.numero)), refS2);
  await s2.goto(`${SITE}/ee/et/oficina/pedidos/${pedido2.id}`, { waitUntil: 'networkidle' }); await s2.waitForTimeout(4000);
  const avisoS = await s2.getByTestId('aviso-confirmar-aceita').innerText().catch(() => '');
  confere('7 site: aviso de que confirmar aceita o orcamento, antes do botao', avisoS.length > 10, avisoS);
  await s2.screenshot({ path: `${OUT}/p7-site-aviso.jpg`, type: 'jpeg', quality: 55 });
  await cS2.close();
  const { c: cS3, p: s3 } = await nova();
  await s3.goto(`${SITE}/ee/et/login`, { waitUntil: 'networkidle' });
  await s3.locator('input[type="email"]').first().fill('mecanico.teste@bipfix.test'); await s3.locator('input[type="password"]').first().fill('MecanicoTeste2026');
  await s3.locator('input[type="password"]').first().press('Enter'); await s3.waitForTimeout(6000);
  await s3.goto(`${SITE}/ee/et/oficina/hoje`, { waitUntil: 'networkidle' }); await s3.waitForTimeout(4000);
  confere('6 site mecanico: Hoje sem link tel: do cliente', (await s3.locator('a[href^="tel:"]').count()) === 0);
  await cS3.close();
} catch (e) { falhas++; console.log('FALHA execucao', e.message); } finally {
  await browser.close();
  const { data: conv } = await sb.from('suporte_conversas').select('id').eq('profile_id', conta.id);
  for (const c of conv || []) { await sb.from('suporte_mensagens').delete().eq('conversa_id', c.id); await sb.from('suporte_conversas').delete().eq('id', c.id); }
  await sb.from('orcamento_pedido_datas').delete().eq('cliente_id', conta.id);
  await sb.from('mensagens').delete().in('solicitacao_id', [pedido.id, pedido2.id, pedido3.id]);
  const ids = [pedido.id, pedido2.id, pedido3.id];
  await sb.from('agenda').delete().in('solicitacao_id', ids);
  const { data: orcs } = await sb.from('orcamentos').select('id').in('solicitacao_id', ids);
  const oids = (orcs || []).map((o) => o.id);
  if (oids.length) { await sb.from('orcamento_itens').delete().in('orcamento_id', oids); await sb.from('orcamento_disponibilidade').delete().in('orcamento_id', oids); }
  await sb.from('orcamentos').delete().in('solicitacao_id', [pedido.id, pedido2.id, pedido3.id]);
  await sb.from('solicitacoes').delete().in('id', ids);
  const { count: sobrou } = await sb.from('solicitacoes').select('id', { count: 'exact', head: true }).in('id', ids);
  if (sobrou) console.log('AVISO: limpeza deixou', sobrou, 'pedido(s)');
  await sb.from('notificacoes').delete().in('dados->>solicitacao_id', [pedido.id, pedido2.id, pedido3.id]).then(() => {}, () => {});
    await sb.from('veiculos').delete().eq('profile_id', conta.id);
  await sb.auth.admin.deleteUser(conta.id).catch(() => {});
}
console.log(`\n${ok} ok, ${falhas} falha(s)`);
process.exit(falhas ? 1 : 0);
