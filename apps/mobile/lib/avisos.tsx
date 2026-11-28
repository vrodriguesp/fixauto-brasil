import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import i18n from '../i18n';
import { View, Text, Pressable, Animated, AppState } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePathname, useGlobalSearchParams } from 'expo-router';
import { mesmaTela } from './mesma-tela';
import { abrirDestinoDoAviso } from './abrir-aviso';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from './supabase';
import { naLinguaDoApp } from './aviso-lingua';
import { useAuth } from './auth-context';
import { destinoDoAviso } from './destino-aviso';
import { atualizarBadge, informarTelaAtual } from './push';
import { TextoTraduzido } from './traducao';
import { semQuebra } from './turnos';

export interface Aviso {
  id: string;
  tipo: string;
  titulo: string;
  mensagem: string;
  lida: boolean;
  dados: Record<string, string> | null;
  created_at: string;
}

interface Ctx {
  /** muda a cada aviso que chega: as telas abertas recarregam (estado do conserto, orcamentos...) */
  chegou: number;
  naoLidos: Aviso[];
  mensagensNaoLidas: number;
  abrir: (a: Aviso) => void;
  atualizar: () => void;
}
const AvisosCtx = createContext<Ctx>({ chegou: 0, naoLidos: [], mensagensNaoLidas: 0, abrir: () => {}, atualizar: () => {} });
export const useAvisos = () => useContext(AvisosCtx);


// Avisos dentro do app (orcamento novo, mensagem, carro chegou na oficina,
// etapa do conserto...): aparecem no alto da tela na hora em que chegam,
// contam nas abas e ficam na tela inicial ate serem abertos. (Aviso com o app
// fechado - push - exige o app instalado como versao propria, nao o Expo Go.)
export function AvisosProvider({ children }: { children: ReactNode }) {
  const { user, oficina, papel } = useAuth();
  const insets = useSafeAreaInsets();
  const [naoLidos, setNaoLidos] = useState<Aviso[]>([]);
  const [mensagensNaoLidas, setMensagensNaoLidas] = useState(0);
  const [banner, setBanner] = useState<Aviso | null>(null);
  const [chegou, setChegou] = useState(0);
  const opacidade = useRef(new Animated.Value(0)).current;
  const tmr = useRef<ReturnType<typeof setTimeout> | null>(null);

  const atualizar = useCallback(async () => {
    if (!user) { setNaoLidos([]); setMensagensNaoLidas(0); return; }
    // oficina (27/11): as mensagens nao lidas sao as das conversas da oficina (mesma conta do site)
    if (papel === 'oficina') {
      const [{ data: avisos }, { count }] = await Promise.all([
        supabase.from('notificacoes').select('*').eq('profile_id', user.id).eq('lida', false).order('created_at', { ascending: false }).limit(30),
        oficina ? supabase.from('mensagens').select('id', { count: 'exact', head: true }).eq('oficina_id', oficina.id).eq('lida', false).neq('remetente_id', user.id) : Promise.resolve({ count: 0 } as any),
      ]);
      setNaoLidos(((avisos as Aviso[]) || []).map(naLinguaDoApp));
      setMensagensNaoLidas(count || 0);
      return;
    }
    const [{ data: avisos }, { data: sols }] = await Promise.all([
      supabase.from('notificacoes').select('*').eq('profile_id', user.id).eq('lida', false).order('created_at', { ascending: false }).limit(30),
      supabase.from('solicitacoes').select('id').eq('cliente_id', user.id),
    ]);
    setNaoLidos(((avisos as Aviso[]) || []).map(naLinguaDoApp));
    const ids = (sols || []).map((s: any) => s.id);
    // mensagens nao lidas: as dos meus pedidos e as da conversa em que eu pago o reparo
    const [{ count: c1 }, { count: c2 }] = await Promise.all([
      ids.length
        ? supabase.from('mensagens').select('id', { count: 'exact', head: true }).in('solicitacao_id', ids).is('pagador_id', null).eq('lida', false).neq('remetente_id', user.id)
        : Promise.resolve({ count: 0 } as any),
      supabase.from('mensagens').select('id', { count: 'exact', head: true }).eq('pagador_id', user.id).eq('lida', false).neq('remetente_id', user.id),
    ]);
    setMensagensNaoLidas((c1 || 0) + (c2 || 0));
  }, [user?.id, papel, oficina?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // numero no icone do app = avisos nao lidos (boas praticas das lojas: zera quando a pessoa le)
  useEffect(() => { atualizarBadge(user ? naoLidos.length : 0); }, [naoLidos.length, user?.id]);

  // tela aberta agora: aviso dela nao vira banner nem empilha outra tela (A1, auditoria 27/11)
  const pathname = usePathname();
  const paramsAtuais = useGlobalSearchParams<Record<string, string>>();
  const telaAtual = useRef({ pathname, params: paramsAtuais });
  telaAtual.current = { pathname, params: paramsAtuais };
  informarTelaAtual(pathname, paramsAtuais);
  const jaAberta = useCallback((a: Aviso) => {
    const para = destinoDoAviso(a, papel || 'cliente');
    return !!para && mesmaTela(telaAtual.current.pathname, telaAtual.current.params, para);
  }, [papel]);

  const mostrar = useCallback((a: Aviso) => {
    // a pessoa ja esta nessa tela: sem banner e o aviso ja conta como lido (revisao 28/11)
    if (jaAberta(a)) { supabase.from('notificacoes').update({ lida: true }).eq('id', a.id).then(() => atualizar()); return; }
    setBanner(a);
    Animated.timing(opacidade, { toValue: 1, duration: 200, useNativeDriver: true }).start();
    if (tmr.current) clearTimeout(tmr.current);
    tmr.current = setTimeout(() => {
      Animated.timing(opacidade, { toValue: 0, duration: 250, useNativeDriver: true }).start(() => setBanner(null));
    }, 5000);
  }, [opacidade, jaAberta, atualizar]);

  const fechar = useCallback(() => {
    if (tmr.current) clearTimeout(tmr.current);
    Animated.timing(opacidade, { toValue: 0, duration: 150, useNativeDriver: true }).start(() => setBanner(null));
  }, [opacidade]);

  const abrir = useCallback((a: Aviso) => {
    setBanner(null);
    setNaoLidos((l) => l.filter((x) => x.id !== a.id));
    supabase.from('notificacoes').update({ lida: true }).eq('id', a.id).then(() => {});
    const para = destinoDoAviso(a, papel || 'cliente');
    // ja estou nessa tela: so marca lido (A1)
    if (para && !mesmaTela(telaAtual.current.pathname, telaAtual.current.params, para)) abrirDestinoDoAviso(para);
  }, [papel]);

  // Tempo real. Com o app em segundo plano o iOS corta a conexao: o que chega
  // nesse intervalo nao vira aviso e os numeros das abas ficavam velhos ate
  // fechar e reabrir o app (teste do dono 09/10, pontos 5 e 11). Ao voltar ao
  // app: reconecta, recarrega os numeros e mostra o aviso mais recente que
  // chegou enquanto estava fora. Mensagens novas (nem toda mensagem gera
  // notificacao) tambem atualizam a bolinha da aba.
  const [conexao, setConexao] = useState(0);
  const saiuEm = useRef<string | null>(null);
  useEffect(() => {
    const sub = AppState.addEventListener('change', async (estado) => {
      if (estado !== 'active') { if (!saiuEm.current) saiuEm.current = new Date().toISOString(); return; }
      const desde = saiuEm.current; saiuEm.current = null;
      setConexao((n) => n + 1);
      atualizar();
      if (!user || !desde) return;
      const { data } = await supabase.from('notificacoes').select('*').eq('profile_id', user.id).eq('lida', false)
        .gt('created_at', desde).order('created_at', { ascending: false }).limit(1);
      if (data?.[0]) { mostrar(naLinguaDoApp(data[0] as Aviso)); setChegou((n) => n + 1); }
    });
    return () => sub.remove();
  }, [user?.id, atualizar, mostrar]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    atualizar();
    if (!user) return;
    const canal = supabase
      .channel(`avisos-${user.id}-${conexao}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notificacoes', filter: `profile_id=eq.${user.id}` }, (payload) => {
        mostrar(naLinguaDoApp(payload.new as Aviso));
        atualizar();
        setChegou((n) => n + 1);
      })
      // mensagens das minhas conversas (o banco so entrega as que eu posso ler)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'mensagens' }, (payload) => {
        const m = payload.new as { remetente_id?: string } | undefined;
        if (payload.eventType === 'INSERT' && m?.remetente_id && m.remetente_id !== user.id) setChegou((n) => n + 1);
        atualizar();
      })
      .subscribe();
    return () => { supabase.removeChannel(canal); };
  }, [user?.id, conexao, atualizar, mostrar]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <AvisosCtx.Provider value={{ chegou, naoLidos, mensagensNaoLidas, abrir, atualizar }}>
      {children}
      {banner && (
        // cartao solido (estilo fixo, nao depende das classes) para nao ficar
        // so o texto por cima da tela; toque abre, o X fecha na hora
        <Animated.View pointerEvents="box-none" style={{ position: 'absolute', left: 12, right: 12, top: insets.top + 6, opacity: opacidade, zIndex: 1000, elevation: 12 }}>
          <View style={{ backgroundColor: '#111827', borderRadius: 14, flexDirection: 'row', alignItems: 'center', shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 12 }}>
            <Pressable onPress={() => abrir(banner)} accessibilityRole="button" accessibilityLabel={banner.titulo}
              style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingLeft: 16 }}>
              <Ionicons name="notifications" size={20} color="#fff" />
              <View style={{ flex: 1 }}>
                <Text style={{ color: '#fff', fontWeight: '600' }} numberOfLines={1}>{banner.titulo}</Text>
                {banner.mensagem ? <TextoTraduzido texto={banner.tipo === 'nova_mensagem' ? banner.mensagem : semQuebra(banner.mensagem)} ativo={banner.tipo === 'nova_mensagem'} style={{ color: '#e5e7eb', fontSize: 13 }} numberOfLines={2} /> : null}
              </View>
            </Pressable>
            <Pressable onPress={fechar} accessibilityRole="button" accessibilityLabel={i18n.t('common.fechar')} hitSlop={10} style={{ paddingHorizontal: 14, paddingVertical: 12 }}>
              <Ionicons name="close" size={20} color="#9ca3af" />
            </Pressable>
          </View>
        </Animated.View>
      )}
    </AvisosCtx.Provider>
  );
}
