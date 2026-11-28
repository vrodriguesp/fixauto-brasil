// P4 (28/11) - conversa de peca no app, para os DOIS lados (espelho de /oficina/pecas/conversa/[respostaId] e /nova):
//  - respostaId = cotacoes_pecas_respostas.id: a oficina logada e a compradora (conversa com quem ofertou) OU a
//    oficina fornecedora daquela oferta (conversa com a compradora). O aviso mensagem_peca chega aqui para os dois.
//  - respostaId = 'nova' (pergunta antes de oferta):
//      ?cotacaoId&fornecedorTipo&fornecedorId -> a compradora abre a conversa que um fornecedor comecou;
//      ?cotacaoId&compradoraNome&pecaDescricao -> a oficina que VENDE pergunta a compradora (fornecedorId = a propria oficina).
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Platform, Text, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../../lib/auth-context';
import SemPermissaoEquipe from '../../../components/oficina/SemPermissaoEquipe';
import { cargoDaConta } from '../../../lib/permissoes-oficina';
import { supabase } from '../../../lib/supabase';
import { ladoDaConversa, uuidOuNulo } from '../../../lib/pecas';
import ChatPeca from '../../../components/pecas/ChatPeca';
import SoOficina from '../../../components/oficina/SoOficina';

type Alvo = { cotacaoId: string; fornecedorTipo: 'loja' | 'oficina'; fornecedorId: string; titulo: string; subtitulo: string };

function ConversaPecaScreen() {
  const { t } = useTranslation();
  const { user, oficina, funcionario } = useAuth();
  const p = useLocalSearchParams<{ respostaId: string; cotacaoId?: string; fornecedorTipo?: string; fornecedorId?: string; compradoraNome?: string; pecaDescricao?: string }>();
  const [alvo, setAlvo] = useState<Alvo | null>(null);
  const [estado, setEstado] = useState<'carregando' | 'pronto' | 'naoEncontrada' | 'invalida'>('carregando');

  useEffect(() => {
    if (!oficina) return;
    if (p.respostaId === 'nova') {
      const cotacaoId = uuidOuNulo(p.cotacaoId);
      if (!cotacaoId) { setEstado('invalida'); return; }
      const tipo = p.fornecedorTipo === 'loja' || p.fornecedorTipo === 'oficina' ? p.fornecedorTipo : null;
      const fornecedorId = uuidOuNulo(p.fornecedorId);
      const peca = p.pecaDescricao || '';
      if (tipo && fornecedorId) {
        // compradora: o nome de quem perguntou
        supabase.from(tipo === 'loja' ? 'lojas_pecas' : 'oficinas').select('nome_fantasia').eq('id', fornecedorId).maybeSingle().then(({ data }) => {
          setAlvo({ cotacaoId, fornecedorTipo: tipo, fornecedorId, titulo: (data as any)?.nome_fantasia || t('pecasApp.fornecedorFallback'), subtitulo: peca });
          setEstado('pronto');
        });
        return;
      }
      // oficina que vende pergunta antes de ofertar
      setAlvo({ cotacaoId, fornecedorTipo: 'oficina', fornecedorId: oficina.id, titulo: p.compradoraNome || t('pecasApp.oficinaFallback'),
        subtitulo: peca ? t('pecasApp.subtituloComPeca', { peca }) : t('pecasApp.subtituloSemPeca') });
      setEstado('pronto');
      return;
    }
    const rid = uuidOuNulo(p.respostaId);
    if (!rid) { setEstado('invalida'); return; }
    supabase.from('cotacoes_pecas_respostas')
      .select('id, cotacao_id, fornecedor_tipo, loja_id, oficina_fornecedora_id, loja:lojas_pecas(nome_fantasia), oficina_fornecedora:oficinas!cotacoes_pecas_respostas_oficina_fornecedora_id_fkey(nome_fantasia), cotacao:cotacoes_pecas(peca_descricao, oficina_id, oficina:oficinas(nome_fantasia))')
      .eq('id', rid).maybeSingle()
      .then(({ data }) => {
        const r = data as any;
        if (!r) { setEstado('naoEncontrada'); return; }
        const fornecedorId = r.loja_id || r.oficina_fornecedora_id;
        if (!fornecedorId) { setEstado('invalida'); return; }
        const souFornecedora = ladoDaConversa(r, oficina.id) === 'fornecedora';
        const titulo = souFornecedora
          ? r.cotacao?.oficina?.nome_fantasia || t('pecasApp.oficinaFallback')
          : r.fornecedor_tipo === 'loja' ? r.loja?.nome_fantasia || t('pecasApp.lojaDePecasFallback') : r.oficina_fornecedora?.nome_fantasia || t('pecasApp.oficinaFornecedoraFallback');
        setAlvo({ cotacaoId: r.cotacao_id, fornecedorTipo: r.fornecedor_tipo, fornecedorId, titulo, subtitulo: r.cotacao?.peca_descricao || '' });
        setEstado('pronto');
      });
  }, [p.respostaId, p.cotacaoId, p.fornecedorTipo, p.fornecedorId, oficina?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // titulo criado uma vez por alvo (objeto novo a cada desenho redesenhava o cabecalho sem fim no iPhone)
  const opcoes = useMemo(() => ({ title: alvo ? [alvo.titulo, alvo.subtitulo].filter(Boolean).join(' · ') : t('oficinaApp.tituloConversaPeca') }), [alvo?.titulo, alvo?.subtitulo]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!user || !oficina) return null;
  // pecas nao sao do mecanico (PB13 28/11: chegava pela lista/link direto e via precos e fornecedores)
  if (cargoDaConta(funcionario) === 'mecanico') return <SemPermissaoEquipe testID="conversa-peca-sem-permissao" />;
  if (estado === 'carregando') return <View className="flex-1 items-center justify-center bg-white"><ActivityIndicator color="#2563eb" /><Text className="text-gray-400 mt-2">{t('pecasApp.carregandoConversa')}</Text></View>;
  if (estado !== 'pronto' || !alvo) {
    return <View className="flex-1 bg-gray-50 p-6"><Text className="text-gray-500 text-center mt-8" testID="conversa-peca-erro">{t(estado === 'naoEncontrada' ? 'pecasApp.conversaNaoEncontrada' : 'pecasApp.conversaInvalida')}</Text></View>;
  }
  return (
    <View className="flex-1">
      <Stack.Screen options={opcoes} />
      {Platform.OS === 'web' && alvo.subtitulo ? <Text className="px-4 py-1 text-xs text-gray-500 bg-white">{alvo.subtitulo}</Text> : null}
      <ChatPeca cotacaoId={alvo.cotacaoId} fornecedorTipo={alvo.fornecedorTipo} fornecedorId={alvo.fornecedorId} userId={user.id} />
    </View>
  );
}

// I-11/I-12 (reteste 28/11): sem login -> login aqui e volta; motorista -> "esta tela e da oficina" (nunca gira para sempre)
export default function ConversaPecaScreenRota() {
  return <SoOficina><ConversaPecaScreen /></SoOficina>;
}
