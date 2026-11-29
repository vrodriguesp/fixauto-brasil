import { useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, TextInput, ActivityIndicator, Keyboard } from 'react-native';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../lib/api';
import { mensagemErroPosAceite } from '../../lib/erro-pos-aceite';
import { textoDaAgenda, semQuebra, type ContextoOficina } from '../../lib/turnos';
import { validarMudancaData, mesmoDiaDaAgenda, diasDePrevisao } from '../../lib/pos-aceite';
import SeletorDatas, { type LinhaSeletor } from './SeletorDatas';
import OpcoesMudancaData from './OpcoesMudancaData';
import { intlLocale } from '../../lib/intl';
import TextoLongo from '../TextoLongo';

// "Mudar data" do orcamento aceito, antes do check-in (P2, 28/11) - mesma tela do site (ProporNovaData) e mesma
// rota: POST /api/orcamento-revisao/data (lib/mudanca-data.ts, migracao 077):
//  - "pedir ao cliente" (pendente ate ele responder) ou "ja combinei" (vale na hora; ele pode dizer "nao combinei");
//  - a data atual ainda serve? (sem "sim" o cliente nao tem "manter a data");
//  - no MESMO dia so com "ja combinei"; uma proposta por vez (a nova substitui a pendente);
//  - "ja combinei": o proprio servidor manda o e-mail com o calendario (avisarClienteAgendamento), por isso o app
//    NAO chama /api/agenda/[id]/avisar-cliente depois (seria o mesmo e-mail; a agenda do site so chama esse aviso
//    quando arrasta o evento, que nao passa por aqui).
// Painel no proprio cartao (sem Modal: o teclado do motivo fica certo dentro da rolagem da tela).
export default function FolhaMudarData({ orcamentoId, agenda, ctx, pais, preferencia, aoFechar, aoFeito }: {
  orcamentoId: string;
  agenda: { data_inicio: string; checkin_ate: string | null };
  ctx: ContextoOficina | null | undefined;
  pais: string | null | undefined;
  preferencia?: unknown;
  aoFechar: () => void;
  /** aplicada = "ja combinei" (a data ja mudou); senao a proposta espera o cliente */
  aoFeito: (aplicada: boolean) => void;
}) {
  const { t, i18n } = useTranslation();
  const [linhas, setLinhas] = useState<LinhaSeletor[]>([]);
  const [semData, setSemData] = useState(false);
  const [previsao, setPrevisao] = useState('');
  const [motivo, setMotivo] = useState('');
  const [serve, setServe] = useState<boolean | null>(null);
  const [combinado, setCombinado] = useState(false);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const travado = useRef(false);
  const linha = linhas[0];
  const mesmoDia = mesmoDiaDaAgenda(linha?.data, agenda.data_inicio, pais);
  const quando = semQuebra(textoDaAgenda(agenda.data_inicio, agenda.checkin_ate, pais ?? null, i18n.language));
  const opcoesPrevisao = useMemo(() => (linha ? diasDePrevisao(linha.data, ctx) : []), [linha, ctx]);
  const fmtCurta = useMemo(() => new Intl.DateTimeFormat(intlLocale(i18n.language), { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC' }), [i18n.language]);

  const enviar = async () => {
    Keyboard.dismiss();
    if (travado.current) return;
    setErro('');
    const e = validarMudancaData({ linha, atualInicio: agenda.data_inicio, atualAte: agenda.checkin_ate, pais, serve, combinado, motivo, previsao });
    if (e === 'semData') { setSemData(true); return; }
    if (e) {
      setErro(e === 'escolhaServe' ? t('posAceite.md_escolhaServe') : e === 'mesmoDia' ? t('posAceite.md_mesmoDia') : e === 'motivoCurto' ? t('posAceite.md_motivoCurto') : t(`posAceite.erro_${e}`));
      return;
    }
    travado.current = true; setEnviando(true);
    try {
      const d = await apiFetch('/api/orcamento-revisao/data', {
        method: 'POST',
        body: JSON.stringify({ orcamentoId, data: linha!.data, hora_inicio: linha!.hora_inicio, hora_fim: linha!.hora_fim, previsao: previsao || null, motivo: motivo.trim(), dataAtualServe: serve, combinado }),
      });
      aoFeito(!!d?.aplicada);
    } catch (err) {
      setErro(mensagemErroPosAceite(err));
      travado.current = false;
    } finally {
      setEnviando(false);
    }
  };

  return (
    <View className="mt-3 rounded-xl border border-blue-200 bg-blue-50 p-3" testID="form-mudar-data">
      <Text className="text-base font-semibold text-gray-900">📅 {t('posAceite.md_propostaTitulo')}</Text>
      <Text className="text-sm text-gray-700 mt-1">{t('posAceite.md_propostaTexto')}</Text>
      <Text className="text-sm font-medium text-gray-900 mt-2" testID="data-atual">{t('posAceite.md_dataAtual', { quando })}</Text>

      <Text className="text-sm font-medium text-gray-700 mt-3 mb-1">{t('posAceite.md_novaData')} <Text className="text-red-600">*</Text></Text>
      <SeletorDatas linhas={linhas} aoMudar={(ls) => { setLinhas(ls); setSemData(false); setErro(''); setPrevisao(''); }} ctx={ctx} pais={pais} max={1} preferencia={preferencia} erro={semData} testid="md" />
      {semData ? <Text accessibilityRole="alert" className="text-sm text-red-700 mt-1" testID="md-erro-sem-data">⛔ {t('posAceite.md_erroSemNovaData')}</Text> : null}

      {linha ? (
        <View className="mt-3">
          <Text className="text-sm font-medium text-gray-700 mb-1">{t('posAceite.md_previsao')}</Text>
          <View className="flex-row flex-wrap gap-2">
            {['', ...opcoesPrevisao].map((d) => (
              <Pressable key={d || 'sem'} onPress={() => setPrevisao(d)} accessibilityRole="button" accessibilityState={{ selected: previsao === d }} testID={`md-previsao-${d || 'sem'}`}
                className={`px-3 py-2 rounded-full border ${previsao === d ? 'bg-primary-600 border-primary-600' : 'border-gray-300 bg-white'}`}>
                <Text className={`text-sm ${previsao === d ? 'text-white' : 'text-gray-700'}`}>{d ? fmtCurta.format(new Date(`${d}T12:00:00Z`)) : t('posAceite.semPrevisao')}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      <Text className="text-sm font-medium text-gray-700 mt-3 mb-1">{t('posAceite.md_motivo')}</Text>
      <TextoLongo value={motivo} onChangeText={setMotivo} placeholder={t('posAceite.md_motivoPlaceholder')} multiline maxLength={1000} testID="md-motivo"
        className="border border-gray-300 rounded-lg px-3 py-2 text-[16px] bg-white min-h-[64px]" textAlignVertical="top" />

      <View className="mt-3"><OpcoesMudancaData serve={serve} setServe={setServe} combinado={combinado} setCombinado={setCombinado} mesmoDia={mesmoDia} /></View>

      {erro ? <Text accessibilityRole="alert" className="text-sm text-red-700 mt-2" testID="md-erro">{erro}</Text> : null}
      <View className="flex-row flex-wrap gap-2 mt-3">
        <Pressable onPress={enviar} disabled={enviando} accessibilityRole="button" testID="md-enviar"
          className="flex-1 bg-primary-600 rounded-xl min-h-[48px] items-center justify-center px-3" style={{ opacity: enviando ? 0.6 : 1 }}>
          {enviando ? <ActivityIndicator color="#fff" /> : <Text className="text-white font-semibold text-center">{t(combinado ? 'posAceite.md_enviarCombinado' : 'posAceite.md_enviarProposta')}</Text>}
        </Pressable>
        <Pressable onPress={aoFechar} disabled={enviando} accessibilityRole="button" testID="md-voltar" className="border border-gray-300 bg-white rounded-xl min-h-[48px] items-center justify-center px-4">
          <Text className="text-gray-700 font-medium">{t('posAceite.md_voltar')}</Text>
        </Pressable>
      </View>
    </View>
  );
}
