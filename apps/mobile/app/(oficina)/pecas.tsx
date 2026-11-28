// ESQUELETO (P0, 28/11) - dono: P4. Aba Pecas (so a dona): minhas cotacoes; ?pedido=<id> vem dos avisos de pedido de peca.
// O pacote dono substitui este arquivo inteiro pela tela de verdade; ate la, "Abrir no site".
import { useTranslation } from 'react-i18next';
import TelaEmPreparo from '../../components/oficina/TelaEmPreparo';

export default function Tela() {
  const { t } = useTranslation();
  return <TelaEmPreparo caminhoSite={'/oficina/pecas'} titulo={t('oficinaApp.abaPecas')} aba />;
}
