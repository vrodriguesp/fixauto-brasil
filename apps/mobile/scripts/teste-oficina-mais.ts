// P5 (28/11): regras puras das telas "Mais" da oficina (lib/oficina-mais.ts, espelho das paginas do site) +
// textos do pacote oficinaMais nos 6 idiomas. Sem tsx no projeto: compila com o tsc do app e roda com node:
//   npx tsc apps/mobile/scripts/teste-oficina-mais.ts --outDir <tmp> --module commonjs --target es2022 --skipLibCheck --resolveJsonModule --esModuleInterop
//   node <tmp>/scripts/teste-oficina-mais.js
import {
  DIA_MS, montarGarantias, resumoAvaliacoes, estrelasCheias, rotuloCliente, nomeFuncionario, ordenarEquipe, resumoPerfil,
} from '../lib/oficina-mais';
import pt from '../i18n/locales/oficinaMais/pt.json';
import ptPT from '../i18n/locales/oficinaMais/pt-PT.json';
import en from '../i18n/locales/oficinaMais/en.json';
import et from '../i18n/locales/oficinaMais/et.json';
import it from '../i18n/locales/oficinaMais/it.json';
import ru from '../i18n/locales/oficinaMais/ru.json';

declare const process: { exit(codigo: number): never };
let falhas = 0;
let total = 0;
function confere(nome: string, obtido: unknown, esperado: unknown) {
  total++;
  const ok = JSON.stringify(obtido) === JSON.stringify(esperado);
  if (!ok) falhas++;
  console.log(`${ok ? 'ok  ' : 'FALHA'} ${nome}: ${JSON.stringify(obtido)}${ok ? '' : ` (esperado ${JSON.stringify(esperado)})`}`);
}

// 1) garantias (oficina/garantias/page.tsx)
const AGORA = Date.parse('2026-11-28T12:00:00Z');
const orc = (sid: string, dias: number, status = 'concluida', extra: any = {}) => ({
  solicitacao_id: sid, garantia_dias: dias,
  solicitacao: { id: sid, numero: 100 + Number(sid.slice(1)), status, cliente_id: 'c1', cliente: { nome: 'Mari' }, veiculo: { fipe_marca: 'Toyota', fipe_modelo: 'Corolla', placa: '123ABC' }, ...extra },
});
const entregaHa = (sid: string, diasAtras: number) => ({ solicitacao_id: sid, data_fim: new Date(AGORA - diasAtras * DIA_MS).toISOString() });
const g = montarGarantias(
  [orc('s1', 30), orc('s2', 90), orc('s3', 10), orc('s4', 10), orc('s5', 30, 'em_andamento'), orc('s6', 30), orc('s7', 30, 'concluida', { veiculo: null })],
  [entregaHa('s1', 29), entregaHa('s2', 10), entregaHa('s3', 20), entregaHa('s4', 200), entregaHa('s5', 1), entregaHa('s7', 5), { solicitacao_id: 's6', data_fim: null }],
  AGORA,
);
confere('ativas ordenadas pelo fim (s1 acaba antes de s7 e s2)', g.ativas.map((x) => x.solicitacaoId), ['s1', 's7', 's2']);
confere('dias restantes contados da entrega (30 - 29 = 1)', g.ativas[0].dias, 1);
confere('encerrada ha 10 dias continua (vencidas, mais recente primeiro)', g.vencidas.map((x) => x.solicitacaoId), ['s3']);
confere('encerrada ha mais de 90 dias sai da lista', [...g.ativas, ...g.vencidas].some((x) => x.solicitacaoId === 's4'), false);
confere('pedido nao concluido ou sem data de entrega fica fora', [...g.ativas, ...g.vencidas].some((x) => ['s5', 's6'].includes(x.solicitacaoId)), false);
confere('carro "marca modelo", placa, numero e cliente', [g.ativas[0].carro, g.ativas[0].placa, g.ativas[0].numero, g.ativas[0].cliente], ['Toyota Corolla', '123ABC', 101, 'Mari']);
confere('sem veiculo: carro vazio (a tela mostra "—")', g.ativas[1].carro, '');
confere('garantia 0 dias ignorada', montarGarantias([orc('s1', 0)], [entregaHa('s1', 1)], AGORA).ativas.length, 0);
confere('lista vazia', montarGarantias([], [], AGORA), { ativas: [], vencidas: [] });

// 2) avaliacoes (oficina/avaliacoes/page.tsx) - sem selos
const r = resumoAvaliacoes([{ nota: 5 }, { nota: 4 }, { nota: 4 }, { nota: 1 }]);
confere('media 1 casa', r.mediaTexto, '3.5');
confere('distribuicao 5..1', r.distribuicao.map((d) => d.n), [1, 2, 0, 0, 1]);
confere('percentual', r.distribuicao[1].pct, 50);
confere('sem avaliacao: "0", total 0 (como o site)', [resumoAvaliacoes([]).mediaTexto, resumoAvaliacoes([]).total], ['0', 0]);
confere('estrelas cheias arredondadas e limitadas', [estrelasCheias(3.5), estrelasCheias(3.4), estrelasCheias(9), estrelasCheias(-1)], [4, 3, 5, 0]);
confere('nome liberado (102)', rotuloCliente({ nome: 'Mari', codigo: 'K7' }, 'Klient'), 'Mari');
confere('sem nome: "Cliente · codigo"', rotuloCliente({ nome: null, codigo: 'K7' }, 'Klient'), 'Klient · K7');
confere('sem nada: "Cliente"', rotuloCliente(null, 'Klient'), 'Klient');
const semSelo = [pt, ptPT, en, et, it, ru].every((j) => !Object.keys(j).some((k) => /selo|badge|confiavel|destaque|top/i.test(k)));
confere('nenhuma chave de selo/reputacao no pacote', semSelo, true);

// 3) equipe (oficina/equipe/page.tsx + lib/funcionario.ts)
confere('nome: conta > cadastro > e-mail', [nomeFuncionario({ nome: 'A', profile: { nome: 'B' } }), nomeFuncionario({ nome: 'A', profile: null }), nomeFuncionario({ profile: { email: 'x@y' } }), nomeFuncionario(null)], ['B', 'A', 'x@y', '']);
confere('ativos antes, depois mais novos primeiro', ordenarEquipe([
  { id: 1, ativo: false, created_at: '2026-11-03' }, { id: 2, ativo: true, created_at: '2026-11-01' }, { id: 3, ativo: true, created_at: '2026-11-02' },
] as any[]).map((f: any) => f.id), [3, 2, 1]);

// 4) resumo do perfil (oficina/perfil/page.tsx)
const pad = resumoPerfil({});
confere('sem horario: padrao do site (seg 08-18, sab 08-12, dom fechado)', [pad.dias[0], pad.dias[5], pad.dias[6].aberto], [{ dia: 'seg', aberto: true, inicio: '08:00', fim: '18:00' }, { dia: 'sab', aberto: true, inicio: '08:00', fim: '12:00' }, false]);
confere('sem recepcao: horario de funcionamento; raio padrao 30; sem almoco', [pad.recepcao, pad.raioKm, pad.almoco], [{ modo: 'funcionamento' }, 30, null]);
const of = resumoPerfil({
  horario_funcionamento: { seg: { aberto: true, inicio: '07:30:00', fim: '17:00:00' }, dom: { aberto: true, inicio: '', fim: '' } },
  recepcao_inicio: '08:00:00', recepcao_fim: '10:00:00', almoco_inicio: '12:00:00', almoco_fim: '13:00:00',
  raio_atendimento_km: 15, especialidades: ['mecanica', 'pneus'], capacidade_total: 4,
});
confere('hora HH:MM e dia sem hora = fechado', [of.dias[0].inicio, of.dias[0].fim, of.dias[1].aberto, of.dias[6].aberto], ['07:30', '17:00', false, false]);
confere('recepcao faixa, almoco, raio, especialidades, capacidade', [of.recepcao, of.almoco, of.raioKm, of.especialidades, of.capacidadeTotal], [{ modo: 'faixa', inicio: '08:00', fim: '10:00' }, { inicio: '12:00', fim: '13:00' }, 15, ['mecanica', 'pneus'], 4]);
confere('recepcao de 30 min = hora fixa', resumoPerfil({ recepcao_inicio: '09:00', recepcao_fim: '09:30' }).recepcao, { modo: 'hora', hora: '09:00' });
confere('recepcao so com inicio = horario de funcionamento', resumoPerfil({ recepcao_inicio: '09:00' }).recepcao, { modo: 'funcionamento' });

// 5) textos: mesmas chaves nos 6 idiomas, sem vazio, sem ICU, placeholders iguais ao pt
const idiomas: Record<string, Record<string, string>> = { pt, 'pt-PT': ptPT, en, et, it, ru };
const chaves = Object.keys(pt).sort();
const ph = (s: string) => (s.match(/\{\w+\}/g) || []).sort().join(',');
for (const [l, j] of Object.entries(idiomas)) {
  confere(`${l}: mesmas chaves do pt`, Object.keys(j).sort(), chaves);
  confere(`${l}: nada vazio nem ICU`, Object.entries(j).filter(([, v]) => !v || /\{\w+,\s*(plural|select)/.test(v)).map(([k]) => k), []);
  confere(`${l}: placeholders iguais ao pt`, chaves.filter((k) => ph(j[k] || '') !== ph((pt as any)[k])), []);
}
confere('chaves usadas nas telas existem', ['g_diasRestantes', 'g_diasRestantes_um', 'av_total', 'av_total_um', 'editarNoSite', 'eq_noSite', 'erroCarregar', 'p_semEspecialidades', 'p_dia_dom'].filter((k) => !(k in pt)), []);

console.log(`\n${total - falhas}/${total} ok`);
process.exit(falhas ? 1 : 0);
