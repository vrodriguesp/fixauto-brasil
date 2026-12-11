-- 127: contador anonimo por oficina (dono 11/12; Documentos/Analises/Medicao_paginas_oficinas_2026-12-11.md
-- sec. 4). Quantas vezes a pagina publica da oficina abriu e quantos toques em Ligar, Maps, Pedir
-- orcamento, fotos...; e, na pagina do orcamento do motorista, Ver oficina / Mensagem / Aceitar /
-- Outra data / Recusar - por oficina e por dia. Mesmo molde do funil_contagem (073): so numeros
-- somados, sem IP, sem cookie, sem identificar ninguem. Grava so o servidor (/api/oficina-evento,
-- service role); o admin le pela rota /api/admin/oficina-eventos (service role, oficina_eventos_totais).
-- Aditiva e idempotente. UMA chave estrangeira so (oficinas): nada liga a profiles, para o PostgREST
-- nao ver um caminho novo oficinas<->profiles (incidente da 116). Nenhum embed existente muda.
-- Aplicar com psql -v ON_ERROR_STOP=1 -1 ANTES do restart do site (o site antigo nao usa a tabela;
-- o site novo sem a tabela so deixa de contar).

CREATE TABLE IF NOT EXISTS oficina_eventos_contagem (
  dia date NOT NULL,
  oficina_id uuid NOT NULL REFERENCES oficinas(id) ON DELETE CASCADE,
  evento text NOT NULL CHECK (length(evento) <= 30),
  total int NOT NULL DEFAULT 0,
  PRIMARY KEY (dia, oficina_id, evento)
);
-- leitura "ultimos 30 dias desta oficina" (admin)
CREATE INDEX IF NOT EXISTS oficina_eventos_contagem_oficina_idx ON oficina_eventos_contagem (oficina_id, dia);
-- so o servidor (service role) le e grava: sem nenhuma politica para os papeis publicos
ALTER TABLE oficina_eventos_contagem ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON oficina_eventos_contagem FROM anon, authenticated;

CREATE OR REPLACE FUNCTION oficina_evento_incrementar(p_oficina uuid, p_evento text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $$
  INSERT INTO oficina_eventos_contagem (dia, oficina_id, evento, total)
  VALUES ((now() AT TIME ZONE 'Europe/Tallinn')::date, p_oficina, left(p_evento, 30), 1)
  ON CONFLICT (dia, oficina_id, evento) DO UPDATE SET total = oficina_eventos_contagem.total + 1;
$$;
REVOKE ALL ON FUNCTION oficina_evento_incrementar(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION oficina_evento_incrementar(uuid, text) TO service_role;

-- Totais dos ultimos p_dias dias (contando hoje, dia de Tallinn) por oficina e evento - quadro do admin
-- e coluna da lista de oficinas. Somado no banco (a API devolve no maximo 1000 linhas).
CREATE OR REPLACE FUNCTION oficina_eventos_totais(p_oficinas uuid[], p_dias int DEFAULT 30)
RETURNS TABLE (oficina_id uuid, evento text, total bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT c.oficina_id, c.evento, sum(c.total)::bigint
  FROM oficina_eventos_contagem c
  WHERE c.oficina_id = ANY (p_oficinas)
    AND c.dia > (now() AT TIME ZONE 'Europe/Tallinn')::date - greatest(p_dias, 1)
  GROUP BY c.oficina_id, c.evento;
$$;
REVOKE ALL ON FUNCTION oficina_eventos_totais(uuid[], int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION oficina_eventos_totais(uuid[], int) TO service_role;

-- Fable 11/12: recarregar o cache do PostgREST para as funcoes novas aparecerem no rpc() (como 117/120/121/123/124)
NOTIFY pgrst, 'reload schema';
