// P4 (28/11) - lado da oficina que VENDE (aba Vender), so com a v3: "Nao tenho" no cartao e, na oferta, quantidade
// ofertada, "peca usada" (regime de margem) e a previa do total com o IVA. Espelho de components/pecas/FornecedorV3.tsx.
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { formatCurrency } from '@fixauto/shared';
import { MOTIVOS_NAO_TENHO, ivaDaOferta, numeroDaQuantidade, quantidadeOfertadaParaGravar, semIva, soDecimal, totalDaOferta, type PerfilFiscal } from '../../lib/pecas';
import { Botao, Campo, Erro, Marca, Opcao } from './ui';

export function NaoTenhoCartao({ aoConfirmar }: { aoConfirmar: (motivo: string | null) => Promise<boolean> }) {
  const { t } = useTranslation();
  const [aberto, setAberto] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState(false);
  if (!aberto) {
    return (
      <Pressable onPress={() => setAberto(true)} testID="cotacao-nao-tenho" accessibilityRole="button" hitSlop={8} style={{ minHeight: 44, justifyContent: 'center' }}>
        <Text className="text-sm font-medium text-gray-600 underline">{t('pecasApp.naoTenho')}</Text>
      </Pressable>
    );
  }
  return (
    <View className="mt-2 w-full rounded-xl border border-gray-200 bg-gray-50 p-3">
      <Text className="text-xs font-medium text-gray-700">{t('pecasApp.naoTenhoMotivo')}</Text>
      {MOTIVOS_NAO_TENHO.map(([v, k]) => <Opcao key={v} rotulo={t(`pecasApp.naoTenhoMotivos.${k}`)} ativo={motivo === v} onPress={() => setMotivo(motivo === v ? '' : v)} testID={`cotacao-nao-tenho-motivo-${v}`} />)}
      {erro ? <Erro texto={t('pecasApp.respostaErro')} /> : null}
      <View className="flex-row flex-wrap justify-end gap-2 mt-1">
        <Botao texto="✕" tipo="secundario" onPress={() => { setAberto(false); setErro(false); }} />
        <Botao texto={t('pecasApp.naoTenhoConfirmar')} carregando={salvando} testID="cotacao-nao-tenho-confirmar"
          onPress={async () => { setSalvando(true); setErro(false); const ok = await aoConfirmar(motivo || null); setSalvando(false); if (!ok) setErro(true); }} />
      </View>
    </View>
  );
}

export function CamposRespostaV3({ quantidadePedida, unidade, quantidade, setQuantidade, usada, setUsada, preco, perfil, moeda }: {
  quantidadePedida: number; unidade?: string | null; quantidade: string; setQuantidade: (v: string) => void;
  usada: boolean; setUsada: (v: boolean) => void; preco: string; perfil: PerfilFiscal; moeda: string;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const precoN = Number(String(preco || '').replace(',', '.'));
  const qtd = quantidadeOfertadaParaGravar(quantidade, quantidadePedida) ?? Number(quantidadePedida);
  const iva = ivaDaOferta(perfil, usada);
  const total = Number.isFinite(precoN) && precoN > 0 ? totalDaOferta(precoN, qtd) : null;
  const rotuloUnidade = t(`pecasApp.unidades.${unidade || 'un'}`);
  const pct = (p: number) => (p ? numeroDaQuantidade(p, locale) : '0');
  return (
    <View>
      <Campo rotulo={`${t('pecasApp.quantidadeOfertada')} (${rotuloUnidade})`} testID="resposta-quantidade" keyboardType="decimal-pad" value={quantidade} onChangeText={(v) => setQuantidade(soDecimal(v))} />
      {!!perfil?.regime_margem_usadas && !!perfil?.iva_registrado ? <Marca rotulo={t('pecasApp.pecaUsada')} ativo={usada} onPress={() => setUsada(!usada)} testID="resposta-usada" /> : null}
      {total != null ? (
        <Text testID="resposta-iva-previa" className="text-xs text-gray-600 mb-2">
          {formatCurrency(precoN, moeda, locale)} × {numeroDaQuantidade(qtd, locale)} {rotuloUnidade} = <Text className="font-bold">{formatCurrency(total, moeda, locale)}</Text>
          {' · '}
          {iva.iva_modo === 'registrado' && iva.iva_pct != null
            ? t('pecasApp.semIva', { valor: formatCurrency(semIva(total, iva.iva_pct), moeda, locale), pct: pct(iva.iva_pct) })
            : iva.iva_modo === 'nao_registrado' ? t('pecasApp.ivaNaoAplicavel') : iva.iva_modo === 'margem' ? t('pecasApp.ivaMargem') : t('pecasApp.ivaCompletePerfil')}
        </Text>
      ) : null}
    </View>
  );
}
