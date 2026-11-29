-- 122: passagem do APP para o SITE ja logado (decisao do dono 29/11: o botao "Vaata ajakava tahvlil / Ver no quadro"
-- do Hoje e do servico fica, mas abre o quadro do site SEM segundo login).
--
-- Token de uso unico, ~60 s, preso ao usuario e a um caminho /oficina/* (lista fechada na rota). So o HASH fica no
-- banco. O app pede (POST /api/sessao-site, Bearer); o site gasta (POST /api/sessao-site/usar, chamado pela pagina
-- /entrar-app que le o token do #fragmento - nunca vai ao servidor na URL, nem a logs, nem ao Referer) e grava o
-- login nos cookies; depois troca a URL por uma limpa. Vencido/usado/invalido -> a pagina vai ao destino e o
-- middleware pede login com volta (link nunca morre).
--
-- Aditiva e idempotente (pode rodar 2x). Transacao unica: psql -v ON_ERROR_STOP=1 -1 -f 122_sessao_site_app.sql
-- Embeds: a unica FK e para auth.users (fora do schema public exposto): nenhuma relacao nova entre tabelas do
-- PostgREST - sem risco de PGRST201. Segura antes do build (nada no ar le esta tabela).
-- Rollback: DROP FUNCTION IF EXISTS sessao_site_usar(text); DROP TABLE IF EXISTS sessoes_site_app;

CREATE TABLE IF NOT EXISTS sessoes_site_app (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  destino text NOT NULL CHECK (destino ~ '^/oficina(/|\?|$)' AND char_length(destino) <= 300),
  expira_em timestamptz NOT NULL,
  usado_em timestamptz,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sessoes_site_app_expira_idx ON sessoes_site_app (expira_em);
CREATE INDEX IF NOT EXISTS sessoes_site_app_user_idx ON sessoes_site_app (user_id, criado_em DESC);
-- so o servidor (service role) le e escreve: RLS ligada e nenhuma politica
ALTER TABLE sessoes_site_app ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sessoes_site_app FROM anon, authenticated;

-- Gasta o token num passo so (dois toques/abas ao mesmo tempo entram uma vez): devolve usuario e destino se ainda
-- valia; nada se ja usado, vencido ou inexistente.
CREATE OR REPLACE FUNCTION sessao_site_usar(p_hash text) RETURNS TABLE (user_id uuid, destino text)
LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $$
  UPDATE sessoes_site_app s SET usado_em = now()
   WHERE s.token_hash = p_hash AND s.usado_em IS NULL AND s.expira_em > now()
  RETURNING s.user_id, s.destino;
$$;
REVOKE ALL ON FUNCTION sessao_site_usar(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION sessao_site_usar(text) TO service_role;
