-- 125: pedido "outro" nao vai mais para oficina especialista (dono 04/12).
-- Caso real: Nordic Autoglass (so vidros) recebeu pedidos de freio e bico injetor
-- salvos como "outro". Regra nova: "outro" vai para toda oficina, MENOS a que tem
-- todas as especialidades dentro de vidros / carroceria (colisao, funilaria,
-- pintura) / pneu e nao marcou "outro". Quem marcou "outro" sempre recebe; sem
-- especialidade continua recebendo tudo. Demais tipos sem mudanca.
-- So troca o corpo da funcao (mesma assinatura, IMMUTABLE, mesmas permissoes);
-- nenhuma tabela ou chave estrangeira muda. Igual a tipoCompativel em packages/shared.

CREATE OR REPLACE FUNCTION tipo_compativel(p_especialidades tipo_servico[], p_tipo tipo_servico)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT p_especialidades IS NULL OR cardinality(p_especialidades) = 0
      OR (p_tipo::text = 'outro'
          AND ('outro'::tipo_servico = ANY (p_especialidades)
               OR NOT (p_especialidades <@ ARRAY['vidros', 'colisao', 'funilaria', 'pintura', 'pneu']::tipo_servico[])))
      OR p_tipo = ANY (p_especialidades)
      OR (p_tipo::text IN ('colisao', 'funilaria', 'pintura')
          AND p_especialidades && ARRAY['colisao', 'funilaria', 'pintura']::tipo_servico[]);
$$;

COMMENT ON FUNCTION tipo_compativel(tipo_servico[], tipo_servico) IS
  'A oficina atende este tipo? Sem especialidade = tudo; outro = toda oficina, menos especialista (so vidros/carroceria/pneu) que nao marcou outro (125); colisao/funilaria/pintura = grupo carroceria; demais = a oficina precisa ter marcado o tipo. Igual a tipoCompativel em packages/shared.';
