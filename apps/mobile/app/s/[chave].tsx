import { useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, Pressable, ActivityIndicator, Keyboard } from 'react-native';
import { useTranslation } from 'react-i18next';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import RolagemTeclado from '../../components/RolagemTeclado';
import { API_BASE_URL } from '../../lib/api';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../lib/auth-context';
import { ErroApi, mensagemErro } from '../../lib/erro';
import { guardarDestino, pegarDestino } from '../../lib/destino-pendente';
import { CHAVE_SMS, destinoDepoisDoLogin, estadoDoEntrar, estadoDoVer, rotaDoPedido, type EstadoVer, type Resposta } from '../../lib/link-sms';

// Link curto do SMS bipfix.com/s/<chave> (07/12, dono: "quem tem o app abre o SMS no app") aberto pelo app
// (App Links / Universal Links: api/app-links do site + intent filter /s/ no app.json). Mesmo comportamento da
// pagina "ver pedido" do site (components/pedido/VerPedido.tsx): abrir NAO gasta a chave (pre-visualizacao do
// iMessage/WhatsApp e antivirus abrem links sozinhos); so o toque em "Vaata pakkumist" / "Ava paring" gasta,
// entra na conta (o mesmo login de uso unico do codigo por e-mail: signInComToken) e abre o pedido. Ja logado
// como o dono do link: direto ao pedido. Chave usada/vencida: "Saada kood minu e-postile" manda o codigo de login
// ao e-mail da conta do link sem digitar nada (links nunca mortos, dono 19/11). Motorista: so numero e carro,
// nunca o nome (telefone do perfil nao e verificado).
type Tela = { tipo: 'carregando' } | EstadoVer;

async function chamar(chave: string, acao: string, extra: Record<string, unknown> = {}): Promise<Resposta> {
  try {
    // com login no app vai o token: a API responde jaLogado para o dono do link (sem gastar a chave)
    const { data: { session } } = await supabase.auth.getSession();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (session?.access_token) headers.Authorization = `Bearer ${session.access_token}`;
    const res = await fetch(`${API_BASE_URL}/api/link-acesso`, { method: 'POST', headers, body: JSON.stringify({ k: chave, acao, ...extra }) });
    return { status: res.status, d: await res.json().catch(() => ({})) };
  } catch {
    return null;
  }
}

export default function LinkSmsScreen() {
  const { t, i18n } = useTranslation();
  const { chave: chaveParam } = useLocalSearchParams<{ chave: string }>();
  const chave = String(chaveParam || '').trim();
  const { user, papel, loading, signInComToken, signOut } = useAuth();
  const [tela, setTela] = useState<Tela>({ tipo: 'carregando' });
  const [entrando, setEntrando] = useState(false);
  const [erro, setErro] = useState('');
  const iniciado = useRef(false);

  const carregar = async () => {
    setTela({ tipo: 'carregando' }); setErro('');
    // formato errado: o mesmo cartao "link usado ou vencido" (sem consulta), nunca uma tela morta
    if (!CHAVE_SMS.test(chave)) { setTela({ tipo: 'invalido', podeCodigo: false, oficina: false, solicitacaoId: null }); return; }
    const e = estadoDoVer(await chamar(chave, 'ver', { idioma: i18n.language }));
    if (e.tipo === 'ir') { router.replace(e.rota as any); return; }
    setTela(e);
  };

  useEffect(() => {
    if (loading || iniciado.current) return;
    iniciado.current = true;
    carregar();
  }, [loading]); // eslint-disable-line react-hooks/exhaustive-deps

  // entrou (toque no botao ou codigo): outra conta aberta no aparelho sai antes (o push dela deixa de vir para ca)
  const entrarComToken = async (tokenHash: string): Promise<boolean> => {
    if (user) await signOut();
    const { error } = await signInComToken(tokenHash);
    if (error) { setErro(error === 'tipo_nao_suportado' ? t('auth.tipoNaoSuportado') : error === 'conta_desativada' ? t('auth.contaDesativada') : t('common.erroGenerico')); return false; }
    pegarDestino(); // um destino guardado antes nao reabre depois
    return true;
  };

  const entrar = async () => {
    if (entrando || (tela.tipo !== 'motorista' && tela.tipo !== 'oficina')) return;
    setEntrando(true); setErro('');
    const oficina = tela.tipo === 'oficina';
    const e = estadoDoEntrar(await chamar(chave, 'entrar', { idioma: i18n.language }), oficina);
    if (e.tipo === 'ir') { router.replace(e.rota as any); return; }
    if (e.tipo === 'login') {
      if (await entrarComToken(e.tokenHash)) { router.replace(destinoDepoisDoLogin(e.rota, e.senhaDefinida) as any); return; }
      setEntrando(false);
      return;
    }
    setEntrando(false);
    if (e.tipo === 'fechado') { setTela({ tipo: 'fechado', numero: tela.numero, oficina: true }); return; }
    if (e.tipo === 'invalido') { setTela({ tipo: 'invalido', podeCodigo: e.podeCodigo, oficina, solicitacaoId: tela.solicitacaoId }); return; }
    setErro(e.status === 0 ? t('oficina.semRedeCurto') : mensagemErro(new ErroApi(e.status, e.codigo)));
  };

  // "Logi sisse": login normal e de volta ao pedido; ja logado (outra conta ou o link venceu), a lista de pedidos
  const irLogin = (rota: string | null) => {
    if (user) { router.replace((papel === 'oficina' ? '/(oficina)' : '/(tabs)') as any); return; }
    if (rota) guardarDestino(rota);
    router.replace('/(auth)/login');
  };

  if (tela.tipo === 'carregando' || tela.tipo === 'ir') {
    return <View className="flex-1 items-center justify-center bg-white"><ActivityIndicator color="#2563eb" /></View>;
  }

  return (
    <SafeAreaView className="flex-1 bg-gray-50" edges={['top', 'bottom']}>
      <RolagemTeclado bottomOffset={24} className="flex-1" keyboardDismissMode="on-drag" contentContainerClassName="flex-grow justify-center px-6 py-8" keyboardShouldPersistTaps="handled">
        <View className="bg-white rounded-2xl border border-gray-200 p-6">
          {tela.tipo === 'semRede' && (
            <>
              <Text accessibilityRole="alert" className="text-gray-700 text-center mb-6">{t('oficina.semRedeCurto')}</Text>
              <Botao texto={t('oficina.tentarDeNovo')} onPress={carregar} />
            </>
          )}

          {tela.tipo === 'motorista' && (
            <>
              <Text className="text-2xl font-bold text-gray-900 text-center mb-2">{t('linkSms.tituloSms')}</Text>
              <Text className={`text-gray-700 text-center ${tela.carro ? 'mb-1' : 'mb-6'}`}>{t('linkSms.texto', { numero: tela.numero ?? '' })}</Text>
              {!!tela.carro && <Text className="text-sm text-gray-500 text-center mb-6">{tela.carro}</Text>}
              {!!erro && <Text accessibilityRole="alert" className="text-sm text-red-700 text-center mb-4">{erro}</Text>}
              <Botao texto={entrando ? t('linkSms.abrindo') : t('linkSms.ver')} onPress={entrar} ocupado={entrando} />
            </>
          )}

          {tela.tipo === 'oficina' && (
            <>
              <Text className="text-2xl font-bold text-gray-900 text-center mb-2">{t('linkSms.oficinaTitulo', { oficina: tela.nome })}</Text>
              <Text className={`text-gray-700 text-center ${tela.detalhe ? 'mb-1' : 'mb-6'}`}>{t('linkSms.oficinaTexto', { numero: tela.numero ?? '' })}</Text>
              {!!tela.detalhe && <Text className="text-sm text-gray-500 text-center mb-6">{tela.detalhe}</Text>}
              {tela.jaOrcou && <Text className="text-gray-700 text-center mb-4">{t('linkSms.oficinaJaOrcou')}</Text>}
              {!!erro && <Text accessibilityRole="alert" className="text-sm text-red-700 text-center mb-4">{erro}</Text>}
              <Botao texto={entrando ? t('linkSms.abrindo') : t('linkSms.oficinaAbrir')} onPress={entrar} ocupado={entrando} />
            </>
          )}

          {tela.tipo === 'fechado' && (
            <>
              <Text className="text-2xl font-bold text-gray-900 text-center mb-2">{t('linkSms.oficinaFechadoTitulo')}</Text>
              <Text className="text-gray-600 text-center mb-6">{t('linkSms.oficinaFechadoTexto', { numero: tela.numero ?? '' })}</Text>
              <Botao texto={t('linkSms.entrar')} onPress={() => irLogin(null)} />
            </>
          )}

          {tela.tipo === 'invalido' && (
            <Invalido
              chave={chave} podeCodigo={tela.podeCodigo} oficina={tela.oficina}
              onEntrouComToken={async (tokenHash, senhaDefinida) => {
                if (!(await entrarComToken(tokenHash))) return false;
                const rota = tela.solicitacaoId ? rotaDoPedido(tela.oficina, tela.solicitacaoId) : (tela.oficina ? '/(oficina)' : '/(tabs)');
                router.replace(destinoDepoisDoLogin(rota, senhaDefinida) as any);
                return true;
              }}
              erroLogin={erro}
              onLogin={() => irLogin(tela.solicitacaoId ? rotaDoPedido(tela.oficina, tela.solicitacaoId) : null)}
            />
          )}
        </View>
      </RolagemTeclado>
    </SafeAreaView>
  );
}

function Botao({ texto, onPress, ocupado = false, desativado = false, secundario = false }: { texto: string; onPress: () => void; ocupado?: boolean; desativado?: boolean; secundario?: boolean }) {
  const off = ocupado || desativado;
  return (
    <Pressable onPress={onPress} disabled={off} accessibilityRole="button" accessibilityState={{ disabled: off, busy: ocupado }}
      className={`${secundario ? 'bg-white border border-gray-300' : 'bg-primary-600'} rounded-xl py-4 px-4 items-center min-h-[48px] justify-center`} style={{ opacity: off ? 0.5 : 1 }}>
      {ocupado && !secundario ? <ActivityIndicator color="#fff" /> : <Text className={`${secundario ? 'text-gray-800' : 'text-white'} font-semibold text-base text-center`}>{texto}</Text>}
    </Pressable>
  );
}

// Chave usada ou vencida. podeCodigo (so link de SMS que existe): codigo de login para o e-mail da conta do link,
// sem digitar o e-mail (POST /api/link-acesso 'codigo'); confirma em /api/conta/codigo-login/confirmar, o mesmo
// do login por codigo. Sem podeCodigo (formato errado, conta sem acesso): so "Logi sisse".
function Invalido({ chave, podeCodigo, oficina, onEntrouComToken, onLogin, erroLogin }: {
  chave: string; podeCodigo: boolean; oficina: boolean; erroLogin: string;
  onEntrouComToken: (tokenHash: string, senhaDefinida: boolean | undefined) => Promise<boolean>; onLogin: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [envio, setEnvio] = useState<{ id: string; email: string } | null>(null);
  const [codigo, setCodigo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');

  const enviar = async () => {
    Keyboard.dismiss();
    if (ocupado) return;
    setOcupado(true); setErro('');
    const r = await chamar(chave, 'codigo', { idioma: i18n.language });
    setOcupado(false);
    if (!r || r.status !== 200 || !r.d?.id) { setErro(!r ? t('oficina.semRedeCurto') : mensagemErro(new ErroApi(r.status, r.d?.codigo))); return; }
    setEnvio({ id: r.d.id, email: r.d.email || '' }); setCodigo('');
  };

  const confirmar = async () => {
    Keyboard.dismiss();
    if (!envio || codigo.length !== 6 || ocupado) return;
    setOcupado(true); setErro('');
    let res: Response | null = null;
    try {
      res = await fetch(`${API_BASE_URL}/api/conta/codigo-login/confirmar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: envio.id, codigo }) });
    } catch { res = null; }
    const d = res ? await res.json().catch(() => ({})) : {};
    if (!res || !res.ok || !d?.tokenHash) {
      setOcupado(false);
      if (d?.codigo === 'CODIGO_TENTATIVAS' || d?.codigo === 'CODIGO_EXPIRADO') { setEnvio(null); setCodigo(''); setErro(t('linkSms.codigoVencido')); return; }
      if (d?.codigo === 'CODIGO_INVALIDO') { setErro(t('linkSms.codigoErrado')); return; }
      setErro(!res ? t('oficina.semRedeCurto') : mensagemErro(new ErroApi(res.status, d?.codigo)));
      return;
    }
    if (!(await onEntrouComToken(d.tokenHash, d.senhaDefinida))) setOcupado(false);
  };

  const texto = oficina ? t('linkSms.oficinaInvalidoTexto') : t('linkSms.invalidoTextoSms');
  return (
    <>
      <Text className="text-2xl font-bold text-gray-900 text-center mb-2">{t('linkSms.invalidoTitulo')}</Text>
      {!envio && (
        <>
          <Text className="text-gray-600 text-center mb-6">{texto}</Text>
          {!!(erro || erroLogin) && <Text accessibilityRole="alert" className="text-sm text-red-700 text-center mb-4">{erro || erroLogin}</Text>}
          {podeCodigo && <View className="mb-3"><Botao texto={t('linkSms.enviarCodigoPedido')} onPress={enviar} ocupado={ocupado} /></View>}
          <Botao texto={t('linkSms.entrar')} onPress={onLogin} secundario={podeCodigo} />
        </>
      )}
      {envio && (
        <>
          <Text accessibilityRole="text" className="text-gray-700 mb-4">{t('linkSms.codigoEnviado', { email: envio.email })}</Text>
          <Text className="text-sm font-medium text-gray-700 mb-1">{t('linkSms.codigoLabel')}</Text>
          <TextInput accessibilityLabel={t('linkSms.codigoLabel')} value={codigo} onChangeText={(v) => setCodigo(v.replace(/\D/g, '').slice(0, 6))}
            keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={6} autoFocus
            returnKeyType="go" onSubmitEditing={confirmar}
            className="border border-gray-300 rounded-xl px-4 py-3 text-2xl font-semibold text-center mb-4 bg-white" style={{ letterSpacing: 8 }} />
          {!!(erro || erroLogin) && <Text accessibilityRole="alert" className="text-sm text-red-700 mb-4">{erro || erroLogin}</Text>}
          <Botao texto={t('linkSms.codigoEntrar')} onPress={confirmar} ocupado={ocupado} desativado={codigo.length !== 6} />
          <Pressable onPress={enviar} disabled={ocupado} accessibilityRole="button" className="mt-3 min-h-[44px] justify-center items-center">
            <Text className={ocupado ? 'text-gray-400' : 'text-primary-600 underline'}>{t('linkSms.codigoReenviar')}</Text>
          </Pressable>
        </>
      )}
    </>
  );
}
