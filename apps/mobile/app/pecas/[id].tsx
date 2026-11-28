// ESQUELETO (P0, 28/11) - dono: P4. id = cotacoes_pecas.id.
// O pacote dono substitui este arquivo inteiro pela tela de verdade; ate la, "Abrir no site".
import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import TelaEmPreparo from '../../components/oficina/TelaEmPreparo';

export default function Tela() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  return <TelaEmPreparo caminhoSite={'/oficina/pecas'} titulo={t('oficinaApp.tituloCotacao')} />;
}
