'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter, rota } from '@/i18n/navigation';
import { hrefNoIdioma } from '@/i18n/routing';
import { supabase } from '@/lib/supabase';
import { textoErroApi } from '@/lib/erro-api';

// Link "Ver orcamento" dos e-mails do pedido (api/link-acesso; dono 12/11):
// "Ola, <nome>! Voce tem novidades no pedido <numero>" + um botao. Abrir a pagina
// nao gasta o token (Outlook/antivirus abrem links sozinhos - caso 29/10); o
// toque gasta, entra na conta e abre o pedido (antes, "crie a sua senha" se ainda
// nao tem). Quem ja esta logado como o dono vai direto. Link usado ou vencido:
// "receber um codigo por e-mail" na tela de login.
// Link da OFICINA (089; dono 16/11): o modo vem da API (finalidade 'oficina'), nao
// da URL. "Abrir o pedido" gasta o token e entra; "Nao tenho interesse" so grava
// com o toque em "Confirmar" (d=1 so abre o formulario) e nao gasta o token.
// Link do SMS (07/12, bipfix.com/s/<chave curta>, app/s/[c]): mesma pagina. Motorista: sem o nome
// (telefone nao verificado), so numero e carro. Chave usada/vencida (podeCodigo da API): "Saada kood
// minu e-postile" manda o codigo de login ao e-mail da conta sem digitar nada; o codigo e digitado
// aqui mesmo e entra (rede de seguranca, opcao E; links nunca mortos).
const MOTIVOS = ['nao_faz', 'faz_parte', 'sem_agenda', 'longe', 'outro'] as const;

type DadosOficina = {
  finalidade: 'oficina'; oficina: { nome: string }; numero: number | null; solicitacaoId: string;
  tipoNome: string | null; carro: string | null; cidade: string | null;
  aberto: boolean; jaOrcou: boolean; dispensa: { motivo: string } | null;
};

export default function VerPedido({ token, chat, chatOficina = '', oficina = false, dispensar = false }: { token: string; chat: boolean; chatOficina?: string; oficina?: boolean; dispensar?: boolean }) {
  const t = useTranslations('verPedido');
  const te = useTranslations('erros');
  const locale = useLocale();
  const router = useRouter();
  const [estado, setEstado] = useState<'carregando' | 'pedido' | 'invalido'>('carregando');
  const [dados, setDados] = useState<{ nome?: string; numero: number | null; solicitacaoId: string; canal?: string; carro?: string | null } | null>(null);
  const [podeCodigo, setPodeCodigo] = useState(false);
  const [canalSms, setCanalSms] = useState(false);
  const [dadosOficina, setDadosOficina] = useState<DadosOficina | null>(null);
  const [modoOficina, setModoOficina] = useState(oficina);
  const [fechado, setFechado] = useState(false);
  const [solicitacaoId, setSolicitacaoId] = useState<string | null>(null);
  const [entrando, setEntrando] = useState(false);
  const [erro, setErro] = useState('');
  const iniciado = useRef(false);

  const chamar = (acao: string, extra: Record<string, unknown> = {}) => fetch('/api/link-acesso', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ k: token, acao, idioma: locale, ...extra }),
  }).then(async (r) => ({ r, d: await r.json().catch(() => ({})) }), () => ({ r: null as Response | null, d: {} as any }));

  // chatOficina (of=<uuid>, e-mail "a oficina te escreveu" 24/11): o chat com a oficina que escreveu; sem ele, igual a antes
  const ofChat = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(chatOficina) ? chatOficina : '';
  const destino = (id: string) => chat ? `/cliente/mensagens/${id}${ofChat ? `?oficina=${ofChat}` : ''}` : `/cliente/orcamentos/${id}`;

  useEffect(() => {
    if (iniciado.current) return;
    iniciado.current = true;
    // o token sai da barra de endereco (nao vai para historico/compartilhamento)
    window.history.replaceState(null, '', window.location.pathname);
    if (!token) { setEstado('invalido'); return; }
    chamar('ver').then(({ r, d }) => {
      // link do SMS: /s/<chave> abre no idioma do navegador; a API diz o idioma de quem recebeu -> mesma pagina nele
      if (!d?.jaLogado && typeof d?.idioma === 'string' && d.idioma !== locale) {
        window.location.replace(`${hrefNoIdioma(d.idioma, '/ver-pedido')}?k=${encodeURIComponent(token)}${d.finalidade === 'oficina' ? '&o=1' : ''}`);
        return;
      }
      if (d?.solicitacaoId) setSolicitacaoId(d.solicitacaoId);
      if (d?.podeCodigo) setPodeCodigo(true);
      if (d?.canal === 'sms') setCanalSms(true);
      if (d?.finalidade === 'oficina') {
        setModoOficina(true);
        if (d.jaLogado && d.solicitacaoId) { router.replace(`/oficina/orcamento/${d.solicitacaoId}`); return; }
        if (!r?.ok) { setEstado('invalido'); return; }
        setDadosOficina(d);
        if (!d.aberto) setFechado(true);
        setEstado('pedido');
        return;
      }
      if (r?.status === 403) setModoOficina(false);
      if (d?.jaLogado && d.solicitacaoId) { router.replace(destino(d.solicitacaoId)); return; }
      if (!r?.ok) { setEstado('invalido'); return; }
      setModoOficina(false);
      setDados(d);
      setEstado('pedido');
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const entrar = async () => {
    if (entrando) return;
    setEntrando(true); setErro('');
    const { r, d } = await chamar('entrar');
    const oficinaResp = d?.finalidade === 'oficina';
    const alvoDe = (id: string) => (oficinaResp ? (d.destino || `/oficina/orcamento/${id}`) : destino(id));
    if (d?.jaLogado && d.solicitacaoId) { router.replace(alvoDe(d.solicitacaoId)); return; }
    if (!r?.ok) {
      setEntrando(false);
      if (d?.podeCodigo) setPodeCodigo(true);
      if (d?.codigo === 'PEDIDO_FECHADO') { setFechado(true); return; }
      if (r?.status === 410 || r?.status === 403) { setEstado('invalido'); return; }
      setErro(textoErroApi(te, r?.status || 500, d));
      return;
    }
    const { error } = await supabase.auth.verifyOtp({ token_hash: d.tokenHash, type: 'email' });
    if (error) { setEntrando(false); setEstado('invalido'); return; }
    const alvo = alvoDe(d.solicitacaoId);
    router.replace(d.senhaDefinida === false ? rota('/criar-senha', undefined, { voltar: alvo }) : alvo);
    router.refresh();
  };

  // link gasto/vencido: tela de login ja em "receber um codigo", e de volta ao pedido depois
  const voltarDe = (id: string | null) => (modoOficina ? (id ? `/oficina/orcamento/${id}` : '/oficina/pedidos') : (id ? destino(id) : null));
  const voltar = voltarDe(solicitacaoId);
  const loginComCodigo = rota('/login', undefined, { codigo: '1', ...(voltar ? { voltar: hrefNoIdioma(locale, voltar) } : {}) });
  const loginOficina = (alvo: string) => rota('/login', undefined, { voltar: hrefNoIdioma(locale, alvo) });

  return (
    <div className="max-w-md mx-auto px-4 py-12" data-testid="ver-pedido">
      {estado === 'carregando' && <p className="text-center text-gray-500 py-16" role="status">…</p>}

      {estado === 'pedido' && !modoOficina && dados && (
        <div className="card text-center" data-testid="ver-pedido-ola">
          <h1 className="text-2xl font-bold text-gray-900 mb-2">{dados.canal === 'sms' ? t('tituloSms') : t('titulo', { nome: dados.nome ?? '' })}</h1>
          <p className={`text-gray-700 ${dados.canal === 'sms' && dados.carro ? 'mb-1' : 'mb-6'}`}>{t('texto', { numero: dados.numero ?? '' })}</p>
          {dados.canal === 'sms' && dados.carro && <p className="text-sm text-gray-500 mb-6 break-words" data-testid="ver-pedido-carro">{dados.carro}</p>}
          {erro && <p role="alert" className="mb-4 text-sm text-red-700">{erro}</p>}
          <button type="button" onClick={entrar} disabled={entrando} aria-busy={entrando} className="btn-primary w-full disabled:opacity-50" data-testid="ver-pedido-entrar">
            {entrando ? t('abrindo') : t('ver')}
          </button>
        </div>
      )}

      {estado === 'pedido' && modoOficina && dadosOficina && !fechado && (
        <PedidoOficina
          dados={dadosOficina} abrirDispensa={dispensar} entrando={entrando} erro={erro}
          onEntrar={entrar} chamar={chamar} onFechado={() => setFechado(true)} onInvalido={() => setEstado('invalido')}
        />
      )}

      {estado === 'pedido' && modoOficina && fechado && (
        <div className="card text-center" data-testid="ver-pedido-fechado">
          <h1 className="text-2xl font-bold text-gray-900 mb-2">{t('oficinaFechadoTitulo')}</h1>
          <p className="text-gray-600 mb-6">{t('oficinaFechadoTexto', { numero: dadosOficina?.numero ?? '' })}</p>
          <button type="button" onClick={() => router.push(loginOficina('/oficina/pedidos'))} className="btn-primary w-full" data-testid="ver-pedido-entrar-login">{t('entrar')}</button>
        </div>
      )}

      {estado === 'invalido' && podeCodigo && (
        <CodigoPorEmail
          token={token} locale={locale}
          onEntrou={(senhaDefinida) => {
            const alvo = voltar || (modoOficina ? '/oficina/pedidos' : '/cliente/orcamentos');
            router.replace(senhaDefinida === false ? rota('/criar-senha', undefined, { voltar: alvo }) : alvo);
            router.refresh();
          }}
          onLogin={() => router.push(loginOficina(voltar || (modoOficina ? '/oficina/pedidos' : '/cliente/orcamentos')))}
          textoInvalido={modoOficina ? t('oficinaInvalidoTexto') : canalSms ? t('invalidoTextoSms') : t('invalidoTexto')}
        />
      )}

      {estado === 'invalido' && !podeCodigo && (
        <div className="card text-center" data-testid="ver-pedido-invalido">
          <h1 className="text-2xl font-bold text-gray-900 mb-2">{t('invalidoTitulo')}</h1>
          <p className="text-gray-600 mb-6">{modoOficina ? t('oficinaInvalidoTexto') : t('invalidoTexto')}</p>
          {modoOficina && (
            <button type="button" onClick={() => router.push(loginOficina(voltar || '/oficina/pedidos'))} className="btn-primary w-full mb-3" data-testid="ver-pedido-entrar-login">{t('entrar')}</button>
          )}
          <button type="button" onClick={() => router.push(loginComCodigo)} className={`${modoOficina ? 'btn-secondary' : 'btn-primary'} w-full`} data-testid="ver-pedido-codigo">{t('receberCodigo')}</button>
        </div>
      )}
    </div>
  );
}

// Opcao E (07/12): codigo de login para o e-mail da conta do link, sem digitar o e-mail
// (POST /api/link-acesso 'codigo'); o codigo confirma em /api/conta/codigo-login/confirmar (o mesmo do login).
// "Logi sisse" (secundario): login normal com volta ao pedido (la tambem ha o codigo digitando o e-mail)
function CodigoPorEmail({ token, locale, onEntrou, onLogin, textoInvalido }: {
  token: string; locale: string; textoInvalido: string;
  onEntrou: (senhaDefinida: boolean | undefined) => void; onLogin: () => void;
}) {
  const t = useTranslations('verPedido');
  const te = useTranslations('erros');
  const [envio, setEnvio] = useState<{ id: string; email: string } | null>(null);
  const [codigo, setCodigo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');

  const enviar = async () => {
    if (ocupado) return;
    setOcupado(true); setErro('');
    const r = await fetch('/api/link-acesso', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ k: token, acao: 'codigo', idioma: locale }) }).catch(() => null);
    const d = r ? await r.json().catch(() => ({})) : {};
    setOcupado(false);
    if (!r?.ok || !d?.id) { setErro(textoErroApi(te, r?.status || 500, d)); return; }
    setEnvio({ id: d.id, email: d.email || '' }); setCodigo('');
  };

  const confirmar = async (e: FormEvent) => {
    e.preventDefault();
    if (!envio || codigo.length !== 6 || ocupado) return;
    setOcupado(true); setErro('');
    const r = await fetch('/api/conta/codigo-login/confirmar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: envio.id, codigo }) }).catch(() => null);
    const d = r ? await r.json().catch(() => ({})) : {};
    if (!r?.ok || !d?.tokenHash) {
      setOcupado(false);
      if (d?.codigo === 'CODIGO_TENTATIVAS' || d?.codigo === 'CODIGO_EXPIRADO') { setEnvio(null); setCodigo(''); setErro(t('codigoVencido')); return; }
      if (d?.codigo === 'CODIGO_INVALIDO') { setErro(t('codigoErrado')); return; }
      setErro(textoErroApi(te, r?.status || 500, d));
      return;
    }
    const { error } = await supabase.auth.verifyOtp({ token_hash: d.tokenHash, type: 'email' });
    if (error) { setOcupado(false); setErro(textoErroApi(te, 500, {})); return; }
    onEntrou(d.senhaDefinida);
  };

  return (
    <div className="card text-center" data-testid="ver-pedido-invalido">
      <h1 className="text-2xl font-bold text-gray-900 mb-2">{t('invalidoTitulo')}</h1>
      {!envio && (
        <>
          <p className="text-gray-600 mb-6">{textoInvalido}</p>
          {erro && <p role="alert" className="mb-4 text-sm text-red-700">{erro}</p>}
          <button type="button" onClick={enviar} disabled={ocupado} aria-busy={ocupado} className="btn-primary w-full mb-3 disabled:opacity-50" data-testid="ver-pedido-enviar-codigo">{t('enviarCodigoPedido')}</button>
          <button type="button" onClick={onLogin} className="btn-secondary w-full" data-testid="ver-pedido-codigo">{t('entrar')}</button>
        </>
      )}
      {envio && (
        <form onSubmit={confirmar} className="space-y-4 text-left" data-testid="ver-pedido-codigo-digitar">
          <p className="text-gray-700" role="status">{t('codigoEnviado', { email: envio.email })}</p>
          <div>
            <label htmlFor="ver-pedido-codigo-campo" className="block text-sm font-medium text-gray-700 mb-1">{t('codigoLabel')}</label>
            <input id="ver-pedido-codigo-campo" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" maxLength={6} autoFocus
              className="input-field text-center text-2xl tracking-[0.5em] font-semibold" value={codigo}
              onChange={(e) => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6))} />
          </div>
          {erro && <p role="alert" className="text-sm text-red-700">{erro}</p>}
          <button type="submit" disabled={ocupado || codigo.length !== 6} aria-busy={ocupado} className="btn-primary w-full disabled:opacity-50" data-testid="ver-pedido-codigo-entrar">{t('codigoEntrar')}</button>
          <button type="button" onClick={enviar} disabled={ocupado} className="w-full min-h-[44px] text-sm text-primary-700 underline disabled:text-gray-400">{t('codigoReenviar')}</button>
        </form>
      )}
    </div>
  );
}

function PedidoOficina({ dados, abrirDispensa, entrando, erro, onEntrar, chamar, onFechado, onInvalido }: {
  dados: DadosOficina; abrirDispensa: boolean; entrando: boolean; erro: string;
  onEntrar: () => void; chamar: (acao: string, extra?: Record<string, unknown>) => Promise<{ r: Response | null; d: any }>;
  onFechado: () => void; onInvalido: () => void;
}) {
  const t = useTranslations('verPedido');
  const to = useTranslations('oficinaPedidos');
  const [dispensa, setDispensa] = useState<{ motivo: string } | null>(dados.dispensa);
  const [jaOrcou, setJaOrcou] = useState(dados.jaOrcou);
  const [form, setForm] = useState(abrirDispensa && !dados.dispensa && !dados.jaOrcou);
  const [motivo, setMotivo] = useState('');
  const [comentario, setComentario] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [recemDispensado, setRecemDispensado] = useState(false);
  const [erroDisp, setErroDisp] = useState(false);

  const tratarErro = (r: Response | null, d: any) => {
    if (d?.codigo === 'PEDIDO_FECHADO') { onFechado(); return; }
    if (d?.codigo === 'JA_ORCOU') { setJaOrcou(true); setForm(false); return; }
    if (r?.status === 410 || r?.status === 403) { onInvalido(); return; }
    setErroDisp(true);
  };

  const confirmar = async () => {
    if (!motivo || salvando) return;
    setSalvando(true); setErroDisp(false);
    const { r, d } = await chamar('dispensar', { motivo, comentario: comentario.trim() || null });
    setSalvando(false);
    if (!r?.ok) { tratarErro(r, d); return; }
    setDispensa({ motivo }); setForm(false); setRecemDispensado(true);
  };

  const desfazer = async () => {
    if (salvando) return;
    setSalvando(true); setErroDisp(false);
    const { r, d } = await chamar('desfazer');
    setSalvando(false);
    if (!r?.ok) { tratarErro(r, d); return; }
    setDispensa(null); setRecemDispensado(false); setMotivo(''); setComentario('');
  };

  const detalhe = [dados.tipoNome, dados.carro, dados.cidade].filter(Boolean).join(' · ');
  const botaoAbrir = (
    <button type="button" onClick={onEntrar} disabled={entrando} aria-busy={entrando} className="btn-primary w-full disabled:opacity-50" data-testid="ver-pedido-entrar">
      {entrando ? t('abrindo') : t('oficinaAbrir')}
    </button>
  );

  return (
    <div className="card text-center" data-testid="ver-pedido-oficina">
      <h1 className="text-2xl font-bold text-gray-900 mb-2">{t('oficinaTitulo', { oficina: dados.oficina.nome })}</h1>
      <p className="text-gray-700">{t('oficinaTexto', { numero: dados.numero ?? '' })}</p>
      {detalhe && <p className="text-sm text-gray-500 mt-1 mb-6 break-words">{detalhe}</p>}
      {!detalhe && <div className="mb-6" />}
      {erro && <p role="alert" className="mb-4 text-sm text-red-700">{erro}</p>}

      {jaOrcou && (
        <div className="space-y-3">
          <p className="text-gray-700" data-testid="ver-pedido-ja-orcou">{t('oficinaJaOrcou')}</p>
          {botaoAbrir}
        </div>
      )}

      {!jaOrcou && dispensa && (
        <div className="space-y-3 text-left">
          <p className="text-gray-700 text-center" data-testid={recemDispensado ? 'ver-pedido-dispensado' : 'ver-pedido-ja-dispensou'}>
            {recemDispensado ? t('oficinaDispensado') : t('oficinaJaDispensou', { motivo: to(`motivo_${dispensa.motivo}`) })}
          </p>
          {erroDisp && <p role="alert" className="text-sm text-red-700">{to('erroDispensa')}</p>}
          <button type="button" onClick={desfazer} disabled={salvando} className="btn-secondary w-full disabled:opacity-50" data-testid="ver-pedido-desfazer">{t('oficinaDesfazer')}</button>
          {botaoAbrir}
        </div>
      )}

      {!jaOrcou && !dispensa && !form && (
        <div className="space-y-3">
          {botaoAbrir}
          <button type="button" onClick={() => setForm(true)} className="btn-secondary w-full" data-testid="ver-pedido-dispensar">{t('oficinaNaoInteresse')}</button>
        </div>
      )}

      {!jaOrcou && !dispensa && form && (
        <fieldset className="text-left border-0 p-0 m-0" data-testid="dispensar-form">
          <legend className="font-medium text-gray-900">{to('dispensarTitulo')}</legend>
          <p className="mt-1 text-sm text-gray-600">{to('dispensarAjuda')}</p>
          <div className="mt-3 space-y-2">
            {MOTIVOS.map((m) => (
              <label key={m} className="flex items-center gap-3 min-h-[44px] cursor-pointer">
                <input type="radio" name="motivo-dispensa" value={m} checked={motivo === m} onChange={() => setMotivo(m)} className="h-5 w-5" data-testid={`motivo-${m}`} />
                <span className="text-sm text-gray-800">{to(`motivo_${m}`)}</span>
              </label>
            ))}
          </div>
          <label className="block mt-3 text-sm text-gray-700">
            {to('comentarioOpcional')}
            <textarea value={comentario} onChange={(e) => setComentario(e.target.value.slice(0, 500))} rows={2}
              placeholder={to('comentarioDica')} className="input-field mt-1" data-testid="dispensa-comentario" />
          </label>
          {erroDisp && <p role="alert" className="mt-2 text-sm text-red-700">{to('erroDispensa')}</p>}
          <div className="mt-4 flex flex-col gap-2">
            <button type="button" onClick={confirmar} disabled={!motivo || salvando} className="btn-primary w-full min-h-[44px] disabled:opacity-50" data-testid="confirmar-dispensa">
              {to('confirmarDispensa')}
            </button>
            <button type="button" onClick={() => setForm(false)} className="btn-secondary w-full min-h-[44px]" data-testid="cancelar-dispensa">
              {to('cancelarDispensa')}
            </button>
          </div>
        </fieldset>
      )}
    </div>
  );
}
