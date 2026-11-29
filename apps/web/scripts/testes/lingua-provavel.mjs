// Teste da detecao local de lingua (lib/lingua-provavel.ts), sem site nem banco:
//   node --experimental-strip-types scripts/testes/lingua-provavel.mjs
// "pula" = o texto ja esta na lingua de quem le e NAO vai ao tradutor.
// O importante: nunca pular quando a lingua e outra (a pessoa ficaria sem traducao).
import { jaNaLingua, linguaDoTexto, origemProvavel } from '../../src/lib/lingua-provavel.ts';

const casos = [
  // [texto, lingua de quem le, deve pular?]
  ['Tagumised pidurisadulad kriuksuvad, vaja vahetada klotsid ja kettad.', 'et', true],
  ['Tere! Kas homme kell 10 sobib?', 'et', true],
  ['Aitäh', 'et', true],
  ['Задние суппорта скрипят, нужно поменять колодки и диски.', 'ru', true],
  ['Здравствуйте, можно завтра в 10? BMW X5', 'ru', true],
  ['Preciso trocar as pastilhas de freio do meu carro, está fazendo barulho.', 'pt', true],
  ['Preciso trocar as pastilhas de freio do meu carro.', 'pt-PT', true],
  ['The rear brakes are squeaking, I need new pads for my car please.', 'en', true],
  ['Ciao, la macchina non parte, ho bisogno di una mano per domani.', 'it', true],
  ['120 €', 'ru', true],
  ['123 ABC', 'et', true],
  // lingua diferente: tem que traduzir
  ['Tagumised pidurisadulad kriuksuvad, vaja vahetada klotsid ja kettad.', 'ru', false],
  ['Tere! Kas homme kell 10 sobib?', 'ru', false],
  ['Задние суппорта скрипят, нужно поменять колодки и диски.', 'et', false],
  ['Здравствуйте', 'et', false],
  ['Добрий день, потрібно замінити колодки', 'ru', false], // ucraniano
  ['The rear brakes are squeaking, I need new pads for my car please.', 'et', false],
  ['Preciso trocar as pastilhas de freio do meu carro.', 'en', false],
  ['Ciao, la macchina non parte, ho bisogno di una mano per domani.', 'pt', false],
  ['Preciso trocar as pastilhas de freio do meu carro.', 'it', false],
  ['Ma no, grazie', 'et', false],
  ['I will see you tomorrow', 'et', false],
  ['Tagumised pidurid. Задние тормоза скрипят сильно, очень.', 'et', false], // misto
  ['Tagumised pidurid ja klotsid. Задние тормоза.', 'ru', false],
  ['Ok', 'et', false], // sem sinal: vai ao tradutor (cache depois)
  ['СРОЧНО', 'et', false],
  ['BMW X5 2015', 'ru', true],
  // auditoria Fable 03/11: linguas vizinhas nao passam por lingua do site
  ['Hyvää päivää', 'et', false],
  ['Tänään ei käy, mutta huomenna on ok', 'et', false],
  ['Auto ei käynnisty ja ovi on rikki', 'et', false],
  ['Kiitos, nähdään huomenna', 'et', false],
  ['Jarrut vinkuvat ja öljy vuotaa', 'et', false],
  ['Schöne Grüße', 'et', false],
  ['Ja, gerne', 'et', false],
  ['Благодаря, ще дойда утре', 'ru', false],
  ['Добре, дякую', 'ru', false],
  ['URGENT', 'et', false],
  ['Спасибо!', 'ru', true],
  ['Auto ei käivitu, palun aidake', 'et', true],
];

let falhas = 0;
for (const [texto, lingua, esperado] of casos) {
  const r = jaNaLingua(texto, lingua);
  const certo = r === esperado;
  if (!certo) falhas++;
  console.log(`${certo ? 'ok  ' : 'FALHA'} ${lingua.padEnd(5)} ${esperado ? 'pula     ' : 'traduz   '} ${texto.slice(0, 60)}`);
}
// lingua de origem (para o glossario do DeepL): so quando ha certeza
const origens = [
  ['Tagumised pidurisadulad kriuksuvad, vaja vahetada klotsid ja kettad.', 'et'],
  ['Kas saate homme hommikul auto vastu võtta?', 'et'],
  ['Нужно заменить колодки и проточить диски.', 'ru'],
  ['Preciso trocar as pastilhas de freio do meu carro.', 'pt'],
  ['Добрий день, потрібно замінити колодки', null],
  ['Ok', null],
  ['123 ABC', null],
  ['Tagumised pidurid. Задние тормоза скрипят сильно, очень.', null],
  ['Auto ei käynnisty ja ovi on rikki', null], // finlandes: nunca com origem ET fixa
  ['Благодаря, ще дойда утре', null],
  ['Tere!', null], // curto demais para fixar a origem
];
for (const [texto, esperado] of origens) {
  const r = linguaDoTexto(texto);
  if (r !== esperado) falhas++;
  console.log(`${r === esperado ? 'ok  ' : 'FALHA'} origem ${String(esperado).padEnd(5)} ${texto.slice(0, 60)}${r !== esperado ? ' (deu ' + r + ')' : ''}`);
}
// origem para o tradutor (29/11): estoniano curto nunca e finlandes; so et/ru/en/pt/it
const provaveis = [
  ['Tere', 'et'],
  ['Tere!', 'et'],
  ['Jah, sobib', 'et'],
  ['Auto on valmis', 'et'],
  ['Millal saab?', 'et'],
  ['Aitäh, homme sobib', 'et'],
  ['Привет', 'ru'],
  ['Да, подходит', 'ru'],
  ['Когда можно забрать?', 'ru'],
  ['Yes, thanks', 'en'],
  ['When can I come?', 'en'],
  ['Ok', null],
  ['123 ABC', null],
  // ingles comum com palavras que existem em et/pt: sem origem forcada (revisao Fable 29/11)
  ['Hold on', null],
  ['I see', null],
  ['Come on', null],
  ['Let me see', null],
  ['Ja', null],
  ['No', null],
  ['Mis on?', 'et'],
  ['Добрий день, дякую', null], // ucraniano: o DeepL decide
  ['Tagumised pidurid. Задние тормоза скрипят сильно, очень.', null], // misto
  ['Tagumised pidurisadulad kriuksuvad, vaja vahetada klotsid ja kettad.', 'et'], // longo: regra rigida
];
for (const [texto, esperado] of provaveis) {
  const r = origemProvavel(texto);
  if (r !== esperado) falhas++;
  console.log(`${r === esperado ? 'ok  ' : 'FALHA'} provavel ${String(esperado).padEnd(5)} ${texto.slice(0, 60)}${r !== esperado ? ' (deu ' + r + ')' : ''}`);
}
// quem le em estoniano: a frase curta em estoniano nao vai ao tradutor
for (const texto of ['Tere', 'Jah, sobib', 'Auto on valmis', 'Millal saab?']) {
  const r = jaNaLingua(texto, 'et') || origemProvavel(texto) === 'et';
  if (!r) falhas++;
  console.log(`${r ? 'ok  ' : 'FALHA'} et le et  ${texto}`);
}
console.log(falhas ? `${falhas} FALHA(S)` : 'TUDO OK');
process.exit(falhas ? 1 : 0);
