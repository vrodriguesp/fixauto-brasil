// E2E LOCAL do P5 do app da oficina (28/11): "Mais" da oficina - garantias, avaliacoes, equipe (so leitura) e o
// resumo do perfil com "Editar no site". Documentos/Analises/app_oficina_2026-11-27/PLANO_CICLO_COMPLETO.md §P5.
//  A) Leituras com a SESSAO da oficina (RLS), exatamente as do app (apps/mobile/app/oficina-mais/*.tsx):
//     garantias (orcamentos aceitos + agenda concluida), avaliacoes, equipe; nome do cliente por
//     resumo_clientes_pedidos (102); varredura dos embeds usados (sem PGRST201); privacidade 086: o embed do perfil
//     do cliente que o site usa volta VAZIO para a oficina (o app nem pede). Funcionario admin le o mesmo.
//  B) Telas do app web (APP, padrao http://localhost:8096 - export do app com o P5 servido por servir-app-web.mjs):
//     perfil (resumo, "Editar no site", links so para dona/admin; mecanico sem os links), garantias (ativa,
//     encerrada, nome do cliente), avaliacoes (media, distribuicao, lista, sem selo), equipe (cargo, inativo,
//     sem acesso), estados vazios (outra oficina), 6 idiomas a 360 e 412 sem chave crua nem rolagem lateral.
// So banco LOCAL (para se nao for). Nada e enviado por e-mail.
//   SITE=http://localhost:3100 APP=http://localhost:8096 node app-oficina-mais.mjs <apps/web/.env.local>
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
const APP = process.env.APP || 'http://localhost:8096';
if (!/localhost|127.0.0.1/.test(APP)) throw new Error('TESTE LOCAL: APP precisa ser local');
const AQUI = path.dirname(fileURLToPath(import.meta.url));
const MOB = path.resolve(AQUI, '../../../mobile/i18n/locales');
const OUT = path.resolve(AQUI, '../../../../resultados/app-oficina-mais');
fs.mkdirSync(OUT, { recursive: true });
const IDIOMAS = ['pt', 'pt-PT', 'en', 'et', 'it', 'ru'];
const tx = (l) => {
  const j = JSON.parse(fs.readFileSync(`${MOB}/${l}.json`, 'utf8'));
  for (const ns of fs.readdirSync(MOB, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name)) {
    const f = `${MOB}/${ns}/${l}.json`; if (fs.existsSync(f)) j[ns] = { ...(j[ns] || {}), ...JSON.parse(fs.readFileSync(f, 'utf8')) };
  }
  return (k, v = {}) => String(k.split('.').reduce((o, p) => o?.[p], j) ?? `??${k}`).replace(/\{(\w+)\}/g, (_, n) => v[n] ?? '');
};
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const tag = crypto.randomBytes(3).toString('hex');
let falhas = 0, pulados = 0;
const ok = (n, c, x = '') => { if (!c) falhas++; console.log(`${c ? 'ok  ' : 'FALHA'} ${n}${!c && x ? ' - ' + String(x).replace(/\s+/g, ' ').slice(0, 260) : ''}`); };
const pular = (n, porque) => { pulados++; console.log(`PULADO ${n} - ${porque}`); };
const contas = [], sols = [], ofs = [];
const DIA = 86400e3;
const conta = async (tipo, nome, idioma = 'et') => {
  const email = `p5-${tipo}${contas.length}-${tag}@example.test`; const senha = `P5${tag}Senha9`;
  const { data, error } = await sb.auth.admin.createUser({ email, password: senha, email_confirm: true });
  if (error) throw new Error(error.message);
  contas.push(data.user.id);
  await sb.from('profiles').insert({ id: data.user.id, tipo, nome, email, idioma, telefone: '+372 5999 7105' });
  const a = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { data: s, error: e2 } = await a.auth.signInWithPassword({ email, password: senha });
  if (e2) throw new Error(e2.message);
  return { id: data.user.id, a, email, senha };
};
const HORARIO = Object.fromEntries(['seg', 'ter', 'qua', 'qui', 'sex'].map((k) => [k, { aberto: true, inicio: '08:00', fim: '17:00' }]).concat([['sab', { aberto: false }], ['dom', { aberto: false }]]));
const oficinaDe = async (dono, nome, extra = {}) => {
  const { data, error } = await sb.from('oficinas').insert({ profile_id: dono.id, nome_fantasia: `${nome} ${tag}`, endereco: 'Pärnu mnt 10', cidade: 'Tallinn', estado: 'Harju', cep: '10148', pais: 'EE', latitude: 59.43, longitude: 24.75, ativa: true, ...extra }).select('id').single();
  if (error) throw new Error(error.message);
  ofs.push(data.id); return data.id;
};
// pedido concluido com orcamento aceito (garantia) e agenda concluida (entrega ha `diasAtras`)
const servicoEntregue = async (cli, vId, ofId, garantia, diasAtras) => {
  const { data: s, error } = await sb.from('solicitacoes').insert({ cliente_id: cli.id, veiculo_id: vId, tipo: 'mecanica', descricao: `P5 test ${tag}`, urgencia: 'media', latitude: 59.43, longitude: 24.75, endereco: 'Tallinn', status: 'concluida' }).select('id, numero').single();
  if (error) throw new Error(error.message);
  sols.push(s.id);
  const { data: o, error: e2 } = await sb.from('orcamentos').insert({ solicitacao_id: s.id, oficina_id: ofId, valor_total: 200, prazo_dias: 1, validade: new Date(Date.now() - (diasAtras - 10) * DIA).toISOString().slice(0, 10), status: 'aceito', garantia_dias: garantia }).select('id').single();
  if (e2) throw new Error(e2.message);
  const fim = new Date(Date.now() - diasAtras * DIA);
  const { error: e3 } = await sb.from('agenda').insert({ oficina_id: ofId, solicitacao_id: s.id, titulo: 'P5', tipo: 'plataforma', status: 'concluido', data_inicio: new Date(fim.getTime() - 2 * DIA).toISOString(), data_fim: fim.toISOString() });
  if (e3) throw new Error(e3.message);
  return { ...s, orcamentoId: o.id };
};

try {
  const dono = await conta('oficina', 'TESTE P5 Dona'); const dono2 = await conta('oficina', 'TESTE P5 Vazia');
  const cli = await conta('cliente', 'Mari Tamm'); const cli2 = await conta('cliente', 'Jaan Kask');
  const adm = await conta('oficina', 'TESTE P5 Admin'); const mec = await conta('oficina', 'TESTE P5 Mehaanik');
  const of1 = await oficinaDe(dono, 'P5 Töökoda', {
    horario_funcionamento: HORARIO, almoco_inicio: '12:00', almoco_fim: '13:00', recepcao_inicio: '08:00', recepcao_fim: '10:00',
    raio_atendimento_km: 25, especialidades: ['mecanica', 'pneu'], capacidade_total: 3,
  });
  await oficinaDe(dono2, 'P5 Tühi');
  await sb.from('funcionarios').insert([
    { oficina_id: of1, profile_id: adm.id, cargo: 'admin', ativo: true, acesso_portal: true },
    { oficina_id: of1, profile_id: mec.id, cargo: 'mecanico', ativo: true, acesso_portal: true, especialidade: 'Pidurid', capacidade_maxima: 2 },
    { oficina_id: of1, nome: 'Peeter Ilma', telefone: '+372 5000 0001', cargo: 'mecanico', ativo: false, acesso_portal: false },
  ]);
  const { data: v } = await sb.from('veiculos').insert({ profile_id: cli.id, fipe_tipo: 'cars', fipe_marca: 'Toyota', fipe_modelo: 'Corolla', fipe_ano: '2018', placa: `P5${tag.slice(0, 4).toUpperCase()}` }).select('id').single();
  const { data: v2 } = await sb.from('veiculos').insert({ profile_id: cli2.id, fipe_tipo: 'cars', fipe_marca: 'Skoda', fipe_modelo: 'Octavia', fipe_ano: '2016', placa: `Q5${tag.slice(0, 4).toUpperCase()}` }).select('id').single();
  const sAtiva = await servicoEntregue(cli, v.id, of1, 30, 5); // ativa: 25 dias
  const sVencida = await servicoEntregue(cli2, v2.id, of1, 7, 20); // encerrada ha 13 dias
  const sAntiga = await servicoEntregue(cli, v.id, of1, 7, 200); // encerrada ha mais de 90 dias: fora
  const { error: eAv } = await sb.from('avaliacoes').insert([
    { solicitacao_id: sAtiva.id, cliente_id: cli.id, oficina_id: of1, nota: 5, comentario: 'Väga hea töö' },
    { solicitacao_id: sVencida.id, cliente_id: cli2.id, oficina_id: of1, nota: 4, comentario: null },
  ]);
  if (eAv) throw new Error(eAv.message);

  // ================= A) leituras com a sessao =================
  for (const [quem, c] of [['dona', dono], ['admin', adm]]) {
    const { data: orcs, error } = await c.a.from('orcamentos').select('solicitacao_id, garantia_dias, solicitacao:solicitacoes(id, numero, status, cliente_id, veiculo:veiculos!solicitacoes_veiculo_id_fkey(fipe_marca, fipe_modelo, placa))')
      .eq('oficina_id', of1).eq('status', 'aceito').gt('garantia_dias', 0);
    ok(`A ${quem}: garantias - select do app sem erro (embed veiculo)`, !error, error?.message);
    ok(`A ${quem}: 3 orcamentos com garantia, com carro`, (orcs || []).length === 3 && orcs.every((o) => o.solicitacao?.veiculo?.placa), JSON.stringify(orcs)?.slice(0, 200));
    const ids = (orcs || []).map((o) => o.solicitacao_id);
    const { data: ags, error: e2 } = await c.a.from('agenda').select('solicitacao_id, data_fim').eq('oficina_id', of1).eq('status', 'concluido').in('solicitacao_id', ids);
    ok(`A ${quem}: agenda concluida dos 3`, !e2 && (ags || []).length === 3, e2?.message);
    const { data: res } = await c.a.rpc('resumo_clientes_pedidos', { p_sols: ids });
    ok(`A ${quem}: nome do cliente por resumo_clientes_pedidos (aceito)`, (res || []).some((r) => r.nome === 'Mari Tamm') && (res || []).some((r) => r.nome === 'Jaan Kask'), JSON.stringify(res)?.slice(0, 200));
    const { data: avs, error: e3 } = await c.a.from('avaliacoes').select('id, nota, comentario, created_at, solicitacao_id, cliente_id').eq('oficina_id', of1);
    ok(`A ${quem}: 2 avaliacoes`, !e3 && (avs || []).length === 2, e3?.message);
    const { data: eq, error: e4 } = await c.a.from('funcionarios').select('*, profile:profiles(nome, email, telefone)').eq('oficina_id', of1).order('created_at', { ascending: false });
    ok(`A ${quem}: equipe com 3 (embed profile sem erro)`, !e4 && (eq || []).length === 3, e4?.message);
    ok(`A ${quem}: o mecanico com conta mostra o nome da conta`, (eq || []).some((f) => f.profile?.nome === 'TESTE P5 Mehaanik'), JSON.stringify((eq || []).map((f) => f.profile)));
  }
  // privacidade 086: o embed do site devolve vazio para a oficina (o app nem pede)
  const { data: avEmb, error: eEmb } = await dono.a.from('avaliacoes').select('id, cliente:profiles!avaliacoes_cliente_id_fkey(nome, telefone, email)').eq('oficina_id', of1);
  ok('A 086: embed do perfil do cliente nas avaliacoes volta vazio para a oficina', !eEmb && (avEmb || []).length === 2 && avEmb.every((a) => !a.cliente), eEmb?.message || JSON.stringify(avEmb));
  // outra oficina nao le nada desta
  const { data: alheio } = await dono2.a.from('avaliacoes').select('id').eq('oficina_id', of1);
  const { data: alheioEq } = await dono2.a.from('funcionarios').select('id').eq('oficina_id', of1);
  ok('A RLS: outra oficina nao le a equipe desta', (alheioEq || []).length === 0, `${(alheio || []).length} avaliacoes, ${(alheioEq || []).length} funcionarios`);

  // ================= B) telas do app =================
  const appNoAr = await fetch(APP).then((r) => r.ok).catch(() => false);
  if (!appNoAr) {
    pular('B (telas do app)', `app web fora do ar em ${APP}: exporte o app (npx expo export -p web) e sirva com servir-app-web.mjs (APP_WEB, PORTA)`);
  } else {
    const { chromium } = req('playwright-core');
    const browser = await chromium.launch({ executablePath: path.join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1223/chrome-win64/chrome.exe') });
    const entrar = async (c0, largura, idioma) => {
      await sb.from('profiles').update({ idioma }).eq('id', c0.id);
      const c = await browser.newContext({ viewport: { width: largura, height: 800 }, isMobile: true, hasTouch: true, locale: idioma });
      const p = await c.newPage(); const erros = [];
      p.on('pageerror', (e) => erros.push(e.message));
      p.on('dialog', (d) => d.accept().catch(() => {}));
      await p.goto(APP, { waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
      for (const T of [tx(idioma), tx('pt'), tx('et'), tx('en')]) {
        const campo = p.getByLabel(T('auth.email'), { exact: true }).locator('visible=true');
        if (await campo.count()) {
          await campo.first().fill(c0.email);
          await p.getByLabel(T('auth.senha'), { exact: true }).locator('visible=true').first().fill(c0.senha);
          await p.getByText(T('auth.entrar'), { exact: true }).locator('visible=true').last().click();
          break;
        }
      }
      await p.waitForTimeout(4500);
      return { c, p, erros };
    };
    const abaPerfil = async (p, l) => { await p.getByText(tx(l)('tabs.perfil'), { exact: true }).locator('visible=true').last().click(); await p.waitForTimeout(2000); };
    const cru = (texto) => texto.match(/\b(oficinaMais|oficina|oficinaApp|constants)\.[a-zA-Z_]+/);
    const vis = (p, id) => p.getByTestId(id).locator('visible=true');
    try {
      // B1 perfil da dona (et 390)
      {
        const { c, p, erros } = await entrar(dono, 390, 'et'); const T = tx('et');
        await abaPerfil(p, 'et');
        if (!(await vis(p, 'perfil-resumo').count())) {
          pular('B (telas do app)', `o export em ${APP} e anterior ao P5 (sem perfil-resumo): exporte de novo e repita`);
          await c.close();
          throw Object.assign(new Error('sem P5'), { pular: true });
        }
        const resumo = await vis(p, 'perfil-resumo').innerText();
        ok('B1 resumo: seg 08:00–17:00, sab suletud, louna 12–13', resumo.includes(`${T('oficinaMais.p_dia_seg')}`) && resumo.includes('08:00–17:00') && (await vis(p, 'perfil-dia-sab').innerText()).includes(T('oficinaMais.p_fechado')) && (await vis(p, 'perfil-almoco').innerText()).includes('12:00–13:00'), resumo.slice(0, 300));
        ok('B1 resumo: recepcao faixa 08:00–10:00, raio 25, capacidade 3', (await vis(p, 'perfil-recepcao').innerText()).includes(`${T('oficinaMais.p_recepcaoFaixa')}: 08:00–10:00`) && (await vis(p, 'perfil-raio').innerText()).includes('25') && (await vis(p, 'perfil-capacidade').innerText()).includes('3'));
        ok('B1 resumo: especialidades traduzidas (mecanica, pneu)', (await vis(p, 'perfil-especialidades').innerText()).includes(T('constants.tiposServico.mecanica')) && (await vis(p, 'perfil-especialidades').innerText()).includes(T('constants.tiposServico.pneu')));
        ok('B1 "Editar no site" (testID antigo), sair e excluir mantidos', (await vis(p, 'abrir-no-site-perfil').innerText()).includes(T('oficinaMais.editarNoSite')) && (await vis(p, 'perfil-sair').count()) === 1 && (await vis(p, 'perfil-excluir').count()) === 1);
        ok('B1 links Garantias / Avaliacoes / Equipe', (await vis(p, 'perfil-link-garantias').count()) === 1 && (await vis(p, 'perfil-link-avaliacoes').count()) === 1 && (await vis(p, 'perfil-link-equipe').count()) === 1);
        await p.screenshot({ path: path.join(OUT, 'perfil_et_390.png'), fullPage: true });
        // B2 garantias
        await vis(p, 'perfil-link-garantias').click(); await p.waitForTimeout(3000);
        const ativa = await vis(p, `garantia-${sAtiva.id}`).innerText().catch(() => '');
        ok('B2 garantia ativa: carro, cliente, nr, "jäänud 25 päeva"', ativa.includes('Toyota Corolla') && ativa.includes('Mari Tamm') && ativa.includes(String(sAtiva.numero)) && ativa.includes(T('oficinaMais.g_diasRestantes', { n: 25 })), ativa);
        const venc = await vis(p, `garantia-${sVencida.id}`).innerText().catch(() => '');
        ok('B2 encerrada ha 13 dias em "Lõppenud", com Jaan Kask', (await vis(p, 'garantias-vencidas').count()) === 1 && venc.includes('Jaan Kask') && venc.includes(T('oficinaMais.g_encerrada', { data: '' }).trim()), venc);
        ok('B2 encerrada ha 200 dias fora da lista', (await p.getByTestId(`garantia-${sAntiga.id}`).count()) === 0);
        await p.screenshot({ path: path.join(OUT, 'garantias_et_390.png'), fullPage: true });
        await vis(p, `garantia-${sAtiva.id}`).getByText(T('oficinaMais.g_verPedido'), { exact: true }).click(); await p.waitForTimeout(2500);
        ok('B2 "Vaata päringut" abre o pedido da oficina', p.url().includes(`/pedido-oficina/${sAtiva.id}`), p.url());
        await p.goBack(); await p.waitForTimeout(1500);
        // B3 avaliacoes
        await p.goto(`${APP}/oficina-mais/avaliacoes`, { waitUntil: 'networkidle' }); await p.waitForTimeout(3500);
        ok('B3 media 4.5 e "2 hinnangut"', (await vis(p, 'avaliacoes-media').innerText()) === '4.5' && (await vis(p, 'avaliacoes-resumo').innerText()).includes(T('oficinaMais.av_total', { n: 2 })));
        const corpoAv = await p.innerText('body');
        ok('B3 lista com nome liberado e comentario', corpoAv.includes('Mari Tamm') && corpoAv.includes('Väga hea töö') && corpoAv.includes('Jaan Kask'));
        ok('B3 sem selo de reputacao na tela', !/selo|badge|usaldusväärne|top\b/i.test(corpoAv));
        await p.screenshot({ path: path.join(OUT, 'avaliacoes_et_390.png'), fullPage: true });
        // B4 equipe
        await p.goto(`${APP}/oficina-mais/equipe`, { waitUntil: 'networkidle' }); await p.waitForTimeout(3500);
        const corpoEq = await p.innerText('body');
        ok('B4 equipe: admin e mecanico com conta, Peeter sem acesso e inativo', corpoEq.includes('TESTE P5 Admin') && corpoEq.includes('TESTE P5 Mehaanik') && corpoEq.includes('Peeter Ilma') && corpoEq.includes(T('oficinaMais.eq_semAcesso')) && (await p.locator('[data-testid^="funcionario-inativo-"]').locator('visible=true').count()) === 1);
        ok('B4 especialidade e capacidade do mecanico; "Muuda veebilehel"', corpoEq.includes('Pidurid') && corpoEq.includes(T('oficinaMais.eq_capacidade', { count: 2 })) && (await vis(p, 'equipe-editar-no-site').count()) === 1);
        ok('B4 sem botao de editar/remover no app', !(await p.getByText(/^(Muuda|Eemalda|Deaktiveeri)$/).locator('visible=true').count()));
        await p.screenshot({ path: path.join(OUT, 'equipe_et_390.png'), fullPage: true });
        ok('B1-B4 sem chave crua e sem erro JS', !cru(corpoAv + corpoEq) && !erros.length, erros.slice(0, 2).join(' | '));
        await c.close();
      }
      // B5 estados vazios (outra oficina)
      {
        const { c, p } = await entrar(dono2, 390, 'pt');
        for (const [rota, id] of [['garantias', 'garantias-vazio'], ['avaliacoes', 'avaliacoes-vazio'], ['equipe', 'equipe-vazio']]) {
          await p.goto(`${APP}/oficina-mais/${rota}`, { waitUntil: 'networkidle' }); await p.waitForTimeout(3000);
          ok(`B5 ${rota} vazio`, (await vis(p, id).count()) === 1, (await p.innerText('body')).slice(0, 200));
        }
        await c.close();
      }
      // B6 mecanico: perfil sem os links (o site nao mostra essas paginas a ele); sair/excluir continuam
      {
        const { c, p } = await entrar(mec, 390, 'et');
        await abaPerfil(p, 'et');
        ok('B6 mecanico: sem links Mais, com resumo, sair e excluir', (await vis(p, 'perfil-mais').count()) === 0 && (await vis(p, 'perfil-resumo').count()) === 1 && (await vis(p, 'perfil-sair').count()) === 1 && (await vis(p, 'perfil-excluir').count()) === 1);
        await c.close();
      }
      // B7 6 idiomas a 360 e 412
      for (const l of IDIOMAS) for (const w of [360, 412]) {
        const { c, p, erros } = await entrar(dono, w, l);
        const problemas = [];
        await abaPerfil(p, l);
        for (const rota of ['perfil', 'garantias', 'avaliacoes', 'equipe']) {
          if (rota !== 'perfil') { await p.goto(`${APP}/oficina-mais/${rota}`, { waitUntil: 'networkidle' }); await p.waitForTimeout(3000); }
          const corpo = await p.innerText('body');
          const largura = await p.evaluate(() => document.documentElement.scrollWidth);
          if (cru(corpo)) problemas.push(`${rota}: chave crua ${cru(corpo)[0]}`);
          if (largura > w + 1) problemas.push(`${rota}: rolagem lateral ${largura}`);
          if (corpo.includes('??')) problemas.push(`${rota}: texto faltando`);
          if (w === 360) await p.screenshot({ path: path.join(OUT, `${rota}_${l}_360.png`), fullPage: true });
        }
        const T = tx(l);
        const okTexto = (await p.innerText('body')).includes(T('oficinaMais.eq_noSite'));
        ok(`B7 ${l} ${w}: 4 telas sem chave crua, sem rolagem lateral, sem erro JS`, !problemas.length && !erros.length && okTexto, `${problemas.join(' | ')} ${erros[0] || ''}`);
        await c.close();
      }
    } catch (e) { if (!e.pular) throw e; } finally { await browser.close(); }
  }
} catch (e) { falhas++; console.log('FALHA parou:', String(e.stack).slice(0, 700)); }
finally {
  for (const sid of sols) {
    await sb.from('avaliacoes').delete().eq('solicitacao_id', sid);
    await sb.from('agenda').delete().eq('solicitacao_id', sid);
    const { data: orcs } = await sb.from('orcamentos').select('id').eq('solicitacao_id', sid);
    for (const x of orcs || []) for (const t of ['orcamento_itens', 'orcamento_disponibilidade', 'comissao_lancamento']) await sb.from(t).delete().eq('orcamento_id', x.id);
    await sb.from('orcamentos').delete().eq('solicitacao_id', sid);
    await sb.from('solicitacoes').delete().eq('id', sid);
  }
  for (const oid of ofs) { await sb.from('funcionarios').delete().eq('oficina_id', oid); await sb.from('agenda').delete().eq('oficina_id', oid); await sb.from('comissao_config').delete().eq('oficina_id', oid); await sb.from('oficinas').delete().eq('id', oid); }
  for (const id of contas) { await sb.from('veiculos').delete().eq('profile_id', id); await sb.from('notificacoes').delete().eq('profile_id', id); await sb.from('profiles').delete().eq('id', id); await sb.auth.admin.deleteUser(id); }
  console.log(falhas ? `\n${falhas} FALHA(S)${pulados ? `, ${pulados} parte(s) pulada(s)` : ''}` : `\nTUDO OK${pulados ? ` (${pulados} parte(s) pulada(s))` : ''}`);
  process.exit(falhas ? 1 : 0);
}
