import { useState } from 'react';
import { View, Text, TextInput, Pressable, ActivityIndicator} from 'react-native';
import { avisar } from '../lib/confirmar';
import { useTranslation } from 'react-i18next';
import { supabase } from '../lib/supabase';
import { apiFetch, API_BASE_URL } from '../lib/api';
import { ErroApi } from '../lib/erro';
import EnderecoAutocomplete from './EnderecoAutocomplete';
import { limparDescricao, marcasDaDescricao } from '../lib/texto';
import { placaValida, anoValido } from '../lib/validar-carro';
import VehicleCatalogPicker from './VehicleCatalogPicker';
import TextoLongo from './TextoLongo';

interface Veiculo { id: string; fipe_marca: string; fipe_modelo: string; fipe_ano: string; placa: string | null }

// Completar/editar o pedido depois de criado: dados do carro (o acidente
// pode ter sido registrado sem eles) e a descricao. O carro fica salvo nos
// veiculos da pessoa.
// Endereco (decisao B1 do dono 28/11): so ate chegar o 1o orcamento (`podeMudarEndereco`, lib/endereco-pedido.ts),
// pela rota do site /api/solicitacoes/[id]/endereco, que confere de novo e manda o pedido as oficinas do raio novo.
export default function EditarPedido({ solicitacaoId, descricao, veiculo, aoSalvar, podeMudarEndereco = false, motivoSemEndereco = null, aoSugestoes, maxSugestoes, rolarPor }: {
  solicitacaoId: string;
  /** por que o endereco nao muda mais (H11, reteste 28/11): com orcamento aparece uma frase em vez do campo sumir calado */
  motivoSemEndereco?: string | null;
  /** sugestoes abertas embaixo do endereco: a tela reserva o espaco acima do teclado (I-165, lib/folga-endereco.ts) */
  aoSugestoes?: (n: number) => void;
  maxSugestoes?: number;
  rolarPor?: (dy: number) => void;
  descricao: string | null;
  veiculo: Veiculo | null;
  aoSalvar: () => void;
  podeMudarEndereco?: boolean;
}) {
  const { t } = useTranslation();
  const incompleto = !veiculo?.fipe_marca;
  const [aberto, setAberto] = useState(false);
  const [marca, setMarca] = useState<{ code: string; name: string } | null>(veiculo?.fipe_marca ? { code: '', name: veiculo.fipe_marca } : null);
  const [modelo, setModelo] = useState<{ code: string; name: string } | null>(veiculo?.fipe_modelo ? { code: '', name: veiculo.fipe_modelo } : null);
  const [ano, setAno] = useState(veiculo?.fipe_ano && veiculo.fipe_ano !== '-' ? veiculo.fipe_ano : '');
  const [placa, setPlaca] = useState(veiculo?.placa || '');
  const [texto, setTexto] = useState(limparDescricao(descricao));
  const [salvando, setSalvando] = useState(false);
  // endereco: o atual (completo) vem de solicitacoes_privado ao abrir; null = mantem o atual
  const [enderecoAtual, setEnderecoAtual] = useState<string | null>(null);
  const [novoEndereco, setNovoEndereco] = useState<string | null>(null);
  const [coordsNovas, setCoordsNovas] = useState<{ lat: number; lon: number } | null>(null);
  const [erroEndereco, setErroEndereco] = useState('');
  const abrir = () => {
    setAberto(true);
    if (podeMudarEndereco) {
      supabase.from('solicitacoes_privado').select('endereco').eq('solicitacao_id', solicitacaoId).maybeSingle()
        .then(({ data }) => setEnderecoAtual((data as any)?.endereco || ''), () => setEnderecoAtual(''));
    }
  };
  // mesmo caminho do pedido novo: sugestao escolhida ou /api/geocode
  const coordsDoEndereco = async (txt: string): Promise<{ lat: number; lon: number } | null> => {
    if (coordsNovas) return coordsNovas;
    try {
      const r = await fetch(`${API_BASE_URL}/api/geocode?q=${encodeURIComponent(txt)}`);
      const d = r.ok ? await r.json() : null;
      return typeof d?.latitude === 'number' && typeof d?.longitude === 'number' ? { lat: d.latitude, lon: d.longitude } : null;
    } catch { return null; }
  };
  const CODIGOS_ENDERECO = ['ENDERECO_COM_ORCAMENTO', 'ENDERECO_NAO_PERMITIDO', 'ENDERECO_INVALIDO'];
  // B02 (reteste 28/11): a 4a mudanca em 24 h (429 MUITAS_TENTATIVAS) mostrava "erro ao salvar o carro"
  const msgEndereco = (codigo?: string) => (codigo === 'MUITAS_TENTATIVAS' ? t('fixApp.enderecoLimite')
    : codigo && CODIGOS_ENDERECO.includes(codigo) ? t(`appCiclo.${codigo}`) : t('common.erroGenerico'));

  const salvar = async () => {
    setSalvando(true);
    setErroEndereco('');
    // endereco primeiro: recusado (ja tem orcamento, nao achado) nao grava o resto, e a pessoa ve o motivo
    const txtEnd = (novoEndereco || '').trim();
    if (novoEndereco !== null && txtEnd && txtEnd !== (enderecoAtual || '').trim()) {
      const c = await coordsDoEndereco(txtEnd);
      if (!c) { setErroEndereco(t('appCiclo.ENDERECO_INVALIDO')); setSalvando(false); return; }
      try {
        await apiFetch(`/api/solicitacoes/${solicitacaoId}/endereco`, { method: 'POST', body: JSON.stringify({ endereco: txtEnd, latitude: c.lat, longitude: c.lon }) });
      } catch (e) {
        // dono 29/11 (pedido 100164): com o servidor sem a rota (404) ou fora do ar (5xx) aparecia um erro cru;
        // agora "nao da agora, tente mais tarde" - o resto do pedido nao e gravado
        setErroEndereco(e instanceof ErroApi ? (!e.codigo && (e.status === 404 || e.status === 405 || e.status >= 500) ? t('fixApp.enderecoIndisponivel') : msgEndereco(e.codigo)) : t('common.semConexao'));
        setSalvando(false);
        return;
      }
    }
    try {
      if (veiculo) {
        const { error } = await supabase.from('veiculos').update({
          fipe_marca: marca?.name || '', fipe_modelo: modelo?.name || '', fipe_ano: ano.trim() || '-', placa: placa.trim() || null,
        }).eq('id', veiculo.id);
        if (error) throw error;
      }
      const { error } = await supabase.from('solicitacoes')
        .update({ descricao: `${marcasDaDescricao(descricao).trim()} ${texto.trim()}`.trim() }).eq('id', solicitacaoId);
      if (error) throw error;
      setAberto(false);
      setNovoEndereco(null);
      setCoordsNovas(null);
      aoSalvar();
    } catch {
      avisar(t('common.erroGenerico'), t('veiculos.erroSalvar'));
    } finally {
      setSalvando(false);
    }
  };

  if (!aberto) {
    return incompleto ? (
      <Pressable onPress={abrir} accessibilityRole="button" className="bg-amber-50 border border-amber-200 rounded-lg p-3 mb-4">
        <Text className="text-amber-900 font-medium">{t('acompanhamento.completarCarro')}</Text>
        <Text className="text-amber-800 text-xs mt-0.5">{t('acompanhamento.completarCarroDica')}</Text>
      </Pressable>
    ) : (
      <Pressable onPress={abrir} accessibilityRole="button" className="self-start py-2 mb-2" testID="editar-pedido">
        <Text className="text-primary-700 font-medium">{t('acompanhamento.editarPedido')}</Text>
      </Pressable>
    );
  }

  return (
    <View className="bg-white border border-gray-200 rounded-xl p-4 mb-4">
      <Text className="font-semibold text-gray-900 mb-3">{t('acompanhamento.editarPedido')}</Text>
      {veiculo && (
        <>
          <VehicleCatalogPicker label={t('veiculos.marca')} value={marca} onChange={(m) => { setMarca(m); setModelo(null); }} fetchUrl="/api/vehicle-catalog?tipo=cars" />
          {marca?.code ? (
            <VehicleCatalogPicker label={t('veiculos.modelo')} value={modelo} onChange={setModelo} fetchUrl={marca.code ? `/api/vehicle-catalog?tipo=cars&marca=${marca.code}` : ''} />
          ) : marca ? (
            <>
              <Text className="text-sm font-medium text-gray-700 mb-1">{t('veiculos.modelo')}</Text>
              <TextInput accessibilityLabel={t('veiculos.modelo')} value={modelo?.name || ''} onChangeText={(v) => setModelo({ code: '', name: v })}
                className="border border-gray-300 rounded-lg px-4 py-3 mb-4 text-[16px]" />
            </>
          ) : null}
          <View className="flex-row gap-2">
            <View className="flex-1">
              <Text className="text-sm font-medium text-gray-700 mb-1">{t('veiculos.ano')}</Text>
              <TextInput accessibilityLabel={t('veiculos.ano')} value={ano} onChangeText={(v) => setAno(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={4}
                className="border border-gray-300 rounded-lg px-4 py-3 mb-4 text-[16px]" />
            </View>
            <View className="flex-1">
              <Text className="text-sm font-medium text-gray-700 mb-1">{t('veiculos.placa')}</Text>
              <TextInput accessibilityLabel={t('veiculos.placa')} value={placa} onChangeText={(v) => setPlaca(v.toUpperCase())} autoCapitalize="characters" maxLength={10}
                className="border border-gray-300 rounded-lg px-4 py-3 mb-4 text-[16px]" />
              {!placaValida(placa) ? <Text className="text-sm text-red-700 -mt-2 mb-3" accessibilityRole="alert">{t('erros.PLACA_INVALIDA')}</Text> : null}
              {!anoValido(ano) ? <Text className="text-sm text-red-700 -mt-2 mb-3" accessibilityRole="alert">{t('erros.ANO_INVALIDO')}</Text> : null}
            </View>
          </View>
        </>
      )}
      {podeMudarEndereco ? (
        <View testID="editar-endereco" className="mb-2">
          <Text className="text-sm font-medium text-gray-700 mb-1">{t('appCiclo.endereco')}</Text>
          {novoEndereco === null ? (
            <View className="flex-row flex-wrap items-center justify-between gap-2 mb-2">
              <Text className="text-sm text-gray-900 flex-1" testID="endereco-atual">{enderecoAtual === null ? '...' : enderecoAtual || '-'}</Text>
              <Pressable onPress={() => { setNovoEndereco(enderecoAtual || ''); setCoordsNovas(null); }} accessibilityRole="button" hitSlop={8} className="py-2" testID="alterar-endereco">
                <Text className="text-primary-700 font-medium">{t('appCiclo.alterarEndereco')}</Text>
              </Pressable>
            </View>
          ) : (
            <>
              <EnderecoAutocomplete rotulo={t('appCiclo.endereco')} value={novoEndereco} erro={erroEndereco || undefined}
                onChange={(v) => { setNovoEndereco(v); setCoordsNovas(null); setErroEndereco(''); }}
                onSelect={(s) => { setNovoEndereco(s.rotulo); setCoordsNovas({ lat: s.latitude, lon: s.longitude }); setErroEndereco(''); }}
                aoSugestoes={aoSugestoes} maxSugestoes={maxSugestoes} rolarPor={rolarPor} />
              <Text className="text-xs text-gray-500 -mt-4 mb-1">{t('appCiclo.enderecoDica')}</Text>
              <Pressable onPress={() => { setNovoEndereco(null); setCoordsNovas(null); setErroEndereco(''); }} accessibilityRole="button" className="self-start py-2 mb-2" testID="manter-endereco">
                <Text className="text-gray-600 text-sm">{t('appCiclo.manterEndereco')}</Text>
              </Pressable>
            </>
          )}
        </View>
      ) : motivoSemEndereco === 'ENDERECO_COM_ORCAMENTO' ? (
        <Text className="text-sm text-gray-700 bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 mb-4" testID="endereco-so-antes">{t('fixApp.enderecoSoAntes')}</Text>
      ) : null}
      <Text className="text-sm font-medium text-gray-700 mb-1">{t('acompanhamento.descricaoPedido')}</Text>
      <TextoLongo accessibilityLabel={t('acompanhamento.descricaoPedido')} value={texto} onChangeText={setTexto} multiline numberOfLines={4} maxLength={2000}
        className="border border-gray-300 rounded-lg px-4 py-3 mb-4 text-[16px]" style={{ textAlignVertical: 'top', minHeight: 90 }} />
      <View className="flex-row gap-2">
        <Pressable onPress={() => setAberto(false)} className="flex-1 border border-gray-300 rounded-lg py-3 items-center">
          <Text className="text-gray-700 font-medium">{t('common.cancelar')}</Text>
        </Pressable>
        <Pressable onPress={salvar} disabled={salvando || !placaValida(placa) || !anoValido(ano)} className="flex-1 bg-primary-600 rounded-lg py-3 items-center">
          {salvando ? <ActivityIndicator color="#fff" /> : <Text className="text-white font-semibold">{t('common.salvar')}</Text>}
        </Pressable>
      </View>
    </View>
  );
}
