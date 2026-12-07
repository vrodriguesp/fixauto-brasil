// Link curto do SMS bipfix.com/s/<chave> (apps/web/src/app/s/[c]/route.ts, lib/chave-sms.ts do site) aberto pelo
// app (App Links / Universal Links, 07/12; tela app/s/[chave].tsx). Regras puras, sem React Native (testadas no node
// por scripts/teste-link-sms.ts): o que a tela mostra a partir das respostas de POST /api/link-acesso.
//   'ver'    -> resumo (numero e carro; motorista SEM o nome, telefone nao verificado). NAO gasta a chave.
//   'entrar' -> gasta a chave (uso unico) e devolve o login de uso unico (tokenHash), como no site.
//   'codigo' -> chave usada/vencida: codigo de login para o e-mail da conta do link (podeCodigo da API).
// Espelho do formato: CHAVE_SMS em apps/web/src/lib/chave-sms.ts (10 caracteres, sem 0/O/1/I/l/o/i).
export const CHAVE_SMS = /^[2-9A-HJ-NP-Za-hjkmnp-z]{10}$/;

/** tela do app para o pedido: oficina -> formulario do orcamento; motorista -> o pedido dele (como o /r/) */
export const rotaDoPedido = (oficina: boolean, solicitacaoId: string) => (oficina ? `/orcamento/${solicitacaoId}` : `/solicitacao/${solicitacaoId}`);

export type Resposta = { status: number; d: any } | null;

export type EstadoVer =
  | { tipo: 'ir'; rota: string }
  | { tipo: 'motorista'; numero: number | null; carro: string | null; solicitacaoId: string }
  | { tipo: 'oficina'; nome: string; numero: number | null; detalhe: string; jaOrcou: boolean; solicitacaoId: string }
  | { tipo: 'fechado'; numero: number | null; oficina: true }
  | { tipo: 'invalido'; podeCodigo: boolean; oficina: boolean; solicitacaoId: string | null }
  | { tipo: 'semRede' };

/** resposta do 'ver' -> o que a tela mostra (mesmas decisoes de components/pedido/VerPedido.tsx do site) */
export function estadoDoVer(r: Resposta): EstadoVer {
  if (!r) return { tipo: 'semRede' };
  const d = r.d || {};
  const oficina = d.finalidade === 'oficina';
  const id: string | null = typeof d.solicitacaoId === 'string' ? d.solicitacaoId : null;
  // ja esta logado no app como o dono do link: direto ao pedido, a chave fica intacta
  if (d.jaLogado && id) return { tipo: 'ir', rota: rotaDoPedido(oficina, id) };
  const ok = r.status >= 200 && r.status < 300;
  if (!ok || !id) return { tipo: 'invalido', podeCodigo: !!d.podeCodigo, oficina, solicitacaoId: id };
  if (oficina) {
    if (d.aberto === false) return { tipo: 'fechado', numero: d.numero ?? null, oficina: true };
    const detalhe = [d.tipoNome, d.carro, d.cidade].filter(Boolean).join(' · ');
    return { tipo: 'oficina', nome: d.oficina?.nome || '', numero: d.numero ?? null, detalhe, jaOrcou: !!d.jaOrcou, solicitacaoId: id };
  }
  return { tipo: 'motorista', numero: d.numero ?? null, carro: d.carro ?? null, solicitacaoId: id };
}

export type EstadoEntrar =
  | { tipo: 'ir'; rota: string }
  | { tipo: 'login'; tokenHash: string; rota: string; senhaDefinida: boolean }
  | { tipo: 'fechado' }
  | { tipo: 'invalido'; podeCodigo: boolean }
  | { tipo: 'erro'; status: number; codigo?: string };

/** resposta do 'entrar' (o toque em "Vaata pakkumist" / "Ava paring") */
export function estadoDoEntrar(r: Resposta, oficinaTela: boolean): EstadoEntrar {
  if (!r) return { tipo: 'erro', status: 0 };
  const d = r.d || {};
  const oficina = d.finalidade === 'oficina' || oficinaTela;
  const id: string | null = typeof d.solicitacaoId === 'string' ? d.solicitacaoId : null;
  if (d.jaLogado && id) return { tipo: 'ir', rota: rotaDoPedido(oficina, id) };
  const ok = r.status >= 200 && r.status < 300;
  if (ok && typeof d.tokenHash === 'string' && d.tokenHash && id) {
    return { tipo: 'login', tokenHash: d.tokenHash, rota: rotaDoPedido(oficina, id), senhaDefinida: d.senhaDefinida !== false };
  }
  if (d.codigo === 'PEDIDO_FECHADO') return { tipo: 'fechado' };
  if (r.status === 410 || r.status === 403) return { tipo: 'invalido', podeCodigo: !!d.podeCodigo };
  return { tipo: 'erro', status: r.status, codigo: d.codigo };
}

/** depois de entrar: sem senha ainda, "crie a sua senha" antes (como o pedido sem conta e o site) */
export const destinoDepoisDoLogin = (rota: string, senhaDefinida: boolean | undefined) =>
  senhaDefinida === false ? { pathname: '/criar-senha', params: { voltar: rota } } : rota;
