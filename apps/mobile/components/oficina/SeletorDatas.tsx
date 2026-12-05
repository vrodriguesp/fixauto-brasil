import { useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { hojeLocal, somarDias, faixasDoDia, formatarJanela, turnoDaJanela, janelaAindaVale, expedienteDoDia, conflitoHorario, type ContextoOficina, type Janela } from '../../lib/turnos';
import { ehPreferencia, diaPreferido, partePreferida } from '../../lib/preferencia-horario';
import { intlLocale } from '../../lib/intl';
import { gradeDoMes, mesDe, somarMes } from '../../lib/calendario';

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
function CalendarioMes({ mes, aoMudarMes, minMes, maxMes, tocaveis, escolhidos, preferido, hoje, rotuloDia, rotuloPreferido, locale, aoEscolher, p }: {
  mes: string; aoMudarMes: (m: string) => void; minMes: string; maxMes: string; tocaveis: Set<string>; escolhidos: Set<string>;
  preferido: (d: string) => boolean; hoje: string; rotuloDia: (d: string) => string; rotuloPreferido: string; locale: string; aoEscolher: (d: string) => void; p: string;
}) {
  // so a 1a letra em maiuscula (05/12): com `capitalize` o russo saia "Декабрь 2026 Г." - o "г." (ano) e minusculo
  const nomeMesCru = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${mes}-15T12:00:00Z`));
  const nomeMes = nomeMesCru.charAt(0).toLocaleUpperCase(locale) + nomeMesCru.slice(1);
  const sem = Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2026, 10, 2 + i, 12))).replace(/\.$/, ''));
  const podeVoltar = mes > minMes, podeAvancar = mes < maxMes;
  return (
    <View testID={`${p}calendario`}>
      <View className="flex-row items-center justify-between mb-1">
        <Pressable onPress={() => podeVoltar && aoMudarMes(somarMes(mes, -1))} disabled={!podeVoltar} accessibilityRole="button" accessibilityLabel="‹" testID={`${p}mes-anterior`}
          className="min-w-[44px] min-h-[44px] items-center justify-center" style={{ opacity: podeVoltar ? 1 : 0.3 }}><Ionicons name="chevron-back" size={20} color="#374151" /></Pressable>
        <Text className="text-sm font-semibold text-gray-900" testID={`${p}mes-nome`}>{nomeMes}</Text>
        <Pressable onPress={() => podeAvancar && aoMudarMes(somarMes(mes, 1))} disabled={!podeAvancar} accessibilityRole="button" accessibilityLabel="›" testID={`${p}mes-seguinte`}
          className="min-w-[44px] min-h-[44px] items-center justify-center" style={{ opacity: podeAvancar ? 1 : 0.3 }}><Ionicons name="chevron-forward" size={20} color="#374151" /></Pressable>
      </View>
      <View className="flex-row">
        {sem.map((s, i) => <Text key={i} className="flex-1 text-center text-[11px] font-medium text-gray-500 capitalize">{s}</Text>)}
      </View>
      <View className="flex-row flex-wrap">
        {gradeDoMes(mes).map((d, i) => {
          if (!d) return <View key={`v${i}`} style={{ width: `${100 / 7}%`, height: 46 }} />;
          const ok = tocaveis.has(d);
          const escolhido = escolhidos.has(d);
          const serve = preferido(d);
          const n = Number(d.slice(8));
          const cor = escolhido ? 'bg-primary-600' : ok ? (serve ? 'bg-sky-50 border border-sky-300' : 'bg-white border border-gray-300') : '';
          return (
            <View key={d} style={{ width: `${100 / 7}%`, height: 46, padding: 2 }}>
              {ok ? (
                <Pressable onPress={() => aoEscolher(d)} accessibilityRole="button" testID={`${p}dia-${d}`} accessibilityState={{ selected: escolhido }}
                  accessibilityLabel={`${rotuloDia(d)}${serve ? ` – ${rotuloPreferido}` : ''}`}
                  className={`flex-1 rounded-lg items-center justify-center ${cor}`}>
                  <Text className={`text-sm ${escolhido ? 'text-white font-semibold' : 'text-gray-900'} ${d === hoje ? 'underline' : ''}`}>{n}</Text>
                  {serve ? <View className="absolute right-1 top-1 w-2 h-2 rounded-full bg-sky-500" testID={`${p}dia-preferido-${d}`} /> : null}
                </Pressable>
              ) : (
                <View className="flex-1 items-center justify-center" testID={`${p}fora-${d}`} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                  <Text className="text-sm text-gray-300">{n}</Text>
                  {serve && d > hoje ? <View className="absolute right-1 top-1 w-1.5 h-1.5 rounded-full bg-sky-200" /> : null}
                </View>
              )}
            </View>
          );
        })}
      </View>
    </View>
  );
}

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
  // mes mostrado no calendario: o do primeiro dia escolhido ou o de hoje
  const [mesVisto, setMesVisto] = useState<string>(() => mesDe(linhas[0]?.data || hojeLocal(new Date(), pais)));
  const p = testid ? `${testid}-` : '';
  const hoje = hojeLocal(new Date(), pais);
  const dias = useMemo(() => Array.from({ length: diasNoSeletor }, (_, i) => somarDias(hoje, i))
    .filter((d) => !!expedienteDoDia(d, ctx?.horario) && conflitoHorario(d, 'manha', ctx?.horario) !== 'fechado'), [hoje, ctx, diasNoSeletor]);
  const faixasDe = (d: string) => faixasDoDia(d, ctx).filter((j) => janelaAindaVale(d, j, new Date(), pais));
  const pref = ehPreferencia(preferencia) ? preferencia : null;
  const parteP = partePreferida(pref);
  const diasComFaixa = dias.filter((d) => faixasDe(d).length);
  const temDiasPref = diasComFaixa.some((d) => diaPreferido(d, pref));
  // o mes mostrado sem nenhum dia livre (fim do mes): abre no mes do primeiro dia que da para escolher
  const primeiroLivre = diasComFaixa[0];
  useEffect(() => { if (primeiroLivre && !diasComFaixa.some((d) => mesDe(d) === mesVisto) && mesVisto < mesDe(primeiroLivre)) setMesVisto(mesDe(primeiroLivre)); }, [primeiroLivre]); // eslint-disable-line react-hooks/exhaustive-deps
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
            {/* CALENDARIO do mes (dono 29/11, ponto 3: "prefiro um calendario com os pontos azuis nos dias do motorista"):
                semana de segunda a domingo; so os dias com faixa livre sao tocaveis (dia-<data>, como antes); passado,
                dia fechado e fora do alcance ficam apagados; ponto azul = dia que o motorista marcou. ‹ › trocam o mes. */}
            <CalendarioMes mes={mesVisto} aoMudarMes={setMesVisto} minMes={mesDe(hoje)} maxMes={mesDe(somarDias(hoje, diasNoSeletor - 1))}
              tocaveis={new Set(diasComFaixa)} escolhidos={new Set(linhas.map((l) => l.data))} preferido={(d) => diaPreferido(d, pref)} hoje={hoje}
              rotuloDia={(d) => fmtLonga.format(dataUtc(d))} rotuloPreferido={t('posAceite.ck_diaPreferido')} locale={intlLocale(i18n.language)}
              aoEscolher={setDiaEscolhendo} p={p} />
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
