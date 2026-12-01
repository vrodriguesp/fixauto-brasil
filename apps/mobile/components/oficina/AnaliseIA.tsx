import { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, ActivityIndicator } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { currencyForCountry, type AnaliseDano } from '@fixauto/shared';
import { supabase } from '../../lib/supabase';
import { apiFetch } from '../../lib/api';
import { ErroApi } from '../../lib/erro';
import { useTraducoes, AvisoTraducao } from '../../lib/traducao';
import { blocosAnalise, juntarBlocos, separarBlocos, estimativaValida, formatoNovo, faixa, horasEstimadas, chaveSeveridade, chaveErroAnalise, COR_SEVERIDADE, type Estimativa } from '../../lib/ia';

// Analise IA do pedido no app da OFICINA (28/11): espelho de apps/web/src/components/ui/DamageAnalysis.tsx e
// hooks/use-analise-dano.ts, mesma rota /api/analisar-dano (token no header). A rota decide tudo: analise guardada
// volta sem custo, pedido mudado (foto nova, texto editado) ou formato antigo e refeito, limite de 20 por hora por
// pessoa, fila de modelos do Gemini (plano gratis) e o codigo do erro (IA_OCUPADA, SEM_FOTOS, FOTO_INVALIDA).

/** analise guardada (le direto, RLS) e, se houver, pergunta a rota em segundo plano (refaz se o pedido mudou) */
export function useAnaliseIA(solicitacaoId: string | undefined) {
  const { i18n } = useTranslation();
  const [analise, setAnalise] = useState<AnaliseDano | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [analisando, setAnalisando] = useState(false);
  const [atualizando, setAtualizando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const pedir = useCallback(
    () => apiFetch('/api/analisar-dano', { method: 'POST', body: JSON.stringify({ solicitacao_id: solicitacaoId, idioma: i18n.language }) }),
    [solicitacaoId, i18n.language],
  );

  useEffect(() => {
    if (!solicitacaoId) return;
    let vivo = true;
    setCarregando(true);
    supabase.from('analise_dano').select('*').eq('solicitacao_id', solicitacaoId).maybeSingle().then(async ({ data }) => {
      if (!vivo) return;
      setCarregando(false);
      if (!data) return;
      setAnalise(data as AnaliseDano);
      setAtualizando(true);
      const r = await pedir().catch(() => null);
      if (!vivo) return;
      if (r?.analise) setAnalise(r.analise as AnaliseDano);
      setAtualizando(false);
    });
    return () => { vivo = false; };
  }, [solicitacaoId]); // eslint-disable-line react-hooks/exhaustive-deps

  const analisar = async () => {
    if (!solicitacaoId || analisando) return;
    setAnalisando(true);
    setErro(null);
    try {
      const d = await pedir();
      if (d?.analise) setAnalise(d.analise as AnaliseDano);
      else setErro('ERRO');
    } catch (e) {
      // codigo estavel; a tela mostra o texto traduzido (sem rede = generico)
      setErro(e instanceof ErroApi ? e.codigo || 'ERRO' : 'ERRO');
    }
    setAnalisando(false);
  };
  return { analise, carregando, analisando, atualizando, erro, analisar };
}

function Severidade({ s }: { s: string | null | undefined }) {
  const { t } = useTranslation();
  const cor = COR_SEVERIDADE[String(s)] || COR_SEVERIDADE.moderado;
  return (
    <Text testID="ia-severidade" className="text-xs font-semibold rounded-full px-2 py-0.5 overflow-hidden" style={{ backgroundColor: cor.fundo, color: cor.texto }}>
      {t(`iaApp.da_${chaveSeveridade(s)}`)}
    </Text>
  );
}

/** faixa APROXIMADA da IA: total, pecas, mao de obra (+ horas) e o aviso de que nao e preco (= EstimativaIA do site) */
export function EstimativaIA({ e, moeda, compacto = false }: { e: Estimativa; moeda: string; compacto?: boolean }) {
  const { t, i18n } = useTranslation();
  const l = i18n.language;
  const pecas = faixa(e.pecas_min, e.pecas_max, moeda, l);
  const mao = faixa(e.mao_obra_min, e.mao_obra_max, moeda, l);
  const horas = horasEstimadas(e, l);
  return (
    <View className={compacto ? 'mt-2' : 'bg-gray-50 rounded-lg p-3'} testID="ia-estimativa">
      <Text className={`text-xs ${compacto ? 'text-indigo-700' : 'text-gray-500'}`}>{t('iaApp.da_estimativaCusto')}</Text>
      <Text className={`font-semibold ${compacto ? 'text-sm text-indigo-900' : 'text-base text-gray-900'}`}>{faixa(e.min, e.max, moeda, l)}</Text>
      {pecas ? <Text className="text-xs text-gray-700 mt-1"><Text className="text-gray-500">{t('iaApp.da_estimativaPecas')}: </Text>{pecas}</Text> : null}
      {mao ? <Text className="text-xs text-gray-700"><Text className="text-gray-500">{t('iaApp.da_estimativaMaoObra')}: </Text>{mao}{horas ? ` · ${t('iaApp.da_estimativaHoras', { horas })}` : ''}</Text> : null}
      <Text className="text-[11px] leading-snug text-gray-500 mt-1.5">{t('iaApp.da_estimativaAviso')}</Text>
    </View>
  );
}

/** cartao completo na tela do pedido (= DamageAnalysis do site) */
export default function AnaliseIA({ solicitacaoId, pais }: { solicitacaoId: string; pais?: string | null }) {
  const { t } = useTranslation();
  const { analise, carregando, analisando, atualizando, erro, analisar } = useAnaliseIA(solicitacaoId);
  const [original, setOriginal] = useState(false);
  const [checklistAberto, setChecklistAberto] = useState(false);
  const blocos = blocosAnalise(analise);
  // analise guardada uma vez por pedido, na lingua de quem pediu primeiro: cada leitor ve na sua (site 04/11)
  const tr = useTraducoes(analise ? juntarBlocos(blocos) : [], original, !!analise);
  const b = separarBlocos(blocos, tr.textos);
  const moeda = currencyForCountry(pais ?? null);

  if (carregando) {
    return <View className="mt-4 bg-white rounded-xl border border-gray-200 p-4 items-center"><ActivityIndicator color="#4f46e5" /></View>;
  }
  if (!analise) {
    return (
      <View className="mt-4 bg-white rounded-xl border border-indigo-200 p-4" testID="ia-inicial">
        <Text className="font-semibold text-gray-900 mb-1">🤖 {t('iaApp.da_tituloInicial')}</Text>
        <Text className="text-sm text-gray-600 mb-3">{t('iaApp.da_descricaoInicial')}</Text>
        {erro ? <Text accessibilityRole="alert" testID="ia-erro" className="text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg p-2 mb-3">{t(`iaApp.da_${chaveErroAnalise(erro)}`)}</Text> : null}
        <Pressable onPress={analisar} disabled={analisando} accessibilityRole="button" testID="btn-analisar-ia"
          className="bg-indigo-600 rounded-xl min-h-[48px] items-center justify-center flex-row gap-2" style={{ opacity: analisando ? 0.6 : 1 }}>
          {analisando ? <ActivityIndicator color="#fff" /> : <Ionicons name="sparkles-outline" size={18} color="#fff" />}
          <Text className="text-white font-semibold">{analisando ? t('iaApp.da_analisando') : erro ? t('iaApp.da_tentarNovamente') : t('iaApp.da_analisarComIA')}</Text>
        </Pressable>
      </View>
    );
  }

  const est = estimativaValida(analise);
  return (
    <View className="mt-4 bg-white rounded-xl border border-indigo-200 p-4" testID="analise-ia">
      <View className="flex-row items-center justify-between gap-2 mb-2">
        <Text className="font-semibold text-gray-900 flex-1">🤖 {t('iaApp.da_titulo')}</Text>
        <Severidade s={analise.severidade} />
      </View>
      {atualizando ? <Text className="text-xs text-gray-500 mb-2" accessibilityRole="text">{t('iaApp.da_atualizando')}</Text> : null}
      {b.resumo ? <Text className="text-sm text-gray-700 mb-3" testID="ia-resumo">{b.resumo}</Text> : null}
      {est ? <View className="mb-3"><EstimativaIA e={est} moeda={moeda} /></View>
        : formatoNovo(analise) ? <Text className="text-xs text-gray-500 bg-gray-50 rounded-lg p-3 mb-3">{t('iaApp.da_semEstimativa')}</Text> : null}
      {b.observacoes.length ? (
        <View className="mb-3" testID="ia-observacoes">
          <Text className="text-xs font-semibold text-gray-500 uppercase mb-1">{t('iaApp.da_observacoes')}</Text>
          {b.observacoes.map((o, k) => <Text key={k} className="text-sm text-gray-700">• {o}</Text>)}
        </View>
      ) : null}
      {b.perguntas.length ? (
        <View className="mb-3 rounded-lg border border-indigo-100 bg-indigo-50 p-3" testID="ia-perguntas">
          <Text className="text-xs font-semibold text-indigo-800 uppercase mb-1">{t('iaApp.da_perguntasCliente')}</Text>
          {b.perguntas.map((p, k) => <Text key={k} className="text-sm text-indigo-900">{k + 1}. {p}</Text>)}
          <Text className="mt-1.5 text-[11px] text-indigo-700">{t('iaApp.da_perguntasDica')}</Text>
        </View>
      ) : null}
      {b.pecas.length ? (
        <View className="mb-3">
          <Text className="text-xs font-semibold text-gray-500 uppercase mb-1">{t('iaApp.da_pecasAfetadas')}</Text>
          <View className="flex-row flex-wrap gap-1">
            {b.pecas.map((p, k) => <Text key={k} className="text-xs bg-gray-100 text-gray-700 px-2 py-0.5 rounded">{p}</Text>)}
          </View>
        </View>
      ) : null}
      {b.checklist.length ? (
        <View>
          <Pressable onPress={() => setChecklistAberto((x) => !x)} accessibilityRole="button" testID="ia-checklist" className="py-1 self-start">
            <Text className="text-xs text-primary-700 font-medium">{checklistAberto ? t('iaApp.da_ocultarChecklist') : t('iaApp.da_checklistInspecao', { count: b.checklist.length })}</Text>
          </Pressable>
          {checklistAberto ? <ItensChecklist itens={b.checklist} /> : null}
        </View>
      ) : null}
      <AvisoTraducao traduzido={tr.traduzido} original={original} alternar={() => setOriginal((o) => !o)} />
      {analise.confianca != null ? <Text className="text-[10px] text-gray-400 mt-2">{t('iaApp.da_confianca', { percent: Math.round(analise.confianca * 100) })}</Text> : null}
    </View>
  );
}

function ItensChecklist({ itens }: { itens: string[] }) {
  const [marcados, setMarcados] = useState<Set<number>>(new Set());
  return (
    <View className="mt-1">
      {itens.map((item, k) => {
        const m = marcados.has(k);
        return (
          <Pressable key={k} onPress={() => setMarcados((s) => { const n = new Set(s); if (m) n.delete(k); else n.add(k); return n; })}
            accessibilityRole="checkbox" accessibilityState={{ checked: m }} className="flex-row items-start gap-2 py-1">
            <Ionicons name={m ? 'checkbox' : 'square-outline'} size={18} color={m ? '#2563eb' : '#9ca3af'} />
            <Text className="text-xs text-gray-700 flex-1">{item}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** bloco compacto no formulario do orcamento (= "AI Insights" do site): so com analise ja feita.
 *  Com `aoTocarEtiqueta` (01/12, = site): cada etiqueta e um botao que adiciona/tira a linha do orcamento;
 *  `marcadas` = posicoes com linha ligada (regra em packages/shared/etiquetas-ia.ts). */
export function ResumoIA({ solicitacaoId, moeda, marcadas, aoTocarEtiqueta, irParaLinhaNova }: { solicitacaoId: string; moeda: string; marcadas?: Set<number>; aoTocarEtiqueta?: (k: number, texto: string) => void;
  /** QA 01/12: a linha criada pela etiqueta ficou fora da tela - mostra "Linha adicionada abaixo ↓" (toque leva a ela) */
  irParaLinhaNova?: (() => void) | null }) {
  const { t } = useTranslation();
  const [analise, setAnalise] = useState<AnaliseDano | null>(null);
  const [original, setOriginal] = useState(false);
  useEffect(() => {
    let vivo = true;
    supabase.from('analise_dano').select('*').eq('solicitacao_id', solicitacaoId).maybeSingle().then(({ data }) => { if (vivo && data) setAnalise(data as AnaliseDano); });
    return () => { vivo = false; };
  }, [solicitacaoId]);
  const blocos = blocosAnalise(analise);
  const so = { ...blocos, checklist: [], perguntas: [] };
  const tr = useTraducoes(analise ? juntarBlocos(so) : [], original, !!analise);
  if (!analise) return null;
  const b = separarBlocos(so, tr.textos);
  const est = estimativaValida(analise);
  return (
    <View className="bg-indigo-50 border border-indigo-200 rounded-xl p-3 mb-4" testID="ia-resumo-orcamento">
      <View className="flex-row items-center gap-2 mb-1">
        <Text className="font-semibold text-indigo-900 text-sm flex-1">🤖 {t('iaApp.orc_analiseIA')}</Text>
        <Severidade s={analise.severidade} />
      </View>
      {b.resumo ? <Text className="text-sm text-indigo-800 mb-1">{b.resumo}</Text> : null}
      {b.pecas.length && aoTocarEtiqueta ? (
        <View className="mb-2" testID="ia-etiquetas">
          <View className="flex-row flex-wrap gap-1.5">
            {b.pecas.map((p, k) => {
              const m = !!marcadas?.has(k);
              return (
                <Pressable key={k} onPress={() => aoTocarEtiqueta(k, p.trim())} accessibilityRole="button" accessibilityState={{ selected: m }}
                  accessibilityLabel={p} testID={`ia-etiqueta-${k}`} hitSlop={4}
                  className={`flex-row items-center gap-1 px-2.5 py-1.5 min-h-[40px] rounded-full border max-w-full ${m ? 'bg-indigo-600 border-indigo-600' : 'bg-white border-indigo-300'}`}>
                  <Text className={`text-xs font-semibold ${m ? 'text-white' : 'text-indigo-800'}`}>{m ? '✓' : '+'}</Text>
                  <Text className={`text-xs flex-shrink ${m ? 'text-white' : 'text-indigo-800'}`}>{p}</Text>
                </Pressable>
              );
            })}
          </View>
          {/* aviso de linha nova fora da tela (anunciado ao leitor de tela; some sozinho - quem controla e a tela do orcamento) */}
          <View accessibilityLiveRegion="polite">
            {irParaLinhaNova ? (
              <Pressable onPress={irParaLinhaNova} accessibilityRole="button" testID="ia-linha-adicionada" className="mt-1 min-h-[40px] justify-center self-start">
                <Text className="text-sm font-medium text-indigo-800 underline">{t('iaApp.orc_iaLinhaAdicionadaAbaixo')}</Text>
              </Pressable>
            ) : null}
          </View>
          <Text className="mt-1 text-[11px] text-indigo-700" testID="ia-etiquetas-dica">{t('iaApp.orc_etiquetaDica')}</Text>
        </View>
      ) : b.pecas.length ? (
        <View className="flex-row flex-wrap gap-1 mb-1">
          {b.pecas.map((p, k) => <Text key={k} className="text-xs bg-indigo-100 text-indigo-700 px-1.5 py-0.5 rounded">{p}</Text>)}
        </View>
      ) : null}
      {b.observacoes.map((o, k) => <Text key={k} className="text-xs text-indigo-800">• {o}</Text>)}
      {est ? <EstimativaIA e={est} moeda={moeda} compacto /> : null}
      <AvisoTraducao traduzido={tr.traduzido} original={original} alternar={() => setOriginal((o) => !o)} />
    </View>
  );
}
