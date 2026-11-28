// P4 (28/11) - ciclo do pedido v3 no app (espelho de apps/web/src/components/pecas/ConfiancaV3.tsx): recebi/problema,
// cancelar com motivo, avaliar o fornecedor, depois do cancelamento (D-5), aviso/bloqueio do P-7, nota do fornecedor
// na oferta e lista de avaliacoes. Quem decide se aparece (v3, pedido v3, so a dona) e a tela, como no site.
import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { formatDate } from '@fixauto/shared';
import { supabase } from '../../lib/supabase';
import {
  MOTIVOS_COMPRADORA, MOTIVOS_FORNECEDOR, PROBLEMAS, chaveMotivo, intlDe, prazoDoP7, quemCancelou,
  type DadosP7, type PedidoV3, type PendenteP7, type ResumoFornecedor,
} from '../../lib/pecas';
import { chamar } from './api';
import { Botao, Campo, Erro, Opcao } from './ui';

const numero1 = (n: number, locale: string) => Number(n).toLocaleString(intlDe(locale), { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export function RecebiProblema({ pedidoId, aoTerminar }: { pedidoId: string; aoTerminar: () => void }) {
  const { t } = useTranslation();
  const [aberto, setAberto] = useState(false);
  const [prob, setProb] = useState('');
  const [texto, setTexto] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState(false);
  const recebi = async () => {
    setSalvando(true); setErro(false);
    const r = await chamar('/api/pedido-peca/recebido', { pedidoId });
    setSalvando(false);
    if (!r.ok) { setErro(true); return; }
    aoTerminar();
  };
  const enviar = async () => {
    if (!prob) return;
    setSalvando(true); setErro(false);
    const r = await chamar('/api/pedido-peca/problema', { pedidoId, problema: prob, ...(texto.trim() ? { texto: texto.trim() } : {}) });
    setSalvando(false);
    if (!r.ok) { setErro(true); return; }
    setAberto(false);
    aoTerminar();
  };
  return (
    <View className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
      <Text className="text-sm font-medium text-gray-900 mb-2">{t('pecasApp.recebeuPeca')}</Text>
      <View className="flex-row flex-wrap gap-2">
        <Botao texto={`✓ ${t('pecasApp.recebi')}`} onPress={recebi} carregando={salvando && !aberto} desativado={salvando} testID="pedido-recebi" />
        <Botao texto={t('pecasApp.problema')} tipo="secundario" onPress={() => setAberto((a) => !a)} desativado={salvando} testID="pedido-problema" />
      </View>
      {aberto ? (
        <View className="pt-2">
          {PROBLEMAS.map(([v, k]) => <Opcao key={v} rotulo={t(`pecasApp.problemas.${k}`)} ativo={prob === v} onPress={() => setProb(v)} testID={`problema-motivo-${v}`} />)}
          <Campo testID="problema-texto" placeholder={t('pecasApp.problemaTexto')} value={texto} onChangeText={setTexto} maxLength={300} multiline />
          <Botao texto={t('pecasApp.problemaEnviar')} onPress={enviar} desativado={salvando || !prob} testID="problema-enviar" />
        </View>
      ) : null}
      {erro ? <Erro texto={t('pecasApp.erroAcao')} /> : null}
    </View>
  );
}

export function CancelarPedidoV3({ pedidoId, lado, aoTerminar }: { pedidoId: string; lado: 'compradora' | 'fornecedor'; aoTerminar: () => void }) {
  const { t } = useTranslation();
  const [aberto, setAberto] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [texto, setTexto] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState(false);
  const motivos = lado === 'compradora' ? MOTIVOS_COMPRADORA : MOTIVOS_FORNECEDOR;
  const enviar = async () => {
    if (!motivo) return;
    setSalvando(true); setErro(false);
    const r = await chamar('/api/pedido-peca/cancelar', { pedidoId, motivo, ...(texto.trim() ? { texto: texto.trim() } : {}) });
    setSalvando(false);
    if (!r.ok) { setErro(true); return; }
    setAberto(false);
    aoTerminar();
  };
  return (
    <View className="mt-2">
      <View className="flex-row"><Botao texto={`✕ ${t('pecasApp.cancelarPedidoPeca')}`} tipo="perigoClaro" onPress={() => setAberto((a) => !a)} testID="pedido-cancelar" /></View>
      {aberto ? (
        <View className="mt-2 rounded-xl border border-red-200 bg-red-50 p-3">
          {motivos.map((v) => <Opcao key={v} rotulo={t(`pecasApp.motivosCancelamento.${chaveMotivo(v)}`)} ativo={motivo === v} onPress={() => setMotivo(v)} testID={`cancelar-motivo-${v}`} />)}
          <Campo testID="cancelar-texto" placeholder={t('pecasApp.cancelarTexto')} value={texto} onChangeText={setTexto} maxLength={200} multiline />
          <Botao texto={t('pecasApp.cancelarEnviar')} tipo="perigo" onPress={enviar} desativado={salvando || !motivo} carregando={salvando} testID="cancelar-enviar" />
          {erro ? <Erro texto={t('pecasApp.erroAcao')} /> : null}
        </View>
      ) : null}
    </View>
  );
}

export function CanceladoInfo({ pedido }: { pedido: PedidoV3 }) {
  const { t } = useTranslation();
  return (
    <Text testID="pedido-cancelado-info" className="mt-2 text-sm text-gray-700">
      {t('pecasApp.canceladoPor', { quem: t(`pecasApp.canceladoPorQuem.${quemCancelou(pedido)}`), motivo: pedido.cancelado_motivo ? t(`pecasApp.motivosCancelamento.${chaveMotivo(pedido.cancelado_motivo)}`) : '-' })}
      {pedido.cancelado_texto ? ` - ${pedido.cancelado_texto}` : ''}
    </Text>
  );
}

export function AvaliarForm({ pedidoId, aoEnviar, aoFechar }: { pedidoId: string; aoEnviar: () => void; aoFechar: () => void }) {
  const { t } = useTranslation();
  const [nota, setNota] = useState(0);
  const [pecaCerta, setPecaCerta] = useState<boolean | null>(null);
  const [noPrazo, setNoPrazo] = useState<boolean | null>(null);
  const [comentario, setComentario] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const enviar = async () => {
    if (!nota) return;
    setSalvando(true); setErro(null);
    const r = await chamar('/api/avaliacao-fornecedor', { pedidoId, nota, ...(pecaCerta !== null ? { pecaCerta } : {}), ...(noPrazo !== null ? { noPrazo } : {}), ...(comentario.trim() ? { comentario: comentario.trim() } : {}) });
    setSalvando(false);
    if (!r.ok && r.d?.codigo !== 'JA_AVALIADO') { setErro(r.d?.codigo === 'CONTATO_NO_TEXTO' ? t('pecasApp.avaliacao.contatoNoTexto') : t('pecasApp.avaliacao.erro')); return; }
    aoEnviar();
  };
  const simNao = (nome: string, valor: boolean | null, set: (v: boolean) => void, rotulo: string) => (
    <View className="flex-row flex-wrap items-center gap-x-4 mb-1">
      <Text className="text-sm font-medium text-gray-800">{rotulo}</Text>
      <Opcao rotulo={t('pecasApp.avaliacao.sim')} ativo={valor === true} onPress={() => set(true)} testID={`avaliar-${nome}-sim`} />
      <Opcao rotulo={t('pecasApp.avaliacao.nao')} ativo={valor === false} onPress={() => set(false)} testID={`avaliar-${nome}-nao`} />
    </View>
  );
  return (
    <View testID="avaliar-form" className="mt-3 rounded-xl border border-primary-200 bg-blue-50 p-3">
      <Text className="text-sm font-semibold text-gray-900 mb-1">{t('pecasApp.avaliacao.titulo')}</Text>
      <View className="flex-row gap-1 mb-2" accessibilityRole="radiogroup">
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable key={n} testID={`avaliar-nota-${n}`} onPress={() => setNota(n)} accessibilityRole="radio" accessibilityState={{ checked: nota === n }}
            accessibilityLabel={t('pecasApp.avaliacao.estrelas', { n })} className="items-center justify-center" style={{ minWidth: 44, minHeight: 44 }}>
            <Text style={{ fontSize: 28, color: n <= nota ? '#f59e0b' : '#d1d5db' }}>★</Text>
          </Pressable>
        ))}
      </View>
      {simNao('peca-certa', pecaCerta, setPecaCerta, t('pecasApp.avaliacao.pecaCerta'))}
      {simNao('no-prazo', noPrazo, setNoPrazo, t('pecasApp.avaliacao.noPrazo'))}
      <Campo testID="avaliar-comentario" placeholder={t('pecasApp.avaliacao.comentario')} value={comentario} onChangeText={setComentario} maxLength={300} multiline />
      <Erro texto={erro} testID="avaliar-erro" />
      <View className="flex-row flex-wrap justify-end gap-2">
        <Botao texto={t('pecasApp.avaliacao.depois')} tipo="secundario" onPress={aoFechar} testID="avaliar-fechar" />
        <Botao texto={t('pecasApp.avaliacao.enviar')} onPress={enviar} desativado={!nota} carregando={salvando} testID="avaliar-enviar" />
      </View>
    </View>
  );
}

export function PosCancelamento({ pedidoId, vencida, semOutrasOfertas = false, aoReaberta, aoPedirDeNovo }: { pedidoId: string; vencida: boolean; semOutrasOfertas?: boolean; aoReaberta: () => void; aoPedirDeNovo: () => void }) {
  const { t } = useTranslation();
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState(false);
  const escolher = async (escolha: 'reabrir' | 'nova_cotacao') => {
    setSalvando(true); setErro(false);
    const r = await chamar('/api/pedido-peca/depois-do-cancelamento', { pedidoId, escolha });
    setSalvando(false);
    if (!r.ok) { setErro(true); return; }
    if (escolha === 'reabrir') aoReaberta(); else aoPedirDeNovo();
  };
  return (
    <View className="mt-3 rounded-xl border border-gray-200 bg-gray-50 p-3">
      <Text className="text-sm font-medium text-gray-900 mb-1">{t('pecasApp.posCancelamento.titulo')}</Text>
      {vencida ? <Text testID="pos-cancelamento-vencida" className="text-sm text-gray-600 mb-2">{t('pecasApp.posCancelamento.vencida')}</Text> : null}
      <View className="flex-row flex-wrap gap-2">
        {!vencida && !semOutrasOfertas ? <Botao texto={`↻ ${t('pecasApp.posCancelamento.reabrir')}`} onPress={() => escolher('reabrir')} desativado={salvando} testID="pos-cancelamento-reabrir" /> : null}
        <Botao texto={t('pecasApp.posCancelamento.nova')} tipo="secundario" onPress={() => escolher('nova_cotacao')} desativado={salvando} testID="pos-cancelamento-nova" />
      </View>
      {erro ? <Erro texto={t('pecasApp.erroAcao')} /> : null}
    </View>
  );
}

/** P-7: aviso amarelo antes do bloqueio / bloqueio vermelho; so a dona avalia (D-6) */
export function BannerP7({ dados, aoAvaliar, podeAvaliar = true }: { dados: DadosP7 | null; aoAvaliar: (p: PendenteP7) => void; podeAvaliar?: boolean }) {
  const { t, i18n } = useTranslation();
  if (!dados || !dados.pedidos.length) return null;
  const bloqueado = dados.bloqueado;
  const prazo = prazoDoP7(dados);
  return (
    <View testID={bloqueado ? 'p7-bloqueio' : 'p7-aviso'} accessibilityRole={bloqueado ? 'alert' : undefined}
      className={`mb-4 rounded-2xl border p-4 ${bloqueado ? 'border-red-300 bg-red-50' : 'border-amber-300 bg-amber-50'}`}>
      <Text className={`text-sm font-semibold ${bloqueado ? 'text-red-800' : 'text-amber-900'}`}>
        {bloqueado ? t('pecasApp.p7.bloqueio') : t('pecasApp.p7.aviso', { data: prazo ? formatDate(new Date(prazo).toISOString(), i18n.language) : '' })}
      </Text>
      {dados.pedidos.map((p) => (
        <View key={p.id} testID={`p7-pedido-${p.id}`} className="mt-2">
          {/* PB11 (reteste 28/11): pedido cancelado dizia "(entregue em ...)" */}
          <Text className="text-sm text-gray-800">{t(p.estado === 'cancelado' ? 'fixApp.p7LinhaCancelado' : 'pecasApp.p7.linha', { peca: p.peca, fornecedor: p.fornecedorNome, data: formatDate(p.referencia, i18n.language) })}</Text>
          {podeAvaliar ? <View className="flex-row mt-1"><Botao texto={t('pecasApp.p7.avaliar')} onPress={() => aoAvaliar(p)} testID={`p7-avaliar-${p.id}`} /></View> : null}
        </View>
      ))}
      {!podeAvaliar ? <Text testID="p7-so-dona" className="mt-3 text-sm text-gray-700">{t('pecasApp.p7.soDona')}</Text> : null}
    </View>
  );
}

function linhaNota(t: (k: string, v?: Record<string, unknown>) => string, resumo: ResumoFornecedor, locale: string) {
  if (resumo.media == null) return t('pecasApp.novoNoBipfix', { n: resumo.entregues_n });
  return `${t('pecasApp.notaFornecedor', { media: numero1(resumo.media, locale), total: resumo.total })}${resumo.pct_no_prazo != null ? ` · ${t('pecasApp.noPrazoPct', { pct: Math.round(resumo.pct_no_prazo) })}` : ''}`;
}

/** nota do fornecedor na oferta (a media so a partir das avaliacoes que a funcao do banco devolve) */
export function NotaOferta({ resumo, aoVer }: { resumo: ResumoFornecedor | null | undefined; aoVer: () => void }) {
  const { t, i18n } = useTranslation();
  if (!resumo) return null;
  return (
    <View className="flex-row flex-wrap items-center gap-x-2 mt-0.5">
      <Text testID={resumo.media != null ? 'oferta-nota' : 'oferta-nota-nova'} className={`text-xs ${resumo.media != null ? 'font-medium text-amber-700' : 'text-gray-600'}`}>{linhaNota(t, resumo, i18n.language)}</Text>
      {resumo.total > 0 ? (
        <Pressable onPress={aoVer} testID="oferta-ver-avaliacoes" accessibilityRole="button" hitSlop={8}><Text className="text-xs text-primary-700 underline">{t('pecasApp.verAvaliacoes')}</Text></Pressable>
      ) : null}
    </View>
  );
}

export function ResumoProprio({ resumo, testID }: { resumo: ResumoFornecedor | null; testID: string }) {
  const { t, i18n } = useTranslation();
  if (!resumo) return null;
  return <Text testID={testID} className="text-sm text-gray-800">{linhaNota(t, resumo, i18n.language)}</Text>;
}

type ItemAvaliacao = { id: string; nota: number; comentario: string | null; resposta: string | null; criado_em: string; oculta?: boolean; oculta_motivo?: string | null; denunciada_em?: string | null; oficina?: { nome_fantasia: string | null } | null };

async function lerAvaliacoes(tipo: 'loja' | 'oficina', id: string, incluirOcultas = false): Promise<ItemAvaliacao[]> {
  let q = supabase.from('fornecedores_avaliacoes').select('id, nota, comentario, resposta, criado_em, oculta, oculta_motivo, denunciada_em, oficina:oficinas(nome_fantasia)')
    .eq('fornecedor_tipo', tipo).eq('fornecedor_id', id).order('criado_em', { ascending: false }).limit(100);
  if (!incluirOcultas) q = q.eq('oculta', false);
  const { data } = await q;
  return ((data as any[]) || []) as ItemAvaliacao[];
}

const Estrelas = ({ nota }: { nota: number }) => (
  <Text accessibilityLabel={`${nota}/5`}><Text style={{ color: '#f59e0b' }}>{'★'.repeat(nota)}</Text><Text style={{ color: '#d1d5db' }}>{'★'.repeat(Math.max(0, 5 - nota))}</Text></Text>
);

export function ModalAvaliacoes({ tipo, id, nome, aoFechar }: { tipo: 'loja' | 'oficina'; id: string; nome: string; aoFechar: () => void }) {
  const { t, i18n } = useTranslation();
  const [itens, setItens] = useState<ItemAvaliacao[] | null>(null);
  useEffect(() => { lerAvaliacoes(tipo, id).then(setItens); }, [tipo, id]);
  return (
    <Modal visible transparent animationType="slide" onRequestClose={aoFechar}>
      <Pressable className="flex-1 bg-black/40 justify-end" onPress={aoFechar}>
        <Pressable testID={itens ? 'avaliacoes-lista' : undefined} className="bg-white rounded-t-3xl p-4" style={{ maxHeight: '85%' }} onPress={() => {}}>
          <View className="flex-row items-start justify-between gap-3 mb-3">
            <Text className="flex-1 font-semibold text-gray-900">{nome}</Text>
            <Pressable onPress={aoFechar} accessibilityRole="button" hitSlop={8}><Text className="text-sm text-gray-600 underline">{t('pecasApp.fechar')}</Text></Pressable>
          </View>
          {itens === null ? <View className="h-16 bg-gray-100 rounded-xl" /> : itens.length === 0 ? (
            <Text className="text-sm text-gray-500">{t('pecasApp.semAvaliacoes')}</Text>
          ) : (
            <ScrollView>
              {itens.map((a) => (
                <View key={a.id} testID="avaliacao-item" className="rounded-xl border border-gray-200 p-3 mb-2">
                  <View className="flex-row items-center justify-between gap-2"><Text className="font-medium text-gray-900 flex-1">{a.oficina?.nome_fantasia || '-'}</Text><Estrelas nota={a.nota} /></View>
                  <Text className="text-xs text-gray-400">{formatDate(a.criado_em, i18n.language)}</Text>
                  {a.comentario ? <Text className="mt-1 text-sm text-gray-700">{a.comentario}</Text> : null}
                  {a.resposta ? <Text className="mt-2 rounded bg-gray-50 p-2 text-sm text-gray-700"><Text className="font-medium">{t('pecasApp.respostaFornecedor')}:</Text> {a.resposta}</Text> : null}
                </View>
              ))}
            </ScrollView>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/** lista do PROPRIO fornecedor (oficina na aba Vender): responder 1x e pedir revisao (so a dona age) */
export function AvaliacoesDoFornecedor({ tipo, id, podeAgir = true, aoMudar }: { tipo: 'loja' | 'oficina'; id: string; podeAgir?: boolean; aoMudar?: () => void }) {
  const { t } = useTranslation();
  const [itens, setItens] = useState<ItemAvaliacao[] | null>(null);
  const carregar = () => lerAvaliacoes(tipo, id, true).then(setItens);
  useEffect(() => { carregar(); }, [tipo, id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (itens === null) return <View className="h-16 bg-gray-100 rounded-xl" />;
  if (!itens.length) return <Text className="text-sm text-gray-500">{t('pecasApp.semAvaliacoes')}</Text>;
  return <View>{itens.map((a) => <ItemDoFornecedor key={a.id} a={a} podeAgir={podeAgir} aoMudar={() => { carregar(); aoMudar?.(); }} />)}</View>;
}

function ItemDoFornecedor({ a, podeAgir, aoMudar }: { a: ItemAvaliacao; podeAgir: boolean; aoMudar: () => void }) {
  const { t, i18n } = useTranslation();
  const [modo, setModo] = useState<'' | 'responder' | 'denunciar'>('');
  const [texto, setTexto] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [denunciada, setDenunciada] = useState(!!a.denunciada_em);
  const enviar = async () => {
    setSalvando(true); setErro(null);
    const r = modo === 'responder'
      ? await chamar('/api/avaliacao-fornecedor/resposta', { avaliacaoId: a.id, texto: texto.trim() })
      : await chamar('/api/avaliacao-fornecedor/denunciar', { avaliacaoId: a.id, motivo: texto.trim() });
    setSalvando(false);
    if (!r.ok) { setErro(r.d?.codigo === 'CONTATO_NO_TEXTO' ? t('pecasApp.avaliacao.contatoNoTexto') : t('pecasApp.erroAcao')); return; }
    if (modo === 'denunciar') setDenunciada(true);
    setModo(''); setTexto('');
    aoMudar();
  };
  return (
    <View testID="avaliacao-item" className="rounded-xl border border-gray-200 p-3 mb-2">
      <View className="flex-row items-center justify-between gap-2"><Text className="font-medium text-gray-900 flex-1">{a.oficina?.nome_fantasia || '-'}</Text><Estrelas nota={a.nota} /></View>
      <Text className="text-xs text-gray-400">{formatDate(a.criado_em, i18n.language)}</Text>
      {a.comentario ? <Text className="mt-1 text-sm text-gray-700">{a.comentario}</Text> : null}
      {a.oculta && a.oculta_motivo ? <Text className="mt-1 text-xs text-gray-500">({a.oculta_motivo})</Text> : null}
      {a.resposta ? <Text className="mt-2 rounded bg-gray-50 p-2 text-sm text-gray-700"><Text className="font-medium">{t('pecasApp.respostaFornecedor')}:</Text> {a.resposta}</Text> : null}
      {denunciada ? <Text className="mt-1 text-xs text-gray-500">{t('pecasApp.denunciada')}</Text> : null}
      {podeAgir ? (
        <View className="flex-row flex-wrap gap-4 mt-2">
          {!a.resposta ? <Pressable testID="avaliacao-responder" hitSlop={8} onPress={() => { setModo(modo === 'responder' ? '' : 'responder'); setTexto(''); }}><Text className="text-xs font-medium text-primary-700 underline">{t('pecasApp.responderAvaliacao')}</Text></Pressable> : null}
          {!denunciada ? <Pressable testID="avaliacao-denunciar" hitSlop={8} onPress={() => { setModo(modo === 'denunciar' ? '' : 'denunciar'); setTexto(''); }}><Text className="text-xs font-medium text-gray-600 underline">{t('pecasApp.denunciarAvaliacao')}</Text></Pressable> : null}
        </View>
      ) : null}
      {modo ? (
        <View className="mt-2">
          <Campo testID={modo === 'responder' ? 'avaliacao-resposta-texto' : 'avaliacao-denuncia-motivo'} maxLength={300} multiline
            placeholder={modo === 'responder' ? t('pecasApp.respostaTexto') : t('pecasApp.denunciaMotivo')} value={texto} onChangeText={setTexto} />
          <View className="flex-row"><Botao texto={modo === 'responder' ? t('pecasApp.respostaEnviar') : t('pecasApp.denunciaEnviar')} onPress={enviar} carregando={salvando}
            desativado={modo === 'responder' && !texto.trim()} testID={modo === 'responder' ? 'avaliacao-resposta-enviar' : 'avaliacao-denuncia-enviar'} /></View>
          <Erro texto={erro} />
        </View>
      ) : null}
    </View>
  );
}
