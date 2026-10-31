# Filiais (30/10/2026)

Cada cliente (tenant) pode ter várias **filiais**: são as empresas do cliente. Cada filial tem seus próprios cadastros, carteira, catálogo e preços, estoque, pedidos, compras, chamados, OS e dados da empresa (CNPJ, endereço e logotipo usados nos PDFs).

## Cadastro (Configurações → Filiais)
Somente o administrador (`company:manage`) cria, renomeia, desativa e reativa filiais. Na criação, pode copiar o catálogo (produtos com os mesmos códigos, kits com componentes remapeados, sequência de códigos, custo) e a tabela geral de preços de outra filial; as demais tabelas (por cliente, vendedor, região, equipe) não são copiadas porque dependem de cadastros da filial de origem. A nova filial é vinculada ao dono e aos administradores. A última filial ativa não pode ser desativada; desativar não apaga nada — ninguém acessa a filial até reativá-la.

## Quem vê o quê
- **Perfis operacionais** (vendedor, técnico, coordenação técnica, administrativo de vendas, financeiro, almoxarifado, auditoria) ficam em **uma única filial** e não veem as demais: toda consulta e alteração exige a filial na lista de vínculos do usuário, conferida no servidor a cada requisição.
- **Gerencial, Supervisor, Direção e Administrador** podem acompanhar várias filiais marcadas no cadastro do usuário; o supervisor continua limitado à própria equipe dentro de cada filial.
- **Visão consolidada**: o administrador ativa no cadastro do gestor (só para os quatro perfis acima). O dono do cliente sempre tem. Sem ela, o gestor alterna entre as filiais, mas não vê o comparativo.
- Trocar as filiais ou a visão consolidada de um usuário encerra as sessões dele.

## Filial ativa
Quem tem mais de uma filial escolhe a **Filial** no topo; todos os módulos passam a mostrar só os dados dela (a escolha é lembrada neste navegador). Usuários de uma filial só não veem o seletor. O offline usa a filial ativa, mas só troca de filial depois de enviar os registros pendentes da anterior.

## Resultado das filiais (Gestão)
- **Consolidado** (`branch:consolidated`): por mês (até 24 meses), para cada filial que o gestor pode ver: faturado (notas lançadas), custo dos produtos (custo congelado no pedido, proporcional ao faturado), margem bruta, despesas, **resultado (lucro ou prejuízo)**, pedidos confirmados, a faturar, compras recebidas e estoque a custo, com total, gráficos e Excel. Pedidos sem custo em todos os itens não recebem custo inventado ("custo incompleto"). Sem `cost:read` (ex.: supervisor), custo, margem, resultado e estoque não são exibidos. Os números são da filial inteira, não só da equipe do supervisor.
- **Despesas** (`expense:read`/`expense:write` — Financeiro e Gerencial lançam; Direção consulta): por filial ativa e mês de competência, com categoria, descrição e valor; edição com versão e remoção por arquivamento auditado.

API: `GET/POST /api/v1/branches`, `PATCH /api/v1/branches/:id`, `GET /api/v1/branches/consolidated?from=YYYY-MM&to=YYYY-MM`, `/api/v1/companies/:companyId/expenses` (GET, POST, PATCH /:id, POST /:id/archive).
