import { useState } from 'react';
import { View, Text, Pressable, ActivityIndicator } from 'react-native';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../lib/api';
import { mensagemErro, ErroApi } from '../lib/erro';
import { intlLocale } from '../lib/intl';
import { ehPreferencia, type PreferenciaHorario } from '../lib/preferencia-horario';

// "Quando voce pode levar o carro?" no app do MOTORISTA (B09/ponto 4 do dono, reteste 28/11; no site desde 21/11,
// migracao 114): pergunta OPCIONAL depois de o pedido ja estar gravado. Mesmo desenho do site
// (apps/web/src/components/cliente/PreferenciaHorario.tsx): fichas de 1 toque seg-sab, manha/tarde, "qualquer dia util",
// "o quanto antes"; "Guardar" e "Agora nao". Mesma rota (PATCH /api/solicitacoes/<id>/preferencia, com o login do app).
// modo 'sucesso' = tela de pedido enviado; 'cartao' = na tela do pedido (pergunta uma vez; depois "Mudar").
export const nomeDiaSemana = (d: number, intl: string, forma: 'short' | 'long' = 'short') =>
  new Date(Date.UTC(2026, 10, 1 + d, 12)).toLocaleDateString(intl, { timeZone: 'UTC', weekday: forma }).replace(/\.$/, '');

// pulou nesta sessao do app (como o sessionStorage do site)
const pulados = new Set<string>();

export function textoDaPreferencia(p: PreferenciaHorario | null | undefined, t: (k: string) => string, intl: string): string {
  if (!p) return '';
  const partes: string[] = [];
  if (p.opcao === 'urgente') partes.push(t('fixApp.pref_urgente'));
  if (p.opcao === 'qualquer') partes.push(t('fixApp.pref_qualquer'));
  if (p.dias?.length) partes.push(p.dias.map((d) => nomeDiaSemana(d, intl)).join(', '));
  if (p.partes?.length === 1) partes.push(t(p.partes[0] === 'manha' ? 'fixApp.pref_manhaCurto' : 'fixApp.pref_tardeCurto'));
  return partes.join(' · ');
}

export default function PreferenciaHorarioMotorista({ solicitacaoId, inicial, modo = 'cartao', aoTerminar, urgencia }: {
  solicitacaoId: string; inicial?: unknown; modo?: 'sucesso' | 'cartao'; aoTerminar?: () => void; urgencia?: string | null;
}) {
  const { t, i18n } = useTranslation();
  const intl = intlLocale(i18n.language);
  const pref0 = ehPreferencia(inicial) ? (inicial as PreferenciaHorario) : null;
  const [guardada, setGuardada] = useState<PreferenciaHorario | null>(pref0);
  const [editando, setEditando] = useState(modo === 'sucesso');
  const [dias, setDias] = useState<number[]>(pref0?.dias || []);
  const [parte, setParte] = useState<'manha' | 'tarde' | ''>(pref0?.partes?.length === 1 ? pref0.partes[0] : '');
  const [opcao, setOpcao] = useState<'qualquer' | 'urgente' | ''>(pref0?.opcao || (urgencia === 'alta' ? 'urgente' : ''));
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const [feito, setFeito] = useState(false);
  const [pulou, setPulou] = useState(pulados.has(solicitacaoId));

  const alternarDia = (d: number) => { setOpcao((o) => (o === 'qualquer' ? '' : o)); setDias((l) => (l.includes(d) ? l.filter((x) => x !== d) : [...l, d].sort())); };
  const escolherOpcao = (o: 'qualquer' | 'urgente') => { setOpcao((a) => (a === o ? '' : o)); if (o === 'qualquer') setDias([]); };
  const temAlgo = dias.length > 0 || !!parte || !!opcao;

  const pular = () => { pulados.add(solicitacaoId); setPulou(true); setEditando(false); aoTerminar?.(); };
  const guardar = async () => {
    if (enviando) return;
    if (!temAlgo) { pular(); return; }
    setEnviando(true); setErro('');
    try {
      const r = await apiFetch(`/api/solicitacoes/${solicitacaoId}/preferencia`, { method: 'PATCH', body: JSON.stringify({ dias, partes: parte ? [parte] : [], opcao: opcao || null }) });
      const p = (r?.preferencia as PreferenciaHorario) || null;
      setGuardada(p); setFeito(true); setEditando(false);
      if (modo === 'sucesso') setTimeout(() => aoTerminar?.(), 900);
    } catch (e) {
      setErro(e instanceof ErroApi ? mensagemErro(e) : t('common.semConexao'));
    } finally {
      setEnviando(false);
    }
  };

  if (!editando && guardada) {
    return (
      <View className="flex-row flex-wrap items-center gap-x-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 mb-4" testID="preferencia-guardada">
        <Text className="text-sm text-emerald-900 flex-1">🕒 {t('fixApp.pref_suaPreferencia', { texto: textoDaPreferencia(guardada, t, intl) })}{feito ? `  ${t('fixApp.pref_guardado')}` : ''}</Text>
        {modo === 'cartao' ? (
          <Pressable onPress={() => { setEditando(true); setFeito(false); }} accessibilityRole="button" className="min-h-[44px] justify-center" testID="preferencia-mudar">
            <Text className="text-sm font-medium text-emerald-900 underline">{t('fixApp.pref_mudar')}</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }
  if (!editando && (pulou || modo === 'sucesso')) return null;

  const ficha = (on: boolean) => `min-h-[48px] rounded-xl border-2 px-1 items-center justify-center ${on ? 'border-primary-600 bg-primary-50' : 'border-gray-300 bg-white'}`;
  const letra = (on: boolean) => `text-sm font-semibold text-center ${on ? 'text-primary-900' : 'text-gray-800'}`;
  return (
    <View className={modo === 'sucesso' ? 'rounded-2xl border border-gray-200 bg-white p-4 self-stretch' : 'rounded-xl border border-primary-200 bg-primary-50 p-3 mb-4'} testID="preferencia-horario">
      <Text className="text-base font-bold text-gray-900">{t('fixApp.pref_titulo')} <Text className="text-sm font-normal text-gray-500">{t('fixApp.pref_opcional')}</Text></Text>
      <Text className="mt-1 text-sm text-gray-600">{t('fixApp.pref_texto')}</Text>
      <View className="mt-3 flex-row" style={{ gap: 6 }} accessibilityRole="none" accessibilityLabel={t('fixApp.pref_diasTitulo')}>
        {[1, 2, 3, 4, 5, 6].map((d) => (
          <Pressable key={d} onPress={() => alternarDia(d)} accessibilityRole="checkbox" accessibilityState={{ checked: dias.includes(d) }} accessibilityLabel={nomeDiaSemana(d, intl, 'long')}
            testID={`pref-dia-${d}`} className={`flex-1 ${ficha(dias.includes(d))}`}>
            <Text className={`${letra(dias.includes(d))} capitalize`} numberOfLines={1} adjustsFontSizeToFit>{nomeDiaSemana(d, intl)}</Text>
          </Pressable>
        ))}
      </View>
      <View className="mt-2 flex-row" style={{ gap: 6 }} accessibilityRole="radiogroup" accessibilityLabel={t('fixApp.pref_partesTitulo')}>
        {(['manha', 'tarde'] as const).map((p) => (
          <Pressable key={p} onPress={() => setParte((a) => (a === p ? '' : p))} accessibilityRole="radio" accessibilityState={{ checked: parte === p }} testID={`pref-${p}`} className={`flex-1 ${ficha(parte === p)}`}>
            <Text className={letra(parte === p)}>{p === 'manha' ? '🌅' : '🌇'} {t(p === 'manha' ? 'fixApp.pref_manha' : 'fixApp.pref_tarde')}</Text>
          </Pressable>
        ))}
      </View>
      <View className="mt-2 flex-row" style={{ gap: 6 }}>
        <Pressable onPress={() => escolherOpcao('qualquer')} accessibilityRole="checkbox" accessibilityState={{ checked: opcao === 'qualquer' }} testID="pref-qualquer" className={`flex-1 ${ficha(opcao === 'qualquer')}`}>
          <Text className={letra(opcao === 'qualquer')}>{t('fixApp.pref_qualquer')}</Text>
        </Pressable>
        <Pressable onPress={() => escolherOpcao('urgente')} accessibilityRole="checkbox" accessibilityState={{ checked: opcao === 'urgente' }} testID="pref-urgente" className={`flex-1 ${ficha(opcao === 'urgente')}`}>
          <Text className={letra(opcao === 'urgente')}>⚡ {t('fixApp.pref_urgente')}</Text>
        </Pressable>
      </View>
      {erro ? <Text accessibilityRole="alert" className="mt-2 rounded-lg bg-red-50 p-2 text-sm text-red-700">{erro}</Text> : null}
      <View className="mt-3" style={{ gap: 8 }}>
        <Pressable onPress={guardar} disabled={enviando || !temAlgo} accessibilityRole="button" accessibilityState={{ disabled: enviando || !temAlgo }} testID="pref-guardar"
          className="min-h-[48px] rounded-xl bg-primary-600 items-center justify-center" style={{ opacity: enviando || !temAlgo ? 0.5 : 1 }}>
          {enviando ? <ActivityIndicator color="#fff" /> : <Text className="text-white font-semibold text-base">{t('fixApp.pref_guardar')}</Text>}
        </Pressable>
        <Pressable onPress={pular} disabled={enviando} accessibilityRole="button" testID="pref-pular" className="min-h-[48px] rounded-xl border border-gray-300 bg-white items-center justify-center">
          <Text className="text-gray-800 font-medium">{modo === 'sucesso' ? t('fixApp.pref_continuar') : t('fixApp.pref_agoraNao')}</Text>
        </Pressable>
      </View>
    </View>
  );
}
