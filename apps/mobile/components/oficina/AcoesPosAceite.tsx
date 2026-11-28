import { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { useTranslation } from 'react-i18next';
import { router, useFocusEffect } from 'expo-router';
import { useAuth } from '../../lib/auth-context';
import { useAvisos } from '../../lib/avisos';
import { supabase } from '../../lib/supabase';
import { orcamentoVencido } from '../../lib/orcamento-validade';
import { avisar } from '../../lib/confirmar';
import { cargoDaConta, podeRevisar } from '../../lib/permissoes-oficina';
import type { ContextoOficina } from '../../lib/turnos';
import FolhaMudarData from './FolhaMudarData';
import FolhaCancelarAgendamento from './FolhaCancelarAgendamento';
import ResponderNovasDatas from './ResponderNovasDatas';

// Acoes depois do aceite no pedido da oficina (app/pedido-oficina/[id].tsx) - P2, 28/11. Antes eram dois
// "Abrir no site"; agora tudo no app, pelas MESMAS rotas do site (Bearer via apiFetch). Os testID ficam:
// - parte "datas" (orcamento enviado/visualizado e o motorista pediu novas datas, 079): cartao `selo-novas-datas`;
//   o botao `abrir-no-site-datas` abre ResponderNovasDatas (confirmar sugestao, mandar 1-3 datas, "nao posso");
// - parte "revisao" (orcamento aceito, pedido aberto): o botao `abrir-no-site-revisao` abre /revisao/<orcamento.id>
//   (itens/valor ou data); antes do check-in tambem "Mudar data" (`mudar-data`) e "Cancelar agendamento"
//   (`cancelar-agendamento`) no proprio cartao.
// Dona e funcionario admin (o mecanico nao tem a aba Pedidos; as rotas recusam mecanico). `aoMudar`: a tela do
// pedido rele (chegada, situacao do pedido) depois de uma acao - opcional, a tela tambem rele ao voltar o foco.
export type PropsAcoesPosAceite = {
  parte: 'datas' | 'revisao';
  solicitacaoId: string;
  orcamento: { id: string; status: string; prazo_dias?: number | null; validade?: string | null } | null | undefined;
  pedemDatas?: boolean;
  aceito?: boolean;
  fechado?: boolean;
  aoMudar?: () => void;
};

type Agenda = { id: string; status: string; data_inicio: string; checkin_ate: string | null; checkin_em: string | null };
type Contexto = { ctx: ContextoOficina; preferencia: unknown; prazoDias: number; validade: string | null; agenda: Agenda | null };

export default function AcoesPosAceite({ parte, solicitacaoId, orcamento, pedemDatas, aceito, fechado, aoMudar }: PropsAcoesPosAceite) {
  const { t } = useTranslation();
  const { oficina, funcionario } = useAuth();
  const { chegou } = useAvisos();
  const pais = oficina?.pais ?? null;
  const cargo = cargoDaConta(funcionario);
  const [dados, setDados] = useState<Contexto | null>(null);
  const [aberto, setAberto] = useState<'' | 'datas' | 'mudar' | 'cancelar'>('');
  const [feito, setFeito] = useState('');
  const ativo = !!orcamento && podeRevisar(cargo) && (parte === 'datas'
    ? !!pedemDatas && ['enviado', 'visualizado'].includes(orcamento.status)
    : !!aceito && !fechado);

  const carregar = useCallback(async () => {
    if (!ativo || !orcamento || !oficina) return;
    const [{ data: o }, { data: of }, { data: s }, { data: ag }] = await Promise.all([
      supabase.from('orcamentos').select('prazo_dias, validade').eq('id', orcamento.id).maybeSingle(),
      supabase.from('oficinas').select('horario_funcionamento, recepcao_inicio, recepcao_fim, almoco_inicio, almoco_fim').eq('id', oficina.id).maybeSingle(),
      supabase.from('solicitacoes').select('preferencia_horario').eq('id', solicitacaoId).maybeSingle(),
      supabase.from('agenda').select('id, status, data_inicio, checkin_ate, checkin_em').eq('solicitacao_id', solicitacaoId).eq('oficina_id', oficina.id).in('status', ['agendado', 'em_andamento']).limit(1).maybeSingle(),
    ]);
    setDados({
      ctx: of ? { horario: (of as any).horario_funcionamento, recepcao_inicio: (of as any).recepcao_inicio, recepcao_fim: (of as any).recepcao_fim, almoco_inicio: (of as any).almoco_inicio, almoco_fim: (of as any).almoco_fim } : {},
      preferencia: (s as any)?.preferencia_horario ?? null,
      prazoDias: Number((o as any)?.prazo_dias ?? orcamento.prazo_dias) || 0,
      validade: (o as any)?.validade ?? orcamento.validade ?? null,
      agenda: (ag as Agenda) || null,
    });
  }, [ativo, orcamento?.id, oficina?.id, solicitacaoId]); // eslint-disable-line react-hooks/exhaustive-deps
  useFocusEffect(useCallback(() => { carregar(); }, [carregar]));
  useEffect(() => { if (chegou) carregar(); }, [chegou]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!ativo || !orcamento) return null;
  const terminou = (msg: string) => { setAberto(''); setFeito(msg); carregar(); aoMudar?.(); };

  if (parte === 'datas') {
    return (
      <View className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4" testID="selo-novas-datas">
        {aberto !== 'datas' ? (
          <>
            <Text className="font-semibold text-amber-900">📅 {t('oficina.novasDatasPedidas')}</Text>
            <Text className="text-sm text-amber-900 mt-1">{t('posAceite.responderTexto')}</Text>
            <Pressable onPress={() => setAberto('datas')} accessibilityRole="button" testID="abrir-no-site-datas" className="mt-3 bg-amber-700 rounded-xl min-h-[44px] items-center justify-center px-3">
              <Text className="text-white font-semibold">{t('posAceite.responder')}</Text>
            </Pressable>
          </>
        ) : dados ? (
          <ResponderNovasDatas orcamentoId={orcamento.id} solicitacaoId={solicitacaoId} prazoDias={dados.prazoDias} pais={pais} ctx={dados.ctx} preferencia={dados.preferencia}
            vencido={orcamentoVencido(dados.validade, pais)} aoMudar={() => aoMudar?.()} />
        ) : null}
      </View>
    );
  }

  const ag = dados?.agenda;
  const antesDaChegada = !!ag && ag.status === 'agendado' && !ag.checkin_em;
  return (
    <View className="mt-3" testID="acoes-pos-aceite">
      {feito ? <Text accessibilityRole="alert" className="mb-2 rounded-lg bg-green-50 border border-green-200 p-2 text-sm text-green-800" testID="acao-pos-aceite-feita">{feito}</Text> : null}
      {aberto === 'mudar' && ag && dados ? (
        <FolhaMudarData orcamentoId={orcamento.id} agenda={ag} ctx={dados.ctx} pais={pais} preferencia={dados.preferencia}
          aoFechar={() => setAberto('')} aoFeito={(aplicada) => terminou(t(aplicada ? 'posAceite.md_feitoCombinado' : 'posAceite.md_feitoPedido'))} />
      ) : aberto === 'cancelar' && ag ? (
        <FolhaCancelarAgendamento agendaId={ag.id} aoFechar={() => setAberto('')}
          aoFeito={(n) => {
            // o pedido deixa de estar aceito: a tela do pedido rele e este cartao some - a confirmacao vai num aviso
            const msg = [t('posAceite.md_feitoCancelado'), n > 0 ? t('posAceite.outrasVoltaram') : ''].filter(Boolean).join(' ');
            terminou(msg); avisar(t('posAceite.md_cancelarAgendamento'), msg);
          }} />
      ) : (
        <View className="flex-row flex-wrap gap-2">
          <Pressable onPress={() => router.push(`/revisao/${orcamento.id}`)} accessibilityRole="button" testID="abrir-no-site-revisao" className="border border-primary-600 rounded-lg px-3 min-h-[44px] justify-center">
            <Text className="text-primary-700 font-semibold">{t('oficinaApp.tituloRevisao')}</Text>
          </Pressable>
          {antesDaChegada ? (
            <>
              <Pressable onPress={() => { setFeito(''); setAberto('mudar'); }} accessibilityRole="button" testID="mudar-data" className="border border-blue-600 rounded-lg px-3 min-h-[44px] justify-center">
                <Text className="text-blue-700 font-semibold">{t('posAceite.md_mudarData')}</Text>
              </Pressable>
              <Pressable onPress={() => { setFeito(''); setAberto('cancelar'); }} accessibilityRole="button" testID="cancelar-agendamento" className="border border-red-600 rounded-lg px-3 min-h-[44px] justify-center">
                <Text className="text-red-700 font-semibold">{t('posAceite.md_cancelarAgendamento')}</Text>
              </Pressable>
            </>
          ) : null}
        </View>
      )}
    </View>
  );
}
