// ESQUELETO (P0, 28/11) - dono: P5. Avaliacoes (so leitura, sem selos).
// O pacote dono substitui este arquivo inteiro pela tela de verdade; ate la, "Abrir no site".
import { useTranslation } from 'react-i18next';
import TelaEmPreparo from '../../components/oficina/TelaEmPreparo';

export default function Tela() {
  const { t } = useTranslation();
  return <TelaEmPreparo caminhoSite={'/oficina/avaliacoes'} titulo={t('oficinaApp.tituloAvaliacoes')} />;
}
