-- 124: o MECANICO nao le o telefone/e-mail do motorista (pendencia 29/11, dono "fazer"). A tela ja escondia o botao
-- "ligar" do mecanico (72dde6e6, ligar so dona/admin), mas pela chave anon + login do mecanico o numero ainda vinha:
--   - contato_clientes() (086) -> oficina_ve_contato -> oficina_atende -> minhas_oficinas() (dona + TODA a equipe);
--     procurar_na_oficina (087) usa contato_clientes: segue junto;
--   - telefone_compartilhado (081): politica com minhas_oficinas();
--   - telefone_acidente() (074) -> oficina_pode_ligar_acidente -> minhas_oficinas();
--   - emergencias / emergencia_outro_veiculo (nome, e-mail, telefone dos dois motoristas) por pode_ver_emergencia ->
--     oficina_atende (o mecanico via a linha inteira do acidente do pedido aceito).
-- Agora o lado da oficina usa oficinas_gestao() (123: a DONA ou funcionario ATIVO que nao e mecanico). O motorista
-- (cliente_id/profile_id = auth.uid()) e o admin (eh_admin) ficam iguais.
-- NAO muda oficina_atende (usado para ver o pedido, endereco em solicitacoes_privado etc.: o mecanico continua vendo
-- o pedido/carro dele). As fotos do acidente seguem por pode_ver_foto_emergencia (inclui pode_ver_solicitacao).
-- O site/app nao le emergencias* pelo lado da oficina (so rotas com service role): sem efeito na tela da dona/admin.
-- Embeds: nenhuma FK nova (so funcoes e 1 politica) - sem risco de PGRST201.
-- Aditiva e idempotente (CREATE OR REPLACE, DROP POLICY IF EXISTS + CREATE). psql -v ON_ERROR_STOP=1 -f 124_...sql
-- Segura antes ou depois do build (nenhum codigo novo depende dela).
-- Rollback: oficina_pode_ligar_acidente e oficina_ve_contato com minhas_oficinas()/oficina_atende (074:43-59),
-- pode_ver_emergencia com oficina_atende (074:104-124), politica telefone_compartilhado_select da 081.
-- Residual (nao muda aqui): o numero que o motorista envia tambem vai como MENSAGEM na conversa (081) - o mecanico
-- ve a conversa do carro dele (121); o perfil do responsavel pelo pagamento (pode_ver_perfil, ramo pagador) segue
-- legivel pela equipe da conversa.
BEGIN;
SET LOCAL lock_timeout = '5s';

-- contato do cliente neste pedido: orcamento aceito de uma oficina que a pessoa GERE (dona/admin, nao mecanico)
CREATE OR REPLACE FUNCTION public.oficina_ve_contato(p_sol uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM orcamentos WHERE solicitacao_id = p_sol AND status = 'aceito' AND oficina_id IN (SELECT oficinas_gestao()));
$$;

-- acidente "podem me ligar": oficina avisada, so a dona/admin
CREATE OR REPLACE FUNCTION public.oficina_pode_ligar_acidente(p_em uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM emergencias e
    JOIN emergencia_oficinas_notificadas n ON n.emergencia_id = e.id
    WHERE e.id = p_em AND e.oficinas_podem_ligar AND n.oficina_id IN (SELECT oficinas_gestao())
  );
$$;

-- acidente: o dono, o outro motorista, o admin; oficina so se escolhida E a pessoa e dona/admin dela
CREATE OR REPLACE FUNCTION public.pode_ver_emergencia(p_em uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT eh_admin() OR EXISTS (
    SELECT 1 FROM emergencias e
    WHERE e.id = p_em AND (
      e.profile_id = auth.uid()
      OR EXISTS (
        SELECT 1 FROM emergencia_outro_veiculo o
        WHERE o.emergencia_id = e.id AND (
          o.profile_id = auth.uid()
          OR (o.email IS NOT NULL AND lower(o.email) = (SELECT lower(email) FROM profiles WHERE id = auth.uid()))
        )
      )
      OR (e.solicitacao_id IS NOT NULL AND oficina_ve_contato(e.solicitacao_id))
    )
  );
$function$;

-- numero que o motorista enviou a UMA oficina: o motorista, a dona/admin dela, o admin
DROP POLICY IF EXISTS telefone_compartilhado_select ON telefone_compartilhado;
CREATE POLICY telefone_compartilhado_select ON telefone_compartilhado FOR SELECT TO authenticated USING (
  cliente_id = auth.uid()
  OR oficina_id IN (SELECT oficinas_gestao())
  OR eh_admin()
);

NOTIFY pgrst, 'reload schema';
COMMIT;
