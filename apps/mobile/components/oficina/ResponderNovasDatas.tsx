import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, TextInput, ActivityIndicator } from 'react-native';
import { useTranslation } from 'react-i18next';
import { router } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { apiFetch } from '../../lib/api';
import { ErroApi } from '../../lib/erro';
import { mensagemErroPosAceite } from '../../lib/erro-pos-aceite';
import { formatarJanela, semQuebra, turnoDaJanela, type ContextoOficina } from '../../lib/turnos';
import { estadoSugestao, janelaDaSugestaoMotorista, linhasNovasDatasOk, MAX_NOVAS_DATAS, type Sugestao } from '../../lib/pos-aceite';
import SeletorDatas, { type LinhaSeletor } from './SeletorDatas';
import { intlLocale } from '../../lib/intl';
import { fusoDoPais } from '../../lib/fuso';
import TextoLongo from '../TextoLongo';

// O motorista pediu novas datas (079) - porte de components/oficina/NovasDatasPedidas.tsx do site (P2, 28/11):
// a oficina confirma uma sugestao dele (o orcamento fica aceito e o carro agendado) ou manda de 1 a 3 datas novas
// (mesmo orcamento, sem revisao), ou responde "nao posso" (114). Rota: POST /api/orcamento/[id]/novas-datas.
// So aparece com pedido PENDENTE. Orcamento vencido: so leitura + "Alterar o orcamento" (o servidor recusa).
type Padrao = { dias: number[]; partes: string[] };
type Pedido = { id: string; created_at: string; sugestoes: Sugestao[]; mensagem: string | null; motivo?: string | null; padrao?: Padrao | null };
const nomeDia = (d: number, intl: string) => new Date(Date.UTC(2026, 10, 1 + d, 12)).toLocaleDateString(intl, { timeZone: 'UTC', weekday: 'short' }).replace(/\.$/, '');

export default function ResponderNovasDatas({ orcamentoId, solicitacaoId, prazoDias, pais, ctx, preferencia, vencido = false, aoMudar }: {
  orcamentoId: string; solicitacaoId: string; prazoDias: number; pais: string | null | undefined; ctx: ContextoOficina | null | undefined;
  preferencia?: unknown; vencido?: boolean; aoMudar?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const intl = intlLocale(i18n.language);
  const [pedido, setPedido] = useState<Pedido | null | undefined>(undefined);
  const [feito, setFeito] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState<string | null>(null);
  const [linhas, setLinhas] = useState<LinhaSeletor[]>([]);
  const [semLinha, setSemLinha] = useState(false);
  const [naoPodeAberto, setNaoPodeAberto] = useState(false);
  const [naoPodeTexto, setNaoPodeTexto] = useState('');
  const travado = useRef(false);

  const carregar = useCallback(async () => {
    const { data } = await supabase.from('orcamento_pedido_datas').select('id, created_at, sugestoes, mensagem, motivo, tipo, padrao').eq('orcamento_id', orcamentoId).eq('status', 'pendente').maybeSingle();
    setPedido((data as Pedido) || null);
  }, [orcamentoId]);
  useEffect(() => { carregar(); }, [carregar]);
  const fmtDia = useMemo(() => new Intl.DateTimeFormat(intl, { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'long' }), [intl]);
  const fmtCriado = useMemo(() => new Intl.DateTimeFormat(intl, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: fusoDoPais(pais ?? null) }), [intl, pais]); // hora da oficina (I-TZ)

  const enviar = async (corpo: Record<string, unknown>, chave: string, msgOk: string) => {
    if (travado.current) return;
    travado.current = true; setEnviando(chave); setErro('');
    try {
      await apiFetch(`/api/orcamento/${orcamentoId}/novas-datas`, { method: 'POST', body: JSON.stringify(corpo) });
      setFeito(msgOk); setPedido(null); setLinhas([]);
      aoMudar?.();
    } catch (e) {
      setErro(mensagemErroPosAceite(e));
      // 409 (respondido, cancelado, orcamento mudou/vencido, sugestao vencida): rele o cartao e a tela
      if (e instanceof ErroApi && e.status === 409) { carregar(); aoMudar?.(); }
      travado.current = false;
    } finally {
      setEnviando(null);
    }
  };

  if (feito) return <Text accessibilityRole="alert" className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-medium text-emerald-800" testID="novas-datas-feito">✔ {feito}</Text>;
  if (pedido === undefined) return <ActivityIndicator className="mt-3" />;
  if (!pedido) return null;

  const sugs = (pedido.sugestoes || []) as Sugestao[];
  const outraData = pedido.motivo === 'nao_sobe';
  const padrao = pedido.padrao && pedido.padrao.dias?.length ? pedido.padrao : null;
  const textoPadrao = padrao ? [padrao.dias.map((d) => nomeDia(d, intl)).join(', '), padrao.partes?.length === 1 ? t(padrao.partes[0] === 'manha' ? 'posAceite.nd_manha' : 'posAceite.nd_tarde') : t('posAceite.nd_qualquerParte')].join(' · ') : '';
  const linhasOk = linhasNovasDatasOk(linhas, ctx, pais);
  const textoSug = (s: Sugestao) => semQuebra(`${fmtDia.format(new Date(`${s.data}T12:00:00Z`))} · ${formatarJanela(janelaDaSugestaoMotorista(s, ctx))}`);

  const cabecalho = (
    <>
      <Text className="font-semibold text-gray-900">📅 {outraData ? t('posAceite.nd_tituloOutraData') : t('posAceite.nd_titulo')}</Text>
      <Text className="text-xs text-gray-500">{t('posAceite.nd_pedidoEm', { data: fmtCriado.format(new Date(pedido.created_at)) })}</Text>
      {padrao ? (
        <Text className="mt-3 rounded-lg border border-sky-200 bg-sky-50 p-2 text-sm text-sky-900" testID="padrao-cliente"><Text className="font-medium">{t('posAceite.nd_padraoTitulo')}:</Text> {textoPadrao}</Text>
      ) : null}
      {pedido.mensagem ? <Text className="mt-2 rounded-lg bg-white p-2 text-sm text-gray-800"><Text className="font-medium">{t('posAceite.nd_mensagemCliente')}:</Text> {pedido.mensagem}</Text> : null}
    </>
  );

  if (vencido) {
    return (
      <View className="mt-3" testID="novas-datas-pedidas-vencido">
        {cabecalho}
        {sugs.length ? (
          <>
            <Text className="mt-3 text-sm font-semibold text-gray-900">{t('posAceite.nd_sugestoesTitulo')}</Text>
            {sugs.map((s) => <Text key={`${s.data}-${s.janela?.inicio || s.turno}`} className="text-sm text-gray-800">• {textoSug(s)}</Text>)}
          </>
        ) : null}
        <Text className="mt-3 rounded-lg border border-red-200 bg-white p-2 text-sm text-red-800" testID="novas-datas-vencido-texto">{t('posAceite.nd_vencidoTexto')}</Text>
        <Pressable onPress={() => router.push(`/orcamento/${solicitacaoId}`)} accessibilityRole="button" testID="novas-datas-revisar" className="mt-3 bg-primary-600 rounded-xl min-h-[48px] items-center justify-center">
          <Text className="text-white font-semibold">{t('posAceite.nd_vencidoRevisar')}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View className="mt-3" testID="novas-datas-pedidas">
      {cabecalho}
      <Text className="mt-2 text-sm text-gray-700">{outraData ? t('posAceite.nd_textoOutraData') : t('posAceite.nd_texto')}</Text>

      {!padrao ? (
        <>
          <Text className="mt-4 text-sm font-semibold text-gray-900">{t('posAceite.nd_sugestoesTitulo')}</Text>
          {/* dono 29/11 (ponto 7): ANTES de confirmar, bem visivel - confirmar a data do cliente aceita o orcamento na hora */}
          {sugs.length > 0 ? <Text accessibilityRole="text" className="mt-2 rounded-lg border border-sky-200 bg-sky-50 p-2 text-sm font-medium text-sky-900" testID="aviso-confirmar-aceita">ℹ️ {t('posAceite.nd_confirmarAviso')}</Text> : null}
          {sugs.length === 0 ? <Text className="text-sm text-gray-600">{t('posAceite.nd_semSugestoes')}</Text> : sugs.map((s, i) => {
            const estado = estadoSugestao(s, ctx, pais);
            return (
              <View key={`${s.data}-${s.janela?.inicio || s.turno}`} className="mt-2 rounded-lg border border-gray-200 bg-white p-2">
                <Text className="text-sm font-medium text-gray-900" testID={`sugestao-${i}-texto`}>{textoSug(s)}</Text>
                {estado === 'vale' ? (
                  <Pressable onPress={() => enviar({ confirmar: i }, `c${i}`, t('posAceite.nd_feitoConfirmado'))} disabled={!!enviando} accessibilityRole="button" testID={`confirmar-sugestao-${i}`}
                    className="mt-2 bg-emerald-600 rounded-lg min-h-[44px] items-center justify-center" style={{ opacity: enviando ? 0.6 : 1 }}>
                    <Text className="text-white font-semibold">{enviando === `c${i}` ? t('posAceite.nd_confirmando') : t('posAceite.nd_confirmar')}</Text>
                  </Pressable>
                ) : <Text className="mt-1 text-xs text-gray-500">{estado === 'fechado' ? t('posAceite.nd_diaFechado') : t('posAceite.nd_jaPassou')}</Text>}
              </View>
            );
          })}
        </>
      ) : null}

      <Text className="mt-5 text-sm font-semibold text-gray-900">{t('posAceite.nd_outrasTitulo')}</Text>
      <View className="mt-2" testID="editor-novas-datas">
        <SeletorDatas linhas={linhas} aoMudar={(ls) => { setLinhas(ls); if (ls.length) setSemLinha(false); }} ctx={ctx} pais={pais} max={MAX_NOVAS_DATAS}
          prazoDias={prazoDias || 0} preferencia={preferencia} erro={semLinha} testid="nd" />
        {semLinha ? <Text accessibilityRole="alert" className="text-sm font-medium text-red-700 mt-1" testID="nd-erro-sem-data">⛔ {t('posAceite.nd_erroSemData')}</Text> : null}
        <Text className="text-xs text-gray-600 mt-2">{t('posAceite.nd_semMudarPreco')}</Text>
        {erro ? <Text accessibilityRole="alert" className="text-sm text-red-700 bg-red-50 rounded-lg p-2 mt-2" testID="nd-erro">{erro}</Text> : null}
        <Pressable disabled={!!enviando || (linhas.length > 0 && !linhasOk)} accessibilityRole="button" testID="nd-enviar"
          onPress={() => {
            if (!linhas.length) { setSemLinha(true); return; }
            enviar({ horarios: linhas.map((l) => ({ data: l.data, turno: turnoDaJanela({ inicio: l.hora_inicio, fim: l.hora_fim }), hora_inicio: l.hora_inicio, hora_fim: l.hora_fim, previsao: l.previsao || undefined })) }, 'h', t('posAceite.nd_feitoEnviadas'));
          }}
          className="mt-3 bg-primary-600 rounded-xl min-h-[48px] items-center justify-center" style={{ opacity: enviando || (linhas.length > 0 && !linhasOk) ? 0.6 : 1 }}>
          <Text className="text-white font-semibold">{enviando === 'h' ? t('posAceite.nd_enviando') : t('posAceite.nd_enviar')}</Text>
        </Pressable>
      </View>

      {/* "nao posso" (114): resposta em 1 toque + recado opcional; o motorista e avisado e a proposta original continua */}
      <View className="mt-5 border-t border-amber-200 pt-3" testID="nao-posso">
        {!naoPodeAberto ? (
          <Pressable onPress={() => setNaoPodeAberto(true)} disabled={!!enviando} accessibilityRole="button" testID="nao-posso-abrir" className="border border-gray-300 bg-white rounded-xl min-h-[44px] items-center justify-center">
            <Text className="text-gray-800 font-medium">{t('posAceite.nd_naoPosso')}</Text>
          </Pressable>
        ) : (
          <View>
            <Text className="text-sm text-gray-700">{outraData ? t('posAceite.nd_naoPossoTexto') : t('posAceite.nd_naoPossoTextoPassou')}</Text>
            <Text className="text-sm font-medium text-gray-800 mt-2 mb-1">{t('posAceite.nd_naoPossoRecado')}</Text>
            <TextoLongo value={naoPodeTexto} onChangeText={(x) => setNaoPodeTexto(x.slice(0, 300))} maxLength={300} multiline placeholder={t('posAceite.nd_naoPossoPlaceholder')} testID="nao-posso-texto"
              className="border border-gray-300 rounded-lg px-3 py-2 text-[16px] bg-white min-h-[56px]" textAlignVertical="top" />
            <View className="flex-row gap-2 mt-2">
              <Pressable onPress={() => enviar({ naoPode: true, texto: naoPodeTexto.trim() || undefined }, 'np', t('posAceite.nd_feitoNaoPosso'))} disabled={!!enviando} accessibilityRole="button" testID="nao-posso-enviar"
                className="flex-1 bg-primary-600 rounded-xl min-h-[44px] items-center justify-center" style={{ opacity: enviando ? 0.6 : 1 }}>
                <Text className="text-white font-semibold">{enviando === 'np' ? t('posAceite.nd_enviando') : t('posAceite.nd_naoPossoConfirmar')}</Text>
              </Pressable>
              <Pressable onPress={() => setNaoPodeAberto(false)} disabled={!!enviando} accessibilityRole="button" className="flex-1 border border-gray-300 bg-white rounded-xl min-h-[44px] items-center justify-center">
                <Text className="text-gray-700 font-medium">{t('posAceite.nd_naoPossoVoltar')}</Text>
              </Pressable>
            </View>
          </View>
        )}
      </View>
    </View>
  );
}
