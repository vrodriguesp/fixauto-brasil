'use client';

import { useState } from 'react';
import { useTranslations, useLocale } from 'next-intl';
import EnderecoAutocomplete from '@/components/forms/EnderecoAutocomplete';
import { mercadoDe } from '@/i18n/routing';
import { supabase } from '@/lib/supabase';
import { cleanDescricao } from '@/lib/utils';
import { placaValida, anoDoCarroValido } from '@/lib/validar-carro';

interface Veiculo { id: string; fipe_marca: string; fipe_modelo: string; fipe_ano: string; placa?: string | null }

// Marcas internas do inicio da descricao ([TIPO:...]) ficam ao editar o texto
const marcas = (d?: string | null) => ((d || '').match(/^(\s*\[[A-Z]+:[^\]]+\]\s*)+/) || [''])[0];

// Completar/editar o pedido depois de criado: dados do carro (o acidente pode
// ter sido registrado sem eles) e a descricao. O carro fica nos veiculos dele.
// Endereco (decisao B1 do dono 28/11): so ate chegar o 1o orcamento (`podeMudarEndereco`, lib/endereco-pedido-regra.ts),
// pela rota /api/solicitacoes/[id]/endereco - que confere de novo e manda o pedido as oficinas do raio novo.
export default function EditarPedido({ solicitacaoId, descricao, veiculo, aoSalvar, endereco, podeMudarEndereco = false }: {
  solicitacaoId: string;
  descricao: string | null;
  veiculo: Veiculo | null;
  aoSalvar: () => void;
  /** endereco atual (completo, de solicitacoes_privado) */
  endereco?: string | null;
  podeMudarEndereco?: boolean;
}) {
  const locale = useLocale();
  const t = useTranslations('editarPedido');
  const tErros = useTranslations('erros');
  const tp = useTranslations('pedidoSemConta');
  const incompleto = !veiculo?.fipe_marca;
  const [aberto, setAberto] = useState(false);
  const [marca, setMarca] = useState(veiculo?.fipe_marca || '');
  const [modelo, setModelo] = useState(veiculo?.fipe_modelo || '');
  const [ano, setAno] = useState(veiculo?.fipe_ano && veiculo.fipe_ano !== '-' ? veiculo.fipe_ano : '');
  const [placa, setPlaca] = useState(veiculo?.placa || '');
  const [texto, setTexto] = useState(cleanDescricao(descricao));
  const [estado, setEstado] = useState<'' | 'salvando' | 'erro'>('');
  // endereco novo: null = mantem o atual; coords so quando veio de uma sugestao (senao geocodifica ao salvar)
  const [novoEndereco, setNovoEndereco] = useState<string | null>(null);
  const [coordsNovas, setCoordsNovas] = useState<{ lat: number; lon: number } | null>(null);
  const [erroEndereco, setErroEndereco] = useState('');

  // mesmo caminho da criacao do pedido: sugestao escolhida ou /api/geocode (Estonia: so lugares da Estonia)
  const coordsDoEndereco = async (txt: string): Promise<{ lat: number; lon: number } | null> => {
    if (coordsNovas) return coordsNovas;
    try {
      const soEE = mercadoDe(locale).pais === 'EE' ? '&pais=ee' : '';
      const r = await fetch(`/api/geocode?q=${encodeURIComponent(txt)}${soEE}`, { signal: AbortSignal.timeout(10000) });
      const d = r.ok ? await r.json() : null;
      return typeof d?.latitude === 'number' && typeof d?.longitude === 'number' ? { lat: d.latitude, lon: d.longitude } : null;
    } catch { return null; }
  };

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    setEstado('salvando');
    setErroEndereco('');
    // endereco primeiro: recusado (ja tem orcamento, nao achado) nao grava o resto, e a pessoa ve o motivo
    const txtEnd = (novoEndereco || '').trim();
    if (novoEndereco !== null && txtEnd && txtEnd !== (endereco || '').trim()) {
      const c = await coordsDoEndereco(txtEnd);
      if (!c) { setErroEndereco(tErros('ENDERECO_INVALIDO')); setEstado(''); return; }
      const r = await fetch(`/api/solicitacoes/${solicitacaoId}/endereco`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endereco: txtEnd, latitude: c.lat, longitude: c.lon }),
      }).catch(() => null);
      if (!r || !r.ok) {
        const codigo = r ? (await r.json().catch(() => ({})))?.codigo : null;
        setErroEndereco(codigo && tErros.has(codigo) ? tErros(codigo) : t('erro'));
        setEstado('');
        return;
      }
    }
    if (veiculo) {
      const { error } = await supabase.from('veiculos').update({
        fipe_marca: marca.trim(), fipe_modelo: modelo.trim(), fipe_ano: ano.trim() || '-', placa: placa.trim() || null,
      }).eq('id', veiculo.id);
      if (error) { setEstado('erro'); return; }
    }
    const { error } = await supabase.from('solicitacoes')
      .update({ descricao: `${marcas(descricao).trim()} ${texto.trim()}`.trim() }).eq('id', solicitacaoId);
    if (error) { setEstado('erro'); return; }
    setEstado('');
    setAberto(false);
    setNovoEndereco(null);
    setCoordsNovas(null);
    aoSalvar();
  };

  if (!aberto) {
    return incompleto ? (
      <button type="button" onClick={() => setAberto(true)} className="w-full text-left bg-amber-50 border border-amber-200 rounded-lg p-4 mb-6">
        <span className="block font-medium text-amber-900">{t('completarCarro')}</span>
        <span className="block text-sm text-amber-800 mt-0.5">{t('completarCarroDica')}</span>
      </button>
    ) : (
      <button type="button" onClick={() => setAberto(true)} className="text-sm font-medium text-primary-700 py-2 mb-4">
        {t('editar')}
      </button>
    );
  }

  return (
    <form onSubmit={salvar} className="card mb-6 space-y-3">
      <h2 className="font-semibold text-gray-900">{t('editar')}</h2>
      {veiculo && (
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="ep-marca" className="block text-sm font-medium text-gray-700 mb-1">{t('marca')}</label>
            <input id="ep-marca" className="input-field" value={marca} onChange={(e) => setMarca(e.target.value)} maxLength={60} />
          </div>
          <div>
            <label htmlFor="ep-modelo" className="block text-sm font-medium text-gray-700 mb-1">{t('modelo')}</label>
            <input id="ep-modelo" className="input-field" value={modelo} onChange={(e) => setModelo(e.target.value)} maxLength={80} />
          </div>
          <div>
            <label htmlFor="ep-ano" className="block text-sm font-medium text-gray-700 mb-1">{t('ano')}</label>
            <input id="ep-ano" className="input-field" inputMode="numeric" aria-invalid={!anoDoCarroValido(ano)} value={ano} onChange={(e) => setAno(e.target.value.replace(/\D/g, ''))} maxLength={4} />
            {!anoDoCarroValido(ano) && <p role="alert" className="mt-1 text-sm text-red-700">{tErros('ANO_INVALIDO')}</p>}
          </div>
          <div>
            <label htmlFor="ep-placa" className="block text-sm font-medium text-gray-700 mb-1">{t('placa')}</label>
            <input id="ep-placa" className="input-field uppercase" aria-describedby="ep-placa-ajuda" aria-invalid={!placaValida(placa)} value={placa} onChange={(e) => setPlaca(e.target.value.toUpperCase())} maxLength={10} />
            {!placaValida(placa) && <p role="alert" className="mt-1 text-sm text-red-700">{tErros('PLACA_INVALIDA')}</p>}
            {/* placa opcional, mas recomendada (dono 20/11: oficina recusou 100153 sem placa/VIN) */}
            <p id="ep-placa-ajuda" className="text-xs text-gray-500 mt-1">{tp('placaAjuda')}</p>
          </div>
        </div>
      )}
      {podeMudarEndereco && (
        <div data-testid="editar-endereco">
          <label htmlFor="ep-endereco" className="block text-sm font-medium text-gray-700 mb-1">{t('endereco')}</label>
          {novoEndereco === null ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-gray-900 break-words" data-testid="endereco-atual">{endereco || '-'}</p>
              <button type="button" onClick={() => { setNovoEndereco(endereco || ''); setCoordsNovas(null); }} className="text-sm font-medium text-primary-700 py-2 min-h-[44px]" data-testid="alterar-endereco">
                {t('alterarEndereco')}
              </button>
            </div>
          ) : (
            <>
              <EnderecoAutocomplete id="ep-endereco" soDoPais listaEmLinha value={novoEndereco}
                onChange={(v) => { setNovoEndereco(v); setCoordsNovas(null); setErroEndereco(''); }}
                onSelect={(sug) => { setNovoEndereco(sug.rotulo); setCoordsNovas({ lat: sug.latitude, lon: sug.longitude }); setErroEndereco(''); }}
                erroId={erroEndereco ? 'ep-endereco-erro' : null} />
              <p className="text-xs text-gray-500 mt-1">{t('enderecoDica')}</p>
              <button type="button" onClick={() => { setNovoEndereco(null); setCoordsNovas(null); setErroEndereco(''); }} className="text-sm text-gray-600 py-2 min-h-[44px]" data-testid="manter-endereco">
                {t('manterEndereco')}
              </button>
            </>
          )}
          {erroEndereco && <p id="ep-endereco-erro" role="alert" className="mt-1 text-sm text-red-700" data-testid="erro-endereco">{erroEndereco}</p>}
        </div>
      )}
      <div>
        <label htmlFor="ep-desc" className="block text-sm font-medium text-gray-700 mb-1">{t('descricao')}</label>
        <textarea id="ep-desc" className="input-field min-h-[90px]" value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={2000} />
      </div>
      {estado === 'erro' && <p className="text-sm text-red-700" role="alert">{t('erro')}</p>}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => setAberto(false)} className="btn-secondary">{t('cancelar')}</button>
        <button type="submit" disabled={estado === 'salvando' || !placaValida(placa) || !anoDoCarroValido(ano)} className="btn-primary disabled:opacity-50">{t('salvar')}</button>
      </div>
    </form>
  );
}
