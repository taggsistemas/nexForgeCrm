# Rastreamento de atividades (30/10/2026)

Ferramenta da TAGG para investigar problemas: registra **toda requisição à API** do CRM e do portal master — quem, quando, em qual cliente/empresa, o que fez, de onde e com qual resultado.

## O que é registrado
- **Quem**: usuário identificado pela sessão (ou administrador TAGG no portal master). Sem sessão, guarda o e-mail informado (ex.: tentativa de login) como identificação.
- **Onde**: cliente (tenant), empresa, IP, navegador/aparelho.
- **O quê**: método e rota (IDs viram `:id`, os IDs reais ficam em "registros envolvidos"), ação em português (ex.: "Pedidos · Entrega"), tipo (consulta, alteração, login/sessão), filtros das consultas e **os dados enviados nas alterações**.
- **Resultado**: status HTTP, situação (concluído, negado, não encontrado, conflito, recusado, erro) e o código de recusa (ex.: `ACCESS_DENIED`, `ORDER_RULE_REJECTED:STATUS`), duração.
- **Nunca**: senhas, tokens, cookies, chaves ou assinaturas (mascarados como `[mascarado]`); arquivos/imagens em base64 viram só o tamanho; textos longos, listas e objetos profundos são truncados. Health checks não são registrados.

O registro é gravado depois que a resposta sai: não atrasa nem altera a requisição, e uma falha de gravação não afeta o usuário. É apenas acréscimo (nada é editado) e expira automaticamente após **365 dias** (índice TTL). Os históricos de cada módulo (auditorias de pedidos, chamados, OS etc.) continuam existindo e são complementares.

## Quem consulta
Somente a TAGG, no **portal master** (`/taggmaster` → Rastreamento), com a sessão master separada. Clientes e seus administradores não têm acesso.
Filtros: cliente, usuário (nome ou e-mail, inclusive tentativas de login), tipo, resultado, período (datas de São Paulo) e rota. "Detalhes" mostra a requisição completa (dados enviados com segredos mascarados, aparelho, empresa). "Exportar Excel" baixa até 2.000 registros do filtro.

API (sessão master): `GET /api/v1/taggmaster/trail?tenantId&user&kind&outcome&from&to&search&entityId&page`, `GET /api/v1/taggmaster/trail/:id`, `GET /api/v1/taggmaster/trail/tenants`.

## LGPD
O aviso de privacidade (versão 1.0) já informa o tratamento de "registros de acesso" para segurança. O prazo de 1 ano, a finalidade de suporte/investigação e o acesso restrito à TAGG devem constar do contrato com cada cliente; revisar com o jurídico antes de produção. Os registros contêm dados pessoais (nomes, e-mails, IPs e o conteúdo enviado) e seguem as mesmas regras de acesso e backup do banco.
