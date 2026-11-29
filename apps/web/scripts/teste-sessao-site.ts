// Passagem do app para o site ja logado (dono 29/11; migracao 122) - regras puras.
//   cd apps/web && npx tsx scripts/teste-sessao-site.ts
import { destinoPermitido, destinoDoCargo, contaPodeEntrar, TOKEN_SESSAO_SITE, VALIDADE_SESSAO_SITE_S } from '../src/lib/sessao-site-regras';
import { tokenAleatorio } from '../src/lib/segredos';
import crypto from 'node:crypto';

let total = 0, falhas = 0;
const ok = (nome: string, c: unknown, extra?: unknown) => { total++; if (!c) falhas++; console.log(`${c ? 'ok  ' : 'FALHA'} ${nome}${c || extra === undefined ? '' : ` -> ${JSON.stringify(extra)}`}`); };

// destino: so /oficina/*
for (const d of ['/oficina/agenda?vista=quadro', '/oficina/agenda?vista=quadro&ev=3f1c2d4e-1111-2222-3333-444455556666', '/oficina/hoje', '/oficina', '/oficina/pedidos/abc-123']) {
  ok(`destino aceito: ${d}`, destinoPermitido(d) === d);
}
for (const d of ['/cliente/dashboard', '/admin', '//evil.com/oficina', 'https://evil.com/oficina/agenda', '/oficina/../admin', '/oficina/%2e%2e/admin',
  '/oficina\\..\\admin', '/oficinas/x', '/oficina-falsa', '/ee/et/oficina/agenda', '/oficina/agenda#x', '/oficina/agenda?x=<script>', '/oficina/a b',
  '/oficina//evil.com', '/oficina@evil.com', '', null, 42, `/oficina/${'a'.repeat(400)}`, '/oficina/agenda?vista=quadro\n']) {
  ok(`destino recusado: ${JSON.stringify(d)?.slice(0, 50)}`, destinoPermitido(d) === null);
}

// cargo
ok('mecanico: agenda e hoje ficam', destinoDoCargo('/oficina/agenda?vista=quadro', 'mecanico') === '/oficina/agenda?vista=quadro' && destinoDoCargo('/oficina/hoje', 'mecanico') === '/oficina/hoje');
ok('mecanico: pedidos/pecas/equipe -> hoje', ['/oficina/pedidos/1', '/oficina/pecas', '/oficina/equipe', '/oficina/agendamentos'].every((d) => destinoDoCargo(d, 'mecanico') === '/oficina/hoje'));
ok('dona e admin: destino igual', destinoDoCargo('/oficina/pecas', 'dona') === '/oficina/pecas' && destinoDoCargo('/oficina/pecas', 'admin') === '/oficina/pecas');

// conta
const oficina = { tipo: 'oficina', ativo: true };
ok('dona de oficina ativa', JSON.stringify(contaPodeEntrar({ perfil: oficina, donaDeOficinaAtiva: true, funcionarioAtivo: null })) === '{"ok":true,"cargo":"dona"}');
ok('funcionario admin', JSON.stringify(contaPodeEntrar({ perfil: oficina, donaDeOficinaAtiva: false, funcionarioAtivo: { cargo: 'admin' } })) === '{"ok":true,"cargo":"admin"}');
ok('funcionario mecanico', JSON.stringify(contaPodeEntrar({ perfil: oficina, donaDeOficinaAtiva: false, funcionarioAtivo: { cargo: 'mecanico' } })) === '{"ok":true,"cargo":"mecanico"}');
ok('motorista recusado', contaPodeEntrar({ perfil: { tipo: 'cliente', ativo: true }, donaDeOficinaAtiva: false, funcionarioAtivo: null }).ok === false);
ok('funcionario desativado (sem linha ativa) recusado', JSON.stringify(contaPodeEntrar({ perfil: oficina, donaDeOficinaAtiva: false, funcionarioAtivo: null })) === '{"ok":false,"motivo":"SEM_OFICINA"}');
ok('conta inativa recusada mesmo sendo dona', JSON.stringify(contaPodeEntrar({ perfil: { tipo: 'oficina', ativo: false }, donaDeOficinaAtiva: true, funcionarioAtivo: null })) === '{"ok":false,"motivo":"CONTA_INATIVA"}');
ok('sem perfil recusado', contaPodeEntrar({ perfil: null, donaDeOficinaAtiva: true, funcionarioAtivo: null }).ok === false);

// token
const tk = tokenAleatorio();
ok('token de 256 bits no formato aceito', TOKEN_SESSAO_SITE.test(tk) && Buffer.from(tk, 'base64url').length === 32);
ok('formato recusa curto/sinais', !TOKEN_SESSAO_SITE.test(tk.slice(1)) && !TOKEN_SESSAO_SITE.test(`${tk.slice(1)}=`) && !TOKEN_SESSAO_SITE.test(''));
ok('validade ~60 s', VALIDADE_SESSAO_SITE_S === 60);
// hash com prefixo proprio (lib/sessao-site.ts): o mesmo token nao vira hash de outro mecanismo
const h = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
ok('hash com prefixo diferente do link de acesso', h(`sessao-site:${tk}`) !== h(`acesso:${tk}`) && h(`sessao-site:${tk}`) !== h(tk));

console.log(`\n${total - falhas}/${total} ${falhas ? `FALHAS: ${falhas}` : 'TUDO OK'}`);
process.exit(falhas ? 1 : 0);
