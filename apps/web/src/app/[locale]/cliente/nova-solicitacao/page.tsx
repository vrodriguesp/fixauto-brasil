'use client';

import { useState, useRef, useEffect } from 'react';
import { exemploPlaca } from '@/lib/exemplos';
import { compressImage } from '@/lib/image-compress';
import { useRouter } from '@/i18n/navigation';
import { mercadoDe } from '@/i18n/routing';
import { useTranslations, useLocale } from 'next-intl';
import AvaliacaoPendente, { useAvaliacaoPendente } from '@/components/cliente/AvaliacaoPendente';
import { useVeiculos } from '@/hooks/use-veiculos';
import { useSolicitacoes } from '@/hooks/use-solicitacoes';
import { notifNovaSolicitacaoTitulo } from '@/lib/notif-i18n';
import FipeAutocomplete from '@/components/forms/FipeAutocomplete';
import { registrarEventoMeta } from '@/components/Analytics';
import EnderecoAutocomplete from '@/components/forms/EnderecoAutocomplete';
import { useTopoAoMudar } from '@/hooks/use-topo-ao-mudar';
import { useValorQueVolta } from '@/hooks/use-estado-que-volta';
import { placaValida, anoDoCarroValido } from '@/lib/validar-carro';
import { rotuloTipoMotorista } from '@/lib/utils';
import PreferenciaHorario from '@/components/cliente/PreferenciaHorario';
import {
  TIPOS_SERVICO, URGENCIAS, iconeTipoMotorista,
  SERVICOS_REVISAO, SERVICOS_MECANICA, SERVICOS_ELETRICA, SERVICOS_PNEU, FOTOS_POR_PEDIDO,
} from '@fixauto/shared';

export default function NovaSolicitacaoPage() {
  const t = useTranslations('clienteNovaSolicitacao');
  const tErros = useTranslations('erros');
  const locale = useLocale();
  const tc = useTranslations('constants');
  const router = useRouter();
  const { veiculos, loading: carregandoVeiculos, add: addVeiculo } = useVeiculos();
  const { create: createSolicitacao } = useSolicitacoes();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null); // camera separada da galeria (dono 10/11, igual ao /pedido)
  const tp = useTranslations('pedidoSemConta');
  // servico entregue sem avaliacao: avaliar antes de pedir de novo (como no Uber)
  const [versaoAval, setVersaoAval] = useState(0);
  const avaliacaoPendente = useAvaliacaoPendente(versaoAval);
  // passo e escolhas voltam depois de trocar a lingua (teste em producao 09/11: voltava ao passo 1)
  const [step, setStep] = useValorQueVolta('pedido-passo', 1);
  useTopoAoMudar(step);
  const totalSteps = 5;

  const [veiculoId, setVeiculoId] = useValorQueVolta('pedido-veiculo', '');
  const [showAddVeiculo, setShowAddVeiculo] = useState(false);
  // sem nenhum carro: o formulario do carro ja abre (um toque a menos - teste 09/11)
  useEffect(() => { if (!carregandoVeiculos && veiculos.length === 0) setShowAddVeiculo(true); }, [carregandoVeiculos, veiculos.length]);
  const [novoVeiculo, setNovoVeiculo] = useState({ fipe_tipo: 'cars', fipe_marca: '', fipe_modelo: '', fipe_ano: '', fipe_codigo: '', fipe_valor: '', placa: '', cor: '', apelido: '' });
  const [savingVeiculo, setSavingVeiculo] = useState(false);
  const [veiculoError, setVeiculoError] = useState('');
  const [tipo, setTipo] = useValorQueVolta('pedido-tipo', '');
  const [descricao, setDescricao] = useValorQueVolta('pedido-descricao', '');
  const [urgencia, setUrgencia] = useValorQueVolta('pedido-urgencia', 'media');
  const [fotos, setFotos] = useState<{ file: File; preview: string }[]>([]);
  const [servicosSelecionados, setServicosSelecionados] = useValorQueVolta<string[]>('pedido-servicos', []);
  const [endereco, setEndereco] = useValorQueVolta('pedido-endereco', '');
  const [submitted, setSubmitted] = useState<string | false>(false);
  useTopoAoMudar(submitted); // tela trocada inteira: abre no alto (dono 08/11)
  const [submitError, setSubmitError] = useState('');
  // Mesmo padrao de emergencia/page.tsx: comeca com um default (SP) e so
  // sobrescreve se o navegador conceder geolocalizacao - sem isso, toda
  // solicitacao gravava a mesma coordenada fixa, quebrando o "oficinas
  // proximas" pra qualquer cliente fora de Sao Paulo.
  const [coords, setCoords] = useValorQueVolta('pedido-coords', { lat: -23.5505, lon: -46.6333 });
  // Pais em codigo ISO - usado pra decidir a moeda de estimativas de preco
  // mostradas antes de qualquer oficina responder (ex: analise de dano
  // por IA). Nunca deduzir moeda pelo idioma da tela.
  const [pais, setPais] = useValorQueVolta('pedido-pais', 'BR');
  const [geoResolved, setGeoResolved] = useValorQueVolta('pedido-geo', false);

  // localizacao so no passo do endereco (5), nunca ao abrir a pagina (dono 10/11); em segundo
  // plano, sem travar: o campo continua editavel e sem permissao o endereco digitado e usado
  const geoPedida = useRef(false);
  useEffect(() => {
    // local ja resolvido antes da troca de lingua (endereco escolhido): nao sobrescreve
    if (geoResolved || step !== 5 || geoPedida.current) return;
    geoPedida.current = true;
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const lat = pos.coords.latitude;
          const lon = pos.coords.longitude;
          setCoords({ lat, lon });
          setGeoResolved(true);
          try {
            const res = await fetch(`/api/geocode?lat=${lat}&lon=${lon}`, { signal: AbortSignal.timeout(10000) });
            if (res.ok) {
              const data = await res.json();
              if (data.paisCodigo) setPais(data.paisCodigo);
            }
          } catch {
            // mantem o default BR se a geocodificacao reversa falhar
          }
        },
        () => { /* sem permissao ou sem sinal - handleSubmit tenta geocodificar o endereco digitado */ },
        { enableHighAccuracy: false, timeout: 10000, maximumAge: 5 * 60 * 1000 },
      );
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  // Fallback quando o navegador nega geolocalizacao: geocodifica o endereco
  // digitado via Nominatim (gratuito, mundial) em vez de deixar a
  // coordenada (e o pais) presos no default de Sao Paulo/Brasil.
  const resolveLocation = async (): Promise<{ lat: number; lon: number; pais: string } | null> => {
    if (geoResolved || !endereco) return { ...coords, pais };
    try {
      // mercado da Estonia: so lugares da Estonia (21/11, como as sugestoes)
      const soEE = mercadoDe(locale).pais === 'EE' ? '&pais=ee' : '';
      const res = await fetch(`/api/geocode?q=${encodeURIComponent(endereco)}${soEE}`, { signal: AbortSignal.timeout(10000) });
      if (res.ok) {
        const data = await res.json();
        if (typeof data.latitude === 'number' && typeof data.longitude === 'number') {
          return { lat: data.latitude, lon: data.longitude, pais: data.paisCodigo || pais };
        }
      }
    } catch {
      // sem resposta: cai no aviso abaixo
    }
    // sem posicao nem endereco reconhecido: nao grava Sao Paulo (auditoria E1)
    return null;
  };

  const selectedVeiculo = veiculos.find((v) => v.id === veiculoId);
  const tipoConfig = TIPOS_SERVICO.find((t) => t.value === tipo);
  const needsPhoto = tipoConfig?.needsPhoto ?? true;

  const SERVICO_NAMESPACE: Record<string, string> = {
    revisao: 'servicosRevisao', mecanica: 'servicosMecanica', eletrica: 'servicosEletrica', pneu: 'servicosPneu',
  };

  const getServiceList = () => {
    switch (tipo) {
      case 'revisao': return SERVICOS_REVISAO;
      case 'mecanica': return SERVICOS_MECANICA;
      case 'eletrica': return SERVICOS_ELETRICA;
      case 'pneu': return SERVICOS_PNEU;
      default: return [];
    }
  };

  const getServicoLabel = (value: string) => {
    const namespace = SERVICO_NAMESPACE[tipo];
    return namespace ? tc(`${namespace}.${value}`) : value;
  };

  const toggleServico = (servico: string) => {
    setServicosSelecionados((prev) =>
      prev.includes(servico) ? prev.filter((s) => s !== servico) : [...prev, servico]
    );
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    const newFotos = Array.from(files).map((file) => ({
      file,
      preview: URL.createObjectURL(file),
    }));
    // teto do pedido (10, o mesmo do servidor): o que passar nao entra na lista
    setFotos((prev) => {
      const todas = [...prev, ...newFotos];
      todas.slice(FOTOS_POR_PEDIDO).forEach((f) => URL.revokeObjectURL(f.preview));
      return todas.slice(0, FOTOS_POR_PEDIDO);
    });
    e.target.value = '';
  };

  const removePhoto = (index: number) => {
    setFotos((prev) => {
      const updated = [...prev];
      URL.revokeObjectURL(updated[index].preview);
      updated.splice(index, 1);
      return updated;
    });
  };

  const handleAddVeiculo = async () => {
    // ano opcional desde 16/11 (como no pedido sem conta)
    if (!novoVeiculo.fipe_marca || !novoVeiculo.fipe_modelo) return;
    setSavingVeiculo(true);
    setVeiculoError('');
    const result = await addVeiculo({
      ...novoVeiculo,
      fipe_codigo: novoVeiculo.fipe_codigo || null,
      fipe_valor: novoVeiculo.fipe_valor || null,
      placa: novoVeiculo.placa || null,
      cor: novoVeiculo.cor || null,
      apelido: novoVeiculo.apelido || null,
    } as any);
    setSavingVeiculo(false);
    const { data, error } = result || { data: null, error: null };
    if (error) {
      setVeiculoError((error as any)?.message || t('errorAddVehicle'));
      return;
    }
    if (data?.id) {
      setVeiculoId(data.id);
      setShowAddVeiculo(false);
      setNovoVeiculo({ fipe_tipo: 'cars', fipe_marca: '', fipe_modelo: '', fipe_ano: '', fipe_codigo: '', fipe_valor: '', placa: '', cor: '', apelido: '' });
    }
  };

  // trava de duplo envio (dois toques criavam dois pedidos - auditoria A5)
  const enviandoRef = useRef(false);
  const [enviando, setEnviando] = useState(false);
  const handleSubmit = async () => {
    if (!veiculoId || !endereco || enviandoRef.current) return;
    enviandoRef.current = true;
    setEnviando(true);
    try { await enviarPedido(); } finally { enviandoRef.current = false; setEnviando(false); }
  };
  const enviarPedido = async () => {
    setSubmitError('');
    const fullDescricao = servicosSelecionados.length > 0
      ? `${t('servicesPrefix')} ${servicosSelecionados.map(getServicoLabel).join(', ')}${descricao ? '. ' + descricao : ''}`
      : (descricao || t('defaultServiceDescription'));

    try {
      const finalLocation = await resolveLocation();
      if (!finalLocation) {
        setSubmitError(t('erroLocalizacao'));
        return;
      }
      const { data, error } = await createSolicitacao({
        veiculo_id: veiculoId,
        tipo,
        descricao: fullDescricao,
        urgencia,
        latitude: finalLocation.lat,
        longitude: finalLocation.lon,
        endereco,
        pais: finalLocation.pais,
      });

      if (error) {
        const msg = typeof error === 'string' ? error
          : (error as any)?.message || (error as any)?.details || JSON.stringify(error);
        // banco recusou por avaliacao pendente (tem_avaliacao_pendente): mostra o aviso
        if (/row-level security/i.test(msg)) { setVersaoAval((v) => v + 1); return; }
        setSubmitError(msg);
        return;
      }

      if (!data?.id) {
        setSubmitError(t('errorUnexpectedNoId'));
        return;
      }

      // Fotos pelo servidor (19/11): reencode sem EXIF/GPS, lado maior 1600 px, tipo pelos bytes
      // (antes subiam cruas pelo navegador). Uma chamada por foto: uma foto ruim nao derruba as outras.
      for (const foto of fotos.slice(0, FOTOS_POR_PEDIDO)) {
        try {
          const form = new FormData();
          const arq = await compressImage(foto.file);
          form.append('fotos', arq, arq.name || 'foto.jpg');
          form.append('origem', 'criacao');
          const res = await fetch(`/api/solicitacoes/${data.id}/fotos`, { method: 'POST', body: form });
          if (!res.ok) console.error('Upload error:', res.status, (await res.json().catch(() => ({}))).codigo);
        } catch (e) {
          console.error('Upload error:', (e as Error).message);
        }
      }

      // aviso as oficinas do raio: no servidor (/api/pedido-criado)
      // Sem oficinas ativas ainda: o servidor avisa o admin (atendimento manual)
      fetch('/api/pedido-criado', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ solicitacaoId: data.id }),
      }).catch(() => {});

      // area logada nao carrega o Pixel: so conta se ele ja veio de uma pagina publica
      registrarEventoMeta('Lead');
      setSubmitted(data.id);
      // o ecra de sucesso fica ate a pessoa responder "quando pode levar o carro" ou tocar em "Continuar" (114);
      // o pedido JA esta gravado e as oficinas avisadas - a pergunta nunca trava nada. replace: o voltar nao cai no formulario ja enviado
    } catch (err) {
      setSubmitError((err as Error).message || t('errorUnexpectedSubmit'));
    }
  };

  if (submitted) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-12 sm:py-20 text-center" data-testid="pedido-sucesso">
        <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6">
          <svg className="w-10 h-10 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
        </div>
        <h1 className="text-2xl font-bold text-gray-900 mb-2">{t('successTitle')}</h1>
        <p className="text-gray-600 mb-6">
          {t('successText')}
        </p>
        {/* pergunta opcional (114): "quando voce pode levar o carro?" - guardar ou continuar; nada trava o pedido */}
        <PreferenciaHorario solicitacaoId={submitted} modo="sucesso" urgencia={urgencia} aoTerminar={() => router.replace('/cliente/dashboard')} />
      </div>
    );
  }

  // enquanto confere se falta avaliar, nao mostra o formulario (ele aparecia e depois sumia)
  if (avaliacaoPendente === undefined) {
    return <div className="max-w-2xl mx-auto px-4 py-20 flex justify-center"><div className="w-8 h-8 border-4 border-primary-600 border-t-transparent rounded-full animate-spin" /></div>;
  }
  if (avaliacaoPendente) {
    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <AvaliacaoPendente bloqueio pendente={avaliacaoPendente} />
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <h1 className="text-2xl font-bold text-gray-900 mb-2">{t('pageTitle')}</h1>
      <p className="text-gray-600 mb-8">{t('pageSubtitle')}</p>

      {/* Progress bar */}
      <div className="flex items-center gap-2 mb-8">
        {Array.from({ length: totalSteps }, (_, i) => (
          <div key={i} className="flex-1">
            <div className={`h-2 rounded-full transition-colors ${i + 1 <= step ? 'bg-primary-600' : 'bg-gray-200'}`} />
          </div>
        ))}
        <span className="text-sm text-gray-500 ml-2">{step}/{totalSteps}</span>
      </div>

      <div className="card">
        {/* Step 1: Select vehicle */}
        {step === 1 && (
          <div>
            <h2 className="text-lg font-semibold text-gray-900 mb-4">{t('step1Title')}</h2>

            {showAddVeiculo ? (
              <div>
                <FipeAutocomplete
                  anoOpcional
                  value={{
                    tipo: novoVeiculo.fipe_tipo,
                    marca: novoVeiculo.fipe_marca,
                    modelo: novoVeiculo.fipe_modelo,
                    ano: novoVeiculo.fipe_ano,
                  }}
                  onChange={(fipe) => setNovoVeiculo({
                    ...novoVeiculo,
                    fipe_tipo: fipe.tipo,
                    fipe_marca: fipe.marca,
                    fipe_modelo: fipe.modelo,
                    fipe_ano: fipe.ano,
                    fipe_codigo: fipe.codigo || '',
                    fipe_valor: fipe.valor || '',
                  })}
                />
                <div className="grid sm:grid-cols-3 gap-4 mt-4">
                  <div>
                    <label htmlFor="caee7-1" className="block text-sm font-medium text-gray-700 mb-1">{t('plateLabel')}</label>
                    <input id="caee7-1" type="text" className="input-field" aria-describedby="caee7-1-ajuda" placeholder={exemploPlaca(locale)} maxLength={10} aria-invalid={!placaValida(novoVeiculo.placa)} value={novoVeiculo.placa} onChange={(e) => setNovoVeiculo({ ...novoVeiculo, placa: e.target.value.toUpperCase() })} />
                    <p id="caee7-1-ajuda" className="text-xs text-gray-500 mt-1">{tp('placaAjuda')}</p>
                    {!placaValida(novoVeiculo.placa) && <p role="alert" className="mt-1 text-sm text-red-700">{tErros('PLACA_INVALIDA')}</p>}
                    {!anoDoCarroValido(novoVeiculo.fipe_ano) && <p role="alert" className="mt-1 text-sm text-red-700">{tErros('ANO_INVALIDO')}</p>}
                  </div>
                  <div>
                    <label htmlFor="caee7-2" className="block text-sm font-medium text-gray-700 mb-1">{t('colorLabel')}</label>
                    <input id="caee7-2" type="text" className="input-field" placeholder={t('placeholderColor')} value={novoVeiculo.cor} onChange={(e) => setNovoVeiculo({ ...novoVeiculo, cor: e.target.value })} />
                  </div>
                  <div>
                    <label htmlFor="caee7-3" className="block text-sm font-medium text-gray-700 mb-1">{t('nicknameLabel')}</label>
                    <input id="caee7-3" type="text" className="input-field" placeholder={t('placeholderNickname')} value={novoVeiculo.apelido} onChange={(e) => setNovoVeiculo({ ...novoVeiculo, apelido: e.target.value })} />
                  </div>
                </div>
                {veiculoError && (
                  <div className="bg-red-50 border border-red-200 rounded-lg p-3 mt-4">
                    <p className="text-sm text-red-800">{veiculoError}</p>
                  </div>
                )}
                <div className="flex justify-end gap-3 mt-6">
                  {veiculos.length > 0 && (
                    <button onClick={() => { setShowAddVeiculo(false); setVeiculoError(''); }} className="btn-secondary">{t('cancel')}</button>
                  )}
                  <button
                    onClick={handleAddVeiculo}
                    disabled={savingVeiculo || !novoVeiculo.fipe_marca || !novoVeiculo.fipe_modelo || !placaValida(novoVeiculo.placa) || !anoDoCarroValido(novoVeiculo.fipe_ano)}
                    className="btn-primary disabled:opacity-50"
                  >
                    {savingVeiculo ? t('saving') : t('addAndContinue')}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="space-y-3">
                  {veiculos.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setVeiculoId(v.id)}
                      className={`w-full p-4 rounded-lg border-2 text-left transition-all ${
                        veiculoId === v.id
                          ? 'border-primary-500 bg-primary-50'
                          : 'border-gray-200 hover:border-gray-300'
                      }`}
                    >
                      <p className="font-medium text-gray-900">
                        {v.apelido && <span className="text-primary-600">{v.apelido} - </span>}
                        {v.fipe_marca} {v.fipe_modelo}
                      </p>
                      <p className="text-sm text-gray-500">
                        {v.fipe_ano} {v.placa && `| ${v.placa}`} {v.cor && `| ${v.cor}`}
                      </p>
                      {v.fipe_valor && (
                        <p className="text-xs text-green-600 mt-1">FIPE: {v.fipe_valor}</p>
                      )}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setShowAddVeiculo(true)}
                    className="w-full p-4 rounded-lg border-2 border-dashed border-gray-300 text-center text-gray-500 hover:border-primary-400 hover:text-primary-600 transition-all"
                  >
                    + {veiculos.length === 0 ? t('registerVehicle') : t('registerAnotherVehicle')}
                  </button>
                </div>
                <div className="flex justify-end mt-6">
                  <button onClick={() => setStep(2)} disabled={!veiculoId} className="btn-primary">
                    {t('next')}
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* Step 2: Service type */}
        {step === 2 && (
          <div>
            {/* mesmo titulo + ajuda do pedido publico (rascunho 15/11): o tipo principal, o resto se escreve depois */}
            <h2 className="text-lg font-semibold text-gray-900 mb-1">{tp('servicoTitulo')}</h2>
            <p className="text-sm text-gray-700 mb-4">{tp('servicoAjuda')}</p>
            <div className="grid grid-cols-2 gap-3">
              {TIPOS_SERVICO.map((svc) => (
                <button
                  key={svc.value}
                  type="button"
                  onClick={() => { setTipo(svc.value); setServicosSelecionados([]); }}
                  className={`min-w-0 p-4 rounded-lg border-2 text-left transition-all ${
                    tipo === svc.value
                      ? 'border-primary-500 bg-primary-50'
                      : 'border-gray-200 hover:border-gray-300'
                  }`}
                >
                  <span className="text-2xl">{iconeTipoMotorista(svc.value, svc.icon)}</span>
                  {/* palavra longa (RU "Техобслуживание") nao invade o cartao do lado a 360 px */}
                  <p className="font-medium text-gray-900 mt-2 hyphens-auto [overflow-wrap:anywhere]">{rotuloTipoMotorista(tc, svc.value)}</p>
                  {!svc.needsPhoto && (
                    <p className="text-xs text-gray-500 mt-1">{t('selectServices')}</p>
                  )}
                </button>
              ))}
            </div>
            <div className="flex justify-between mt-6">
              <button onClick={() => setStep(1)} className="btn-secondary">{t('back')}</button>
              <button onClick={() => setStep(3)} disabled={!tipo} className="btn-primary">{t('next')}</button>
            </div>
          </div>
        )}

        {/* Step 3: Photos OR Service checklist */}
        {step === 3 && (
          <div>
            {needsPhoto ? (
              <>
                <h2 className="text-lg font-semibold text-gray-900 mb-2">{t('step3PhotoTitle')}</h2>
                <p className="text-sm text-gray-500 mb-4">{t('step3PhotoSubtitle')}</p>

                <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} onChange={handlePhotoUpload} />
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="sr-only" tabIndex={-1}
                  onChange={handlePhotoUpload}
                />

                <div className="grid grid-cols-3 gap-3 mb-4">
                  {fotos.map((foto, i) => (
                    <div key={i} className="aspect-square rounded-lg overflow-hidden relative group">
                      <img
                        src={foto.preview}
                        alt={t('photoAlt', { n: i + 1 })}
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => removePhoto(i)}
                        className="absolute top-1 right-1 w-6 h-6 bg-red-500 text-white rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    </div>
                  ))}
                  <button type="button" onClick={() => cameraInputRef.current?.click()}
                    className="aspect-square border-2 border-dashed border-gray-300 rounded-lg flex flex-col items-center justify-center hover:border-primary-400 hover:bg-primary-50 transition-colors">
                    <span className="text-2xl" aria-hidden>📷</span>
                    <span className="text-xs text-gray-500 mt-1 text-center px-1">{tp('tirarFoto')}</span>
                  </button>
                  <button type="button" onClick={() => fileInputRef.current?.click()}
                    className="aspect-square border-2 border-dashed border-gray-300 rounded-lg flex flex-col items-center justify-center hover:border-primary-400 hover:bg-primary-50 transition-colors">
                    <span className="text-2xl" aria-hidden>🖼️</span>
                    <span className="text-xs text-gray-500 mt-1 text-center px-1">{tp('escolherGaleria')}</span>
                  </button>
                </div>
                <p className="text-xs text-gray-500 mt-2">{tp('fotosAjuda')}</p>
              </>
            ) : (
              <>
                <h2 className="text-lg font-semibold text-gray-900 mb-2">
                  {t('step3ServiceTitle')}
                </h2>
                <p className="text-sm text-gray-500 mb-4">
                  {t('step3ServiceSubtitle')}
                </p>

                <div className="space-y-2 max-h-[400px] overflow-y-auto">
                  {getServiceList().map((servico) => (
                    <label
                      key={servico.value}
                      className={`flex items-center gap-3 p-3 rounded-lg border-2 cursor-pointer transition-all ${
                        servicosSelecionados.includes(servico.value)
                          ? 'border-primary-500 bg-primary-50'
                          : 'border-gray-200 hover:border-gray-300'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={servicosSelecionados.includes(servico.value)}
                        onChange={() => toggleServico(servico.value)}
                        className="w-4 h-4 text-primary-600 rounded border-gray-300 focus:ring-primary-500"
                      />
                      <span className="text-sm text-gray-900">{getServicoLabel(servico.value)}</span>
                    </label>
                  ))}
                </div>

                {servicosSelecionados.length > 0 && (
                  <div className="mt-4 p-3 bg-primary-50 rounded-lg">
                    <p className="text-sm text-primary-800">
                      <strong>{servicosSelecionados.length}</strong> {t('servicesSelectedSuffix', { count: servicosSelecionados.length })}
                    </p>
                  </div>
                )}
              </>
            )}

            <div className="flex justify-between mt-6">
              <button onClick={() => setStep(2)} className="btn-secondary">{t('back')}</button>
              <button onClick={() => setStep(4)} className="btn-primary">{t('next')}</button>
            </div>
          </div>
        )}

        {/* Step 4: Description & urgency */}
        {step === 4 && (
          <div>
            <h2 className="text-lg font-semibold text-gray-900 mb-4">{t('step4Title')}</h2>

            <div className="space-y-4">
              <div>
                <label htmlFor="caee7-101" className="block text-sm font-medium text-gray-700 mb-1">
                  {needsPhoto ? t('describeProblem') : t('additionalNotesOptional')}
                </label>
                <textarea id="caee7-101"
                  className="input-field min-h-[120px]"
                  placeholder={needsPhoto
                    ? t('placeholderDescribeIssue')
                    : t('placeholderAdditionalInfo')
                  }
                  value={descricao}
                  onChange={(e) => setDescricao(e.target.value)}
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">{t('urgencyLabel')}</label>
                <div className="space-y-2">
                  {URGENCIAS.map((u) => (
                    <button
                      key={u.value}
                      type="button"
                      onClick={() => setUrgencia(u.value)}
                      className={`w-full p-3 rounded-lg border-2 text-left transition-all flex items-center gap-3 ${
                        urgencia === u.value
                          ? 'border-primary-500 bg-primary-50'
                          : 'border-gray-200 hover:border-gray-300'
                      }`}
                    >
                      <div className={`w-3 h-3 rounded-full ${
                        u.color === 'green' ? 'bg-green-500' :
                        u.color === 'yellow' ? 'bg-yellow-500' : 'bg-red-500'
                      }`} />
                      <div>
                        <p className="font-medium text-gray-900 text-sm">{tc(`urgencias.${u.value}`)}</p>
                        <p className="text-xs text-gray-500">{tc(`urgencias.${u.value}Desc`)}</p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex justify-between mt-6">
              <button onClick={() => setStep(3)} className="btn-secondary">{t('back')}</button>
              <button
                onClick={() => setStep(5)}
                disabled={needsPhoto && !descricao}
                className="btn-primary"
              >
                {t('next')}
              </button>
            </div>
          </div>
        )}

        {/* Step 5: Location & confirm */}
        {step === 5 && (
          <div>
            <h2 className="text-lg font-semibold text-gray-900 mb-4">{t('step5Title')}</h2>

            <div className="space-y-4">
              <div>
                <label htmlFor="caee7-102" className="block text-sm font-medium text-gray-700 mb-1">
                  {t('addressLabel')}
                </label>
                <EnderecoAutocomplete id="caee7-102" soDoPais
                  value={endereco}
                  onChange={setEndereco}
                  placeholder={t('placeholderAddress')}
                  perto={geoResolved ? coords : null}
                  onSelect={(s) => {
                    setEndereco(s.rotulo);
                    setCoords({ lat: s.latitude, lon: s.longitude });
                    if (s.paisCodigo) setPais(s.paisCodigo);
                    setGeoResolved(true);
                  }}
                />
                <p className="text-xs text-gray-500 mt-1">
                  {t('addressHelp')}
                </p>
              </div>

              {/* Summary */}
              <div className="bg-gray-50 rounded-lg p-4 space-y-3">
                <h3 className="font-medium text-gray-900">{t('summaryTitle')}</h3>
                <div className="text-sm space-y-2">
                  <div className="flex justify-between">
                    <span className="text-gray-500">{t('vehicleLabel')}</span>
                    <span className="text-gray-900">
                      {selectedVeiculo?.fipe_marca} {selectedVeiculo?.fipe_modelo} {selectedVeiculo?.fipe_ano}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-500">{t('typeLabel')}</span>
                    <span className="text-gray-900">{tipoConfig ? rotuloTipoMotorista(tc, tipoConfig.value) : ''}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-500">{t('urgencyLabelColon')}</span>
                    <span className="text-gray-900">{tc(`urgencias.${urgencia}`)}</span>
                  </div>
                  {needsPhoto && (
                    <div className="flex justify-between">
                      <span className="text-gray-500">{t('photosLabel')}</span>
                      <span className="text-gray-900">{t('photosCount', { count: fotos.length })}</span>
                    </div>
                  )}
                  {servicosSelecionados.length > 0 && (
                    <div>
                      <span className="text-gray-500">{t('servicesLabel')}</span>
                      <ul className="mt-1 ml-4 list-disc text-gray-700">
                        {servicosSelecionados.map((s) => (
                          <li key={s} className="text-xs">{getServicoLabel(s)}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
                {descricao && (
                  <div className="border-t pt-2">
                    <p className="text-sm text-gray-600">{descricao}</p>
                  </div>
                )}
              </div>
            </div>

            {submitError && (
              <div className="bg-red-50 border border-red-200 rounded-lg p-3 mt-4">
                <p className="text-sm text-red-800">{submitError}</p>
              </div>
            )}

            <div className="flex justify-between mt-6">
              <button onClick={() => setStep(4)} className="btn-secondary">{t('back')}</button>
              <button onClick={handleSubmit} disabled={!endereco || enviando} aria-busy={enviando} className="btn-success disabled:opacity-60">
                {t('sendRequest')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
