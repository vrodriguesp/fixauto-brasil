import { useCallback, useEffect, useState } from 'react';
import { View, Text, TextInput, Pressable, ActivityIndicator } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../lib/auth-context';
import { intlLocale } from '../../lib/intl';
import { fusoDoPais } from '../../lib/fuso';
import TextoLongo from '../TextoLongo';

// Notas internas da equipe sobre um carro (nao vao para o cliente) - espelho de
// apps/web/src/components/veiculo/NotasInternas.tsx: mesma tabela (veiculo_notas_internas), mesmo aviso
// 'nota_interna_veiculo' (dados.agenda_id -> o toque abre /servico/<agenda_id>, lib/destino-aviso.ts) para a dona
// e o mecanico do carro (menos quem escreveu), com o texto nas 6 linguas. Tempo real por canal com Date.now
// (licao de 27/11: nome repetido entre telas nao recebia nada).
// Quem escreve: dona e QUALQUER funcionario ativo, inclusive o mecanico (dono 28/11; RLS notas_internas_insert da 020
// e notificacoes_insert da 074 via pode_ver_perfil/minhas_oficinas - nada a mudar no servidor).
const TITULO_AVISO: Record<string, string> = {
  pt: 'Nova nota interna', 'pt-PT': 'Nova nota interna', en: 'New internal note', et: 'Uus sisemärkus', it: 'Nuova nota interna', ru: 'Новая внутренняя заметка',
};
const LINGUAS = ['pt', 'pt-PT', 'en', 'et', 'ru', 'it'];
const tituloAviso = (l?: string | null) => TITULO_AVISO[l || ''] || TITULO_AVISO.pt;
const SELECT = '*, remetente:profiles!veiculo_notas_internas_remetente_id_fkey(nome)';

export default function NotasInternas({ agendaId, oficinaId, donaProfileId, responsavelProfileId, veiculoLabel }: {
  agendaId: string; oficinaId: string; donaProfileId?: string | null; responsavelProfileId?: string | null; veiculoLabel: string;
}) {
  const { t, i18n } = useTranslation();
  const { user, oficina } = useAuth();
  const [notas, setNotas] = useState<any[] | null>(null);
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState(false);

  const carregar = useCallback(async () => {
    const { data } = await supabase.from('veiculo_notas_internas').select(SELECT).eq('agenda_id', agendaId).order('created_at', { ascending: true });
    setNotas((data as any[]) || []);
  }, [agendaId]);
  useEffect(() => { carregar(); }, [carregar]);

  useEffect(() => {
    const canal = supabase.channel(`notas-internas-app-${agendaId}-${Date.now()}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'veiculo_notas_internas', filter: `agenda_id=eq.${agendaId}` }, async (payload) => {
        const { data } = await supabase.from('veiculo_notas_internas').select(SELECT).eq('id', (payload.new as any).id).maybeSingle();
        if (data) setNotas((prev) => (prev?.some((n) => n.id === (data as any).id) ? prev : [...(prev || []), data]));
      })
      .subscribe();
    return () => { supabase.removeChannel(canal); };
  }, [agendaId]);

  const enviar = async () => {
    const valor = texto.trim();
    if (!valor || !user || enviando) return;
    setEnviando(true); setErro(false);
    const { data: nova, error } = await supabase.from('veiculo_notas_internas').insert({ agenda_id: agendaId, oficina_id: oficinaId, remetente_id: user.id, texto: valor }).select(SELECT).maybeSingle();
    if (error) { setEnviando(false); setErro(true); return; }
    setTexto('');
    if (nova) setNotas((prev) => (prev?.some((n) => n.id === (nova as any).id) ? prev : [...(prev || []), nova]));
    // aviso a dona e ao mecanico do carro (quem nao for o proprio remetente), no idioma de cada um
    const destinos = Array.from(new Set([donaProfileId, responsavelProfileId].filter((p): p is string => !!p && p !== user.id)));
    if (destinos.length) {
      const { data: perfis } = await supabase.from('profiles').select('id, idioma').in('id', destinos);
      const mensagem = `${user.nome}: "${valor.slice(0, 80)}" - ${veiculoLabel}`;
      const textos = Object.fromEntries(LINGUAS.map((l) => [l, { titulo: tituloAviso(l), mensagem }]));
      for (const p of destinos) {
        const idioma = (perfis as any[] | null)?.find((x) => x.id === p)?.idioma;
        await supabase.from('notificacoes').insert({ profile_id: p, tipo: 'nota_interna_veiculo', titulo: tituloAviso(idioma), mensagem, dados: { agenda_id: agendaId, textos } });
      }
    }
    setEnviando(false);
  };

  const fmtHora = new Intl.DateTimeFormat(intlLocale(i18n.language), { hour: '2-digit', minute: '2-digit', timeZone: fusoDoPais(oficina?.pais ?? null) }); // hora da oficina, como a linha do tempo (I-TZ)
  return (
    <View className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4" testID="notas-internas">
      <View className="flex-row items-center gap-1.5 mb-2">
        <Ionicons name="lock-closed-outline" size={16} color="#b45309" />
        <Text className="text-xs font-semibold text-amber-800 uppercase">{t('servico.notasTitulo')}</Text>
      </View>
      {notas === null ? <ActivityIndicator color="#b45309" /> : notas.length === 0 ? (
        <Text className="text-sm text-gray-500 mb-2">{t('servico.notasVazio')}</Text>
      ) : (
        <View className="mb-2" style={{ gap: 6 }}>
          {notas.map((n) => {
            const minha = n.remetente_id === user?.id;
            return (
              <View key={n.id} className={`rounded-lg px-3 py-2 ${minha ? 'bg-amber-100 ml-6' : 'bg-white border border-gray-200 mr-6'}`} testID="nota-interna">
                <Text className="text-xs text-gray-500">{n.remetente?.nome || t('servico.notasEquipe')} · {fmtHora.format(new Date(n.created_at))}</Text>
                <Text className="text-sm text-gray-900">{n.texto}</Text>
              </View>
            );
          })}
        </View>
      )}
      <View className="flex-row items-center gap-2">
        <TextoLongo value={texto} onChangeText={setTexto} placeholder={t('servico.notasPlaceholder')} multiline maxLength={2000} testID="nota-texto"
          className="flex-1 border border-amber-200 bg-white rounded-lg px-3 py-2 text-[16px]" style={{ minHeight: 44 }} />
        <Pressable onPress={enviar} disabled={enviando || !texto.trim()} accessibilityRole="button" testID="nota-enviar" className="px-3 min-h-[44px] justify-center" style={{ opacity: enviando || !texto.trim() ? 0.4 : 1 }}>
          <Text className="font-semibold text-amber-800">{t('servico.notasEnviar')}</Text>
        </Pressable>
      </View>
      {erro ? <Text accessibilityRole="alert" className="text-sm text-red-700 mt-2">{t('servico.erroSalvar')}</Text> : null}
    </View>
  );
}
