// Botoes de IA no app (28/11): regras puras (lib/ia.ts, espelho do site) + textos do pacote iaApp + o tipo pelo
// conteudo da rota /api/ler-orcamento (apps/web/src/lib/tipo-arquivo.ts).
//   cd apps/web && npx tsx ../mobile/scripts/teste-ia.ts
// require (como teste-hoje.ts): o tsc do app nao tem os tipos do node
const fs = require('node:fs');
const path = require('node:path');
import i18next from 'i18next';
import {
  blocosAnalise, juntarBlocos, separarBlocos, estimativaValida, formatoNovo, faixa, horasEstimadas, chaveSeveridade, chaveErroAnalise,
  estadoDaLeitura, tipoDoArquivo, extensaoDoTipo, aplicarDocumento, valorParaCampo, perguntasParaChat, estadoTranscricao, listaTextos, MAX_DOCUMENTO,
} from '../lib/ia';
import { lerValor } from '../lib/valor';
import { acaoEtiquetaIA, etiquetasMarcadas, temPreco, linhaIASemPreco, semLinhasIASemPreco, linhaInicialIntocada } from '../../../packages/shared/etiquetas-ia';
import { itensParaGravar, type ItemForm } from '../lib/orcamento-form';
import { PACOTES, IDIOMAS_APP } from '../i18n/pacotes';
import { tipoPeloConteudo, TIPO_OK } from '../../web/src/lib/tipo-arquivo';

let falhas = 0;
const ok = (nome: string, cond: boolean, extra?: unknown) => { if (!cond) { falhas++; console.log('FALHA', nome, extra ?? ''); } else console.log('ok   ', nome); };
const ss = (s: string) => s.replace(/[  ]/g, ' ');

// 1. analise: blocos na ordem da tela, ida e volta pela traducao
const analise: any = {
  id: 'a', solicitacao_id: 's', resumo: 'Kriimustus esistangel', severidade: 'grave',
  pecas_afetadas: ['Esistange', '', 3], checklist_inspecao: ['Kinnitused', 'Andurid'],
  estimativa_custo: { min: 100, max: 150, pecas_min: 60, pecas_max: 90, mao_obra_min: 40, mao_obra_max: 60, horas_min: 1.5, horas_max: 2 },
  confianca: 0.8, raw_response: { versao: 2, observacoes: ['Kontrolli andureid'], perguntas_sugeridas: ['Kas tuled põlevad?', ' '] }, created_at: '',
};
const b = blocosAnalise(analise);
ok('blocos: textos vazios e nao-texto saem', b.pecas.length === 1 && b.perguntas.length === 1 && b.checklist.length === 2, b);
const lista = juntarBlocos(b);
ok('blocos: ordem resumo, pecas, checklist, observacoes, perguntas', lista.join('|') === 'Kriimustus esistangel|Esistange|Kinnitused|Andurid|Kontrolli andureid|Kas tuled põlevad?');
const volta = separarBlocos(b, lista.map((x) => `T:${x}`));
ok('blocos: traducao volta a cada bloco', volta.resumo === 'T:Kriimustus esistangel' && volta.checklist[1] === 'T:Andurid' && volta.perguntas[0] === 'T:Kas tuled põlevad?');
ok('blocos: sem traducao (lista vazia) fica o original', separarBlocos(b, []).resumo === 'Kriimustus esistangel');
ok('blocos: analise nula = tudo vazio', juntarBlocos(blocosAnalise(null)).join('') === '');
ok('listaTextos: nao-lista = []', listaTextos('x').length === 0 && listaTextos(null).length === 0);

// 2. estimativa
ok('estimativa: max 0 nao aparece (teste 05/11)', estimativaValida({ ...analise, estimativa_custo: { min: 0, max: 0 } }) === null);
ok('estimativa: valida aparece', estimativaValida(analise)?.max === 150);
ok('formato novo (versao 2) / antigo', formatoNovo(analise) && !formatoNovo({ ...analise, raw_response: {} }));
ok('faixa: dois valores', ss(faixa(100, 150, 'EUR', 'et') || '') === '100,00 € – 150,00 €', faixa(100, 150, 'EUR', 'et'));
ok('faixa: iguais = ≈', ss(faixa(80, 80, 'EUR', 'en') || '') === '≈ €80.00', faixa(80, 80, 'EUR', 'en'));
ok('faixa: falta um lado = null', faixa(null, 10, 'EUR', 'et') === null);
ok('horas: faixa na lingua (et com virgula)', horasEstimadas(analise.estimativa_custo, 'et') === '1,5–2', horasEstimadas(analise.estimativa_custo, 'et'));
ok('horas: iguais', horasEstimadas({ min: 1, max: 1, horas_min: 3, horas_max: 3 }, 'en') === '3');
ok('horas: sem horas = null', horasEstimadas({ min: 1, max: 2 }, 'en') === null);
ok('severidade: chaves', chaveSeveridade('leve') === 'severidadeLeve' && chaveSeveridade('severo') === 'severidadeSevero' && chaveSeveridade('xx') === 'severidadeModerado' && chaveSeveridade(null) === 'severidadeModerado');
ok('erro da analise: codigos da rota', chaveErroAnalise('IA_OCUPADA') === 'erroIaOcupada' && chaveErroAnalise('SEM_FOTOS') === 'erroSemFotos' && chaveErroAnalise('FOTO_INVALIDA') === 'erroFotoInvalida' && chaveErroAnalise('ERRO') === 'erroGenerico' && chaveErroAnalise(undefined) === 'erroGenerico');

// 3. leitura do orcamento
ok('leitura: 200 = ok', estadoDaLeitura(200) === 'ok');
ok('leitura: 503 IA_OCUPADA = ocupada', estadoDaLeitura(503, 'IA_OCUPADA') === 'ocupada');
ok('leitura: 400 ARQUIVO_GRANDE = grande', estadoDaLeitura(400, 'ARQUIVO_GRANDE') === 'grande');
ok('leitura: 422/429/0 = erro (como o site)', estadoDaLeitura(422, 'FOTO_INVALIDA') === 'erro' && estadoDaLeitura(429, 'MUITAS_TENTATIVAS') === 'erro' && estadoDaLeitura(0) === 'erro');
ok('leitura: limite 10 MB = rota', MAX_DOCUMENTO === 10 * 1024 * 1024);
ok('tipo: do seletor quando aceito', tipoDoArquivo('file:///x/IMG_1.HEIC', 'image/heic') === 'image/heic');
ok('tipo: octet-stream -> pela extensao', tipoDoArquivo('file:///x/a.png', 'application/octet-stream') === 'image/png');
ok('tipo: sem nada -> jpeg', tipoDoArquivo('content://media/123', null) === 'image/jpeg');
ok('tipo: extensao do nome', extensaoDoTipo('image/png') === 'png' && extensaoDoTipo('image/jpeg') === 'jpg');
const doc = { itens: [{ descricao: 'Esistange värvimine', tipo: 'mao_de_obra', quantidade: 1, valor_unitario: 180.5 }, { descricao: 'Kinnitus', tipo: 'xx', quantidade: 2.4, valor_unitario: 12 }, { descricao: ' ', tipo: 'peca', quantidade: 1, valor_unitario: 5 }], prazo_dias: 3, garantia_dias: 180, observacoes: 'Pakkumine kehtib 30 päeva' };
const G = [0, 30, 90, 180, 365, 730];
const ap = aplicarDocumento(doc, { observacoes: 'Meie märkus', prazoDias: 1, garantia: null }, G);
ok('documento: itens substituem; sem descricao sai; tipo desconhecido = outro', ap.itens.length === 2 && ap.itens[1].tipo === 'outro' && ap.itens[0].tipo === 'mao_de_obra', ap.itens);
ok('documento: quantidade inteira >= 1', ap.itens[1].quantidade === 2);
ok('documento: prazo e garantia vieram', ap.prazoDias === 3 && ap.garantia === 180);
ok('documento: observacoes da IA DEPOIS das da oficina', ap.observacoes === 'Meie märkus\nPakkumine kehtib 30 päeva', ap.observacoes);
const ap2 = aplicarDocumento({ itens: doc.itens, garantia_dias: 200 }, { observacoes: '', prazoDias: 2, garantia: 90 }, G);
ok('documento: garantia fora das opcoes do app fica como estava; sem prazo fica o atual', ap2.garantia === 90 && ap2.prazoDias === 2 && ap2.observacoes === '');
ok('documento: sem itens = lista vazia (a tela nao troca nada)', aplicarDocumento({ itens: [] }, { observacoes: '', prazoDias: 1, garantia: null }, G).itens.length === 0);
for (const l of IDIOMAS_APP) {
  const v = valorParaCampo(180.5, l);
  if (lerValor(v) !== 180.5) ok(`valor no campo (${l}) le de volta`, false, v);
}
ok('valor no campo: 6 idiomas leem de volta (lerValor)', IDIOMAS_APP.every((l) => lerValor(valorParaCampo(1234.56, l)) === 1234.56 && lerValor(valorParaCampo(99, l)) === 99));
ok('valor no campo: zero = campo vazio', valorParaCampo(0, 'et') === '');

// 4. perguntas no chat
ok('perguntas: antes do orcamento', perguntasParaChat({ perguntas_sugeridas: ['A?', 'B?'] }, false).length === 2);
ok('perguntas: depois do orcamento, nenhuma', perguntasParaChat({ perguntas_sugeridas: ['A?'] }, true).length === 0);
ok('perguntas: sem analise / formato estranho', perguntasParaChat(null, false).length === 0 && perguntasParaChat({ perguntas_sugeridas: 'x' }, false).length === 0);
ok('perguntas: no maximo 6', perguntasParaChat({ perguntas_sugeridas: Array.from({ length: 9 }, (_, i) => `P${i}?`) }, false).length === 6);

// 5. transcricao
ok('transcricao: pronta', estadoTranscricao('Tere', 'concluida', false) === 'pronta' && estadoTranscricao('Tere', null, false) === 'pronta');
ok('transcricao: pedindo = processando', estadoTranscricao(null, null, true) === 'processando');
ok('transcricao: "processando" no banco sem pedido daqui NAO prende a tela', estadoTranscricao(null, 'processando', false) === 'nenhuma');
ok('transcricao: erro = tentar de novo', estadoTranscricao(null, 'erro', false) === 'erro');
ok('transcricao: nada ainda = Transcrever', estadoTranscricao(null, 'pendente', false) === 'nenhuma' && estadoTranscricao(null, undefined, false) === 'nenhuma');

// 6. tipo pelo conteudo (rota)
const bytes = (...partes: (string | number[])[]) => new Uint8Array(partes.flatMap((x) => (typeof x === 'string' ? Array.from(x, (c) => c.charCodeAt(0)) : x)));
const jpg = bytes([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]);
const png = bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
const webp = bytes('RIFF', [1, 2, 3, 4], 'WEBPVP8 ');
const heic = bytes([0, 0, 0, 0x18], 'ftypheic', [0, 0, 0, 0, 0, 0, 0, 0]);
ok('conteudo: jpeg/png/webp/pdf/heic', tipoPeloConteudo(jpg) === 'image/jpeg' && tipoPeloConteudo(png) === 'image/png' && tipoPeloConteudo(webp) === 'image/webp' && tipoPeloConteudo(bytes('%PDF-1.7')) === 'application/pdf' && tipoPeloConteudo(heic) === 'image/heic');
ok('conteudo: outro arquivo = null (rota responde TIPO_ARQUIVO)', tipoPeloConteudo(bytes('GIF89a....')) === null && tipoPeloConteudo(new Uint8Array(0)) === null);
ok('conteudo: tipos aceitos iguais aos do app', ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'].every((x) => TIPO_OK.test(x) && tipoDoArquivo('a', x) === x));

// 7. textos do pacote iaApp: 6 idiomas, mesmas chaves, iguais ao site, sem ICU, variaveis certas
const pac = PACOTES.iaApp as Record<string, Record<string, string>>;
const chaves = Object.keys(pac.pt).sort();
ok('pacote iaApp: 6 idiomas com as mesmas chaves', IDIOMAS_APP.every((l) => Object.keys(pac[l]).sort().join() === chaves.join()));
ok('pacote iaApp: nenhum texto vazio', IDIOMAS_APP.every((l) => Object.values(pac[l]).every((v) => typeof v === 'string' && v.trim().length > 0)));
ok('pacote iaApp: sem ICU (plural/select)', IDIOMAS_APP.every((l) => Object.values(pac[l]).every((v) => !/\{\w+,\s*(plural|select)/.test(v))));
// roda de apps/web (cabecalho): caminhos a partir dali
const MOBILE = path.resolve(process.cwd(), '../mobile');
const WEB = path.resolve(process.cwd(), 'messages');
const site = (l: string) => fs.readdirSync(WEB).filter((f: string) => f === `${l}.json` || (f.startsWith(`${l}.`) && f.endsWith('.json'))).reduce((o: any, f: string) => ({ ...o, ...JSON.parse(fs.readFileSync(path.join(WEB, f), 'utf8')) }), {} as any);
const PREF: Record<string, string> = { da_: 'damageAnalysis', orc_: 'oficinaEnviarOrcamento', au_: 'audioMessage', msg_: 'oficinaMensagemDetalhe' };
let iguais = true;
for (const l of IDIOMAS_APP) {
  const s = site(l);
  for (const k of chaves) {
    // orc_etiquetaDica (01/12): o app diz 'toque', o site 'clique' (oficinaEnviarOrcamento.iaEtiquetaDica)
    if (k === 'orc_importarTextoApp' || k === 'orc_importarGaleria' || k === 'orc_etiquetaDica') continue;
    const p = Object.keys(PREF).find((x) => k.startsWith(x))!;
    if (s[PREF[p]]?.[k.slice(p.length)] !== pac[l][k]) { iguais = false; console.log('  diferente', l, k); }
  }
}
ok('pacote iaApp: textos iguais aos do site (mesmas traducoes revisadas)', iguais);
const vars = (v: string) => (v.match(/\{(\w+)\}/g) || []).sort().join();
ok('pacote iaApp: mesmas variaveis nos 6 idiomas', chaves.every((k) => IDIOMAS_APP.every((l) => vars(pac[l][k]) === vars(pac.pt[k]))));
ok('pacote iaApp: o texto do app nao promete PDF pelo app (manda para o site)', IDIOMAS_APP.every((l) => /bipfix\.com/.test(pac[l].orc_importarTextoApp)));
// interpolacao como no app (i18n/index.ts: chave simples) - {count} do checklist e {percent}
const i18 = i18next.createInstance();
i18.init({ resources: Object.fromEntries(IDIOMAS_APP.map((l) => [l, { translation: { iaApp: pac[l] } }])), lng: 'et', initAsync: false, interpolation: { escapeValue: false, prefix: '{', suffix: '}' } } as any);
for (const l of IDIOMAS_APP) {
  const tl = i18.getFixedT(l);
  const c = tl('iaApp.da_checklistInspecao', { count: 4 });
  const p = tl('iaApp.da_confianca', { percent: 80 });
  const h = tl('iaApp.da_estimativaHoras', { horas: '1,5–2' });
  if (!c.includes('4') || c.includes('{') || !p.includes('80') || p.includes('{') || !h.includes('1,5–2')) ok(`interpolacao ${l}`, false, [c, p, h]);
}
ok('interpolacao: {count} (checklist), {percent}, {horas} nos 6 idiomas', true);

// 8. as telas usam as chaves que existem (checar-traducoes confere tudo; aqui as dos componentes novos)
const RAIZ = MOBILE;
const usadas = ['components/oficina/AnaliseIA.tsx', 'components/oficina/ImportarOrcamento.tsx', 'components/AudioMensagem.tsx', 'app/conversa/[id].tsx']
  .flatMap((f) => Array.from(fs.readFileSync(path.join(RAIZ, f), 'utf8').matchAll(/t\(`?'?iaApp\.([A-Za-z_]+)/g)).map((m) => (m as RegExpMatchArray)[1])).filter((k) => !k.endsWith('_')); // 'da_${...}' = montada (conferida abaixo)
const dinamicas = fs.readFileSync(path.join(RAIZ, 'components/oficina/AnaliseIA.tsx'), 'utf8').includes('iaApp.da_${chaveSeveridade');
ok('telas: chaves iaApp usadas existem', usadas.length > 10 && usadas.every((k) => k in pac.pt), usadas.filter((k) => !(k in pac.pt)));
ok('telas: severidade e erro montados existem', dinamicas && ['severidadeLeve', 'severidadeModerado', 'severidadeGrave', 'severidadeSevero', 'erroIaOcupada', 'erroSemFotos', 'erroFotoInvalida', 'erroGenerico'].every((k) => `da_${k}` in pac.pt));

// 9. etiquetas da IA no orcamento (01/12, pedido 100172): clicar adiciona linha SEM preco, 2o clique tira; com preco nao apaga
{
  const J = JSON.stringify;
  ok('etiqueta: 1a vez usa a linha vazia', J(acaoEtiquetaIA([{ descricao: '', valor_unitario: 0 }], 0)) === J({ acao: 'adicionar', substituir: 0 }));
  const um = [{ descricao: 'Esistange', valor_unitario: 0, ia: 0 }];
  ok('etiqueta: outra etiqueta vira linha nova no fim', J(acaoEtiquetaIA(um, 1)) === J({ acao: 'adicionar', substituir: null }));
  ok('etiqueta: 2o clique sem preco tira a linha', J(acaoEtiquetaIA(um, 0)) === J({ acao: 'remover', indice: 0 }));
  ok('etiqueta: com preco nao apaga (so mostra)', J(acaoEtiquetaIA([{ descricao: 'x', valor_unitario: 5 }, { descricao: 'Esistange', valor_unitario: 40, ia: 0 }], 0)) === J({ acao: 'mostrar', indice: 1 }));
  ok('etiqueta: texto editado (sem ia) nao e apagado; clique cria outra', acaoEtiquetaIA([{ descricao: 'Esistange + värv', valor_unitario: 0 }], 0).acao === 'adicionar');
  ok('etiqueta: linha so com preco nao e substituida', J(acaoEtiquetaIA([{ descricao: '', valor_unitario: 30 }], 0)) === J({ acao: 'adicionar', substituir: null }));
  const m = etiquetasMarcadas([{ descricao: 'a', valor_unitario: 0, ia: 2 }, { descricao: 'b', valor_unitario: 0 }, { descricao: 'c', valor_unitario: 0, ia: 0 }]);
  ok('etiqueta: marcadas = linhas ligadas', m.size === 2 && m.has(0) && m.has(2));
}

// 10. ajustes do dono 01/12 (tarde): envio tira a linha da etiqueta sem preco; campo vazio em vermelho
{
  const J = JSON.stringify;
  ok('sem preco: vazio/0/NaN/negativo', !temPreco({ valor_unitario: 0 }) && !temPreco({ valor_unitario: NaN }) && !temPreco({ valor_unitario: -3 }) && temPreco({ valor_unitario: 0.5 }));
  ok('etiqueta com preco 0 conta como sem preco (2o clique tira)', J(acaoEtiquetaIA([{ descricao: 'Õhufilter', valor_unitario: 0, ia: 1 }], 1)) === J({ acao: 'remover', indice: 0 }));
  const tela: ItemForm[] = [
    { descricao: 'Õlivahetus', tipo: 'mao_de_obra', quantidade: 1, valor_unitario: 89, ia: 0 },
    { descricao: 'Õhufilter', tipo: 'mao_de_obra', quantidade: 1, valor_unitario: 0, ia: 1 },
    { descricao: 'Salongifilter', tipo: 'peca', quantidade: 2, valor_unitario: NaN, ia: 2 },
    { descricao: 'Kontroll', tipo: 'outro', quantidade: 1, valor_unitario: 0 },
  ];
  ok('linhaIASemPreco: so etiqueta sem preco', J(tela.map(linhaIASemPreco)) === J([false, true, true, false]));
  const fora = semLinhasIASemPreco(tela);
  ok('envio: tira as etiquetas sem preco, mantem a feita a mao com 0', J(fora.map((l) => l.descricao)) === J(['Õlivahetus', 'Kontroll']));
  const g = itensParaGravar(fora, 'Hooldus');
  ok('envio: payload do app = 1 linha da etiqueta com preco + a manual 0 €', g.length === 2 && g[0].valor_total === 89 && g[1].descricao === 'Kontroll' && g[1].valor_unitario === 0);
  ok('envio: so etiquetas sem preco -> nada sobra (o bloqueio de preco continua na tela)', semLinhasIASemPreco([tela[1], tela[2]]).length === 0);
  ok('vermelho: linha inicial em branco e unica = intocada', linhaInicialIntocada([{ descricao: '', valor_unitario: 0 }], 0));
  ok('vermelho: com texto, com etiqueta ou com 2 linhas = mostra', !linhaInicialIntocada([{ descricao: 'x', valor_unitario: 0 }], 0)
    && !linhaInicialIntocada([{ descricao: '', valor_unitario: 0, ia: 0 }], 0) && !linhaInicialIntocada([{ descricao: '', valor_unitario: 0 }, { descricao: '', valor_unitario: 0 }], 0));
}

console.log(falhas ? `\n${falhas} FALHA(S)` : '\ntudo ok');
process.exit(falhas ? 1 : 0);
