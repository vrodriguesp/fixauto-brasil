import { useEffect, useMemo, useState } from 'react';
import { View, Text } from 'react-native';
import { useTranslation } from 'react-i18next';
import FolhaBase, { BotaoFolha, OpcoesFolha, CampoObservacao, ErroFolha, textoDoResultado } from './FolhaBase';
import { fazerCheckin, nomeFuncionario, type Equipe } from '../../lib/servico-api';
import { carroDe, placaDe, type EventoHoje } from '../../lib/hoje-blocos';
import { podeAtribuir, type CargoOficina } from '../../lib/permissoes-oficina';
import { fusoDoPais } from '../../lib/fuso';
import { intlLocale } from '../../lib/intl';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../lib/auth-context';

// "Chegou" (check-in) - espelho da folha do Hoje do site (abrirChegou/fazerChegou):
// - mecanico ("Quem vai fazer?") so para a DONA: o servidor ignora o funcionarioId de quem nao e dona (P0); o
//   mecanico logado vira o responsavel sozinho; posto ("Onde o carro vai ficar?") quando ha postos;
// - sem nada a perguntar o check-in e direto (a folha so aparece se o carro chegou antes do dia ou deu erro);
// - 409 CHECKIN_FUTURO -> "Estava marcado para {dia}. Chegou hoje?" -> repete com antecipar;
// - 409 CONFLITO_POSTO -> "Esse lugar esta ocupado agora" e a folha fica aberta.
export default function FolhaChegou({ ev, equipe, cargo, pais, aberto, aoFechar, aoFeito }: {
  ev: EventoHoje | null; equipe: Equipe; cargo: CargoOficina; pais?: string | null; aberto: boolean; aoFechar: () => void; aoFeito: () => void;
}) {
  const { t, i18n } = useTranslation();
  const escolheMecanico = podeAtribuir(cargo) && equipe.funcionarios.length > 0;
  const temPergunta = escolheMecanico || equipe.boxes.length > 0;
  const [func, setFunc] = useState('');
  const [box, setBox] = useState('');
  const [obs, setObs] = useState('');
  const [antecipar, setAntecipar] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [direto, setDireto] = useState(false);
  // H2/B18 (reteste 28/11): os postos nao diziam que estavam ocupados (so o erro depois de confirmar). Agora o posto
  // com outro carro na oficina agora aparece "ocupado" (continua escolhivel: o servidor e quem decide)
  const { oficina } = useAuth();
  const [ocupados, setOcupados] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!aberto || !ev || !oficina?.id || !equipe.boxes.length) return;
    // ocupacao real aberta (posto_ocupacoes, 057): o mecanico le as da oficina toda; a agenda dos carros de outros ele
    // nao le mais (123, Fable M-1)
    supabase.from('posto_ocupacoes').select('agenda_id, box_id').eq('oficina_id', oficina.id).eq('real', true).is('fim', null)
      .then(({ data }) => setOcupados(new Set(((data as any[]) || []).filter((a) => a.agenda_id !== ev.id).map((a) => a.box_id))), () => {});
  }, [aberto, ev?.id, oficina?.id, equipe.boxes.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const fmtDia = useMemo(() => new Intl.DateTimeFormat(intlLocale(i18n.language), { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: fusoDoPais(pais) }), [i18n.language, pais]);

  const fazer = async (comAntecipar: boolean, f = func, b = box) => {
    if (!ev || ocupado) return;
    setOcupado(true); setErro(null);
    const r = await fazerCheckin({ eventoId: ev.id, antecipar: comAntecipar, funcionarioId: escolheMecanico ? f || undefined : undefined, boxId: b || undefined, observacao: obs.trim() || undefined });
    setOcupado(false);
    if (r === 'futuro') { setAntecipar(true); setDireto(false); return; }
    const txt = textoDoResultado(t, r);
    if (txt) { setErro(txt); setDireto(false); return; }
    aoFeito();
  };

  // ao abrir: valores do carro (mecanico/posto ja planejados) e, sem pergunta, check-in direto
  useEffect(() => {
    if (!aberto || !ev) return;
    const f0 = ev.funcionario_id || (equipe.funcionarios.length === 1 ? equipe.funcionarios[0].id : '');
    setFunc(f0); setBox(ev.box_id || ''); setObs(''); setAntecipar(false); setErro(null);
    if (!temPergunta) { setDireto(true); fazer(false, f0, ''); } else setDireto(false);
  }, [aberto, ev?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!ev) return null;
  return (
    <FolhaBase visivel={aberto && !direto} titulo={t('servico.folha_chegou')} subtitulo={[carroDe(ev), placaDe(ev)].filter(Boolean).join(' ')} aoFechar={aoFechar} ocupado={ocupado} testID="folha-chegou">
      {antecipar ? (
        <View className="rounded-lg bg-amber-50 p-3" style={{ gap: 12 }}>
          <Text className="text-sm text-amber-900">{t('servico.chegouAntes', { dia: fmtDia.format(new Date(ev.data_inicio)) })}</Text>
          <BotaoFolha texto={ocupado ? t('servico.salvando') : t('servico.simChegouHoje')} aoTocar={() => fazer(true)} desativado={ocupado} testID="confirmar-antecipar" />
        </View>
      ) : (
        <>
          {escolheMecanico ? (
            <OpcoesFolha legenda={t('servico.quemVaiFazer')} valor={func} aoEscolher={setFunc} prefixoTestID="mecanico"
              opcoes={[{ id: '', nome: t('servico.ninguemAinda') }, ...equipe.funcionarios.map((f) => ({ id: f.id, nome: nomeFuncionario(f) || '—' }))]} />
          ) : null}
          {equipe.boxes.length > 0 ? (
            <OpcoesFolha legenda={t('servico.ondeVaiFicar')} valor={box} aoEscolher={(id) => { setBox(id); setErro(null); }} prefixoTestID="posto"
              opcoes={[{ id: '', nome: t('servico.semLugar') }, ...equipe.boxes.map((x) => ({ id: x.id, nome: ocupados.has(x.id) ? t('fixApp.postoOcupado', { nome: x.nome }) : x.nome }))]} />
          ) : null}
          <CampoObservacao valor={obs} aoMudar={setObs} />
          {/* H2: o erro ACIMA do botao (embaixo ficava fora da tela pequena e parecia que o botao nao fazia nada) */}
          <ErroFolha texto={erro} />
          <BotaoFolha texto={ocupado ? t('servico.salvando') : t('servico.confirmarChegou')} aoTocar={() => fazer(false)} desativado={ocupado} testID="confirmar-chegou" />
        </>
      )}
      {antecipar ? <ErroFolha texto={erro} /> : null}
    </FolhaBase>
  );
}
