// Dados para o smoke manual no emulador (Expo Go): oficina + pedido com analise IA. So banco LOCAL.
//   node etiquetas-ia-app-semear.mjs <apps/web/.env.local> criar|limpar
import fs from 'node:fs';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
const req = createRequire(import.meta.url);
const { createClient } = req('@supabase/supabase-js');
const env = Object.fromEntries(fs.readFileSync(process.argv[2], 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#'))
  .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]));
if (!/^http:\/\/(localhost|127\.0\.0\.1)/.test(env.NEXT_PUBLIC_SUPABASE_URL || '')) throw new Error('nao e o banco local');
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const ARQ = new URL('./etiquetas-ia-app-semear.json', import.meta.url);
if (process.argv[3] === 'limpar') {
  const c = JSON.parse(fs.readFileSync(ARQ, 'utf8'));
  const { data: orcs } = await sb.from('orcamentos').select('id').eq('solicitacao_id', c.sol);
  for (const x of orcs || []) for (const t of ['orcamento_itens', 'orcamento_disponibilidade', 'comissao_lancamento']) await sb.from(t).delete().eq('orcamento_id', x.id);
  for (const t of ['mensagens', 'analise_dano', 'pedido_vistos', 'notificacoes', 'orcamentos']) await sb.from(t).delete().eq('solicitacao_id', c.sol);
  await sb.from('solicitacoes').delete().eq('id', c.sol);
  await sb.from('oficinas').delete().eq('id', c.oficina);
  for (const u of c.usuarios) { await sb.from('notificacoes').delete().eq('profile_id', u); await sb.from('veiculos').delete().eq('profile_id', u); await sb.from('profiles').delete().eq('id', u); await sb.auth.admin.deleteUser(u); }
  fs.unlinkSync(ARQ); console.log('limpo'); process.exit(0);
}
const tag = crypto.randomBytes(3).toString('hex');
const senha = `Emu${tag}Senha9`;
const usuarios = [];
const conta = async (tipo, ap) => {
  const email = `etiq-emu-${ap}-${tag}@example.test`;
  const { data, error } = await sb.auth.admin.createUser({ email, password: senha, email_confirm: true });
  if (error) throw error; usuarios.push(data.user.id);
  const { error: e2 } = await sb.from('profiles').insert({ id: data.user.id, tipo, nome: `Emu ${ap}`, email, idioma: 'et', conta_teste: true, senha_definida: true, telefone: '+372 5000 0004', termos_aceitos_em: new Date().toISOString() });
  if (e2) throw e2; return { id: data.user.id, email };
};
const HORARIO = Object.fromEntries(['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'].map((k) => [k, { aberto: true, inicio: '08:00', fim: '18:00' }]));
const dona = await conta('oficina', 'dona');
const { data: of } = await sb.from('oficinas').insert({ profile_id: dona.id, nome_fantasia: `ETIQ Emu Töökoda ${tag}`, endereco: 'Pärnu mnt 10', cidade: 'Tallinn', estado: 'Harju', cep: '10148', pais: 'EE', latitude: 59.43, longitude: 24.75, ativa: true, raio_atendimento_km: 50, especialidades: ['funilaria'], horario_funcionamento: HORARIO }).select('id').single();
const cli = await conta('cliente', 'cliente');
const { data: v } = await sb.from('veiculos').insert({ profile_id: cli.id, fipe_tipo: 'cars', fipe_marca: 'Skoda', fipe_modelo: 'Octavia', fipe_ano: '2018', placa: `EM${tag.slice(0, 4).toUpperCase()}` }).select('id').single();
const { data: s } = await sb.from('solicitacoes').insert({ cliente_id: cli.id, veiculo_id: v.id, tipo: 'funilaria', descricao: `Esistange mõlkis ${tag}`, urgencia: 'media', latitude: 59.43, longitude: 24.75, endereco: 'Tallinn', status: 'aberta', pais: 'EE' }).select('id, numero').single();
await sb.from('analise_dano').insert({ solicitacao_id: s.id, resumo: 'Esistange mõlk ja kriimustused.', severidade: 'moderado', pecas_afetadas: ['Esistange', 'Parkimisandurite kinnitused', 'Udutule raam'], checklist_inspecao: ['Kontrolli andureid'], estimativa_custo: { min: 120, max: 180, pecas_min: 70, pecas_max: 100, mao_obra_min: 50, mao_obra_max: 80, horas_min: 1, horas_max: 2 }, confianca: 0.6, raw_response: { versao: 2, observacoes: ['Värvitoon.'], perguntas_sugeridas: ['Kas andurid töötavad?'] } });
fs.writeFileSync(ARQ, JSON.stringify({ usuarios, oficina: of.id, sol: s.id, email: dona.email, senha, numero: s.numero }));
console.log(JSON.stringify({ email: dona.email, senha, sol: s.id, numero: s.numero }));
