-- 123: o MECANICO nao le orcamentos (precos, itens, datas oferecidas) nem a agenda dos carros de outros (revisao Fable
-- 29/11, M-1; decisao do dono: o mecanico nao ve precos/orcamentos e so ve os carros dele). Antes so as telas e as
-- rotas barravam; pela chave anon + login do mecanico, GET /rest/v1/orcamentos?select=* trazia tudo da oficina.
--  - oficinas_gestao(): oficinas de que a pessoa e DONA ou funcionaria ATIVA que nao e mecanico (admin).
--  - pode_ver_orcamento + orcamentos_select: minhas_oficinas() -> oficinas_gestao() (dona/admin iguais; cliente igual).
--    orcamento_itens e orcamento_disponibilidade usam pode_ver_orcamento: seguem juntos.
--  - orcamento_revisoes_select: o mecanico so ve as propostas de DATA (tipo 'data', sem preco) da oficina - o Hoje
--    dele mostra "data nao confirmada"; as de valor/itens nao.
--  - agenda_select_funcionario: cargo <> 'mecanico' OR o carro e dele (funcionario_id).
-- Funcoes SECURITY DEFINER (conversa_aberta, pode_ver_solicitacao, equipe_ve_conversa...) leem as tabelas sem RLS:
-- nao mudam. Embeds: nenhuma FK nova (so funcao e politicas) - sem risco de PGRST201.
-- Aditiva e idempotente (CREATE OR REPLACE, DROP POLICY IF EXISTS + CREATE). psql -v ON_ERROR_STOP=1 -f 123_...sql
-- Segura antes do build (o codigo novo so troca a leitura dos postos ocupados no app para posto_ocupacoes).
-- Rollback: orcamentos_select / orcamento_revisoes_select / agenda_select_funcionario com minhas_oficinas() de volta
-- (corpos em 028/049/010) e pode_ver_orcamento com minhas_oficinas() (028:80-87); a funcao nova pode ficar.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.oficinas_gestao()
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT id FROM oficinas WHERE profile_id = auth.uid()
  UNION
  SELECT oficina_id FROM funcionarios WHERE profile_id = auth.uid() AND ativo AND cargo <> 'mecanico';
$function$;
REVOKE ALL ON FUNCTION public.oficinas_gestao() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.oficinas_gestao() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.pode_ver_orcamento(p_orc uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT eh_admin() OR EXISTS (
    SELECT 1 FROM orcamentos o
    JOIN solicitacoes s ON s.id = o.solicitacao_id
    WHERE o.id = p_orc AND (o.oficina_id IN (SELECT oficinas_gestao()) OR s.cliente_id = auth.uid())
  );
$function$;

DROP POLICY IF EXISTS orcamentos_select ON orcamentos;
CREATE POLICY orcamentos_select ON orcamentos FOR SELECT
  USING (oficina_id IN (SELECT oficinas_gestao()) OR pode_ver_orcamento(id));

DROP POLICY IF EXISTS orcamento_revisoes_select ON orcamento_revisoes;
CREATE POLICY orcamento_revisoes_select ON orcamento_revisoes FOR SELECT TO authenticated
  USING (
    eh_admin()
    OR oficina_id IN (SELECT oficinas_gestao())
    OR (tipo = 'data' AND oficina_id IN (SELECT minhas_oficinas()))
    OR EXISTS (SELECT 1 FROM solicitacoes s WHERE s.id = orcamento_revisoes.solicitacao_id AND s.cliente_id = auth.uid())
  );

DROP POLICY IF EXISTS agenda_select_funcionario ON agenda;
CREATE POLICY agenda_select_funcionario ON agenda FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM funcionarios f
     WHERE f.oficina_id = agenda.oficina_id AND f.profile_id = auth.uid() AND f.ativo = true
       AND (f.cargo <> 'mecanico' OR agenda.funcionario_id = f.id)));

NOTIFY pgrst, 'reload schema';
COMMIT;
