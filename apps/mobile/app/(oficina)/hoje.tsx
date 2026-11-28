// ESQUELETO (P0, 28/11) - dono: P1. Aba Hoje: blocos do dia (mesma regra de oficina/hoje/page.tsx), um botao por carro.
// O pacote dono substitui este arquivo inteiro pela tela de verdade; ate la, "Abrir no site".
import { useTranslation } from 'react-i18next';
import TelaEmPreparo from '../../components/oficina/TelaEmPreparo';

export default function Tela() {
  const { t } = useTranslation();
  return <TelaEmPreparo caminhoSite={'/oficina/hoje'} titulo={t('oficinaApp.abaHoje')} aba />;
}
