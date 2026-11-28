'use client';

import TextoTraduzido from '@/components/ui/TextoTraduzido';
import { useEffect, useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useAuth } from '@/lib/auth-context';
import { useSolicitacoes } from '@/hooks/use-solicitacoes';
import { supabase } from '@/lib/supabase';
import { Link, useRouter } from '@/i18n/navigation';
import { calcDistance, cleanDescricao, rotuloTipoPedido, INTL_LOCALE, formatCurrency } from '@/lib/utils';
import { currencyForCountry } from '@/lib/currency';
import { fusoDoPais } from '@/lib/fuso';
import { TIPOS_SERVICO } from '@fixauto/shared';
import TutorialBanner from '@/components/tutorial/TutorialBanner';
import PerfilCompleto from '@/components/oficina/PerfilCompleto';
import ProcurarPedido from '@/components/oficina/ProcurarPedido';
import DispensarPedido, { type Dispensa } from '@/components/oficina/DispensarPedido';
import NovidadesOficina from '@/components/oficina/NovidadesOficina';
import { hojeLocal, formatarJanela, janelaDaAgenda, janelaDoSlot } from '@/lib/turnos';
import SemQuebra from '@/components/ui/SemQuebra';
import BolinhaPedidosNovos from '@/components/oficina/BolinhaPedidosNovos';
import { STATUS_PEDIDO_ABERTO, paraResponder } from '@/lib/caixa-pedidos';

// Caixa de pedidos: pagina inicial da oficina (auditoria do painel 10/10,
// docs/AUDITORIA_PAINEL_OFICINA_2026-10-10.md, secao C). Foco do produto:
// receber pedidos e mandar orcamento. Ordem = acidente > urgencia alta >
// quem espera ha mais tempo; contador verde/ambar/vermelho com icone e texto.

type Aba = 'responder' | 'respondidos' | 'encerrados';
const ABAS: Aba[] = ['responder', 'respondidos', 'encerrados'];
const MIN = 60e3, H = 60 * MIN;

// ordenar e filtrar por aba (pedido do dono 10/10: "ordenar por data de criacao, de resposta e outros")
type Ordem = 'prioridade' | 'antigo' | 'recente' | 'perto' | 'situacao' | 'resposta' | 'respostaAntiga' | 'valorMaior' | 'valorMenor' | 'chegada';
const ORDENS: Record<Aba, Ordem[]> = {
  responder: ['prioridade', 'antigo', 'recente', 'perto'],
  respondidos: ['situacao', 'resposta', 'respostaAntiga', 'recente', 'antigo', 'valorMaior', 'valorMenor', 'chegada'],
  encerrados: ['resposta', 'respostaAntiga', 'recente', 'antigo', 'valorMaior', 'valorMenor'],
};
const ESTADOS: Record<Aba, string[]> = { responder: [], respondidos: ['aceito', 'visto', 'enviado'], encerrados: ['entregue', 'recusado', 'expirado', 'perdido', 'dispensado'] };
const CHAVE_ORDEM = 'bipfix_pedidos_ordem';

const ehAcidente = (s: any) => !!s.emergencia_id || /\[TIPO:/.test(s.descricao || '');
const iconeTipo = (tipo: string) => TIPOS_SERVICO.find((x) => x.value === tipo)?.icon || '🔧';

export default function PedidosOficinaPage() {
  const t = useTranslations('oficinaPedidos');
  const tc = useTranslations('constants');
  const tNd = useTranslations('oficinaNovasDatas');
  const locale = useLocale();
  const intl = INTL_LOCALE[locale] || locale;
  const { oficina, funcionario } = useAuth();
  const router = useRouter();
  // mecanico nao orca: a pagina dele e Hoje (os carros dele)
  useEffect(() => { if (funcionario?.cargo === 'mecanico') router.replace('/oficina/hoje'); }, [funcionario, router]);
  const { solicitacoes, loading, refresh } = useSolicitacoes({ nearby: true });
  const [vistos, setVistos] = useState<Set<string>>(new Set());
  // pedidos que a oficina marcou "nao tenho interesse" (migracao 070)
  const [dispensas, setDispensas] = useState<Map<string, Dispensa>>(new Map());
  const [agora, setAgora] = useState(() => Date.now());
  const [aba, setAbaState] = useState<Aba>('responder');
  const [carregou, setCarregou] = useState(false);
  // Cartoes do topo (perfil incompleto, Novidades) chegam depois da lista: antes empurravam a pagina
  // inteira para baixo (CLS 0,4 no Clarity, 15/11). Ate 3 s esperando; depois mostra de qualquer jeito.
  const [topoPronto, setTopoPronto] = useState({ perfil: false, novidades: false });
  const [topoLimite, setTopoLimite] = useState(false);
  // conta a partir da oficina conhecida: no celular lento o login demora e o limite estourava antes (Fable 15/11)
  useEffect(() => { if (!oficina?.id) return; const i = setTimeout(() => setTopoLimite(true), 3000); return () => clearTimeout(i); }, [oficina?.id]);
  const topoEsperando = !topoLimite && !(topoPronto.perfil && topoPronto.novidades);
  const [ordens, setOrdens] = useState<Record<Aba, Ordem>>({ responder: 'prioridade', respondidos: 'situacao', encerrados: 'resposta' });
  const [filtros, setFiltros] = useState<Record<Aba, string>>({ responder: 'todos', respondidos: 'todos', encerrados: 'todos' });
  // a ordem escolhida fica guardada no aparelho
  useEffect(() => { try { const o = JSON.parse(localStorage.getItem(CHAVE_ORDEM) || 'null'); if (o) setOrdens((x) => ({ ...x, ...Object.fromEntries(Object.entries(o).filter(([a, v]) => ORDENS[a as Aba]?.includes(v as Ordem))) })); } catch { /* */ } }, []);
  const mudarOrdem = (o: Ordem) => { const n = { ...ordens, [aba]: o }; setOrdens(n); try { localStorage.setItem(CHAVE_ORDEM, JSON.stringify(n)); } catch { /* */ } };

  useEffect(() => { const i = setInterval(() => setAgora(Date.now()), MIN); return () => clearInterval(i); }, []);
  // aba no endereco (?aba=respondidos): voltar ao pedido cai na mesma aba
  useEffect(() => { const a = new URLSearchParams(window.location.search).get('aba') as Aba; if (ABAS.includes(a)) setAbaState(a); }, []);
  const setAba = (a: Aba) => {
    setAbaState(a);
    try { const u = new URL(window.location.href); if (a === 'responder') u.searchParams.delete('aba'); else u.searchParams.set('aba', a); window.history.replaceState(window.history.state, '', u.toString()); } catch { /* so a aba */ }
  };
  useEffect(() => { if (!loading) setCarregou(true); }, [loading]);

  const carregarVistos = async () => {
    if (!oficina) return;
    const { data } = await supabase.from('pedido_vistos').select('solicitacao_id').eq('oficina_id', oficina.id);
    setVistos(new Set((data || []).map((v: any) => v.solicitacao_id)));
  };
  const carregarDispensas = async () => {
    if (!oficina) return;
    const { data } = await supabase.from('pedido_dispensas').select('solicitacao_id, motivo, comentario, created_at').eq('oficina_id', oficina.id);
    setDispensas(new Map((data || []).map((d: any) => [d.solicitacao_id, d])));
  };
  // chegada ATUAL do carro, da agenda: a data pode ter mudado depois do aceite (proposta
  // aceita ou "Mudar data"); antes a lista mostrava o horario do aceite (dono 08/11)
  // check-in v2: a janela de chegada (data_inicio..checkin_ate) e a fonte unica depois do aceite
  const [agendas, setAgendas] = useState<Map<string, { inicio: string; ate: string | null }>>(new Map());
  const carregarAgendas = async () => {
    if (!oficina) return;
    const { data } = await supabase.from('agenda').select('solicitacao_id, data_inicio, checkin_ate').eq('oficina_id', oficina.id).in('status', ['agendado', 'em_andamento']).not('solicitacao_id', 'is', null);
    setAgendas(new Map((data || []).map((a: any) => [a.solicitacao_id, { inicio: a.data_inicio, ate: a.checkin_ate ?? null }])));
  };
  // pedidos de novas datas do cliente esperando resposta (079): selo no cartao
  const [pedemDatas, setPedemDatas] = useState<Set<string>>(new Set());
  const carregarPedidosDatas = async () => {
    if (!oficina) return;
    const { data } = await supabase.from('orcamento_pedido_datas').select('solicitacao_id').eq('oficina_id', oficina.id).eq('status', 'pendente');
    setPedemDatas(new Set((data || []).map((p: any) => p.solicitacao_id)));
  };
  // vistos e dispensas lidos: so entao a bolinha dos pedidos novos conta (antes disso todo pedido pareceria novo)
  const [marcasOk, setMarcasOk] = useState(false);
  useEffect(() => {
    if (oficina) Promise.all([carregarVistos(), carregarDispensas()]).then(() => setMarcasOk(true));
    carregarAgendas(); carregarPedidosDatas();
  /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [oficina?.id]);

  // tempo real (migracao 060): pedido novo, orcamento enviado/aceito mudam a lista sem recarregar
  useEffect(() => {
    if (!oficina) return;
    let espera: ReturnType<typeof setTimeout> | null = null;
    const recarregar = () => { if (espera) clearTimeout(espera); espera = setTimeout(() => { refresh(); carregarVistos(); carregarDispensas(); carregarPedidosDatas(); }, 600); };
    const canal = supabase.channel(`pedidos-oficina-${oficina.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'solicitacoes' }, recarregar)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orcamentos' }, recarregar)
      // pedido de novas datas do cliente (079): o selo acende sem recarregar
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orcamento_pedido_datas' }, recarregar)
      .subscribe();
    return () => { if (espera) clearTimeout(espera); supabase.removeChannel(canal); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [oficina?.id]);

  // "hoje" no fuso da OFICINA (antes o dia UTC: entre 00:00 e 02:00 em Tallinn a lista e a pagina discordavam
  // sobre o orcamento vencido - auditoria Fable v2 D.4.3)
  const hojeYmd = hojeLocal(new Date(agora), (oficina as any)?.pais ?? null);
  const grupos = useMemo(() => {
    const g: Record<Aba, any[]> = { responder: [], respondidos: [], encerrados: [] };
    if (!oficina) return g;
    for (const s of solicitacoes as any[]) {
      const meu = (s.orcamentos || []).find((o: any) => o.oficina_id === oficina.id);
      const aberto = STATUS_PEDIDO_ABERTO.includes(s.status);
      const disp = dispensas.get(s.id);
      // regra da aba em lib/caixa-pedidos.ts: a bolinha do menu conta com ela (dono 17/11)
      if (paraResponder(s, oficina.id, !!disp)) { g.responder.push({ s }); continue; }
      if (!meu) { if (disp) g.encerrados.push({ s, disp, estado: 'dispensado' }); continue; }
      const vencido = meu.status === 'expirado' || (meu.validade && meu.validade < hojeYmd && ['enviado', 'visualizado'].includes(meu.status));
      if (meu.status === 'aceito' && s.status !== 'concluida') g.respondidos.push({ s, meu, estado: 'aceito' });
      else if (meu.status === 'aceito') g.encerrados.push({ s, meu, estado: 'entregue' });
      else if (meu.status === 'recusado') g.encerrados.push({ s, meu, estado: 'recusado' });
      else if (vencido) g.encerrados.push({ s, meu, estado: 'expirado' });
      else if (!aberto) g.encerrados.push({ s, meu, estado: 'perdido' });
      else g.respondidos.push({ s, meu, estado: meu.status === 'visualizado' ? 'visto' : 'enviado' });
    }
    // para responder: acidente > urgencia alta > maior espera; pedido com mais de 48 h vai para o fim
    const peso = (s: any) => (agora - Date.parse(s.created_at) > 48 * H ? 3 : ehAcidente(s) ? 0 : s.urgencia === 'alta' ? 1 : 2);
    g.responder.sort((a, b) => peso(a.s) - peso(b.s) || Date.parse(a.s.created_at) - Date.parse(b.s.created_at));
    g.respondidos.sort((a, b) => (a.estado === 'aceito' ? 0 : 1) - (b.estado === 'aceito' ? 0 : 1) || Date.parse(b.meu.created_at) - Date.parse(a.meu.created_at));
    g.encerrados.sort((a, b) => Date.parse(b.meu?.created_at || b.disp?.created_at) - Date.parse(a.meu?.created_at || a.disp?.created_at));
    return g;
  }, [solicitacoes, oficina, agora, hojeYmd, dispensas]);

  const duracao = (ms: number) => {
    const m = Math.max(0, Math.floor(ms / MIN));
    if (m < 60) return t('min', { n: m });
    const h = Math.floor(m / 60);
    if (h < 24) return m % 60 ? t('horasMin', { h, m: m % 60 }) : t('horas', { h });
    const d = Math.floor(h / 24);
    return h % 24 ? t('diasHoras', { d, h: h % 24 }) : t('dias', { d });
  };
  const contador = (s: any) => {
    const ms = agora - Date.parse(s.created_at);
    if (ms > 48 * H) return { cls: 'bg-gray-100 text-gray-700', icone: '⏱', txt: duracao(ms), dica: t('pedidoAntigo') };
    if (ms > 4 * H) return { cls: 'bg-red-100 text-red-800', icone: '⚠', txt: duracao(ms), dica: t('esperandoMuito', { tempo: duracao(ms) }) };
    if (ms > H) return { cls: 'bg-amber-100 text-amber-900', icone: '⏱', txt: duracao(ms), dica: t('esperandoHa', { tempo: duracao(ms) }) };
    return { cls: 'bg-emerald-100 text-emerald-800', icone: '⏱', txt: duracao(ms), dica: t('chegouHa', { tempo: duracao(ms) }) };
  };
  const fmtDia = useMemo(() => new Intl.DateTimeFormat(intl, { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC' }), [intl]);
  const fusoOf = fusoDoPais((oficina as any)?.pais ?? null);
  const fmtDiaAg = useMemo(() => new Intl.DateTimeFormat(intl, { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: fusoOf }), [intl, fusoOf]);
  const fmtHoraAg = useMemo(() => new Intl.DateTimeFormat(intl, { hour: '2-digit', minute: '2-digit', timeZone: fusoOf }), [intl, fusoOf]);
  const carroDe = (s: any) => { const v = s.veiculo; return v ? [v.fipe_marca, v.fipe_modelo, v.fipe_ano].filter(Boolean).join(' ') : ''; };
  const distancia = (s: any) => (oficina?.latitude != null && s.latitude != null ? calcDistance(s.latitude, s.longitude, oficina.latitude, oficina.longitude) : null);

  // ordem e filtro escolhidos (a ordem padrao de cada aba e a de antes)
  const lista = useMemo(() => {
    const ts = (x?: string | null) => (x ? Date.parse(x) : 0);
    const chegada = (it: any) => { const ag = agendas.get(it.s.id); if (ag) return ag.inicio; const sl = it.meu?.disponibilidade?.find((d: any) => d.id === it.meu.disponibilidade_escolhida_id); return sl ? sl.data_checkin : '9999'; };
    const dist = (it: any) => distancia(it.s) ?? 9e9;
    const quando = (it: any) => ts(it.meu?.created_at || it.disp?.created_at);
    const filtrada = grupos[aba].filter((it: any) => filtros[aba] === 'todos' || it.estado === filtros[aba]);
    const o = ordens[aba];
    if (o === 'prioridade' || o === 'situacao') return filtrada; // ja vem nessa ordem
    const cmp: Record<string, (a: any, b: any) => number> = {
      antigo: (a, b) => ts(a.s.created_at) - ts(b.s.created_at),
      recente: (a, b) => ts(b.s.created_at) - ts(a.s.created_at),
      perto: (a, b) => dist(a) - dist(b),
      // dispensado nao tem orcamento: vale a data em que a oficina dispensou
      resposta: (a, b) => quando(b) - quando(a),
      respostaAntiga: (a, b) => quando(a) - quando(b),
      valorMaior: (a, b) => (b.meu?.valor_total || 0) - (a.meu?.valor_total || 0),
      valorMenor: (a, b) => (a.meu?.valor_total || 0) - (b.meu?.valor_total || 0),
      chegada: (a, b) => chegada(a).localeCompare(chegada(b)) || ts(b.meu?.created_at) - ts(a.meu?.created_at),
    };
    return [...filtrada].sort(cmp[o]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grupos, aba, ordens, filtros, agendas]);
  const contaEstado = (e: string) => grupos[aba].filter((it: any) => it.estado === e).length;
  const fmtData = useMemo(() => new Intl.DateTimeFormat(intl, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: fusoOf }), [intl, fusoOf]); // fuso da oficina, nao do navegador (teste em producao 09/11)
  const moeda = currencyForCountry((oficina as any)?.pais ?? null);
  const algumVermelho = grupos.responder.some(({ s }) => { const ms = agora - Date.parse(s.created_at); return ms > 4 * H && ms <= 48 * H; });
  // bolinha vermelha na aba "Para responder" (dono 17/11): os cartoes da aba que a oficina ainda nao abriu
  // (os mesmos com "● Novo"); aparece em qualquer aba e vai para o menu (Navbar) pelo evento. So com a
  // lista, os vistos e as dispensas lidos; enquanto recarrega fica o numero anterior
  const novosAgora = oficina && !loading && marcasOk ? grupos.responder.filter(({ s }) => !vistos.has(s.id)).length : null;
  const [novos, setNovos] = useState(0);
  useEffect(() => {
    if (novosAgora == null) return;
    setNovos(novosAgora);
    window.dispatchEvent(new CustomEvent('bipfix:pedidos-novos', { detail: novosAgora }));
  }, [novosAgora]);

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 pb-8">
      <TutorialBanner href="/oficina/aprender" storageKey="bipfix_tutorial_banner_oficina" />
      <PerfilCompleto compacto aoDefinir={() => setTopoPronto((x) => ({ ...x, perfil: true }))} />
      {/* Novidades (084) + convite da recepcao num cartao so: nunca dois banners */}
      <NovidadesOficina aoDefinir={() => setTopoPronto((x) => ({ ...x, novidades: true }))} />
      {/* o resto espera os cartoes de cima decidirem se aparecem (invisivel, sem pular para baixo) */}
      <div style={topoEsperando ? { visibility: 'hidden' } : undefined}>
      {(oficina as { ativa?: boolean } | null)?.ativa === false && (
        <p role="status" className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{t('cadastroEmAnalise')}</p>
      )}

      <div className="flex flex-wrap items-start justify-between gap-3 mb-1">
        <h1 className="text-2xl font-bold text-gray-900">{t('titulo')}</h1>
        <Link href="/oficina/checkin" className="btn-secondary !py-2 text-sm whitespace-nowrap">{t('carroSemPedido')}</Link>
      </div>
      <p className="text-gray-600 mb-5">{t('incentivo')}</p>
      <ProcurarPedido compacto />

      <div className="grid grid-cols-3 gap-1 rounded-xl bg-gray-100 p-1 mb-5" role="tablist" aria-label={t('titulo')}>
        {ABAS.map((a) => (
          <button key={a} type="button" role="tab" aria-selected={aba === a} onClick={() => setAba(a)}
            className={`relative min-h-[44px] rounded-lg px-2 text-sm font-medium leading-tight ${aba === a ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600'}`}>
            {t(`aba_${a}`)}{a !== 'encerrados' && grupos[a].length > 0 && (
              <span className={`ml-1.5 inline-block min-w-[1.5rem] rounded-full px-1.5 text-xs font-semibold ${a === 'responder' && algumVermelho ? 'bg-red-600 text-white' : 'bg-gray-200 text-gray-800'}`}>{grupos[a].length}</span>
            )}
            {/* no alto da propria aba, por dentro da borda direita: no canto ela parecia da aba vizinha */}
            {a === 'responder' && <BolinhaPedidosNovos n={novos} className="absolute right-2 -top-3" />}
          </button>
        ))}
      </div>

      {carregou && grupos[aba].length > 1 && (
        <div className="mb-4 space-y-2" data-testid="pedidos-ordem">
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <span className="shrink-0">{t('ordenar')}</span>
            <select value={ordens[aba]} onChange={(e) => mudarOrdem(e.target.value as Ordem)} className="input-field !py-2 !w-auto min-w-0 flex-1 sm:flex-none" data-testid="ordem-select">
              {ORDENS[aba].map((o) => <option key={o} value={o}>{t(`ordem_${o}`)}</option>)}
            </select>
          </label>
          {ESTADOS[aba].filter((e) => contaEstado(e) > 0).length > 1 && (
            <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0" role="group" aria-label={t('filtrar')}>
              <div className="flex w-max gap-2 sm:w-auto sm:flex-wrap">
                {['todos', ...ESTADOS[aba].filter((e) => contaEstado(e) > 0)].map((e) => (
                  <button key={e} type="button" onClick={() => setFiltros({ ...filtros, [aba]: e })} aria-pressed={filtros[aba] === e} data-testid={`estado-${e}`}
                    className={`min-h-[36px] whitespace-nowrap rounded-full border px-3 text-sm font-medium ${filtros[aba] === e ? 'border-primary-600 bg-primary-600 text-white' : 'border-gray-300 bg-white text-gray-700'}`}>
                    {e === 'todos' ? `${t('estado_todos')} (${grupos[aba].length})` : `${t(`estado_${e}`)} (${contaEstado(e)})`}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {!carregou ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <div key={i} className="h-32 animate-pulse rounded-xl bg-gray-100" />)}</div>
      ) : lista.length === 0 ? (
        <div className="card text-center py-10">
          <p className="text-4xl mb-3" aria-hidden="true">{aba === 'responder' ? '📭' : '🗂️'}</p>
          <p className="text-gray-700 mb-4">{t(`vazio_${aba}`)}</p>
          {aba === 'responder' && <button type="button" onClick={() => setAba('respondidos')} className="btn-secondary">{t('verRespondidos')}</button>}
        </div>
      ) : (
        <ul className="space-y-3">
          {lista.map(({ s, meu, estado, disp }: any) => {
            const acidente = ehAcidente(s);
            const novo = aba === 'responder' && !vistos.has(s.id);
            const c = aba === 'responder' ? contador(s) : null;
            const vermelho = c?.cls.includes('red');
            const dist = distancia(s);
            const fotos = (s.fotos || []).length;
            const slot = meu?.disponibilidade?.find((d: any) => d.id === meu.disponibilidade_escolhida_id);
            return (
              <li key={s.id} className={`card !p-4 ${acidente || vermelho ? 'border-l-4 !border-l-red-500' : ''}`} data-testid="pedido-cartao">
                <Link href={`/oficina/pedidos/${s.id}`} className="block">
                  <div className="flex items-start justify-between gap-3">
                    <p className={`min-w-0 text-base ${novo ? 'font-bold' : 'font-medium'} text-gray-900`}>
                      {acidente && <span className="mr-1.5 inline-block rounded bg-red-600 px-1.5 py-0.5 text-xs font-bold uppercase text-white">🚨 {t('acidente')}</span>}
                      <span aria-hidden="true">{iconeTipo(s.tipo)} </span>{rotuloTipoPedido(tc, s.tipo, s.descricao)}{carroDe(s) ? ` · ${carroDe(s)}` : ''}
                      {s.numero && <span className="ml-1.5 text-sm font-normal text-gray-500">{tc('numeroPedido', { n: s.numero })}</span>}
                    </p>
                    {c && (
                      <span className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-sm font-semibold ${c.cls}`} title={c.dica} aria-label={c.dica} data-testid="contador">
                        <span aria-hidden="true">{c.icone} </span>{c.txt}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-sm text-gray-600 line-clamp-2"><TextoTraduzido compacto texto={cleanDescricao(s.descricao)} /></p>
                  <p className="mt-1 text-sm text-gray-500">
                    {[fotos ? t('fotos', { n: fotos }) : t('semFotos'), dist != null ? `${dist.toFixed(1)} km` : null, s.pagamento_reparo && s.pagamento_reparo !== 'proprio' ? `🛡 ${t('seguro')}` : null, novo ? `● ${t('novo')}` : null].filter(Boolean).join(' · ')}
                  </p>
                  {meu && (
                    <p className="mt-1 text-xs text-gray-500" data-testid="pedido-datas">
                      {[t('pedidoEm', { data: fmtData.format(new Date(s.created_at)) }), t('orcamentoEm', { data: fmtData.format(new Date(meu.created_at)) }), meu.valor_total != null ? formatCurrency(meu.valor_total, moeda, locale) : null].filter(Boolean).join(' · ')}
                    </p>
                  )}
                  {/* enviado pela BipFix (085); o acesso mantido ao mudar o tipo nao ganha selo */}
                  {oficina && s.convites?.some((c: any) => c.oficina_id === oficina.id && (c.origem ?? 'admin') === 'admin') && (
                    <p className="mt-2 inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2.5 py-1 text-xs font-semibold text-indigo-900" data-testid="selo-convidada"><span aria-hidden="true">📨</span> {t('convidada')}</p>
                  )}
                  {pedemDatas.has(s.id) && ['enviado', 'visto'].includes(estado) && (
                    <p className="mt-2 inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900" data-testid="selo-novas-datas">📅 {tNd('selo')}</p>
                  )}
                  {estado && (
                    <p className={`mt-2 text-sm font-medium ${estado === 'aceito' ? 'text-emerald-700' : estado === 'perdido' || estado === 'recusado' ? 'text-gray-600' : estado === 'expirado' ? 'text-amber-800' : 'text-gray-700'}`}>
                      {estado === 'aceito' ? <SemQuebra>{`✔ ${t('clienteAceitou')}${agendas.get(s.id) ? ` — ${t('chegaEm', { dia: fmtDiaAg.format(new Date(agendas.get(s.id)!.inicio)), periodo: formatarJanela(janelaDaAgenda(agendas.get(s.id)!.inicio, agendas.get(s.id)!.ate, (oficina as any)?.pais ?? null)) })}` : slot ? ` — ${t('chegaEm', { dia: fmtDia.format(new Date(`${slot.data_checkin}T12:00:00Z`)), periodo: formatarJanela(janelaDoSlot(slot)) })}` : ''}`}</SemQuebra>
                        : estado === 'entregue' ? `✔ ${t('servicoEntregue')}`
                        : estado === 'recusado' ? `${t('clienteRecusou')}${meu?.recusado_motivo ? ` — ${t(`recusaMotivos.${meu.recusado_motivo}`)}` : ''}`
                        : estado === 'expirado' ? t('orcamentoVenceu')
                        : estado === 'perdido' ? t('outraOficina')
                        : estado === 'dispensado' ? t('voceDispensou', { motivo: t(`motivo_${disp.motivo}`) })
                        : `✔ ${t('respondidoEm', { tempo: duracao(Date.parse(meu.created_at) - Date.parse(s.created_at)) })} · ${estado === 'visto' ? t('clienteViu') : t('clienteNaoDecidiu')}`}
                    </p>
                  )}
                </Link>
                {aba === 'responder' && (
                  <Link href={`/oficina/orcamento/${s.id}`} className="btn-primary mt-3 flex min-h-[48px] w-full items-center justify-center sm:w-auto sm:inline-flex sm:px-6" data-testid="fazer-orcamento">
                    {t('fazerOrcamento')} ›
                  </Link>
                )}
                {aba === 'responder' && oficina && (
                  <DispensarPedido aoLado solicitacaoId={s.id} oficinaId={oficina.id} aoMudar={carregarDispensas} />
                )}
                {estado === 'dispensado' && oficina && ['aberta', 'em_orcamento'].includes(s.status) && (
                  <DispensarPedido compacto solicitacaoId={s.id} oficinaId={oficina.id} dispensa={disp} aoMudar={carregarDispensas} />
                )}
                {aba === 'respondidos' && estado === 'aceito' && (
                  <Link href="/oficina/hoje" className="btn-secondary mt-3 inline-flex min-h-[44px] items-center">{t('verEmHoje')} ›</Link>
                )}
                {aba === 'encerrados' && ['recusado', 'expirado'].includes(estado) && ['aberta', 'em_orcamento'].includes(s.status) && (
                  <Link href={`/oficina/orcamento/${s.id}`} className="btn-secondary mt-3 inline-flex min-h-[44px] items-center">{t('novoOrcamento')} ›</Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
      </div>
    </div>
  );
}
