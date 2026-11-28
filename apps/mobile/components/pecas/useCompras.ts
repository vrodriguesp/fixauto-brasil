// P4 (28/11) - dados do lado COMPRADORA (aba Comprar e tela da cotacao): as MESMAS consultas da pagina
// apps/web/src/app/[locale]/oficina/pecas/page.tsx (cotacoes + respostas + pedidos, conversas com nao lidas, contato
// do fornecedor depois da confirmacao, placa das proprias cotacoes, "nao tenho", P-7, avaliacoes feitas, nota dos
// fornecedores), com tempo real (canal de nome unico) e recarga quando chega aviso.
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useAvisos } from '../../lib/avisos';
import { contarNaoTem, nomeCanal, resumirConversas, type ConversaResumo, type Cotacao, type DadosP7, type ResumoFornecedor } from '../../lib/pecas';
import { chamar, lerResumo } from './api';

export type Contato = { nome: string | null; telefone: string | null; endereco: string | null };
const SELECT = '*, respostas:cotacoes_pecas_respostas(*, loja:lojas_pecas(nome_fantasia, pais), oficina_fornecedora:oficinas!cotacoes_pecas_respostas_oficina_fornecedora_id_fkey(nome_fantasia, pais)), pedidos:pedidos_pecas(*)';

export function useCompras(oficinaId: string | null | undefined, userId: string | null | undefined, v3: boolean | null, soId?: string | null) {
  const [cotacoes, setCotacoes] = useState<Cotacao[] | null>(null);
  const [conversas, setConversas] = useState<Record<string, ConversaResumo>>({});
  const [contatos, setContatos] = useState<Record<string, Contato>>({});
  const [placas, setPlacas] = useState<Record<string, string>>({});
  const [naoTem, setNaoTem] = useState<Record<string, { n: number; motivos: Record<string, number> }>>({});
  const [p7, setP7] = useState<DadosP7 | null>(null);
  const [avaliados, setAvaliados] = useState<Set<string>>(new Set());
  const [resumos, setResumos] = useState<Record<string, ResumoFornecedor | null>>({});
  // PB03 (reteste 28/11): sem rede a aba dizia "nenhuma cotacao"; agora a tela mostra a faixa "sem conexao"
  const [falhou, setFalhou] = useState(false);
  const resumosPedidos = useRef(new Set<string>());
  const { chegou } = useAvisos();

  const buscarContatos = useCallback(async (pedidoIds: string[]) => {
    if (!pedidoIds.length) return;
    const r = await chamar('/api/contato-pedido-peca', { pedidoIds });
    if (r.ok && r.d?.contatos) setContatos((antes) => ({ ...antes, ...r.d.contatos }));
  }, []);

  const carregar = useCallback(async () => {
    if (!oficinaId) return;
    let q = supabase.from('cotacoes_pecas').select(SELECT).eq('oficina_id', oficinaId);
    if (soId) q = q.eq('id', soId);
    let data: any[] | null = null; let error: unknown = null;
    try { const r = await q.order('created_at', { ascending: false }); data = r.data as any[] | null; error = r.error; } catch (e) { error = e; }
    if (error) { setFalhou(true); setCotacoes((c) => c ?? []); return; }
    setFalhou(false);
    const lista = ((data as any[]) || []) as Cotacao[];
    setCotacoes(lista);
    const ids = lista.map((c) => c.id);
    if (ids.length) {
      const { data: msgs } = await supabase.from('cotacoes_pecas_mensagens').select('cotacao_id, fornecedor_tipo, fornecedor_id, remetente_id, lida').in('cotacao_id', ids);
      const mapa = resumirConversas((msgs as any[]) || [], userId);
      const lojaIds = Array.from(new Set(Object.values(mapa).filter((c) => c.tipo === 'loja').map((c) => c.fornecedorId)));
      const ofIds = Array.from(new Set(Object.values(mapa).filter((c) => c.tipo === 'oficina').map((c) => c.fornecedorId)));
      const [{ data: ljs }, { data: ofs }] = await Promise.all([
        lojaIds.length ? supabase.from('lojas_pecas').select('id, nome_fantasia').in('id', lojaIds) : Promise.resolve({ data: [] as any[] }),
        ofIds.length ? supabase.from('oficinas').select('id, nome_fantasia').in('id', ofIds) : Promise.resolve({ data: [] as any[] }),
      ]);
      const nomes = new Map<string, string>([...((ljs as any[]) || []), ...((ofs as any[]) || [])].map((x) => [x.id, x.nome_fantasia]));
      for (const c of Object.values(mapa)) c.nome = nomes.get(c.fornecedorId) || '';
      setConversas(mapa);
    } else setConversas({});
    buscarContatos(lista.flatMap((c) => (c.pedidos || []).map((p) => p.id)));
  }, [oficinaId, userId, soId, buscarContatos]);

  const carregarP7 = useCallback(async () => {
    const r = await chamar('/api/pedido-peca/pendentes');
    if (r.ok && Array.isArray(r.d?.pedidos)) setP7(r.d as DadosP7);
  }, []);

  const recarregar = useCallback(async () => { await carregar(); if (v3) await carregarP7(); }, [carregar, carregarP7, v3]);

  useEffect(() => { carregar(); }, [carregar]);
  // aviso novo (oferta, pedido entregue, mensagem): recarrega, como o tempo real do site
  useEffect(() => { if (chegou) recarregar(); }, [chegou]); // eslint-disable-line react-hooks/exhaustive-deps

  // placa das proprias cotacoes (so a compradora le) e "nao tenho" (v3)
  useEffect(() => {
    if (!v3 || !cotacoes?.length) return;
    const comCarro = cotacoes.filter((c) => c.tipo !== 'sem_carro').map((c) => c.id);
    if (comCarro.length) supabase.from('cotacoes_pecas_placa').select('cotacao_id, placa').in('cotacao_id', comCarro)
      .then(({ data }) => setPlacas(Object.fromEntries(((data as any[]) || []).map((p) => [p.cotacao_id, p.placa]))));
    const vivas = cotacoes.filter((c) => ['aberta', 'respondida', 'expirada'].includes(c.status)).map((c) => c.id);
    if (!vivas.length) { setNaoTem({}); return; }
    supabase.from('cotacoes_pecas_dispensas').select('cotacao_id, motivo').in('cotacao_id', vivas).then(({ data }) => setNaoTem(contarNaoTem((data as any[]) || [])));
  }, [v3, cotacoes]);

  // P-7, avaliacoes ja feitas e nota dos fornecedores (v3; espera curta como o site)
  useEffect(() => {
    if (!v3 || !oficinaId || !cotacoes) return;
    const espera = setTimeout(() => {
      carregarP7();
      const ids = cotacoes.flatMap((c) => (c.pedidos || []).filter((p) => p.v3).map((p) => p.id));
      if (ids.length) supabase.from('fornecedores_avaliacoes').select('pedido_id').in('pedido_id', ids.slice(0, 200)).then(({ data }) => setAvaliados(new Set(((data as any[]) || []).map((a) => a.pedido_id))));
      const fornecedores = Array.from(new Set(cotacoes.flatMap((c) => (c.respostas || []).map((r) => `${r.fornecedor_tipo}:${r.loja_id || r.oficina_fornecedora_id}`))))
        .filter((k) => !resumosPedidos.current.has(k)).slice(0, 40);
      fornecedores.forEach((k) => resumosPedidos.current.add(k));
      Promise.all(fornecedores.map(async (k) => { const [tipo, id] = k.split(':'); return [k, await lerResumo(tipo as 'loja' | 'oficina', id)] as const; }))
        .then((l) => { if (l.length) setResumos((antes) => ({ ...antes, ...Object.fromEntries(l) })); });
    }, 250);
    return () => clearTimeout(espera);
  }, [v3, cotacoes, oficinaId, carregarP7]);

  // tempo real: oferta nova, pedido confirmado/entregue, mensagem nova
  useEffect(() => {
    if (!oficinaId) return;
    let espera: ReturnType<typeof setTimeout> | null = null;
    const de = () => { if (espera) clearTimeout(espera); espera = setTimeout(() => { carregar(); }, 500); };
    const canal = supabase.channel(nomeCanal(`pecas-app-${oficinaId}`))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cotacoes_pecas', filter: `oficina_id=eq.${oficinaId}` }, de)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cotacoes_pecas_respostas' }, de)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pedidos_pecas' }, de)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'cotacoes_pecas_mensagens' }, de)
      .subscribe();
    return () => { if (espera) clearTimeout(espera); supabase.removeChannel(canal); };
  }, [oficinaId, carregar]);

  return { cotacoes, conversas, contatos, placas, naoTem, p7, avaliados, setAvaliados, resumos, recarregar, carregarP7, falhou };
}
