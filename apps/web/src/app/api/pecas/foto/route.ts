import { NextRequest, NextResponse } from 'next/server';
import { getSessionUserId } from '@/lib/api-auth';
import { ErroValidacao, validarImagens } from '@/lib/validacao';
import { dentroDoLimite } from '@/lib/rate-limit';
import { FOTOS_PECA_POR_HORA, clienteDoUsuario, gravarFotoPeca, lerPedidoFotoPeca } from '@/lib/foto-peca';

export const dynamic = 'force-dynamic';

// Foto de peca do APP da oficina (P4, 28/11): tira EXIF/GPS no servidor antes de gravar (regras em lib/foto-peca.ts).
// POST multipart { foto: File, destino: 'cotacao' | 'mensagem', cotacaoId, fornecedorId? } com Authorization: Bearer
//   -> { url }  (o app grava a url em cotacoes_pecas.fotos ou na mensagem, com a propria sessao, como o site)
// Desde 28/11 (OS2) o SITE tambem envia por aqui (lib/foto-peca-envio.ts, Bearer da sessao do navegador).
// So com o token (Bearer): o envio ao storage usa a sessao de quem chama (as politicas de storage do site valem).
const STATUS_DO_ERRO: Record<string, number> = { NAO_ENCONTRADO: 404, SEM_ACESSO: 403, FOTO_STATUS: 409, FOTOS_MAX: 409 };

export async function POST(req: NextRequest) {
  const auth = req.headers.get('authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice('Bearer '.length) : '';
  const userId = token ? await getSessionUserId(req) : null;
  if (!userId) return NextResponse.json({ error: 'Não autenticado', codigo: 'NAO_AUTENTICADO' }, { status: 401 });
  try {
    const form = await req.formData();
    const pedido = lerPedidoFotoPeca({ destino: form.get('destino'), cotacaoId: form.get('cotacaoId'), fornecedorId: form.get('fornecedorId') });
    const [foto] = validarImagens(form.getAll('foto').filter((f): f is File => f instanceof File), 1, 'FOTOS_MAX', { tipoPelosBytes: true });
    if (!foto) throw new ErroValidacao('nenhuma foto', 'CAMPO_OBRIGATORIO');
    if (!dentroDoLimite(`fotos-peca:${userId}`, FOTOS_PECA_POR_HORA, 3600e3)) return NextResponse.json({ error: 'Muitas tentativas', codigo: 'RATE_LIMIT' }, { status: 429 });
    const r = await gravarFotoPeca(clienteDoUsuario(token), userId, pedido, Buffer.from(await foto.arrayBuffer()));
    return NextResponse.json({ url: r.url });
  } catch (e) {
    if (e instanceof ErroValidacao) return NextResponse.json({ error: e.message, codigo: e.codigo }, { status: STATUS_DO_ERRO[e.codigo] || 400 });
    console.error('[pecas-foto]', e);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}
