// ESQUELETO (P0, 28/11) - dono: P2. id = orcamento.id (orcamento aceito). Titulo da pilha em app/_layout.tsx.
// O pacote dono substitui este arquivo inteiro pela tela de verdade; ate la, "Abrir no site".
import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import TelaEmPreparo from '../../components/oficina/TelaEmPreparo';

export default function Tela() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  return <TelaEmPreparo caminhoSite={'/oficina/pedidos'} titulo={t('oficinaApp.tituloRevisao')} />;
}
