import { useEffect, useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { useTranslation } from 'react-i18next';
import FolhaBase, { BotaoFolha, CampoObservacao, ErroFolha, textoDoResultado } from './FolhaBase';
import { gravarEtapa } from '../../lib/servico-api';
import { ETAPAS_MAIS, ETAPAS_RAPIDAS, carroDe, placaDe, ultimaEtapa, type EventoHoje } from '../../lib/hoje-blocos';

// "Em que etapa esta?" - espelho da folha do Hoje do site: 6 botoes grandes + observacao; "Pronto" pede
// confirmacao (o cliente recebe o aviso para vir buscar); "Mais opcoes" (chegou, testando, peca em falta) grava
// direto. A mesma etapa em < 10 min o servidor ignora ('repetida'): a folha so fecha.
export default function FolhaEtapa({ ev, aberto, aoFechar, aoFeito }: { ev: EventoHoje | null; aberto: boolean; aoFechar: () => void; aoFeito: () => void }) {
  const { t } = useTranslation();
  const [obs, setObs] = useState('');
  const [confirmar, setConfirmar] = useState(false);
  const [mais, setMais] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => { if (aberto) { setObs(''); setConfirmar(false); setMais(false); setErro(null); } }, [aberto, ev?.id]);
  if (!ev) return null;
  const atual = ultimaEtapa(ev);

  const gravar = async (status: string, comObs = true) => {
    if (ocupado) return;
    if (status === 'concluido' && !confirmar) { setConfirmar(true); return; }
    setOcupado(true); setErro(null);
    const r = await gravarEtapa(ev.id, status, comObs ? obs.trim() : '');
    setOcupado(false);
    const txt = textoDoResultado(t, r);
    if (txt) { setErro(txt); return; }
    aoFeito();
  };

  return (
    <FolhaBase visivel={aberto} titulo={t('servico.folha_etapa')} subtitulo={[carroDe(ev), placaDe(ev)].filter(Boolean).join(' ')} aoFechar={aoFechar} ocupado={ocupado} testID="folha-etapa">
      {confirmar ? (
        <View className="rounded-lg bg-emerald-50 p-3" style={{ gap: 12 }}>
          <Text className="text-sm text-emerald-900">{t('servico.confirmarPronto')}</Text>
          <BotaoFolha texto={ocupado ? t('servico.salvando') : t('servico.simEstaPronto')} aoTocar={() => gravar('concluido')} desativado={ocupado} testID="confirmar-pronto" />
        </View>
      ) : (
        <>
          <View className="flex-row flex-wrap" style={{ gap: 8 }}>
            {ETAPAS_RAPIDAS.map((e) => (
              <Pressable key={e.status} onPress={() => gravar(e.status)} disabled={ocupado} accessibilityRole="button" accessibilityState={{ selected: atual === e.status, disabled: ocupado }} testID={`etapa-${e.status}`}
                className={`min-h-[64px] rounded-xl border px-3 py-2 ${atual === e.status ? 'border-primary-600 bg-primary-50' : 'border-gray-300'}`} style={{ flexBasis: '47%', flexGrow: 1, opacity: ocupado ? 0.6 : 1 }}>
                <Text className="text-xl">{e.icone}</Text>
                <Text className="text-sm font-medium text-gray-900">{t(`servico.etapa_${e.status}`)}</Text>
              </Pressable>
            ))}
          </View>
          <CampoObservacao valor={obs} aoMudar={setObs} />
          <Pressable onPress={() => setMais(!mais)} accessibilityRole="button" accessibilityState={{ expanded: mais }} testID="etapa-mais" className="py-2">
            <Text className="text-primary-700 font-medium">{mais ? '▾' : '▸'} {t('servico.maisOpcoes')}</Text>
          </Pressable>
          {mais ? (
            <View className="flex-row flex-wrap" style={{ gap: 8 }}>
              {ETAPAS_MAIS.map((st) => (
                <Pressable key={st} onPress={() => gravar(st, false)} disabled={ocupado} accessibilityRole="button" testID={`etapa-${st}`} className="rounded-lg border border-gray-300 px-3 py-2 min-h-[44px] justify-center">
                  <Text className="text-gray-800">{t(`servico.etapa_${st}`)}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </>
      )}
      <ErroFolha texto={erro} />
    </FolhaBase>
  );
}
