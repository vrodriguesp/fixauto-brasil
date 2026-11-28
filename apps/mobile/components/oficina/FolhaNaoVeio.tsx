import { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { useTranslation } from 'react-i18next';
import FolhaBase, { BotaoFolha, ErroFolha, textoDoResultado } from './FolhaBase';
import { registrarNaoVeio } from '../../lib/servico-api';
import { carroDe, placaDe, type EventoHoje } from '../../lib/hoje-blocos';

// "O cliente nao veio" (no-show) - /api/registrar-no-show. So a DONA (o servidor recusa o funcionario: P0; o site
// mostra ao admin e a rota da 403). Antes do fim da janela de chegada o servidor responde JANELA_NAO_ACABOU.
// Diferente do site (que fecha a folha sem olhar a resposta), o app mostra o erro: nada some calado.
export default function FolhaNaoVeio({ ev, aberto, aoFechar, aoFeito }: { ev: EventoHoje | null; aberto: boolean; aoFechar: () => void; aoFeito: () => void }) {
  const { t } = useTranslation();
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => { if (aberto) setErro(null); }, [aberto, ev?.id]);
  if (!ev) return null;
  const confirmar = async () => {
    if (ocupado) return;
    setOcupado(true); setErro(null);
    const r = await registrarNaoVeio(ev.id);
    setOcupado(false);
    const txt = textoDoResultado(t, r);
    if (txt) { setErro(txt); return; }
    aoFeito();
  };
  return (
    <FolhaBase visivel={aberto} titulo={t('servico.folha_naoVeio')} subtitulo={[carroDe(ev), placaDe(ev)].filter(Boolean).join(' ')} aoFechar={aoFechar} ocupado={ocupado} testID="folha-nao-veio">
      <Text className="text-sm text-gray-700">{t('servico.confirmarNaoVeio')}</Text>
      <BotaoFolha cor="laranja" texto={ocupado ? t('servico.salvando') : t('servico.simNaoVeio')} aoTocar={confirmar} desativado={ocupado} testID="confirmar-nao-veio" />
      <ErroFolha texto={erro} />
    </FolhaBase>
  );
}
