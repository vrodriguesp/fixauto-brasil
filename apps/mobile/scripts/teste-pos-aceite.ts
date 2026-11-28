// P2 do ciclo da oficina (28/11): regras puras do pos-aceite (lib/pos-aceite.ts, espelho do site) + textos do pacote.
//   cd apps/web && npx tsx ../mobile/scripts/teste-pos-aceite.ts
import { validarMudancaData, mesmoDiaDaAgenda, diasDePrevisao, estadoItem, itensRemovidos, itensDaRevisao, totalDaRevisao, validarRevisao, estadoSugestao, linhasNovasDatasOk, MOTIVO_MIN } from '../lib/pos-aceite';
import { horaLocalEmUtc } from '../lib/fuso';
import { somarDias } from '../lib/turnos';
import { diaNaOficina } from '../lib/fuso';
import { PACOTES, IDIOMAS_APP } from '../i18n/pacotes';

let falhas = 0;
const ok = (nome: string, cond: boolean, extra?: unknown) => { if (!cond) { falhas++; console.log('FALHA', nome, extra ?? ''); } else console.log('ok   ', nome); };

const hoje = diaNaOficina(new Date(), 'EE');
const d3 = somarDias(hoje, 3), d4 = somarDias(hoje, 4);
const atual = horaLocalEmUtc(d3, '09:00', 'EE'), atualAte = horaLocalEmUtc(d3, '11:00', 'EE');
const base = { atualInicio: atual, atualAte, pais: 'EE', serve: true as boolean | null, combinado: false, motivo: 'Peca atrasada', previsao: null as string | null };

// 1. mudar data (= ProporNovaData do site)
ok('mudar: sem dia -> semData', validarMudancaData({ ...base, linha: null }) === 'semData');
ok('mudar: sem "a data serve?" -> escolhaServe', validarMudancaData({ ...base, serve: null, linha: { data: d4, hora_inicio: '09:00', hora_fim: '11:00' } }) === 'escolhaServe');
ok('mudar: mesma janela -> DATA_IGUAL_ATUAL', validarMudancaData({ ...base, combinado: true, linha: { data: d3, hora_inicio: '09:00', hora_fim: '11:00' } }) === 'DATA_IGUAL_ATUAL');
ok('mudar: previsao antes da chegada -> PREVISAO_ANTES_DA_DATA', validarMudancaData({ ...base, previsao: d3, linha: { data: d4, hora_inicio: '09:00', hora_fim: '11:00' } }) === 'PREVISAO_ANTES_DA_DATA');
ok('mudar: mesmo dia sem "ja combinei" -> mesmoDia', validarMudancaData({ ...base, linha: { data: d3, hora_inicio: '13:00', hora_fim: '15:00' } }) === 'mesmoDia');
ok('mudar: mesmo dia com "ja combinei" -> ok', validarMudancaData({ ...base, combinado: true, linha: { data: d3, hora_inicio: '13:00', hora_fim: '15:00' } }) === null);
ok(`mudar: motivo < ${MOTIVO_MIN} -> motivoCurto`, validarMudancaData({ ...base, motivo: ' abc ', linha: { data: d4, hora_inicio: '09:00', hora_fim: '11:00' } }) === 'motivoCurto');
ok('mudar: outro dia, "nao serve", pedir -> ok', validarMudancaData({ ...base, serve: false, previsao: d4, linha: { data: d4, hora_inicio: '09:00', hora_fim: '11:00' } }) === null);
// dia da agenda no fuso da OFICINA: 22:30 UTC em Tallinn (UTC+2) ja e o dia seguinte
const tarde = `${d3}T22:30:00.000Z`;
ok('mudar: mesmo dia no fuso da oficina (EE)', mesmoDiaDaAgenda(somarDias(d3, 1), tarde, 'EE') && !mesmoDiaDaAgenda(d3, tarde, 'EE'));
ok('mudar: mesmo dia no fuso da oficina (BR)', mesmoDiaDaAgenda(d3, tarde, 'BR'));
// previsao: so dias abertos (domingo fechado no padrao)
const dom = (() => { let d = hoje; while (new Date(`${d}T12:00:00Z`).getUTCDay() !== 0) d = somarDias(d, 1); return d; })();
const prev = diasDePrevisao(somarDias(dom, -1), null, 3);
ok('previsao: pula o dia fechado (domingo)', prev.length === 3 && !prev.includes(dom) && prev[0] === somarDias(dom, -1), prev);

// 2. revisao de itens/valor (= orcamento/[id] do site + api/orcamento-revisao)
const orig = [{ descricao: 'Troca de óleo', tipo: 'mao_de_obra', quantidade: 1, valor_unitario: 80 }, { descricao: 'Filtro', tipo: 'peca', quantidade: 1, valor_unitario: 20 }];
ok('revisao: item igual (maiusculas/espacos) = sem selo', estadoItem({ descricao: '  troca de ÓLEO ', tipo: 'mao_de_obra', quantidade: 1, valor_unitario: 80 }, orig) === null);
ok('revisao: valor mudou = alterado', estadoItem({ descricao: 'Filtro', tipo: 'peca', quantidade: 1, valor_unitario: 25 }, orig) === 'alterado');
ok('revisao: descricao nova = novo', estadoItem({ descricao: 'Pastilhas', tipo: 'peca', quantidade: 2, valor_unitario: 40 }, orig) === 'novo');
ok('revisao: item vazio = sem selo', estadoItem({ descricao: ' ', tipo: 'peca', quantidade: 1, valor_unitario: 0 }, orig) === null);
ok('revisao: removidos', JSON.stringify(itensRemovidos([orig[0]], orig).map((i) => i.descricao)) === '["Filtro"]');
const limpos = itensDaRevisao([{ descricao: ' A ', tipo: 'peca', quantidade: 0, valor_unitario: 10.005 }, { descricao: '', tipo: 'peca', quantidade: 3, valor_unitario: 9 }, { descricao: 'B', tipo: 'outro', quantidade: 5000, valor_unitario: -3 }]);
ok('revisao: limpeza igual a rota (sem descricao sai, qtd 1..999, valor >= 0)', limpos.length === 2 && limpos[0].descricao === 'A' && limpos[0].quantidade === 1 && limpos[1].quantidade === 999 && limpos[1].valor_unitario === 0, limpos);
ok('revisao: total com centavos', totalDaRevisao([{ descricao: 'x', tipo: 'peca', quantidade: 3, valor_unitario: 33.33 }]) === 99.99);
ok('revisao: mesmo valor -> REVISAO_SEM_MUDANCA', validarRevisao(orig, 'Motivo longo', 100) === 'REVISAO_SEM_MUDANCA');
ok('revisao: motivo curto', validarRevisao([...orig, { descricao: 'Pastilhas', tipo: 'peca', quantidade: 1, valor_unitario: 40 }], 'abc', 100) === 'motivoCurto');
ok('revisao: sem item', validarRevisao([{ descricao: '', tipo: 'peca', quantidade: 1, valor_unitario: 1 }], 'Motivo longo', 100) === 'semItem');
ok('revisao: valor novo -> ok', validarRevisao([...orig, { descricao: 'Pastilhas', tipo: 'peca', quantidade: 1, valor_unitario: 40 }], 'Encontramos pastilhas gastas', 100) === null);

// 3. novas datas do motorista (= NovasDatasPedidas do site)
const ctx = { horario: { seg: { aberto: true, inicio: '08:00', fim: '18:00' }, ter: { aberto: true, inicio: '08:00', fim: '18:00' }, qua: { aberto: true, inicio: '08:00', fim: '18:00' }, qui: { aberto: true, inicio: '08:00', fim: '18:00' }, sex: { aberto: true, inicio: '08:00', fim: '18:00' }, sab: { aberto: false }, dom: { aberto: false } } };
const sabado = (() => { let d = somarDias(hoje, 2); while (new Date(`${d}T12:00:00Z`).getUTCDay() !== 6) d = somarDias(d, 1); return d; })();
const util = (() => { let d = somarDias(hoje, 2); while ([0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay())) d = somarDias(d, 1); return d; })();
ok('sugestao: dia fechado pelo perfil', estadoSugestao({ data: sabado, turno: 'manha' }, ctx, 'EE') === 'fechado');
ok('sugestao: dia util daqui a 2+ dias vale', estadoSugestao({ data: util, turno: 'tarde' }, ctx, 'EE') === 'vale');
ok('sugestao: ontem ja passou', estadoSugestao({ data: somarDias(hoje, -1), turno: 'manha' }, null, 'EE') === 'passou');
// janela do motorista (114): comeca em menos de 2 h = passou
const agora = new Date(Date.parse(horaLocalEmUtc(util, '09:00', 'EE')) - 3600e3);
ok('sugestao: janela do motorista em < 2 h = passou', estadoSugestao({ data: util, turno: 'manha', janela: { inicio: '09:00', fim: '11:00' } }, ctx, 'EE', agora) === 'passou');
ok('sugestao: janela do motorista em 2 h = vale', estadoSugestao({ data: util, turno: 'manha', janela: { inicio: '11:00', fim: '13:00' } }, ctx, 'EE', agora) === 'vale');
ok('outras datas: vazio nao vale', !linhasNovasDatasOk([], ctx, 'EE'));
ok('outras datas: dia util futuro vale', linhasNovasDatasOk([{ data: util, hora_inicio: '09:00', hora_fim: '11:00', previsao: somarDias(util, 1) }], ctx, 'EE'));
ok('outras datas: previsao antes da chegada nao vale', !linhasNovasDatasOk([{ data: util, hora_inicio: '09:00', hora_fim: '11:00', previsao: somarDias(util, -1) }], ctx, 'EE'));
ok('outras datas: dia fechado nao vale', !linhasNovasDatasOk([{ data: sabado, hora_inicio: '09:00', hora_fim: '11:00' }], ctx, 'EE'));
ok('outras datas: janela passada nao vale', !linhasNovasDatasOk([{ data: somarDias(hoje, -1), hora_inicio: '09:00', hora_fim: '11:00' }], null, 'EE'));

// 4. textos do pacote posAceite: 6 idiomas, mesmas chaves, mesmas variaveis, sem ICU, nada vazio
const pa = PACOTES.posAceite;
const chaves = Object.keys(pa.pt);
const vars = (s: string) => (String(s).match(/\{(\w+)\}/g) || []).sort().join(',');
ok('posAceite: pacote tem chaves', chaves.length > 100, chaves.length);
for (const l of IDIOMAS_APP) {
  const o = pa[l] as Record<string, string>;
  const faltam = chaves.filter((k) => typeof o[k] !== 'string' || !o[k].trim());
  const varDif = chaves.filter((k) => vars(o[k]) !== vars((pa.pt as Record<string, string>)[k]));
  const icu = chaves.filter((k) => /\{\w+,\s*(plural|select)/.test(o[k] || ''));
  ok(`posAceite ${l}: completo, mesmas variaveis, sem ICU`, !faltam.length && !varDif.length && !icu.length, { faltam, varDif, icu });
}
// regra de texto: nada de promessa em nome da oficina nem "sem cadastro"/"varios orcamentos" nas chaves novas
const proibido = /sem cadastro|sem conta|vários orçamentos|a oficina vai ligar|garantimos/i;
ok('posAceite pt: sem textos proibidos', !chaves.some((k) => proibido.test((pa.pt as Record<string, string>)[k])));

console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTUDO OK');
process.exit(falhas ? 1 : 0);
