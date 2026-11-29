// Correcoes do app depois do reteste 28/11 (branch fix-ciclo-app) - regras puras, sem React Native.
//   cd apps/web && npx tsx ../mobile/scripts/teste-fix-app.ts
// require (como teste-hoje.ts): o tsc do app nao tem os tipos do node
const fs = require('node:fs');
const path = require('node:path');
const MOBILE = path.resolve(process.cwd(), '../mobile');
import { categoriaCardinal, categoriaOrdinal, instalarPluralRules, pluralRulesFunciona } from '../lib/plural';
import { categoriaPlural, soInteiro } from '../lib/pecas';
import { FOLGA_TECLADO, FOLGA_MAXIMA, ALTURA_CAMPO, folgaComSugestoes, folgaNaTela, sugestoesQueCabem, tetoDaFolga } from '../lib/folga-teclado';
import { motivoCancelarParaApi, MOTIVOS_CANCELAR_TELA } from '../lib/motivo-cancelar';
import { duracao, resultadoDoErro, carrosDoHoje, type EventoHoje } from '../lib/hoje-blocos';
import { notaPublica, notaNoIdioma, iconesEstrelas, MIN_AVALIACOES_PUBLICAS } from '../lib/avaliacoes';
import { intlLocale } from '../lib/intl';
import { centroPara } from '../lib/centro-regiao';
import { rotaParaVoltar } from '../lib/rota-guardada';
import { comLimite } from '../lib/rede';
import { PACOTES, IDIOMAS_APP } from '../i18n/pacotes';
import { gradeDoMes, somarMes, mesDe } from '../lib/calendario';

let total = 0, falhas = 0;
function ok(nome: string, cond: unknown, extra?: unknown) {
  total++;
  if (!cond) falhas++;
  console.log(`${cond ? 'ok  ' : 'FALHA'} ${nome}${cond || extra === undefined ? '' : ` -> ${JSON.stringify(extra)}`}`);
}

(async () => {
  // ---------- PB02: plural sem Intl.PluralRules (Hermes) ----------
  const idiomas = ['ru', 'et', 'en', 'it', 'pt-BR', 'pt-PT'];
  const numeros = [...Array.from({ length: 230 }, (_, i) => i), 1001, 1011, 1021, 1.5, 2.5, 0.5, 21.3];
  for (const l of idiomas) {
    const intl = new Intl.PluralRules(l);
    const diferentes = numeros.filter((n) => categoriaCardinal(n, l) !== intl.select(n));
    ok(`cardinal ${l} = Intl do Node em ${numeros.length} numeros`, diferentes.length === 0, diferentes.slice(0, 5).map((n) => [n, categoriaCardinal(n, l), intl.select(n)]));
  }
  const enOrd = new Intl.PluralRules('en', { type: 'ordinal' });
  ok('ordinal en = Intl', [1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111].every((n) => categoriaOrdinal(n, 'en') === enOrd.select(n)));
  ok('pecas: ru 7 dias = many ("7 дней", nao "7 дня")', categoriaPlural(7, 'ru') === 'many');
  ok('pecas: ru 3 = few, 1 = one, 21 = one, 11 = many, 25 = many', [categoriaPlural(3, 'ru'), categoriaPlural(1, 'ru'), categoriaPlural(21, 'ru'), categoriaPlural(11, 'ru'), categoriaPlural(25, 'ru')].join() === 'few,one,one,many,many');
  ok('pecas: et/en 1 = one, 7 = other; pt 0 = one (CLDR)', categoriaPlural(1, 'et') === 'one' && categoriaPlural(7, 'en') === 'other' && categoriaPlural(0, 'pt') === 'one' && categoriaPlural(0, 'pt-PT') === 'other');
  // motor sem PluralRules (como o Hermes): o minimo instalado faz o russo certo
  const original = (Intl as any).PluralRules;
  try {
    (Intl as any).PluralRules = undefined;
    ok('sem Intl.PluralRules: nao funciona', !pluralRulesFunciona());
    ok('instala o minimo', instalarPluralRules() === true);
    const pr = new (Intl as any).PluralRules('ru');
    ok('minimo: ru 7 many, 3 few, 1 one', pr.select(7) === 'many' && pr.select(3) === 'few' && pr.select(1) === 'one' && pluralRulesFunciona());
    ok('minimo: resolvedOptions ru tem few/many', pr.resolvedOptions().pluralCategories.includes('few'));
  } finally { (Intl as any).PluralRules = original; }
  ok('com Intl completo nao troca nada', instalarPluralRules() === false && (Intl as any).PluralRules === original);

  // ---------- I-161/I-163/I-165: folga do teclado com sugestoes ----------
  ok('folga antiga sem tela continua (24, 2 sugestoes = 122, teto 240)', folgaComSugestoes(0) === FOLGA_TECLADO && folgaComSugestoes(2) === 122 && folgaComSugestoes(6) === FOLGA_MAXIMA);
  // celular pequeno 640 dp, teclado fixo 300, cabecalho 80: o campo (52) tem de caber entre o cabecalho e o teclado
  const tetoPequeno = tetoDaFolga({ alturaTela: 640, alturaTeclado: 300, topo: 80 });
  ok('teto no celular pequeno < 240 (campo nao sobe atras do cabecalho)', tetoPequeno < FOLGA_MAXIMA && 640 - 300 - tetoPequeno - ALTURA_CAMPO >= 80, tetoPequeno);
  ok('5 sugestoes no celular pequeno: folga <= teto', folgaNaTela(5, tetoPequeno) <= tetoPequeno);
  ok('so as sugestoes que cabem aparecem (pelo menos 1)', sugestoesQueCabem(tetoPequeno) >= 1 && sugestoesQueCabem(tetoPequeno) < 5, sugestoesQueCabem(tetoPequeno));
  ok('sem teclado: teto padrao', tetoDaFolga({ alturaTela: 640, alturaTeclado: 0, topo: 80 }) === FOLGA_MAXIMA);
  ok('tela grande: as 5 sugestoes inteiras acima do teclado', folgaNaTela(5, tetoDaFolga({ alturaTela: 900, alturaTeclado: 300, topo: 80 })) === FOLGA_TECLADO + 5 * 45 + 8 && sugestoesQueCabem(tetoDaFolga({ alturaTela: 900, alturaTeclado: 300, topo: 80 })) === 5);
  ok('sem sugestao: folga padrao', folgaNaTela(0, 200) === FOLGA_TECLADO);
  ok('teto nunca abaixo de 24', tetoDaFolga({ alturaTela: 400, alturaTeclado: 350, topo: 80 }) === FOLGA_TECLADO);

  // ---------- B01: motivo do cancelamento ----------
  ok('B01: outraOficina -> outra_oficina (o servidor traduz)', motivoCancelarParaApi('outraOficina') === 'outra_oficina');
  const notif = fs.readFileSync(path.join(MOBILE, '../web/src/lib/notif-i18n.ts'), 'utf8');
  const doServidor = (notif.match(/MOTIVOS_CANCELAMENTO = \[([^\]]+)\]/)?.[1] || '').replace(/['\s]/g, '').split(',');
  ok('B01: todos os motivos da tela existem no servidor', MOTIVOS_CANCELAR_TELA.every((m) => doServidor.includes(motivoCancelarParaApi(m) || '')), doServidor);
  ok('B01: sem motivo -> null', motivoCancelarParaApi(null) === null && motivoCancelarParaApi('xyz') === null);

  // ---------- H3: duracao no idioma ----------
  const textos = (l: string) => (PACOTES as any).fixApp[l] as Record<string, string>;
  const tDe = (l: string) => (k: string, v?: Record<string, unknown>) => {
    const s = textos(l)[k.replace('fixApp.', '')] || k;
    return s.replace(/\{(\w+)\}/g, (_, n) => String(v?.[n] ?? ''));
  };
  ok('H3 ru: "5 ч 03 мин"', duracao(303, tDe('ru')) === '5 ч 03 мин', duracao(303, tDe('ru')));
  ok('H3 ru: "2 дн."', duracao(2 * 1440, tDe('ru')) === '2 дн.');
  ok('H3 ru: "38 мин"', duracao(38, tDe('ru')) === '38 мин');
  ok('H3 et: "4 t 29 min", "2 p 3 t"', duracao(269, tDe('et')) === '4 t 29 min' && duracao(2 * 1440 + 180, tDe('et')) === '2 p 3 t');
  ok('H3 sem t: como o site', duracao(95) === '1 h 35' && duracao(3 * 1440 + 240) === '3 d 4 h');
  ok('H3: nenhuma letra latina nas unidades do russo', ['dur_min', 'dur_h', 'dur_hm', 'dur_d', 'dur_dh'].every((k) => !/[a-z]/i.test(textos('ru')[k].replace(/\{\w+\}/g, ''))));

  // ---------- I-191 / B08: respostas das rotas ----------
  ok('I-191: 401 -> sessao (nao "erro ao salvar")', resultadoDoErro(401) === 'sessao' && resultadoDoErro(403) === 'semAcesso' && resultadoDoErro(500) === 'erro');

  // ---------- H10/B20/I-148: nota da oficina ----------
  ok('H10: nota so com 3 avaliacoes', MIN_AVALIACOES_PUBLICAS === 3 && !notaPublica(2) && !notaPublica(null) && notaPublica(3));
  ok('I-148: "4,5" em et/ru/pt/it, "4.5" em en', notaNoIdioma(4.5, 'et') === '4,5' && notaNoIdioma(4.5, 'ru') === '4,5' && notaNoIdioma(4.5, 'pt') === '4,5' && notaNoIdioma(4.5, 'it') === '4,5' && notaNoIdioma(4.5, 'en') === '4.5');
  ok('I-148: 4,5 = 4 cheias + meia', iconesEstrelas(4.5).join() === 'star,star,star,star,star-half');
  ok('I-148: 4,2 = 4 cheias + vazia; 5 = 5 cheias', iconesEstrelas(4.2).join() === 'star,star,star,star,star-outline' && iconesEstrelas(5).every((x) => x === 'star'));

  // ---------- H13: datas no formato do idioma ----------
  ok('H13: en -> en-GB (28/11, nunca 11/28)', intlLocale('en') === 'en-GB' && new Intl.DateTimeFormat(intlLocale('en'), { day: '2-digit', month: '2-digit', timeZone: 'UTC' }).format(new Date('2026-11-28T12:00:00Z')) === '28/11');
  ok('H13: pt -> pt-BR, pt-PT, et-EE, ru-RU, it-IT', intlLocale('pt') === 'pt-BR' && intlLocale('pt-PT') === 'pt-PT' && intlLocale('et') === 'et-EE' && intlLocale('ru') === 'ru-RU' && intlLocale('it') === 'it-IT');

  // ---------- I-162: centro das sugestoes sem GPS ----------
  ok('I-162: regiao US + idioma et -> Estonia (antes nada: sem sugestao)', centroPara('US', 'et').lat === 59.437);
  ok('I-162: sem regiao + it -> Italia; pt -> Brasil; pt-PT -> Portugal', centroPara(null, 'it').lat === 41.9 && centroPara('', 'pt').lat === -23.55 && centroPara(undefined, 'pt-PT').lat === 38.72);
  ok('I-162: regiao conhecida vale mais que o idioma', centroPara('ee', 'pt').lat === 59.437);

  // ---------- I-11/I-12: voltar a mesma tela depois do login ----------
  ok('rota com parametro extra', rotaParaVoltar('/pecas/abc', { id: 'abc', pedido: 'p1' }) === '/pecas/abc?pedido=p1');
  ok('rota so com o segmento', rotaParaVoltar('/servico/123', { id: '123' }) === '/servico/123');

  // ---------- I-44: prazo das leituras ----------
  let esgotou = false;
  try { await comLimite(new Promise(() => {}), 30); } catch { esgotou = true; }
  ok('I-44: leitura sem resposta rejeita no prazo', esgotou);
  ok('I-44: resposta a tempo passa', (await comLimite(Promise.resolve(7), 1000)) === 7);

  // ---------- PB05: quantidade inteira ----------
  ok('PB05: "2,5" -> "2" (antes 25), "3.9" -> "3", "12" -> "12"', soInteiro('2,5') === '2' && soInteiro('3.9') === '3' && soInteiro('12') === '12' && soInteiro('') === '');

  // ---------- F1/H23: agendamento orfao fora do Hoje ----------
  const base = { status: 'agendado', no_show: false, data_inicio: '2026-11-13T10:00:00Z', checkin_ate: null, data_fim: null, created_at: '2026-11-01T00:00:00Z', etapas: [] };
  const evs = [
    { ...base, id: 'orfao', tipo: 'plataforma', solicitacao_id: null, titulo: 'Remont broneeritud' },
    { ...base, id: 'balcao', tipo: 'manual', solicitacao_id: null, titulo: 'Toyota' },
    { ...base, id: 'normal', tipo: 'plataforma', solicitacao_id: 's1', solicitacao: { status: 'aceita' } },
  ] as unknown as EventoHoje[];
  ok('F1: pedido apagado (plataforma sem pedido) nao aparece; balcao e normal ficam', carrosDoHoje(evs).map((e) => e.id).sort().join() === 'balcao,normal');

  // ---------- textos do pacote fixApp ----------
  for (const l of IDIOMAS_APP) {
    const tx = textos(l);
    // regras do dono para textos de motorista: nunca "tasuta/gratis/free", nem "sem cadastro"
    ok(`fixApp ${l}: sem "tasuta/gratis" nem "sem cadastro"`, !Object.values(tx).some((v) => /tasuta|gr[aá]tis|бесплатн|free|konto pole vaja|без регистрации|sem cadastro|senza registr/i.test(v)));
  }
  // H9 revertido (dono 29/11): "Umbes 2 minutit" E permitido (a unica frase de tempo permitida); "tasuta" nao
  ok('H9: textos da entrada do app iguais aos originais (sem "tasuta")', IDIOMAS_APP.every((l) => {
    const j = JSON.parse(fs.readFileSync(path.join(MOBILE, `i18n/locales/${l}.json`), 'utf8'));
    return /2/.test(j.auth.pedirSemContaTexto) && !/tasuta|gr[aá]tis|бесплатн|free/i.test(j.auth.pedirSemContaTexto + j.pedidoSemConta.subtitulo);
  }));
  ok('H7: andamento sem "Check-in" em ingles no et/ru/pt/it', ['et', 'ru', 'pt', 'pt-PT', 'it'].every((l) => !/check-in/i.test((PACOTES as any).andamento[l].checkin)));
  ok('H15: "aguardando pecas" e "pausa pecas" com nomes diferentes nos 6 idiomas', IDIOMAS_APP.every((l) => (PACOTES as any).servico[l].etapa_aguardando_pecas !== (PACOTES as any).servico[l].etapa_pausa_pecas));
  ok('B07/H19: texto da revisao sem "3 saidas" nem "perfil"', !/kehtib algne summa|profiilile/.test(textos('et').revisaoTexto) && !/профил/.test(textos('ru').revisaoTexto));

  // ---------- pedidos do dono 29/11 ----------
  // ponto 3: calendario (segunda a domingo)
  const nov = gradeDoMes('2026-11');
  ok('calendario nov/2026: comeca no domingo dia 1 (6 casas vazias antes), 30 dias, semanas inteiras', nov.slice(0, 6).every((x) => x === null) && nov[6] === '2026-11-01' && nov.filter(Boolean).length === 30 && nov.length % 7 === 0);
  const fev = gradeDoMes('2027-02');
  ok('calendario fev/2027 (comeca segunda): 28 dias, sem casa vazia antes', fev[0] === '2027-02-01' && fev.filter(Boolean).length === 28);
  ok('troca de mes passa o ano', somarMes('2026-12', 1) === '2027-01' && somarMes('2027-01', -1) === '2026-12' && mesDe('2026-11-29') === '2026-11');
  // pontos 1, 2, 5, 7: textos nos 6 idiomas
  ok('ponto 2: "Valmis/Готово/Done" nos 6 idiomas', textos('et').valmis === 'Valmis' && textos('ru').valmis === 'Готово' && textos('en').valmis === 'Done' && IDIOMAS_APP.every((l) => !!textos(l).valmis && !!textos(l).fecharTeclado));
  ok('ponto 5: textos do chat de suporte iguais aos do site (Kirjuta BipFixile)', textos('et').sup_titulo === 'Kirjuta BipFixile' && IDIOMAS_APP.every((l) => !!textos(l).sup_placeholder && !!textos(l).sup_enviar));
  ok('ponto 1: aviso amigavel quando a mudanca de endereco nao esta disponivel', IDIOMAS_APP.every((l) => !!textos(l).enderecoIndisponivel));
  ok('ponto 7: "confirmar a data do cliente aceita o orcamento" nos 6 idiomas', IDIOMAS_APP.every((l) => !!(PACOTES as any).posAceite[l].nd_confirmarAviso));
  ok('ponto 7 (lado do motorista): "a confirmacao da oficina aceita o orcamento" nos 6 idiomas', IDIOMAS_APP.every((l) => /\S/.test(textos(l).avisoAceitaNaHora || '')) && /kohe vastu/.test(textos('et').avisoAceitaNaHora));
  ok('ponto 9: esqueci a senha - "ja enviamos", "tentativas demais" e "pasta de spam" nos 6 idiomas, sem promessa de tempo', IDIOMAS_APP.every((l) => !!textos(l).senhaJaEnviada && !!textos(l).senhaLimite && !!textos(l).senhaSpam && !/\d+\s*(min|минут|minut)/i.test(textos(l).senhaJaEnviada)));

  console.log(`\n${total - falhas}/${total} ${falhas ? `FALHAS: ${falhas}` : 'TUDO OK'}`);
  process.exit(falhas ? 1 : 0);
})();
