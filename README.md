# LexIntegra

Plataforma para **vender e acompanhar serviços jurídicos para empresas**, com
marca própria, separada do escritório que presta os serviços. O cliente conhece
o catálogo depois de um cadastro inicial, compra pelo checkout (PIX ou cartão,
em até 12x), recebe o acesso por e-mail e acompanha cada pedido até a entrega.
O escritório distribui os pedidos aos advogados, que entregam o trabalho pela
própria área.

Está em produção em **https://lexintegra.com.br**:

- **pagamento real** (AbacatePay, PIX e cartão) desde 01/11/2026;
- **salas do Microsoft Teams** criadas pela plataforma desde 02/11/2026;
- **e-mails** pelo domínio próprio (Resend).

O que ainda está aberto fica numa lista só: o [`CHECKLIST.md`](CHECKLIST.md).

---

## Sumário

- [Quem usa e o que cada um faz](#quem-usa-e-o-que-cada-um-faz)
- [O caminho de uma compra](#o-caminho-de-uma-compra)
- [Arquitetura](#arquitetura)
- [Tecnologias](#tecnologias)
- [Organização do repositório](#organização-do-repositório)
- [Princípios que o código segue](#princípios-que-o-código-segue)
- [Segurança e LGPD](#segurança-e-lgpd)
- [Rodar na sua máquina](#rodar-na-sua-máquina)
- [Testes e qualidade](#testes-e-qualidade)
- [Do push à produção](#do-push-à-produção)
- [Operação e observabilidade](#operação-e-observabilidade)
- [Documentação](#documentação)
- [Como contribuir](#como-contribuir)

---

## Quem usa e o que cada um faz

| Perfil | Como entra | O que faz |
|---|---|---|
| **Visitante** | Sem login | Vê a página inicial e faz o **cadastro inicial** (nome, e-mail e telefone), que libera o catálogo de serviços |
| **Cliente** | Conta criada na primeira compra; define a senha pelo link do e-mail | Compra serviços, preenche a **ficha de cada pedido**, envia arquivos de apoio e observações, marca e remarca **reuniões**, baixa os documentos, pede **revisão** ou confirma a entrega, cancela enquanto o trabalho não começou |
| **Advogado** | Acesso criado pelo administrador; não há autocadastro | Vê só as demandas **distribuídas a ele**, publica os horários de atendimento, acompanha a agenda, envia os documentos e é avisado das mensagens novas do cliente |
| **Administrador** | Convidado por outro administrador | Cuida do catálogo, dos advogados, da **distribuição** dos pedidos e do **andamento** do trabalho; trata estornos, contestações (chargeback), pagamentos com problema, e-mails que falharam, reuniões sem sala e os pedidos de titular da LGPD |

Os manuais de cada perfil, com capturas de tela, estão em
[`docs/manuais/`](docs/manuais/): [cliente](docs/manuais/cliente.md),
[advogado](docs/manuais/advogado.md) e [administrador](docs/manuais/admin.md).

### Os serviços do catálogo

Cada produto é criado pelo escritório no painel, e o catálogo de produção nasce
vazio. Um produto tem:

- nome, descrição e preço;
- **tipo de cobrança**: assinatura ou avulso;
- número de **parcelas** (de 1 a 12);
- os **entregáveis**;
- o número de **revisões** permitidas;
- quantas **reuniões** inclui, o prazo para usá-las e o intervalo mínimo entre elas;
- as **perguntas do serviço**, que se somam à parte fixa da ficha.

No checkout, o pedido **congela um retrato do produto**. Mudar o produto depois
não altera nenhum pedido existente.

---

## O caminho de uma compra

```mermaid
flowchart TD
    V["Visitante abre a página inicial"] --> C["Cadastro inicial<br/>nome, e-mail e telefone"]
    C --> S["Catálogo liberado"]
    S --> K["Carrinho"]
    K --> CO["Checkout<br/>dados e aceite dos termos"]
    CO -->|PIX| PIX["QR code na própria página"]
    CO -->|Cartão| HOSP["Página segura do AbacatePay<br/>até 12x"]
    PIX --> WH["AbacatePay confirma por webhook"]
    HOSP --> WH
    WH --> PED["Um pedido por serviço<br/>e a conta do cliente criada"]
    PED --> EM["E-mail de acesso:<br/>o cliente define a senha"]
    PED --> AV["E-mail de pedido novo<br/>a cada administrador"]
    EM --> FI["Ficha do pedido<br/>corrigível até a distribuição"]
    AV --> DIST["Administrador distribui<br/>a um advogado"]
    FI --> REU
    DIST --> REU["Cliente marca a reunião<br/>sala do Teams e convite por e-mail"]
    DIST --> TRAB["Advogado trabalha e envia o documento"]
    TRAB --> VAR["Verificação de vírus e formato"]
    VAR --> BAI["Cliente é avisado, aceita os termos e baixa"]
    BAI -->|Pede revisão| TRAB
    BAI -->|Confirma| FIM["Entregue<br/>arquivos excluídos 30 dias depois"]
```

**O estado de cada entregável é uma máquina de estados fixa:** `solicitado` →
`em_elaboracao` → `em_revisao` → `entregue`. Só a confirmação do cliente, depois
do envio do documento, leva a `entregue`. Nem o advogado nem o administrador
escrevem o estado direto, e o saldo de revisões é conferido no servidor.

**Cancelamento e estorno** só valem enquanto o trabalho não começou. As
condições são: entregável ainda em `solicitado`, nenhuma reunião já iniciada e
nenhuma contestação aberta. As reuniões futuras são desmarcadas junto. O estorno
integral ao meio de pagamento sai pela fila, nunca de uma requisição.

---

## Arquitetura

```mermaid
flowchart LR
    NAV["Navegador"] --> HOST["Firebase Hosting<br/>lexintegra.com.br<br/>páginas pré-renderizadas"]
    HOST -->|"rewrite /api/**"| API["Cloud Run<br/>api-lexintegra (NestJS)"]
    NAV -.->|"só login"| AUTH["Firebase Auth"]
    NAV -.->|"upload por URL assinada"| QUAR["Bucket de quarentena"]
    API --> FS[("Firestore<br/>southamerica-east1")]
    API --> ARQ["Bucket de arquivos<br/>(só arquivos limpos)"]
    API -->|"outbox"| TASKS["Cloud Tasks"]
    SCHED["Cloud Scheduler<br/>4 rotinas"] --> API
    TASKS --> API
    API --> SCAN["Cloud Run<br/>scanner (ClamAV)"]
    SCAN --> QUAR
    API -->|"e-mail"| RESEND["Resend"]
    API -->|"cobrança e estorno"| ABACATE["AbacatePay"]
    ABACATE -->|"webhook"| HOST
    API -->|"sala da reunião"| GRAPH["Microsoft Graph<br/>(Teams)"]
```

| Peça | O que faz |
|---|---|
| **Firebase Hosting** | Serve o site e encaminha `/api/**` para a API no mesmo domínio. Não há subdomínio de API nem CORS (ADR-15) |
| **API (Cloud Run)** | Toda a regra de negócio, em NestJS. Toda rota nasce fechada; abrir exige anotação explícita, e um teste lista as rotas públicas uma a uma |
| **Firestore** | Banco único, em `southamerica-east1`. O navegador não tem acesso: as regras negam tudo, e todo dado passa pela API |
| **Cloud Storage** | Dois buckets: **quarentena**, onde o navegador envia por URL assinada, e **arquivos**, que só recebe o que passou na varredura. Os arquivos nunca passam pela API |
| **Scanner** | ClamAV em contêiner próprio. A API confere também o formato real do arquivo (magic bytes) |
| **Outbox e Cloud Tasks** | Todo efeito externo (e-mail, sala do Teams, estorno) nasce como registro no `outbox`, **na mesma transação** do fato, e é entregue pela fila, com reentrega e um varredor para o que se perder |
| **Cloud Scheduler** | Quatro rotinas: varredor do outbox, atualização da base do ClamAV, retenção diária (com a política de guarda da LGPD) e sonda de sinais operacionais |
| **Resend** | E-mails transacionais, com textos versionados no repositório |
| **AbacatePay** | PIX transparente e cartão pelo checkout hospedado; webhook autenticado por segredo e assinatura HMAC |
| **Microsoft Graph** | Uma sala do Teams por reunião, criada pela conta organizadora do escritório; advogado e cliente entram como convidados. O convite de calendário é um iCalendar montado pela própria API |

As decisões, com o porquê de cada uma, estão nos ADRs de
[`docs/arquitetura.md`](docs/arquitetura.md).

---

## Tecnologias

| Camada | Tecnologia |
|---|---|
| Frontend | **Angular 22** e TypeScript. Rotas públicas pré-renderizadas (SSG), Plus Jakarta Sans, design system com tokens em três camadas |
| Backend | **NestJS 12** (ESM-only) e TypeScript, em contêiner no Cloud Run |
| Contrato comum | `packages/shared`: tipos, esquemas **zod** e regras puras usados pelos dois lados |
| Dados | Firestore, com backups diários e semanais e recuperação pontual (PITR) de 7 dias |
| Autenticação | Firebase Auth com custom claims (`cliente`, `advogado`, `admin`) e App Check na fronteira pública |
| Assíncrono | Cloud Tasks e Cloud Scheduler, com padrão outbox. Sem Redis, RabbitMQ ou BullMQ |
| Infraestrutura | Terraform, com state no GCS. CI/CD no GitHub Actions por Workload Identity Federation, sem chave JSON |
| Observabilidade | Log estruturado em JSON, trace por OpenTelemetry, métricas por log, políticas de alerta, uptime check e painel |
| Testes | Jest, Playwright (e2e, regressão visual e axe), emuladores do Firebase, Stryker (mutação) |
| Ferramentas | pnpm (monorepo), ESLint, stylelint, dependency-cruiser, Prettier |

---

## Organização do repositório

```
apps/
  web/                 Angular: páginas públicas, áreas do cliente, do advogado e do administrador
    src/styles/        tokens (primitivos, semânticos, componentes): o único lugar com valor literal
    src/app/ui/        componentes base do design system
    src/app/paginas/   uma pasta por tela
    e2e/               Playwright: regressão visual, acessibilidade, jornadas autenticadas
  api/                 NestJS, um módulo por domínio
    src/pagamentos/    gateway, webhook e confirmação
    src/pedidos/       snapshot do produto, distribuição, cancelamento
    src/entregaveis/   a máquina de estados e a trilha de transições
    src/reunioes/      agendamento, remarcação, iCalendar e a sala do Teams
    src/outbox/        registro na transação, fila, despachante e varredor
    src/lgpd/          mapa do titular, exportação e eliminação
    ...                (autenticação, fichas, anexos, varredura, estornos, contestações, auditoria e outros)
  scanner/             ClamAV em contêiner, sem regra de negócio
packages/
  shared/              tipos, esquemas e regras comuns (importe por subcaminho: `shared/perfil`)
  regras-firestore/    a suíte que prova, no emulador, que as regras negam tudo ao navegador
infra/terraform/       toda a infraestrutura do Google Cloud
scripts/               emuladores, dados fictícios, mutação, relatórios e conferências de lint
docs/                  arquitetura, decisões, design, manuais, runbooks e documentação de entrega
.github/workflows/     ci.yml (todo PR) e deploy.yml (cada push na main)
```

O mapa completo, módulo por módulo, está no
[guia do código](docs/entrega/guia-do-codigo.md).

---

## Princípios que o código segue

As **regras invioláveis** estão em [`AGENTS.md`](AGENTS.md). Quebrar uma delas é
bug, não questão de estilo, e a maioria é conferida por lint ou por teste. As
principais:

- **Nenhum efeito colateral dentro de transação.** O Firestore reexecuta
  transações sob contenção. Por isso e-mail, cobrança e sala do Teams saem
  pelo outbox, depois do commit.
- **Idempotência por ID determinístico.** Webhook repetido, duplo clique e
  tarefa reentregue caem no mesmo documento.
- **O pedido carrega um retrato imutável do produto.** Nunca se lê o produto
  vivo a partir de um pedido.
- **Nenhum arquivo é servido sem a varredura.** A conferência do estado `limpo`
  vive num lugar só.
- **O navegador não fala com o banco.** O SDK do Firebase no frontend serve só
  para login, e o import de `firebase/firestore` em `apps/web` é barrado por lint.
- **Nenhum valor visual escrito direto em componente.** Cor, espaçamento e
  tipografia vêm de token semântico, conferido por stylelint e ESLint.
- **Rota nova na API nasce fechada.** A superfície administrativa declara o
  perfil na classe do controlador.
- **Permissão é escrita em três lugares só.** Cada um atribui um perfil, e o
  lint recusa a chamada fora deles.
- **Pagamento real é travado no código.** Ligar o modo de produção exige um
  commit explícito, não uma variável de ambiente.

---

## Segurança e LGPD

- **Quatro fronteiras de acesso:** público sem identidade, webhook autenticado
  por assinatura, área autenticada (cliente e advogado, separados por perfil) e
  área administrativa. O advogado enxerga **apenas** o que lhe foi distribuído,
  e isso é verificado nos guards e serviços da API.
- **Segredos** ficam no Secret Manager. Nenhum valor no código, em log ou em
  commit. A configuração pública do Firebase vem do próprio Hosting, e há teste
  que impede uma chave no código.
- **Arquivos** vão por URL assinada direto à quarentena, são varridos pelo
  ClamAV e conferidos pelo formato real antes de serem liberados.
- **Ações administrativas ficam no log de auditoria**, que só recebe registros
  novos e nunca os altera. Também ficam lá as consultas a telas que mostram
  dados de vários clientes.
- **Limite de requisições** por endereço nas rotas públicas e nas sensíveis, e
  App Check obrigatório em produção.
- **LGPD do titular:** um mapa único de onde cada dado vive
  (`apps/api/src/lgpd/mapa.ts`) alimenta a exportação, a eliminação a pedido e a
  eliminação por prazo da política de guarda: 5 anos depois do último pedido e
  6 meses para o cadastro inicial, com aviso 7 dias antes. Conteúdo de ficha e
  de documento nunca entra em log. Detalhes em
  [`docs/entrega/lgpd.md`](docs/entrega/lgpd.md).

> Os textos jurídicos (termos, política de privacidade e política de guarda)
> são **minutas versionadas**, sujeitas à revisão do escritório.

---

## Rodar na sua máquina

### Requisitos

- **Node `>=22.22.3`** (campo `engines`; o `.nvmrc` fixa a 26) e **pnpm
  `11.25.0`** (campo `packageManager`).
- **JDK 11 ou mais novo**, para os emuladores do Firebase (Auth e Firestore).
- **Docker**, só para a regressão visual.

Nenhuma credencial de produção é necessária. Em desenvolvimento, a API fala só
com os emuladores, e o pagamento e as salas do Teams têm adaptadores falsos.

### Primeiros passos

```bash
pnpm install --frozen-lockfile   # o mesmo que o CI
pnpm dev                         # emuladores + web + API
pnpm semear                      # um usuário de cada perfil, catálogo fictício e grade de horários
```

- A web abre em `http://localhost:4200`, e a API responde em `/api`.
- Os dados de `scripts/dados-ficticios/` são **fictícios** e só existem no
  emulador. O script de semente recusa falar com um projeto real.
- Para simular a confirmação de uma compra, sem o AbacatePay:
  `node scripts/simular-webhook.mjs <checkoutId>` (só aceita loopback e emulador).
- Só o frontend, sem Java: `pnpm --filter web dev`. O catálogo de componentes
  fica em `http://localhost:4200/catalogo` e não existe no build de produção.

Os nomes das variáveis de ambiente (nunca os valores) estão em `.env.example` e
em [`docs/entrega/operacao.md`](docs/entrega/operacao.md).

---

## Testes e qualidade

| Para | Comando |
|---|---|
| Unitários (web, API, scanner e shared) | `pnpm test` |
| Unitários com limiar de cobertura | `pnpm test:coverage` |
| Integração da API e regras do Firestore, no emulador | `pnpm test:integration` |
| Playwright (e2e) | `pnpm test:e2e` |
| Jornadas autenticadas sobre a pilha real | `pnpm test:jornadas` |
| Regressão visual, no contêiner | `pnpm test:visual` (e `pnpm test:visual paineis`) |
| Acessibilidade (axe) | `pnpm test:a11y` |
| Lint (ESLint, stylelint, dependency-cruiser, Terraform e documentação) | `pnpm lint` |
| Mutação (exige árvore limpa) | `pnpm mutacao` |
| O que fecha uma etapa: lint, cobertura e relatório | `pnpm quality` |

O que o pipeline cobra, além dos testes:

- cobertura mínima por pacote;
- complexidade ciclomática até 10, função até 60 linhas e arquivo até 300;
- fronteiras entre módulos e ausência de ciclos;
- contraste dos tokens de cor;
- escore mínimo de mutação nas regras de negócio;
- documentação de entrega coerente com o código: variáveis, runbook de cada
  alerta, secrets e links.

O último relatório medido está em
[`docs/relatorio-qualidade.md`](docs/relatorio-qualidade.md).

> **As imagens de referência da regressão visual não se regravam por rotina.**
> Elas são a verdade contra a qual tudo é comparado. Gere só as de telas novas
> e liste no PR as existentes que mudaram.

---

## Do push à produção

1. **Todo PR** roda o `ci.yml`. São quatro frentes:
   - lint, testes com cobertura, emuladores e build pré-renderizado;
   - imagem do scanner;
   - acessibilidade e regressão visual;
   - jornadas autenticadas, mutação e o `plan` do Terraform, publicado no PR.
2. **O merge na `main`** dispara o `deploy.yml`. Ele repete as verificações,
   publica as imagens no Artifact Registry (tag imutável pelo SHA do commit),
   aplica o Terraform, publica o site e as regras do Firestore e termina com
   um smoke test em produção.
3. **A API e o scanner são geridos pelo Terraform.** A imagem nova sobe pelo
   `terraform apply` do pipeline, nunca por `gcloud run deploy`. O deploy pode
   ser reexecutado no mesmo commit.
4. **Source maps** do Angular vão para um bucket privado, nunca junto com o
   site.

O passo a passo, os modos de cada integração e como desligar cada uma estão em
[`docs/entrega/operacao.md`](docs/entrega/operacao.md). Quando o pipeline fica
vermelho, o runbook é o
[`deploy-recusado`](docs/runbooks/deploy-recusado.md).

---

## Operação e observabilidade

- **Alertas por e-mail**, cada um com o caminho do seu runbook. Nenhum alerta
  acorda alguém de madrugada, e isso é conferido por lint.
- **Painel de entregas** (`/admin/entregas`): o administrador vê o e-mail, a
  sala ou o estorno que falhou e o reenvia pelo próprio outbox.
- **Backups do Firestore:** diário guardado por 7 dias e semanal por 8
  semanas, além do PITR de 7 dias. Há alerta se o backup mais recente ficar
  velho, e a restauração tem roteiro próprio.
- **Runbooks** em [`docs/runbooks/`](docs/runbooks/), todos com o mesmo roteiro:
  sintoma, como confirmar, o que fazer, o que nunca fazer e como saber que
  resolveu.

---

## Documentação

| Documento | Para quê |
|---|---|
| [`docs/README.md`](docs/README.md) | O índice de toda a documentação |
| [`AGENTS.md`](AGENTS.md) | O resumo operacional, as regras invioláveis e o estado atual do projeto |
| [`CHECKLIST.md`](CHECKLIST.md) | A única lista do que ainda está aberto |
| [`docs/arquitetura.md`](docs/arquitetura.md) | Decisões (ADRs), modelo de dados e custos estimados |
| [`docs/decisoes.md`](docs/decisoes.md) | As decisões de produto tomadas com o escritório |
| [`docs/design.md`](docs/design.md) | A direção visual (ADR-22) e o que ela implica no código |
| [`docs/plano-de-execucao.md`](docs/plano-de-execucao.md) | As etapas e os critérios de aceite |
| [`docs/manuais/`](docs/manuais/) | Manuais do cliente, do advogado e do administrador |
| [`docs/entrega/`](docs/entrega/README.md) | Operação, credenciais (sem valores), LGPD, custos, transferência e guia do código |
| [`docs/runbooks/`](docs/runbooks/) | O que fazer quando algo dá errado |

---

## Como contribuir

- **Uma etapa por branch e por PR**, com nome descritivo (`feat/nome-descritivo`).
  O número da etapa vai no PR e no commit, não no nome da branch.
- **Teste antes** quando a regra é de negócio: saldo de reunião, intervalo
  mínimo, transição de estado, assinatura do webhook. Essas regras são alvo da
  análise de mutação.
- **A etapa fecha** quando `pnpm quality` e `pnpm test` passam e um humano
  revisa o PR.
- **Pendência nova** entra no [`CHECKLIST.md`](CHECKLIST.md), e em nenhum outro
  lugar.
- **Decisão de produto em aberto não se inventa.** Pergunte ao escritório. Pare
  também antes de acrescentar serviço externo, custo recorrente ou mudança não
  trivial nas regras do Firestore.

O repositório é privado. A titularidade do código segue o contrato com o
escritório; a minuta do termo de cessão está em
[`docs/entrega/termo-de-cessao-minuta.md`](docs/entrega/termo-de-cessao-minuta.md).
