-- 128: pergunta de 1 toque "Ja resolveu o carro?" (dono 11/12, proposta 1b de
-- Documentos/Analises/Conversao_agendamento_2026-12-10.md). Feita SO dentro do que ja existe: o e-mail
-- "venceram" (lembretes ao motorista, 115) e o cancelamento do pedido pelo motorista (078).
-- Quatro respostas: marquei com uma oficina do BipFix / fui a outra oficina / ainda nao / so queria saber o preco.
-- Uma linha por pedido: a ultima resposta vale (upsert). Nada pessoal alem do pedido, da resposta e da hora.
-- Grava so o servidor (service role): /api/resolveu (token do e-mail de lembrete, sem login) e
-- /api/solicitacoes/[id]/cancelar (motorista logado, dono do pedido). O admin le pela rota /api/admin/resolveu.
-- Aditiva e idempotente. UMA chave estrangeira so (solicitacoes): nada liga a profiles nem a oficinas, para o
-- PostgREST nao ver caminho novo entre tabelas que ja tem embed (incidente da 116).
-- Aplicar com psql -v ON_ERROR_STOP=1 -1 ANTES do restart do site (o site antigo nao usa a tabela;
-- o site novo sem a tabela so deixa de gravar a resposta - o cancelamento continua funcionando).

CREATE TABLE IF NOT EXISTS pedido_resolveu (
  solicitacao_id uuid PRIMARY KEY REFERENCES solicitacoes(id) ON DELETE CASCADE,
  resposta text NOT NULL CHECK (resposta IN ('oficina_bipfix', 'outra_oficina', 'ainda_nao', 'so_preco')),
  origem text NOT NULL CHECK (origem IN ('email', 'cancelamento')),
  -- true = gravada pela pagina ao abrir o link do e-mail (o toque foi no e-mail); false = toque na pagina ou no cancelamento
  automatica boolean NOT NULL DEFAULT false,
  respondido_em timestamptz NOT NULL DEFAULT now()
);
-- banco local que recebeu a 1.a versao desta migracao (sem a coluna): acrescenta
ALTER TABLE pedido_resolveu ADD COLUMN IF NOT EXISTS automatica boolean NOT NULL DEFAULT false;
-- contagem do admin por periodo
CREATE INDEX IF NOT EXISTS pedido_resolveu_respondido_idx ON pedido_resolveu (respondido_em);
-- so o servidor (service role) le e grava: RLS ligada e nenhuma politica para os papeis publicos
ALTER TABLE pedido_resolveu ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON pedido_resolveu FROM anon, authenticated;

NOTIFY pgrst, 'reload schema';
