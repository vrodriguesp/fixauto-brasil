import { useMemo, useState } from 'react';
import { View, Text, Pressable, ScrollView } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { hojeLocal, somarDias, faixasDoDia, formatarJanela, turnoDaJanela, janelaAindaVale, expedienteDoDia, conflitoHorario, type ContextoOficina, type Janela } from '../../lib/turnos';
import { ehPreferencia, diaPreferido, partePreferida } from '../../lib/preferencia-horario';
import { intlLocale } from '../../lib/intl';

// Seletor das datas de chegada (dia + faixa) da oficina no app (P2, 28/11). Extraido do formulario do orcamento
// (app/orcamento/[id].tsx, que passa a usar este componente depois) e usado na mudanca de data do orcamento aceito
// (077) e na resposta as novas datas do motorista (079). Mesmas regras do SeletorCheckin do site:
//  - os proximos `diasNoSeletor` dias, so os abertos pelo horario do perfil e com alguma faixa que ainda nao acabou;
//  - faixas = recepcao do perfil ou grade de 2 h sem o almoco (lib/turnos.ts faixasDoDia);
//  - a mesma faixa no mesmo dia nao repete; ate `max` linhas;
//  - preferencia do motorista (114, `preferencia` = solicitacoes.preferencia_horario): dias que servem com o ponto
//    azul (sky-500) + legenda, e a faixa do turno marcado (so manha ou so tarde) realcada - igual ao MiniCalendario
//    do site (diasPreferidos) e ao destaque do formulario do orcamento no app.
// testID com prefixo opcional (`testid`): sem prefixo, os mesmos do formulario do orcamento (dia-*, faixa-*, slot-*).
export type LinhaSeletor = { data: string; hora_inicio: string; hora_fim: string; previsao?: string };
const chave = (l: { data: string; hora_inicio: string; hora_fim: string }) => `${l.data}|${l.hora_inicio}|${l.hora_fim}`;

export default function SeletorDatas({
  linhas, aoMudar, ctx, pais, max = 5, prazoDias, preferencia, erro = false, diasNoSeletor = 21, testid = '', dicaMaisDatas = false, extraLinha,
}: {
  linhas: LinhaSeletor[];
  aoMudar: (linhas: LinhaSeletor[]) => void;
  ctx: ContextoOficina | null | undefined;
  pais: string | null | undefined;
  max?: number;
  /** com prazo: cada linha mostra "entrega ~" e ganha previsao = dia + prazo (079 manda a previsao) */
  prazoDias?: number;
  /** solicitacoes.preferencia_horario (114) */
  preferencia?: unknown;
  /** "falta data": borda vermelha no seletor */
  erro?: boolean;
  diasNoSeletor?: number;
  testid?: string;
  /** dica "ofereca pelo menos 2 dias" (formulario do orcamento) */
  dicaMaisDatas?: boolean;
  extraLinha?: (l: LinhaSeletor, i: number) => React.ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const [diaEscolhendo, setDiaEscolhendo] = useState<string | null>(null);
  const p = testid ? `${testid}-` : '';
  const hoje = hojeLocal(new Date(), pais);
  const dias = useMemo(() => Array.from({ length: diasNoSeletor }, (_, i) => somarDias(hoje, i))
    .filter((d) => !!expedienteDoDia(d, ctx?.horario) && conflitoHorario(d, 'manha', ctx?.horario) !== 'fechado'), [hoje, ctx, diasNoSeletor]);
  const faixasDe = (d: string) => faixasDoDia(d, ctx).filter((j) => janelaAindaVale(d, j, new Date(), pais));
  const pref = ehPreferencia(preferencia) ? preferencia : null;
  const parteP = partePreferida(pref);
  const diasComFaixa = dias.filter((d) => faixasDe(d).length);
  const temDiasPref = diasComFaixa.some((d) => diaPreferido(d, pref));
  const fmtDia = useMemo(() => new Intl.DateTimeFormat(intlLocale(i18n.language), { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC' }), [i18n.language]);
  const fmtLonga = useMemo(() => new Intl.DateTimeFormat(intlLocale(i18n.language), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }), [i18n.language]);
  const dataUtc = (ymd: string) => new Date(`${ymd}T12:00:00Z`);
  const usadas = new Set(linhas.map(chave));

  const adicionar = (data: string, j: Janela) => {
    setDiaEscolhendo(null);
    const nova: LinhaSeletor = { data, hora_inicio: j.inicio, hora_fim: j.fim, ...(prazoDias != null ? { previsao: somarDias(data, Math.max(0, prazoDias)) } : {}) };
    if (usadas.has(chave(nova)) || linhas.length >= max) return;
    aoMudar([...linhas, nova].sort((a, b) => chave(a).localeCompare(chave(b))));
  };

  return (
    <View testID={`${p}seletor-datas`}>
      {linhas.map((s, i) => {
        const passou = !janelaAindaVale(s.data, { inicio: s.hora_inicio, fim: s.hora_fim }, new Date(), pais);
        const fechadoDia = conflitoHorario(s.data, 'manha', ctx?.horario) === 'fechado';
        return (
          <View key={chave(s)} className={`bg-white rounded-xl border p-3 mb-2 ${passou || fechadoDia ? 'border-red-400' : 'border-gray-200'}`} testID={`${p}slot-${i}`}>
            <View className="flex-row items-center justify-between">
              <View className="flex-1">
                <Text className="font-medium text-gray-900">{fmtLonga.format(dataUtc(s.data))}</Text>
                <Text className="text-sm text-gray-600">{formatarJanela({ inicio: s.hora_inicio, fim: s.hora_fim })}{prazoDias != null ? ` · ${t('oficina.entregaAprox', { data: fmtDia.format(dataUtc(s.previsao || somarDias(s.data, prazoDias))) })}` : ''}</Text>
                {passou ? <Text className="text-xs text-red-700 mt-1">{t('oficina.horarioPassado')}</Text> : fechadoDia ? <Text className="text-xs text-red-700 mt-1">{t('oficina.erroDiaFechado')}</Text> : null}
              </View>
              <Pressable onPress={() => aoMudar(linhas.filter((_, j) => j !== i))} accessibilityRole="button" accessibilityLabel={t('oficina.remover')} hitSlop={8} className="p-2" testID={`${p}remover-${i}`}>
                <Ionicons name="close-circle" size={22} color="#6b7280" />
              </Pressable>
            </View>
            {extraLinha?.(s, i)}
          </View>
        );
      })}
      {linhas.length < max ? (
        diaEscolhendo === null ? (
          <View className={erro ? 'rounded-xl border border-red-400 bg-red-50 p-2' : ''}>
            <Text className="text-sm font-medium text-gray-700 mb-1">{t('oficina.escolhaDia')}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <View className="flex-row gap-2 pr-4">
                {diasComFaixa.map((d) => {
                  const serve = diaPreferido(d, pref);
                  return (
                    <Pressable key={d} onPress={() => setDiaEscolhendo(d)} accessibilityRole="button" testID={`${p}dia-${d}`}
                      accessibilityLabel={`${fmtLonga.format(dataUtc(d))}${serve ? ` – ${t('posAceite.ck_diaPreferido')}` : ''}`}
                      className={`px-3 py-2 rounded-xl border ${linhas.some((s) => s.data === d) ? 'border-primary-600 bg-primary-50' : serve ? 'border-sky-300 bg-sky-50' : 'border-gray-300 bg-white'}`}>
                      <Text className="text-sm text-gray-900 text-center">{fmtDia.format(dataUtc(d))}</Text>
                      {serve ? <View className="absolute right-1 top-1 w-2 h-2 rounded-full bg-sky-500" testID={`${p}dia-preferido-${d}`} /> : null}
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>
            {temDiasPref || parteP ? (
              <View className="flex-row items-center gap-1.5 mt-2" testID={`${p}legenda-preferido`}>
                <View className="w-2 h-2 rounded-full bg-sky-500" />
                <Text className="text-xs text-gray-600">{t('posAceite.ck_legendaPreferido')}</Text>
              </View>
            ) : null}
          </View>
        ) : (
          <View className="bg-white rounded-xl border border-primary-200 p-3" testID={`${p}faixas`}>
            <View className="flex-row items-center justify-between mb-2">
              <Text className="font-medium text-gray-900">{fmtLonga.format(dataUtc(diaEscolhendo))}</Text>
              <Pressable onPress={() => setDiaEscolhendo(null)} accessibilityRole="button" accessibilityLabel={t('posAceite.md_fechar')} hitSlop={8}><Ionicons name="close" size={20} color="#6b7280" /></Pressable>
            </View>
            <Text className="text-sm text-gray-600 mb-2">{t('oficina.escolhaPeriodo')}</Text>
            <View className="flex-row flex-wrap gap-2">
              {faixasDe(diaEscolhendo).map((j) => {
                // turno que o motorista marcou (so manha ou so tarde): faixa realcada, mesma cor do dia preferido
                const serve = !!parteP && turnoDaJanela(j) === parteP;
                const usada = usadas.has(chave({ data: diaEscolhendo, hora_inicio: j.inicio, hora_fim: j.fim }));
                return (
                  <Pressable key={j.inicio} onPress={() => adicionar(diaEscolhendo, j)} disabled={usada} accessibilityRole="button" accessibilityState={{ disabled: usada }} testID={`${p}faixa-${j.inicio}`}
                    accessibilityLabel={`${formatarJanela(j)}${serve ? ` – ${t('posAceite.ck_diaPreferido')}` : ''}`}
                    className={`px-3 py-2 rounded-full border ${usada ? 'border-gray-200 bg-gray-50' : serve ? 'border-sky-300 bg-sky-50' : 'border-gray-300 bg-white'}`}>
                    <Text className={`text-sm ${usada ? 'text-gray-400' : 'text-gray-900'}`}>{serve ? <Text className="text-sky-500">● </Text> : null}{formatarJanela(j)}{usada ? ' ✓' : ''}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )
      ) : null}
      {dicaMaisDatas && linhas.length > 0 && new Set(linhas.map((s) => s.data)).size < 2 ? <Text className="text-xs text-gray-500 mt-2">{t('oficina.dicaMaisDatas')}</Text> : null}
    </View>
  );
}
