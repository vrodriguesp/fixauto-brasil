import { enderecoComArea } from './endereco-area';
import { randomInt, createHash, createHmac, randomUUID } from 'node:crypto';
import { TIPOS_SERVICO } from '@fixauto/shared';
import { supabaseAdmin } from './supabase-admin';
import { ErroValidacao, texto, numero, umDe, placaCarro, anoCarro } from './validacao';
import { tratarImagem } from './imagem-servidor';
import { iguaisSeguro } from './segredos';
import { enviarEmail } from './email';
import { escapeHtml } from './email-i18n';
import { idiomaDoSite, urlNoIdioma } from './site-url';
import { avisarOficinasDoPedido, TIPOS as TIPOS_NOMES } from './avisar-oficinas-pedido';
import { avisarAdminSeSemOficinas } from './concierge';

// Pedido sem cadastro (dono 06/11; migracao 073) e SEM SENHA (dono 12/11;
// migracao 080). Regras que valem para o site e para o app (mesmas rotas):
// - o ultimo passo pede so nome e e-mail (telefone so com "quero SMS", dono 13/11):
//   nenhuma senha;
// - o pedido so vai para as oficinas depois da confirmacao pelo e-mail: o CODIGO
//   de 6 digitos OU o botao do mesmo e-mail (link; dono 13/11) - prova que o e-mail
//   e da pessoa; o que vier primeiro vale e o outro morre junto (a linha some);
//   quem confirma entra na conta naquele aparelho (lib/login-token.ts);
// - ate la ele fica em pedidos_pendentes, invisivel; sem confirmacao em 24 h,
//   tudo e apagado (pedido, fotos e a conta nao ativada);
// - e-mail de quem ja tem conta: recebe o mesmo codigo, o pedido entra nessa
//   conta e a pessoa entra nela (senha intocada). A resposta e igual para conta
//   nova e antiga - nao revela quais e-mails tem conta; nunca cria pedido na
//   conta de outra pessoa so por saber o e-mail;
// - conta nova nasce sem senha (profiles.senha_definida = false): a tela
//   "crie a sua senha" aparece a cada login ate a pessoa criar uma ou pular;
// - o carro: mesma placa (ou, sem placa, mesma marca/modelo/ano) de um carro
//   da conta = esse carro; senao um carro novo na conta.

export const PENDENTE_HORAS = 24;
export const CODIGO_TENTATIVAS = 5;
export const CODIGO_ENVIOS = 5;
const TIPOS = TIPOS_SERVICO.map((t) => t.value) as readonly string[];
const URGENCIAS = ['baixa', 'media', 'alta'] as const;
const TIPOS_VEICULO = ['cars', 'motorcycles', 'trucks'] as const;

export interface DadosPedido {
  tipo: string;
  descricao: string;
  urgencia: (typeof URGENCIAS)[number];
  endereco: string;
  latitude: number;
  longitude: number;
  pais: string | null;
  veiculo: { tipo: string; marca: string; modelo: string; ano: string; codigo: string | null; placa: string | null };
  /** caixa "quero SMS" (086): desmarcada = nenhum SMS deste pedido; app antigo sem o campo = true */
  smsAvisos?: boolean;
}

/** Valida o corpo do pedido (o mesmo formulario do site e do app). */
export function validarPedido(d: Record<string, unknown>): DadosPedido {
  const v = (d.veiculo && typeof d.veiculo === 'object' ? d.veiculo : {}) as Record<string, unknown>;
  const pais = typeof d.pais === 'string' && /^[A-Za-z]{2}$/.test(d.pais) ? d.pais.toUpperCase() : null;
  return {
    tipo: umDe(d.tipo, 'tipo', TIPOS),
    descricao: texto(d.descricao, 'descricao', 2000, true)!,
    urgencia: umDe(d.urgencia ?? 'media', 'urgencia', URGENCIAS),
    endereco: texto(d.endereco, 'endereco', 300, true)!,
    latitude: numero(d.latitude, 'latitude', -90, 90),
    longitude: numero(d.longitude, 'longitude', -180, 180),
    pais,
    veiculo: {
      tipo: umDe(v.tipo ?? 'cars', 'veiculo.tipo', TIPOS_VEICULO),
      marca: texto(v.marca, 'veiculo.marca', 60, true)!,
      modelo: texto(v.modelo, 'veiculo.modelo', 100, true)!,
      // ano opcional desde 16/11 (dono): vazio grava '' (veiculos.fipe_ano e NOT NULL); escrito, tem de ser valido
      ano: anoCarro(v.ano, 'veiculo.ano') ?? '',
      codigo: texto(v.codigo, 'veiculo.codigo', 30),
      placa: placaCarro(v.placa, 'veiculo.placa'),
    },
    smsAvisos: d.querSms !== false,
  };
}

const normPlaca = (p: string | null | undefined) => (p || '').replace(/[^a-z0-9]/gi, '').toUpperCase();
const norm = (s: string | null | undefined) => (s || '').trim().toLowerCase();
// ano vazio: '' (pedido do site, 16/11) e '-' (editar pedido / app) sao o mesmo "sem ano" (Fable B2)
const anoSemValor = (a: string | null | undefined) => { const s = norm(a); return s === '-' ? '' : s; };

/** Carro do pedido: o da conta com a mesma placa (ou mesma marca/modelo/ano sem placa); senao um novo. */
export async function veiculoDoPedido(clienteId: string, v: DadosPedido['veiculo']): Promise<string> {
  const { data: meus } = await supabaseAdmin.from('veiculos')
    .select('id, placa, fipe_marca, fipe_modelo, fipe_ano').eq('profile_id', clienteId);
  const placa = normPlaca(v.placa);
  const igual = placa
    ? (meus || []).find((m) => normPlaca(m.placa) === placa)
    : (meus || []).find((m) => norm(m.fipe_marca) === norm(v.marca) && norm(m.fipe_modelo) === norm(v.modelo) && anoSemValor(m.fipe_ano) === anoSemValor(v.ano));
  if (igual) return igual.id;
  const { data: novo, error } = await supabaseAdmin.from('veiculos').insert({
    profile_id: clienteId, fipe_tipo: v.tipo, fipe_marca: v.marca, fipe_modelo: v.modelo, fipe_ano: v.ano,
    fipe_codigo: v.codigo, placa: v.placa, cor: null, apelido: null,
  }).select('id').single();
  if (error || !novo) throw new Error(error?.message || 'veiculo nao criado');
  return novo.id;
}

/** Cria a solicitacao (com fotos ja no storage) e avisa as oficinas do raio. */
export async function criarPedido(clienteId: string, d: DadosPedido, caminhosFotos: string[], pendenteId?: string): Promise<{ id: string; numero: number | null }> {
  const veiculoId = await veiculoDoPedido(clienteId, d.veiculo);
  // B10 (28/11): endereco digitado sem sugestao e sem cidade separada ("Tatari 25 Tallinn") ficava sem area e as
  // oficinas viam so o pais: acrescenta a cidade das coordenadas. Sem cidade, grava como veio (nunca perde o pedido).
  const endereco = (d.latitude != null && d.longitude != null ? await enderecoComArea(d.endereco, d.latitude, d.longitude).catch(() => null) : null) || d.endereco;
  const { data: sol, error } = await supabaseAdmin.from('solicitacoes').insert({
    cliente_id: clienteId, veiculo_id: veiculoId, tipo: d.tipo, descricao: d.descricao, urgencia: d.urgencia,
    latitude: d.latitude, longitude: d.longitude, endereco, pais: d.pais,
    // pendente gravado antes da 086 nao tem o campo: SMS como antes
    sms_avisos: d.smsAvisos !== false,
    // pedido guardado de onde veio (100, dono 19/11): o botao antigo do e-mail leva ao pedido
    ...(pendenteId ? { pendente_id: pendenteId } : {}),
  }).select('id, numero').single();
  if (error || !sol) throw new Error(error?.message || 'solicitacao nao criada');
  for (const temporario of caminhosFotos) {
    // sai de pendentes/ (pasta que so guarda o que ainda nao foi confirmado)
    // (fora de solicitacoes/ as oficinas nao conseguem abrir a foto: se nao mover, fica de fora)
    const caminho = `solicitacoes/${sol.id}/${temporario.split('/').pop()}`;
    const { error: mvErr } = await supabaseAdmin.storage.from('damage-photos').move(temporario, caminho);
    if (mvErr) {
      console.error('[pedido-sem-conta] mover foto', mvErr.message);
      await supabaseAdmin.storage.from('damage-photos').remove([temporario]).then(() => {}, () => {});
      continue;
    }
    const url = supabaseAdmin.storage.from('damage-photos').getPublicUrl(caminho).data.publicUrl;
    await supabaseAdmin.from('solicitacao_fotos').insert({ solicitacao_id: sol.id, foto_url: url });
  }
  const avisadas = await avisarOficinasDoPedido(sol.id).catch((e) => { console.error('[pedido-sem-conta] oficinas', e); return 0; });
  if (avisadas >= 0) {
    const { data: p } = await supabaseAdmin.from('profiles').select('conta_teste').eq('id', clienteId).maybeSingle();
    await avisarAdminSeSemOficinas('pedido', sol.id, `${d.tipo} - ${d.descricao} - ${d.endereco}`, avisadas, !!p?.conta_teste)
      .catch((e) => console.error('[pedido-sem-conta] concierge', e));
  }
  return { id: sol.id, numero: (sol as any).numero ?? null };
}

/**
 * Conta para o e-mail do pedido: a que ja existe (perfil de cliente ativo) ou
 * uma nova, criada SEM senha e sem ativar. Pedidos por codigo ainda abertos do
 * mesmo e-mail sao substituidos (um por vez). Usado no envio do pedido e na
 * correcao do e-mail (reenviar). `criada` = conta feita agora (apagar se o
 * envio falhar); contaNova sem `criada` = conta de um pedido anterior reaproveitada.
 */
export async function contaParaEmail(email: string, idioma: string | null): Promise<
  { userId: string; contaNova: boolean; criada: boolean } | { erro: 'SEM_ACESSO' | 'AVALIACAO_PENDENTE' }
> {
  const padrao = email.replace(/[%_\\]/g, '\\$&');
  const { data: existente } = await supabaseAdmin.from('profiles').select('id, tipo, ativo').ilike('email', padrao).maybeSingle();
  if (existente) {
    if (existente.tipo !== 'cliente' || existente.ativo === false) return { erro: 'SEM_ACESSO' };
    // avaliacao pendente: avisa ANTES do codigo (depois a pessoa perderia o que digitou)
    const { data: avaliar } = await supabaseAdmin.rpc('tem_avaliacao_pendente', { p_cliente: existente.id });
    if (avaliar === true) return { erro: 'AVALIACAO_PENDENTE' };
    const { data: abertos } = await supabaseAdmin.from('pedidos_pendentes').select('id, user_id, conta_nova, fotos').eq('user_id', existente.id);
    for (const p of abertos || []) await apagarPendente(p, true);
    return { userId: existente.id, contaNova: false, criada: false };
  }
  // pedido anterior deste e-mail ainda sem codigo: reaproveita a conta e troca o pedido
  const { data: anteriores } = await supabaseAdmin.from('pedidos_pendentes')
    .select('id, user_id, conta_nova, fotos').ilike('email', padrao).eq('conta_nova', true);
  const anterior = anteriores?.[0];
  if (anterior) {
    for (const p of anteriores!) await apagarPendente(p, p.user_id === anterior.user_id);
    return { userId: anterior.user_id, contaNova: true, criada: false };
  }
  // conta nova sem senha: o GoTrue guarda um hash de senha vazia e recusa qualquer
  // login por senha ate a pessoa criar uma (tela "crie a sua senha")
  const { data: auth, error } = await supabaseAdmin.auth.admin.createUser({
    email, email_confirm: false, user_metadata: { tipo: 'cliente', idioma, origem: 'pedido_sem_conta', sem_senha: true },
  });
  if (auth?.user) return { userId: auth.user.id, contaNova: true, criada: true };
  // conta so no auth (cadastro pela metade, sem perfil): o codigo confirma o e-mail e cria o perfil.
  // generateLink nao manda e-mail; serve so para achar o id da conta pelo e-mail.
  if (/already|registered|exists/i.test(error?.message || '')) {
    const { data: g } = await supabaseAdmin.auth.admin.generateLink({ type: 'magiclink', email });
    if (g?.user?.id) return { userId: g.user.id, contaNova: true, criada: false };
  }
  throw new Error(error?.message || 'createUser falhou');
}

/**
 * Fotos do pedido pendente: nomes aleatorios em damage-photos/pendentes/<id>/.
 * Lote 0 (18/11): cada foto e conferida pelos bytes e reencodada em JPEG sem EXIF/GPS
 * (lib/imagem-servidor.ts); arquivo que nao e imagem sobe como ErroValidacao (FOTO_TIPO).
 */
export async function guardarFotos(pendenteId: string, fotos: File[]): Promise<string[]> {
  const caminhos: string[] = [];
  for (const f of fotos) {
    const img = await tratarImagem(Buffer.from(await f.arrayBuffer()));
    const caminho = `pendentes/${pendenteId}/${randomUUID()}.${img.extensao}`;
    const { error } = await supabaseAdmin.storage.from('damage-photos')
      .upload(caminho, img.buffer, { contentType: img.tipo });
    if (error) { console.error('[pedido-sem-conta] upload', error.message); continue; }
    caminhos.push(caminho);
  }
  return caminhos;
}

export const novoCodigo = () => String(randomInt(0, 1_000_000)).padStart(6, '0');
export const hashCodigo = (pendenteId: string, codigo: string) => createHash('sha256').update(`${pendenteId}:${codigo}`).digest('hex');
export const codigoConfere = (pendenteId: string, codigo: string, hash: string) =>
  /^\d{6}$/.test(codigo) && iguaisSeguro(hashCodigo(pendenteId, codigo), hash);

// Link de confirmacao (dono 13/11): o 1o e-mail traz o codigo E um botao. O token
// do link nao fica no banco: e um HMAC do pedido + e-mail + hash do codigo atual,
// entao (1) o lembrete das 2 h repete o MESMO link, (2) um codigo novo (reenvio ou
// e-mail corrigido) mata o link anterior - so o e-mail mais recente vale - e (3)
// confirmar por codigo ou por link apaga a linha: o outro deixa de valer.
// Chave: PEDIDO_LINK_SEGREDO ou, sem ela, derivada da chave de servico do Supabase (trocar
// a chave invalida os links em aberto - o codigo do e-mail continua valendo). Sem nenhuma
// das duas o link nao e gerado (nunca uma chave previsivel - Fable 14/11).
const chaveLink = () => {
  const base = process.env.PEDIDO_LINK_SEGREDO || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base) throw new Error('PEDIDO_LINK_SEGREDO/SUPABASE_SERVICE_ROLE_KEY ausente: link de confirmacao desligado');
  return createHash('sha256').update(`pedido-link:${base}`).digest();
};
export const tokenLink = (p: { id: string; email: string; codigo_hash: string }) =>
  createHmac('sha256', chaveLink()).update(`${p.id}:${p.email.trim().toLowerCase()}:${p.codigo_hash}`).digest('hex');
/** O link confere: o atual (HMAC) ou o do lembrete antigo (retomar_hash, pendentes de antes de 14/11). */
export function linkConfere(p: { id: string; email: string; codigo_hash: string; retomar_hash?: string | null }, token: string): boolean {
  if (!/^[a-f0-9]{64}$/.test(token)) return false;
  if (iguaisSeguro(tokenLink(p), token)) return true;
  return !!p.retomar_hash && iguaisSeguro(hashRetomar(token, p.email), p.retomar_hash);
}
// token no fragmento (#t=): nao vai para o servidor, Pixel, Clarity nem GA (auditoria
// Fable 13/11); so o id do pedido fica na consulta. "o=l" = veio do lembrete (funil).
export const urlConfirmacao = (idioma: string, id: string, token: string, extra = '') =>
  `${urlNoIdioma(idioma, '/pedido')}?p=${id}${extra}#t=${token}`;

const FUSO: Record<string, string> = { et: 'Europe/Tallinn', ru: 'Europe/Tallinn', en: 'Europe/Tallinn', it: 'Europe/Rome', 'pt-PT': 'Europe/Lisbon', pt: 'America/Sao_Paulo' };
const LOCALE_DATA: Record<string, string> = { et: 'et-EE', ru: 'ru-RU', en: 'en-GB', it: 'it-IT', 'pt-PT': 'pt-PT', pt: 'pt-BR' };
/** Prazo do pedido (criacao + 24 h; o reenvio nao reinicia) no fuso e no idioma da pessoa. */
const prazoTexto = (idioma: string, criadoEm: string) =>
  new Date(new Date(criadoEm).getTime() + PENDENTE_HORAS * 3600 * 1000)
    .toLocaleString(LOCALE_DATA[idioma] || 'en-GB', { timeZone: FUSO[idioma] || 'Europe/Tallinn', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const resumoPedido = (idioma: string, d: any) => ({
  tipo: TIPOS_NOMES[idioma]?.[d?.tipo] || d?.tipo || '',
  carro: [d?.veiculo?.marca, d?.veiculo?.modelo, d?.veiculo?.ano].filter(Boolean).join(' '),
});
const botao = (href: string, txt: string, cor: string, fundo: string) =>
  `<a href="${href}" style="display:inline-block;padding:14px 22px;border-radius:8px;background:${fundo};color:${cor};text-decoration:none;font-weight:bold;margin:6px 6px 6px 0;">${txt}</a>`;

// 1o e-mail (6 idiomas): botao para confirmar + o codigo (quem esta na tela do pedido
// digita; o codigo vai tambem no assunto, que aparece na notificacao do celular).
// Mostra so o tipo de servico e o carro (e-mail digitado errado: um estranho nao ve
// endereco, descricao nem telefone).
const TXT: Record<string, { assunto: string; ola: string; texto: string; confirmar: string; ou: string; validade: string; cancelar: string; ignore: string }> = {
  et: { assunto: 'Kinnita oma BipFixi päring (kood {c})', ola: 'Tere, {n}!', texto: 'Sinu päring pole veel töökodadele saadetud. Kinnita see nupuga:', confirmar: 'Kinnita ja saada päring', ou: 'Või sisesta BipFixi lehel see kood:', validade: 'Link ja kood kehtivad kuni {h}.', cancelar: 'Tühista päring', ignore: 'Kui sa päringut ei saatnud, ignoreeri seda kirja – ilma kinnituseta ei saadeta midagi ja andmed kustutatakse 24 tunni pärast.' },
  ru: { assunto: 'Подтвердите заявку BipFix (код {c})', ola: 'Здравствуйте, {n}!', texto: 'Ваша заявка ещё не отправлена автосервисам. Подтвердите её кнопкой:', confirmar: 'Подтвердить и отправить заявку', ou: 'Или введите этот код на странице BipFix:', validade: 'Ссылка и код действуют до {h}.', cancelar: 'Отменить заявку', ignore: 'Если вы не отправляли заявку, проигнорируйте это письмо – без подтверждения ничего не отправляется, а данные удаляются через 24 часа.' },
  en: { assunto: 'Confirm your BipFix request (code {c})', ola: 'Hello {n},', texto: 'Your request has not been sent to the repair shops yet. Confirm it with the button:', confirmar: 'Confirm and send the request', ou: 'Or enter this code on the BipFix page:', validade: 'The link and the code are valid until {h}.', cancelar: 'Cancel the request', ignore: 'If you did not send a request, ignore this e-mail – nothing is sent without confirmation and the data is deleted after 24 hours.' },
  it: { assunto: 'Conferma la tua richiesta BipFix (codice {c})', ola: 'Ciao {n},', texto: 'La tua richiesta non è ancora stata inviata alle officine. Confermala con il pulsante:', confirmar: 'Conferma e invia la richiesta', ou: 'Oppure inserisci questo codice nella pagina BipFix:', validade: 'Il link e il codice sono validi fino alle {h}.', cancelar: 'Annulla la richiesta', ignore: 'Se non hai inviato una richiesta, ignora questa e-mail: senza conferma non viene inviato nulla e i dati vengono cancellati dopo 24 ore.' },
  pt: { assunto: 'Confirme seu pedido na BipFix (código {c})', ola: 'Olá, {n}!', texto: 'Seu pedido ainda não foi enviado às oficinas. Confirme pelo botão:', confirmar: 'Confirmar e enviar o pedido', ou: 'Ou digite este código na página da BipFix:', validade: 'O link e o código valem até {h}.', cancelar: 'Cancelar o pedido', ignore: 'Se você não enviou um pedido, ignore este e-mail – sem confirmação nada é enviado e os dados são apagados em 24 horas.' },
  'pt-PT': { assunto: 'Confirme o seu pedido na BipFix (código {c})', ola: 'Olá, {n}!', texto: 'O seu pedido ainda não foi enviado às oficinas. Confirme-o no botão:', confirmar: 'Confirmar e enviar o pedido', ou: 'Ou introduza este código na página da BipFix:', validade: 'O link e o código são válidos até {h}.', cancelar: 'Cancelar o pedido', ignore: 'Se não enviou um pedido, ignore este e-mail – sem confirmação nada é enviado e os dados são apagados ao fim de 24 horas.' },
};

/** 1o e-mail e reenvio: botao (link) + codigo. `p` ja com o codigo_hash do `codigo`. */
export async function enviarConfirmacao(
  p: { id: string; email: string; nome: string; idioma: string | null; dados: any; created_at: string; codigo_hash: string },
  codigo: string,
): Promise<boolean> {
  const idioma = idiomaDoSite(p.idioma);
  const x = TXT[idioma] || TXT.en;
  const { tipo, carro } = resumoPedido(idioma, p.dados);
  const token = tokenLink(p);
  // codigo pedido pela pessoa: sai tambem para conta de teste (decisao A 28/11); o lembrete abaixo nao
  return enviarEmail({ codigo: true, para: p.email, assunto: x.assunto.replace('{c}', codigo), html: `
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
      <div style="background:#0c4a6e;color:white;padding:24px;border-radius:12px 12px 0 0;"><h1 style="margin:0;font-size:24px;">BipFix</h1></div>
      <div style="background:white;padding:24px;border:1px solid #e5e7eb;border-radius:0 0 12px 12px;">
        <p>${x.ola.replace('{n}', escapeHtml(p.nome))}</p>
        <p>${x.texto}</p>
        <p style="background:#f3f4f6;border-radius:8px;padding:12px 16px;"><strong>${escapeHtml(tipo)}</strong>${carro ? `<br>${escapeHtml(carro)}` : ''}</p>
        <p>${botao(urlConfirmacao(idioma, p.id, token), x.confirmar, '#ffffff', '#16a34a')}</p>
        <p style="margin-top:20px;">${x.ou}</p>
        <p style="font-size:36px;font-weight:bold;letter-spacing:8px;margin:12px 0 20px;color:#0c4a6e;">${codigo}</p>
        <p style="color:#6b7280;">${x.validade.replace('{h}', escapeHtml(prazoTexto(idioma, p.created_at)))}</p>
        <hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0;">
        <p style="font-size:12px;color:#9ca3af;">${x.ignore}</p>
        <p style="font-size:12px;"><a href="${urlConfirmacao(idioma, p.id, token, '&acao=cancelar')}" style="color:#6b7280;">${x.cancelar}</a></p>
      </div>
    </div>` });
}

/** Apaga pedidos nao confirmados com mais de 24 h: fotos, conta nao ativada e o registro. */
export async function limparPendentes(): Promise<number> {
  const limite = new Date(Date.now() - PENDENTE_HORAS * 3600 * 1000).toISOString();
  const { data: velhos } = await supabaseAdmin.from('pedidos_pendentes')
    .select('id, user_id, conta_nova, fotos').lt('created_at', limite).limit(200);
  for (const p of velhos || []) await apagarPendente(p);
  return (velhos || []).length;
}

/**
 * Pedido que ja saiu deste pendente (confirmado pelo link do e-mail, noutra aba ou aparelho):
 * quem digita o codigo ou pede outro depois ve "ja enviado" com o numero, nao "expirado"
 * (100178/100179, 03/12: a pessoa achou que falhou e mandou de novo). Devolve so id e numero.
 */
export async function pedidoJaEnviado(pendenteId: string, esperarMs = 0): Promise<{ jaEnviado: true; solicitacaoId: string; numero: number | null } | null> {
  // esperarMs: o outro toque (ou o link) pode estar gravando o pedido agora - o pendente ja
  // sumiu mas a solicitacao ainda nao existe; espera um pouco antes de dizer "expirado"
  const fim = Date.now() + esperarMs;
  for (;;) {
    const { data: sol } = await supabaseAdmin.from('solicitacoes').select('id, numero').eq('pendente_id', pendenteId).maybeSingle();
    if (sol) return { jaEnviado: true, solicitacaoId: sol.id, numero: (sol as any).numero ?? null };
    if (Date.now() >= fim) return null;
    await new Promise((r) => setTimeout(r, 300));
  }
}

export async function apagarPendente(p: { id: string; user_id: string; conta_nova: boolean; fotos: string[] | null }, manterConta = false) {
  if (p.fotos?.length) await supabaseAdmin.storage.from('damage-photos').remove(p.fotos);
  await supabaseAdmin.from('pedidos_pendentes').delete().eq('id', p.id);
  if (p.conta_nova && !manterConta) {
    // conta criada so para este pedido e nunca ativada (sem perfil): sai junto
    const { data: perfil } = await supabaseAdmin.from('profiles').select('id').eq('id', p.user_id).maybeSingle();
    if (!perfil) await supabaseAdmin.auth.admin.deleteUser(p.user_id).catch(() => {});
  }
}

/** Contagem anonima dos passos (sem IP, sem cookie). */
export async function contarEtapa(funil: string, etapa: string) {
  await supabaseAdmin.rpc('funil_incrementar', { p_funil: funil, p_etapa: etapa }).then(() => {}, () => {});
}

/**
 * Pedido ja reservado (linha apagada de pedidos_pendentes por quem confirmou):
 * ativa a conta nova ou confirma o e-mail da existente e publica o pedido para as
 * oficinas. Usado pelo codigo (/confirmar) e pelo link dos e-mails (/retomar).
 * Erro inesperado sobe (quem chamou devolve o pendente para a pessoa tentar de novo).
 */
export async function ativarEPublicar(p: Record<string, any>, via: 'codigo' | 'link'): Promise<{ id: string; numero: number | null } | { erro: 'SEM_ACESSO' | 'AVALIACAO_PENDENTE' }> {
  if (p.conta_nova) {
    const { data: u, error: eConf } = await supabaseAdmin.auth.admin.updateUserById(p.user_id, { email_confirm: true });
    if (eConf) throw new Error(eConf.message);
    const { error } = await supabaseAdmin.from('profiles').insert({
      id: p.user_id, tipo: 'cliente', nome: p.nome, email: p.email, telefone: p.telefone, idioma: p.idioma,
      termos_aceitos_em: p.termos_aceitos_em, termos_versao: p.termos_versao,
      // conta criada pelo pedido nasce sem senha (cadastro pela metade reaproveitado: tinha senha)
      senha_definida: !u?.user?.user_metadata?.sem_senha,
    });
    if (error && !/duplicate|unique/i.test(error.message)) throw new Error(error.message);
  } else {
    // conta desativada ou que deixou de ser cliente entre o envio e a confirmacao
    const { data: perfil } = await supabaseAdmin.from('profiles').select('tipo, ativo').eq('id', p.user_id).maybeSingle();
    if (perfil?.tipo !== 'cliente' || perfil.ativo === false) {
      await apagarPendente(p as any, true);
      return { erro: 'SEM_ACESSO' };
    }
    // avaliacao pendente ja e conferida antes de mandar o codigo; se surgiu
    // depois, o pedido volta para a pessoa avaliar e confirmar de novo
    const { data: avaliar } = await supabaseAdmin.rpc('tem_avaliacao_pendente', { p_cliente: p.user_id });
    if (avaliar === true) {
      await supabaseAdmin.from('pedidos_pendentes').insert(p).then(() => {}, () => {});
      return { erro: 'AVALIACAO_PENDENTE' };
    }
    // o codigo/link prova o e-mail: quem tinha cadastro sem confirmar passa a entrar
    const { data: u } = await supabaseAdmin.auth.admin.getUserById(p.user_id);
    if (u?.user && !u.user.email_confirmed_at) {
      const { error: eConf } = await supabaseAdmin.auth.admin.updateUserById(p.user_id, { email_confirm: true });
      if (eConf) throw new Error(eConf.message);
    }
    // telefone novo so pelo codigo (quem digitou esta com o aparelho): pelo link, quem
    // digitou o e-mail de outra pessoa plantaria o proprio numero no perfil dela (Fable 13/11).
    // Pelo codigo o numero digitado com "quero SMS" SUBSTITUI o do perfil (dono 15/11: antes era
    // descartado sem aviso quando o perfil ja tinha um; o SMS do pedido vai para o numero que a
    // pessoa acabou de digitar).
    if (p.telefone && via === 'codigo') await supabaseAdmin.from('profiles').update({ telefone: p.telefone }).eq('id', p.user_id);
  }
  const r = await criarPedido(p.user_id, p.dados as DadosPedido, p.fotos || [], p.id);
  await contarEtapa(`pedido_${p.origem}`, 'confirmado');
  await contarEtapa(`pedido_${p.origem}`, `confirmado_${via}`);
  return r;
}

// ---------------------------------------------------------------------------
// Lembrete (dono 06/11): quem nao confirmou recebe UM e-mail ~2 h depois com o
// mesmo link do 1o e-mail (confirmar ou cancelar na hora). O pedido continua
// guardado ate as 24 h. O e-mail mostra so o tipo de servico e o carro. Disparado
// pela tarefa de hora em hora.
export const LEMBRETE_HORAS = 2;
// link do lembrete antigo (ate 13/11 o token ficava em retomar_hash): vale so para o
// e-mail para onde foi enviado
export const hashRetomar = (token: string, email: string) => createHash('sha256').update(`retomar:${token}:${email.trim().toLowerCase()}`).digest('hex');

const TXT_LEMBRETE: Record<string, { assunto: string; ola: string; texto: string; prazo: string; confirmar: string; cancelar: string; ignore: string }> = {
  et: { assunto: 'Sinu päring pole veel töökodadeni jõudnud', ola: 'Tere, {n}!', texto: 'Alustasid BipFixis hinnapäringut, kuid pole seda veel kinnitanud, seega ei ole töökojad seda näinud:', prazo: 'Hoiame päringut kuni {h}. Seejärel kustutatakse see koos fotode ja aktiveerimata kontoga.', confirmar: 'Kinnita ja saada päring', cancelar: 'Tühista päring', ignore: 'Kui sa päringut ei alustanud, ignoreeri seda kirja – midagi ei saadeta ja andmed kustutatakse.' },
  ru: { assunto: 'Ваша заявка ещё не дошла до автосервисов', ola: 'Здравствуйте, {n}!', texto: 'Вы начали заявку на расчёт цены в BipFix, но ещё не подтвердили её, поэтому автосервисы её не видели:', prazo: 'Мы храним заявку до {h}. После этого она удаляется вместе с фото и неактивированным аккаунтом.', confirmar: 'Подтвердить и отправить заявку', cancelar: 'Отменить заявку', ignore: 'Если вы не начинали заявку, проигнорируйте это письмо – ничего не будет отправлено, а данные будут удалены.' },
  en: { assunto: 'Your request has not reached the repair shops yet', ola: 'Hello {n},', texto: 'You started a quote request on BipFix but have not confirmed it yet, so the repair shops have not seen it:', prazo: 'We keep the request until {h}. After that it is deleted together with the photos and the unactivated account.', confirmar: 'Confirm and send the request', cancelar: 'Cancel the request', ignore: 'If you did not start a request, ignore this e-mail – nothing is sent and the data is deleted.' },
  it: { assunto: 'La tua richiesta non è ancora arrivata alle officine', ola: 'Ciao {n},', texto: 'Hai iniziato una richiesta di preventivo su BipFix ma non l’hai ancora confermata, quindi le officine non l’hanno vista:', prazo: 'Conserviamo la richiesta fino alle {h}. Dopo viene cancellata insieme alle foto e all’account non attivato.', confirmar: 'Conferma e invia la richiesta', cancelar: 'Annulla la richiesta', ignore: 'Se non hai iniziato una richiesta, ignora questa e-mail: non viene inviato nulla e i dati vengono cancellati.' },
  pt: { assunto: 'Seu pedido ainda não chegou às oficinas', ola: 'Olá, {n}!', texto: 'Você começou um pedido de orçamento na BipFix, mas ainda não o confirmou, então as oficinas não o viram:', prazo: 'Guardamos o pedido até {h}. Depois disso ele é apagado junto com as fotos e a conta não ativada.', confirmar: 'Confirmar e enviar o pedido', cancelar: 'Cancelar o pedido', ignore: 'Se você não começou um pedido, ignore este e-mail – nada é enviado e os dados são apagados.' },
  'pt-PT': { assunto: 'O seu pedido ainda não chegou às oficinas', ola: 'Olá, {n}!', texto: 'Começou um pedido de orçamento na BipFix, mas ainda não o confirmou, por isso as oficinas não o viram:', prazo: 'Guardamos o pedido até {h}. Depois disso é apagado juntamente com as fotografias e a conta não ativada.', confirmar: 'Confirmar e enviar o pedido', cancelar: 'Cancelar o pedido', ignore: 'Se não começou um pedido, ignore este e-mail – nada é enviado e os dados são apagados.' },
};
/** Envia os lembretes devidos (pedidos com 2 h a 23 h, ainda sem lembrete). */
export async function enviarLembretes(): Promise<number> {
  const agora = Date.now();
  const { data: devidos } = await supabaseAdmin.from('pedidos_pendentes')
    .select('id, email, nome, idioma, dados, created_at, codigo_hash')
    .is('lembrete_enviado_em', null)
    .lt('created_at', new Date(agora - LEMBRETE_HORAS * 3600 * 1000).toISOString())
    .gt('created_at', new Date(agora - (PENDENTE_HORAS - 1) * 3600 * 1000).toISOString())
    .limit(100);
  let enviados = 0;
  for (const p of devidos || []) {
    // marca antes de enviar (so um lembrete, mesmo com duas tarefas ao mesmo tempo)
    const { data: marcado } = await supabaseAdmin.from('pedidos_pendentes')
      .update({ lembrete_enviado_em: new Date().toISOString() })
      .eq('id', p.id).is('lembrete_enviado_em', null).select('id');
    if (!marcado?.length) continue;
    if (await enviarLembrete(p)) { enviados++; await contarEtapa('pedido_lembrete', 'enviado'); }
  }
  return enviados;
}

async function enviarLembrete(p: { id: string; email: string; nome: string; idioma: string | null; dados: any; created_at: string; codigo_hash: string }): Promise<boolean> {
  const idioma = idiomaDoSite(p.idioma);
  const x = TXT_LEMBRETE[idioma] || TXT_LEMBRETE.en;
  const { tipo, carro } = resumoPedido(idioma, p.dados);
  // o mesmo link do 1o e-mail (HMAC do codigo atual); "o=l" so marca o funil do lembrete
  const token = tokenLink(p);
  return enviarEmail({ para: p.email, assunto: x.assunto, html: `
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
      <div style="background:#0c4a6e;color:white;padding:24px;border-radius:12px 12px 0 0;"><h1 style="margin:0;font-size:24px;">BipFix</h1></div>
      <div style="background:white;padding:24px;border:1px solid #e5e7eb;border-radius:0 0 12px 12px;">
        <p>${x.ola.replace('{n}', escapeHtml(p.nome))}</p>
        <p>${x.texto}</p>
        <p style="background:#f3f4f6;border-radius:8px;padding:12px 16px;"><strong>${escapeHtml(tipo)}</strong>${carro ? `<br>${escapeHtml(carro)}` : ''}</p>
        <p>${x.prazo.replace('{h}', escapeHtml(prazoTexto(idioma, p.created_at)))}</p>
        <p>${botao(urlConfirmacao(idioma, p.id, token, '&o=l'), x.confirmar, '#ffffff', '#16a34a')}${botao(urlConfirmacao(idioma, p.id, token, '&o=l&acao=cancelar'), x.cancelar, '#374151', '#e5e7eb')}</p>
        <hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0;">
        <p style="font-size:12px;color:#9ca3af;">${x.ignore}</p>
      </div>
    </div>` });
}
