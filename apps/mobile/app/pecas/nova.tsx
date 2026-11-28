// P4 (28/11) - nova cotacao de peca (so a dona; a RLS 093 recusa o resto e quem tem avaliacao pendente do P-7).
// Mesmo formulario e mesma gravacao do site (oficina/pecas/page.tsx handleCriar): insert em cotacoes_pecas com a
// sessao, placa so em cotacoes_pecas_placa, fotos pela rota /api/pecas/foto (sem EXIF/GPS) e o aviso as lojas e
// oficinas que vendem por /api/notificar-fornecedores-cotacao-peca. A v3 (interruptor) acrescenta tipo, unidade,
// placa, ocultar placa, "enviar a", urgencia e a validade de 7 dias.
// Parametros: ?repetir=<cotacao> ("pedir de novo": pre-preenche e grava a escolha D-5 do pedido cancelado);
//             ?solicitacao=<pedido do motorista> (botao "Pedir peca": carro e placa do pedido, lidos com a RLS da oficina).
// Depois de enviar: router.replace para a cotacao - Voltar nao reabre o formulario nem envia de novo.
import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { router, useLocalSearchParams } from 'expo-router';
import { useAuth } from '../../lib/auth-context';
import { supabase } from '../../lib/supabase';
import { avisar } from '../../lib/confirmar';
import RolagemTeclado from '../../components/RolagemTeclado';
import {
  FORM_VAZIO, UNIDADES_PECA, URGENCIAS, formDaCotacao, linhaDaCotacao, normalizarPlaca, soDecimal, soInteiro, uuidOuNulo, type Cotacao, type DadosP7, type FormCotacao,
} from '../../lib/pecas';
import { BannerP7 } from '../../components/pecas/Confianca';
import { chamar, enviarFotoPeca, usePecasV3 } from '../../components/pecas/api';
import { SeletorFotos } from '../../components/pecas/FotosPeca';
import { Botao, Campo, Erro, Marca, Opcao } from '../../components/pecas/ui';
import SoOficina from '../../components/oficina/SoOficina';

function NovaCotacaoScreen() {
  const { t } = useTranslation();
  const { user, oficina } = useAuth();
  const params = useLocalSearchParams<{ repetir?: string; solicitacao?: string }>();
  const v3 = usePecasV3(user?.id);
  const [form, setForm] = useState<FormCotacao>(FORM_VAZIO);
  const [fotos, setFotos] = useState<string[]>([]);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [p7, setP7] = useState<DadosP7 | null>(null);
  const [repetirDe, setRepetirDe] = useState<string | null>(null);
  const enviado = useRef(false);
  const dona = !!oficina && oficina.profile_id === user?.id;
  const muda = (p: Partial<FormCotacao>) => setForm((f) => ({ ...f, ...p }));

  const carregarP7 = async () => {
    const r = await chamar('/api/pedido-peca/pendentes');
    if (r.ok && Array.isArray(r.d?.pedidos)) setP7(r.d as DadosP7);
  };
  useEffect(() => { if (v3) carregarP7(); }, [v3]);

  // "pedir de novo" (?repetir=): formulario com os dados da cotacao de origem (so a v3, como o site)
  useEffect(() => {
    const id = uuidOuNulo(params.repetir);
    if (!v3 || !id || !oficina) return;
    (async () => {
      const [{ data: c }, { data: pl }] = await Promise.all([
        supabase.from('cotacoes_pecas').select('*, pedidos:pedidos_pecas(*)').eq('id', id).eq('oficina_id', oficina.id).maybeSingle(),
        supabase.from('cotacoes_pecas_placa').select('placa').eq('cotacao_id', id).maybeSingle(),
      ]);
      if (!c) return;
      setForm(formDaCotacao(c as Cotacao, (pl as any)?.placa));
      const cancelado = (((c as any).pedidos || []) as any[]).find((p) => p.v3 && p.status === 'cancelado' && !p.pos_cancelamento);
      setRepetirDe(cancelado?.id || null);
    })();
  }, [v3, params.repetir, oficina?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // "Pedir peca" do pedido do motorista (?solicitacao=): carro e placa; nada do motorista vai a cotacao
  useEffect(() => {
    const sid = uuidOuNulo(params.solicitacao);
    if (!v3 || !sid) return;
    supabase.from('solicitacoes').select('id, veiculo:veiculos(fipe_marca, fipe_modelo, fipe_ano, placa)').eq('id', sid).maybeSingle().then(({ data }) => {
      const v = (data as any)?.veiculo;
      if (!v) return;
      muda({ tipo: 'carro', fipe_marca: v.fipe_marca || '', fipe_modelo: v.fipe_modelo || '', fipe_ano: v.fipe_ano ? String(v.fipe_ano) : '', placa: v.placa ? normalizarPlaca(v.placa) : '' });
    });
  }, [v3, params.solicitacao]);

  const enviar = async () => {
    if (!oficina || !user || v3 === null || enviado.current) return;
    setErro(null);
    const r = linhaDaCotacao(form, v3, oficina.id);
    if ('erro' in r) { if (r.erro === 'placa') setErro(t('pecasApp.placaInvalida')); return; }
    setSalvando(true);
    const { data: nova } = await supabase.from('cotacoes_pecas').insert(r.linha).select().single();
    if (!nova) {
      // recusado (oficina inativa ou P-7): erro na tela e o formulario fica como estava
      setErro(t('pecasApp.erroCriar'));
      setSalvando(false);
      if (v3) carregarP7();
      return;
    }
    enviado.current = true;
    // D-5 "pedir de novo": o pedido cancelado guarda a escolha e a cotacao nova (so a dona, sem avaliacao pendente)
    if (v3 && repetirDe && dona && !p7?.pedidos.some((x) => x.id === repetirDe)) {
      await chamar('/api/pedido-peca/depois-do-cancelamento', { pedidoId: repetirDe, escolha: 'nova_cotacao', novaCotacaoId: nova.id });
    }
    if (r.placa) await supabase.from('cotacoes_pecas_placa').insert({ cotacao_id: nova.id, placa: r.placa });
    // fotos: uma chamada por foto (uma ruim nao derruba as outras); o servidor tira EXIF/GPS
    let falhas = 0;
    if (fotos.length) {
      const urls: string[] = [];
      for (const uri of fotos.slice(0, 4)) {
        const f = await enviarFotoPeca(uri, { destino: 'cotacao', cotacaoId: nova.id });
        if ('url' in f) urls.push(f.url); else falhas++;
      }
      if (urls.length) await supabase.from('cotacoes_pecas').update({ fotos: urls }).eq('id', nova.id);
    }
    // avisa (sino + e-mail) as lojas do pais e as oficinas vizinhas que vendem
    // PB04 (reteste 28/11): se a rede caia aqui a cotacao ficava criada sem aviso a ninguem. Agora tenta 2 vezes e,
    // se nao der, a tela da cotacao mostra "as lojas ainda nao foram avisadas" com o botao para avisar.
    let avisou = (await chamar('/api/notificar-fornecedores-cotacao-peca', { cotacaoId: nova.id })).ok;
    if (!avisou) { await new Promise((ok) => setTimeout(ok, 1500)); avisou = (await chamar('/api/notificar-fornecedores-cotacao-peca', { cotacaoId: nova.id })).ok; }
    setSalvando(false);
    if (falhas) avisar(t('pecasApp.fotosParcial'));
    router.replace({ pathname: '/pecas/[id]', params: { id: nova.id, ...(avisou ? {} : { avisar: '1' }) } });
  };

  if (!oficina || !user) return null;
  if (!dona) return <View className="flex-1 bg-gray-50 p-4"><Text className="text-gray-700" testID="nova-cotacao-so-dona">{t('pecasApp.soDonaCria')}</Text></View>;
  if (v3 === null) return <View className="flex-1 bg-gray-50 p-4"><View className="h-10 bg-gray-200 rounded-xl mb-3" /><View className="h-10 bg-gray-200 rounded-xl mb-3" /><View className="h-24 bg-gray-200 rounded-xl" /></View>;

  return (
    <RolagemTeclado className="flex-1 bg-gray-50" contentContainerStyle={{ padding: 16, paddingBottom: 48 }} keyboardShouldPersistTaps="handled" bottomOffset={24}>
      <Text className="text-lg font-semibold text-gray-900 mb-3">{t('pecasApp.solicitarCotacaoPeca')}</Text>
      {/* PB07 (reteste 28/11): com o P-7 bloqueado a dona so descobria no fim do formulario; agora as encomendas a
          avaliar aparecem logo no alto (o texto do fim fala das "encomendas acima") */}
      {v3 && p7?.bloqueado ? <BannerP7 dados={p7} podeAvaliar={dona} aoAvaliar={(x) => router.push({ pathname: '/pecas/[id]', params: { id: x.cotacaoId, pedido: x.id } })} /> : null}
      {v3 ? (
        <View className="mb-2">
          <Text className="text-sm font-medium text-gray-700">{t('pecasApp.tipo')}</Text>
          <Opcao rotulo={t('pecasApp.tipoCarro')} ativo={form.tipo === 'carro'} onPress={() => muda({ tipo: 'carro' })} testID="cotacao-tipo-carro" />
          <Opcao rotulo={t('pecasApp.tipoSemCarro')} ativo={form.tipo === 'sem_carro'} onPress={() => muda({ tipo: 'sem_carro' })} testID="cotacao-tipo-sem-carro" />
        </View>
      ) : null}
      <Campo rotulo={t('pecasApp.oQueVocePrecisa')} placeholder={t('pecasApp.placeholderFarol')} value={form.peca_descricao} onChangeText={(v) => muda({ peca_descricao: v })} testID="cotacao-descricao" />
      {!v3 || form.tipo === 'carro' ? (
        <View className="flex-row gap-2">
          <View className="flex-1"><Campo rotulo={t('pecasApp.marca')} value={form.fipe_marca} onChangeText={(v) => muda({ fipe_marca: v })} testID="cotacao-marca" /></View>
          <View className="flex-1"><Campo rotulo={t('pecasApp.modelo')} value={form.fipe_modelo} onChangeText={(v) => muda({ fipe_modelo: v })} testID="cotacao-modelo" /></View>
          <View style={{ width: 84 }}><Campo rotulo={t('pecasApp.ano')} placeholder="2020" keyboardType="number-pad" maxLength={4} value={form.fipe_ano} onChangeText={(v) => muda({ fipe_ano: v.replace(/\D/g, '') })} testID="cotacao-ano" /></View>
        </View>
      ) : null}
      {v3 ? (
        <>
          <View style={{ width: 140 }}><Campo rotulo={t('pecasApp.quantidade')} keyboardType="decimal-pad" value={form.quantidade} onChangeText={(v) => muda({ quantidade: soDecimal(v) })} testID="cotacao-quantidade" /></View>
          <Text className="text-sm font-medium text-gray-700">{t('pecasApp.unidade')}</Text>
          <View className="flex-row flex-wrap gap-2 mt-1 mb-3" testID="cotacao-unidade">
            {UNIDADES_PECA.map((u) => (
              <Botao key={u} texto={t(`pecasApp.unidadesNome.${u}`)} tipo={form.unidade === u ? 'primario' : 'secundario'} onPress={() => muda({ unidade: u })} testID={`cotacao-unidade-${u}`} />
            ))}
          </View>
        </>
      ) : (
        // PB05 (reteste 28/11): "2,5" virava 25 (a virgula sumia); sem a v3 a quantidade e inteira, como o site (2)
        <View style={{ width: 120 }}><Campo rotulo={t('pecasApp.quantidade')} keyboardType="number-pad" value={form.quantidade} onChangeText={(v) => muda({ quantidade: soInteiro(v) })} testID="cotacao-quantidade" /></View>
      )}
      {/* placa: campo proprio (tabela so da compradora), nunca no texto nem no e-mail */}
      {v3 && form.tipo === 'carro' ? (
        <View>
          <View style={{ width: 200 }}>
            <Campo rotulo={t('pecasApp.placa')} autoCapitalize="characters" autoCorrect={false} maxLength={16} value={form.placa} onChangeText={(v) => muda({ placa: v })}
              onBlur={() => muda({ placa: normalizarPlaca(form.placa) })} testID="cotacao-placa" />
          </View>
          <Text testID="cotacao-placa-dica" className="text-xs text-gray-500 -mt-2 mb-2">{t('pecasApp.placaDica')}</Text>
          <Marca rotulo={t('pecasApp.ocultarPlaca')} ajuda={t('pecasApp.ocultarPlacaAjuda')} ativo={form.ocultarPlaca} onPress={() => muda({ ocultarPlaca: !form.ocultarPlaca })} testID="cotacao-ocultar-placa" />
        </View>
      ) : null}
      {v3 ? (
        <View className="mt-2">
          <Text className="text-sm font-medium text-gray-700">{t('pecasApp.enviarA')}</Text>
          <Opcao rotulo={t('pecasApp.alvoTodos')} ativo={form.alvo === 'todos'} onPress={() => muda({ alvo: 'todos' })} testID="cotacao-alvo-todos" />
          <Opcao rotulo={t('pecasApp.alvoSoLojas')} ativo={form.alvo === 'so_lojas'} onPress={() => muda({ alvo: 'so_lojas' })} testID="cotacao-alvo-so-lojas" />
          <Text className="text-sm font-medium text-gray-700 mt-2">{t('pecasApp.urgencia')}</Text>
          {URGENCIAS.map(([valor, chave]) => (
            <Opcao key={valor} rotulo={t(`pecasApp.urgencias.${chave}`)} ativo={form.urgencia === valor} onPress={() => muda({ urgencia: valor })} testID={`cotacao-urgencia-${valor.replace('_', '-')}`} />
          ))}
        </View>
      ) : null}
      <View className="mt-2">
        <Campo rotulo={t('pecasApp.detalhesLabel')} placeholder={t('pecasApp.detalhesPlaceholder')} maxLength={1000} multiline value={form.observacao} onChangeText={(v) => muda({ observacao: v })} testID="cotacao-detalhes" />
      </View>
      <SeletorFotos fotos={fotos} setFotos={setFotos} />
      {v3 ? <Text testID="cotacao-validade-aviso" className="text-sm text-gray-600 mb-2">{t('pecasApp.vale7Dias')}</Text> : null}
      {v3 && p7?.bloqueado ? <Erro texto={t('pecasApp.p7.criarBloqueado')} testID="p7-criar-bloqueado" /> : null}
      <Erro texto={erro} testID="cotacao-erro-criar" />
      <View className="flex-row justify-end gap-2 mt-3">
        <Botao texto={t('pecasApp.cancelar')} tipo="secundario" onPress={() => (router.canGoBack() ? router.back() : router.replace('/(oficina)/pecas'))} />
        <Botao texto={salvando ? t('pecasApp.enviando') : t('pecasApp.enviarCotacao')} onPress={enviar} carregando={salvando}
          desativado={!form.peca_descricao.trim() || (v3 === true && !!p7?.bloqueado)} testID="cotacao-enviar" />
      </View>
    </RolagemTeclado>
  );
}

// I-11/I-12 (reteste 28/11): sem login -> login aqui e volta; motorista -> "esta tela e da oficina" (nunca gira para sempre)
export default function NovaCotacaoScreenRota() {
  return <SoOficina cargos={['dona', 'admin']}><NovaCotacaoScreen /></SoOficina>;
}
