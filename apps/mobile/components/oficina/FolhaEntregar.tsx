import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../lib/auth-context';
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
  const { oficina } = useAuth();
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  // H16 (reteste 28/11): "a garantia comeca" so quando o orcamento aceito tem garantia (carro de balcao nao tem)
  const [temGarantia, setTemGarantia] = useState<boolean | null>(null);
  useEffect(() => { if (aberto) setErro(null); }, [aberto, ev?.id]);
  useEffect(() => {
    if (!aberto || !ev) return;
    if (!ev.solicitacao_id) { setTemGarantia(false); return; }
    supabase.from('orcamentos').select('garantia_dias').eq('solicitacao_id', ev.solicitacao_id).eq('oficina_id', oficina?.id || '').eq('status', 'aceito').maybeSingle()
      .then(({ data }) => setTemGarantia(Number((data as any)?.garantia_dias || 0) > 0), () => setTemGarantia(null));
  }, [aberto, ev?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!ev) return null;
  const entregar = async () => {
    if (ocupado) return;
    setOcupado(true); setErro(null);
    const r = await entregarCarro(ev.id);
    if (r === 'naoEmServico') {
      // B08 (reteste 28/11): entregue antes por outro aparelho -> "ja entregue", nao "check-in puudub"
      const { data } = await supabase.from('agenda').select('status').eq('id', ev.id).maybeSingle();
      if ((data as any)?.status === 'concluido') { setOcupado(false); setErro(t('fixApp.jaEntregue')); setTimeout(aoFeito, 1500); return; }
    }
    setOcupado(false);
    const txt = textoDoResultado(t, r);
    if (txt) { setErro(txt); return; }
    aoFeito();
  };
  return (
    <FolhaBase visivel={aberto} titulo={t('servico.folha_entregar')} subtitulo={[carroDe(ev), placaDe(ev)].filter(Boolean).join(' ')} aoFechar={aoFechar} ocupado={ocupado} testID="folha-entregar">
      <Text className="text-sm text-gray-700">{temGarantia === false ? t('fixApp.confirmarEntregaSemGarantia') : t('servico.confirmarEntrega')}</Text>
      <BotaoFolha texto={ocupado ? t('servico.salvando') : t('servico.simEntregar')} aoTocar={entregar} desativado={ocupado} testID="confirmar-entrega" />
      <ErroFolha texto={erro} />
    </FolhaBase>
  );
}
