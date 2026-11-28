import { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { useTranslation } from 'react-i18next';
import FolhaBase, { BotaoFolha, ErroFolha, textoDoResultado } from './FolhaBase';
import { entregarCarro } from '../../lib/servico-api';
import { carroDe, placaDe, type EventoHoje } from '../../lib/hoje-blocos';

// "Entregar ao cliente" (check-out) - /api/confirmar-entrega, como o site: fecha o servico, a garantia comeca e o
// cliente e convidado a avaliar. So dona e funcionario admin veem o botao (o mecanico nao entrega carro).
// Entregue uma vez, nada reabre: o carro passa a "Entregue" e a acao some (Voltar x N nao repete - regra 18/11).
export default function FolhaEntregar({ ev, aberto, aoFechar, aoFeito }: { ev: EventoHoje | null; aberto: boolean; aoFechar: () => void; aoFeito: () => void }) {
  const { t } = useTranslation();
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => { if (aberto) setErro(null); }, [aberto, ev?.id]);
  if (!ev) return null;
  const entregar = async () => {
    if (ocupado) return;
    setOcupado(true); setErro(null);
    const r = await entregarCarro(ev.id);
    setOcupado(false);
    const txt = textoDoResultado(t, r);
    if (txt) { setErro(txt); return; }
    aoFeito();
  };
  return (
    <FolhaBase visivel={aberto} titulo={t('servico.folha_entregar')} subtitulo={[carroDe(ev), placaDe(ev)].filter(Boolean).join(' ')} aoFechar={aoFechar} ocupado={ocupado} testID="folha-entregar">
      <Text className="text-sm text-gray-700">{t('servico.confirmarEntrega')}</Text>
      <BotaoFolha texto={ocupado ? t('servico.salvando') : t('servico.simEntregar')} aoTocar={entregar} desativado={ocupado} testID="confirmar-entrega" />
      <ErroFolha texto={erro} />
    </FolhaBase>
  );
}
