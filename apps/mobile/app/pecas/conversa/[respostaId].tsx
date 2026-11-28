// ESQUELETO (P0, 28/11) - dono: P4. respostaId = cotacoes_pecas_respostas.id. O aviso mensagem_peca chega aqui para os DOIS lados: se a oficina logada for a fornecedora, mandar ao site (Vender fica no site).
// O pacote dono substitui este arquivo inteiro pela tela de verdade; ate la, "Abrir no site".
import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import TelaEmPreparo from '../../../components/oficina/TelaEmPreparo';

export default function Tela() {
  const { t } = useTranslation();
  const { respostaId } = useLocalSearchParams<{ respostaId: string }>();
  return <TelaEmPreparo caminhoSite={`/oficina/pecas/conversa/${respostaId || ''}`} titulo={t('oficinaApp.tituloConversaPeca')} />;
}
