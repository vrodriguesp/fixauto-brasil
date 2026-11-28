// Teste da rota /api/pecas/foto (P4, 28/11 - fotos de peca do app SEM EXIF/GPS) e de lib/foto-peca.ts.
//  1. regras puras: destino, ids, caminho igual ao do site (publico oficinas/<of>/pecas/<cot>/ e
//     damage-photos pecas-mensagens/<cot>/<forn>/);
//  2. o tratamento tira o EXIF (com GPS) de um JPEG feito aqui;
//  3. a rota no banco LOCAL (handler chamado direto, sem subir o site): dona grava na pasta certa e o objeto gravado
//     nao tem EXIF; outra oficina -> 403; sem token -> 401; arquivo que nao e imagem -> FOTO_TIPO; 5a foto -> 409;
//     conversa: participante grava, quem nao participa -> 403. Pula a parte 3 se o banco local nao responder.
//   cd apps/web && npx tsx scripts/teste-foto-peca.ts      (le .env.local; so banco local)
import fs from 'node:fs';
import crypto from 'node:crypto';
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
  const i = l.indexOf('='); if (i > 0 && !l.startsWith('#')) process.env[l.slice(0, i).trim()] = l.slice(i + 1).trim().replace(/^"|"$/g, '');
}
if (!/localhost|127\.0\.0\.1/.test(process.env.NEXT_PUBLIC_SUPABASE_URL || '')) throw new Error('so no banco local');

import sharp from 'sharp';
import { createClient } from '@supabase/supabase-js';
import { NextRequest } from 'next/server';
import { caminhoFotoPeca, lerPedidoFotoPeca } from '../src/lib/foto-peca';
import { tratarImagem } from '../src/lib/imagem-servidor';
import { POST } from '../src/app/api/pecas/foto/route';

let falhas = 0;
const confere = (nome: string, ok: boolean, extra = '') => { if (!ok) falhas++; console.log(`${ok ? 'ok  ' : 'FALHA'} ${nome}${!ok && extra ? ' — ' + String(extra).slice(0, 300) : ''}`); };
const codigo = (f: () => unknown) => { try { f(); return 'ok'; } catch (e: any) { return e?.codigo || String(e); } };

(async () => {
  // ---------- 1. puras
  const U = '11111111-1111-4111-8111-111111111111', V = '22222222-2222-4222-8222-222222222222';
  confere('destino invalido', codigo(() => lerPedidoFotoPeca({ destino: 'x', cotacaoId: U })) === 'DADOS_INVALIDOS');
  confere('cotacao sem uuid', codigo(() => lerPedidoFotoPeca({ destino: 'cotacao', cotacaoId: '../x' })) === 'DADOS_INVALIDOS');
  confere('mensagem sem fornecedor', codigo(() => lerPedidoFotoPeca({ destino: 'mensagem', cotacaoId: U })) === 'DADOS_INVALIDOS');
  confere('mensagem com fornecedor', JSON.stringify(lerPedidoFotoPeca({ destino: 'mensagem', cotacaoId: U, fornecedorId: V })) === JSON.stringify({ destino: 'mensagem', cotacaoId: U, fornecedorId: V }));
  confere('caminho da cotacao = o do site', JSON.stringify(caminhoFotoPeca({ destino: 'cotacao', cotacaoId: U }, V, 0, 'abc')) === JSON.stringify({ bucket: 'publico', caminho: `oficinas/${V}/pecas/${U}/abc.jpg` }));
  confere('caminho da mensagem = o do site', JSON.stringify(caminhoFotoPeca({ destino: 'mensagem', cotacaoId: U, fornecedorId: V }, null, 123)) === JSON.stringify({ bucket: 'damage-photos', caminho: `pecas-mensagens/${U}/${V}/123.jpg` }));

  // ---------- 2. EXIF sai
  const comExif = await sharp({ create: { width: 64, height: 48, channels: 3, background: { r: 200, g: 30, b: 30 } } })
    .jpeg().withExif({ IFD0: { Make: 'Telefone', Copyright: 'teste' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '59/1 26/1 0/1', GPSLongitudeRef: 'E', GPSLongitude: '24/1 45/1 0/1' } }).toBuffer();
  const antes = await sharp(comExif).metadata();
  confere('foto de teste TEM exif', !!antes.exif && antes.exif.length > 0);
  const tratada = await tratarImagem(comExif);
  const depois = await sharp(tratada.buffer).metadata();
  confere('tratada: sem exif, JPEG', !depois.exif && depois.format === 'jpeg', JSON.stringify({ exif: !!depois.exif, f: depois.format }));

  // ---------- 3. rota no banco local
  const URL_SB = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const vivo = await fetch(`${URL_SB}/rest/v1/`, { headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY! } }).then((r) => r.status < 500).catch(() => false);
  if (!vivo) { console.log('PULADO 3: banco local fora do ar'); process.exit(falhas ? 1 : 0); }
  const sb = createClient(URL_SB, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const tag = crypto.randomBytes(3).toString('hex');
  const usuarios: string[] = []; const oficinas: string[] = []; const objetos: { bucket: string; caminho: string }[] = [];
  const conta = async (nome: string) => {
    const email = `foto-peca-${nome}-${tag}@example.test`; const senha = `Fp${tag}Senha9`;
    const { data } = await sb.auth.admin.createUser({ email, password: senha, email_confirm: true });
    usuarios.push(data.user!.id);
    await sb.from('profiles').insert({ id: data.user!.id, tipo: 'oficina', nome: `Teste ${nome}`, email, conta_teste: true });
    const { data: of } = await sb.from('oficinas').insert({ profile_id: data.user!.id, nome_fantasia: `Foto ${nome} ${tag}`, endereco: 'Rua 1', cidade: 'Tallinn', estado: 'Harju', cep: '10111', pais: 'EE', latitude: 59.43, longitude: 24.75, ativa: true, raio_atendimento_km: 50 }).select('id').single();
    oficinas.push(of!.id);
    const anon = createClient(URL_SB, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
    const { data: s } = await anon.auth.signInWithPassword({ email, password: senha });
    return { id: data.user!.id, oficinaId: of!.id as string, token: s.session!.access_token };
  };
  const enviar = async (token: string | null, campos: Record<string, string>, arquivo: Buffer | null = comExif, tipo = 'image/jpeg') => {
    const form = new FormData();
    if (arquivo) form.append('foto', new Blob([new Uint8Array(arquivo)], { type: tipo }), 'foto.jpg');
    for (const [k, v] of Object.entries(campos)) form.append(k, v);
    const req = new NextRequest('http://localhost/api/pecas/foto', { method: 'POST', body: form, headers: token ? { Authorization: `Bearer ${token}` } : {} });
    const r = await POST(req);
    return { status: r.status, j: await r.json().catch(() => ({})) as any };
  };
  try {
    const dona = await conta('dona');
    const outra = await conta('outra');
    const { data: cot, error: eCot } = await sb.from('cotacoes_pecas').insert({ oficina_id: dona.oficinaId, peca_descricao: `Farol ${tag}`, quantidade: 1 }).select('id').single();
    if (eCot) throw new Error(eCot.message);

    const r1 = await enviar(dona.token, { destino: 'cotacao', cotacaoId: cot!.id });
    const prefixo = `/storage/v1/object/public/publico/oficinas/${dona.oficinaId}/pecas/${cot!.id}/`;
    confere('3a dona grava a foto da cotacao na pasta do site', r1.status === 200 && String(r1.j.url).includes(prefixo), JSON.stringify(r1));
    if (r1.status === 200) {
      const caminho = decodeURIComponent(String(r1.j.url).split('/object/public/publico/')[1]);
      objetos.push({ bucket: 'publico', caminho });
      const { data: blob } = await sb.storage.from('publico').download(caminho);
      const meta = blob ? await sharp(Buffer.from(await blob.arrayBuffer())).metadata() : null;
      confere('3b objeto gravado sem EXIF/GPS', !!meta && !meta.exif && meta.format === 'jpeg', JSON.stringify({ exif: !!meta?.exif }));
    }
    const r2 = await enviar(outra.token, { destino: 'cotacao', cotacaoId: cot!.id });
    confere('3c outra oficina -> 403 (ou 404 sem ver a cotacao)', r2.status === 403 || r2.status === 404, JSON.stringify(r2));
    const r3 = await enviar(null, { destino: 'cotacao', cotacaoId: cot!.id });
    confere('3d sem token -> 401', r3.status === 401, JSON.stringify(r3));
    const r4 = await enviar(dona.token, { destino: 'cotacao', cotacaoId: cot!.id }, Buffer.from('nao sou uma imagem, sou texto puro'), 'application/octet-stream');
    confere('3e arquivo que nao e imagem -> FOTO_TIPO', r4.status === 400 && r4.j.codigo === 'FOTO_TIPO', JSON.stringify(r4));
    await sb.from('cotacoes_pecas').update({ fotos: ['a', 'b', 'c', 'd'] }).eq('id', cot!.id);
    const r5 = await enviar(dona.token, { destino: 'cotacao', cotacaoId: cot!.id });
    confere('3f 5a foto -> 409 FOTOS_MAX', r5.status === 409 && r5.j.codigo === 'FOTOS_MAX', JSON.stringify(r5));
    await sb.from('cotacoes_pecas').update({ fotos: [], status: 'fechada' }).eq('id', cot!.id);
    const r6 = await enviar(dona.token, { destino: 'cotacao', cotacaoId: cot!.id });
    confere('3g cotacao fechada -> 409 FOTO_STATUS', r6.status === 409 && r6.j.codigo === 'FOTO_STATUS', JSON.stringify(r6));

    // conversa: a fornecedora (outra) com ela mesma como fornecedor participa; um id qualquer nao
    const r7 = await enviar(outra.token, { destino: 'mensagem', cotacaoId: cot!.id, fornecedorId: outra.oficinaId });
    confere('3h participante grava a foto da conversa (damage-photos pecas-mensagens)', r7.status === 200 && String(r7.j.url).includes(`/damage-photos/pecas-mensagens/${cot!.id}/${outra.oficinaId}/`), JSON.stringify(r7));
    if (r7.status === 200) objetos.push({ bucket: 'damage-photos', caminho: decodeURIComponent(String(r7.j.url).split('/object/public/damage-photos/')[1]) });
    const r8 = await enviar(outra.token, { destino: 'mensagem', cotacaoId: cot!.id, fornecedorId: crypto.randomUUID() });
    confere('3i quem nao participa da conversa -> 403', r8.status === 403, JSON.stringify(r8));
    const r9 = await enviar(dona.token, { destino: 'mensagem', cotacaoId: cot!.id, fornecedorId: outra.oficinaId });
    confere('3j compradora grava na conversa com o fornecedor', r9.status === 200, JSON.stringify(r9));
    if (r9.status === 200) objetos.push({ bucket: 'damage-photos', caminho: decodeURIComponent(String(r9.j.url).split('/object/public/damage-photos/')[1]) });
  } finally {
    for (const o of objetos) await sb.storage.from(o.bucket).remove([o.caminho]).catch(() => {});
    if (oficinas.length) { await sb.from('cotacoes_pecas').delete().in('oficina_id', oficinas); await sb.from('oficinas').delete().in('id', oficinas); }
    for (const u of usuarios) { await sb.from('profiles').delete().eq('id', u); await sb.auth.admin.deleteUser(u).catch(() => {}); }
  }
  console.log(falhas ? `\n${falhas} FALHA(S)` : '\ntudo ok');
  process.exit(falhas ? 1 : 0);
})();
