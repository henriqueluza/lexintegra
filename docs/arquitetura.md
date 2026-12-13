# LexIntegra — Rascunho de Arquitetura

> **Atualização de setembro de 2026:** landing única com quatro fotografias, identidade LexIntegra, navbar por sessão, FAQ com transições e páginas legais ampliadas. Ver [identidade-navegacao.md](identidade-navegacao.md). Cadastro e compra permanecem separados. As referências anteriores a variantes, placeholders e formulário dentro da home são históricas.


**Plataforma jurídica inteligente**
Contrato de prestação de serviços de desenvolvimento de software — Marcos Paulo Nascimento Franco (CONTRATANTE) / Henrique Luza dos Santos (CONTRATADO)
Cliente final: Bastos & Colomba Advogados

Documento de trabalho. Rascunho consolidado das decisões tomadas até aqui. Seções marcadas com **[PENDENTE]** dependem de informação que ainda não tenho.

---

## 1. Sumário executivo

A LexIntegra é uma plataforma web de comercialização e acompanhamento de produtos jurídicos, com marca própria dissociada da identidade do escritório cliente. Vende pacotes de serviços jurídicos com entregáveis e reuniões inclusas, e acompanha a execução desses pacotes até a conclusão.

A arquitetura se resume a: um SPA Angular servido estaticamente, uma API NestJS única em contêiner, Firestore como banco, Firebase Auth como identidade, e serviços gerenciados do Google Cloud cobrindo assincronia e agendamento. Um segundo contêiner isolado faz varredura de malware nos uploads. Nenhum servidor de fila, nenhum cache distribuído, nenhuma instância sempre ligada.

O objetivo de custo é operar dentro das cotas gratuitas, com um piso estimado entre R$ 5 e R$ 10 por mês, majoritariamente domínio e registro de imagens.

---

## 2. Restrições e premissas

### 2.1 Restrições duras (contratuais)

| Origem | Restrição |
|---|---|
| Cláusula 2.1.1 | Marca e identidade visual próprias, dissociadas da do cliente final |
| Cláusula 2.4.1–2.4.3 | Dois perfis administrativos segregados, sem autocadastro em nenhum deles |
| Cláusula 2.5.9 | Alterações em produto não retroagem a contratações concluídas |
| Cláusula 2.8.1 | Firebase como banco de dados e serviço de autenticação |
| Cláusula 3.4 | Custos de terceiros e recorrentes são da CONTRATANTE |
| Cláusula 4.3 | Entrega de código-fonte e acessos documentados para manutenção por terceiros |
| Cláusula 4.4 | Correção sem custo por 30 dias após a entrega |
| Cláusula 5.1 | Prazo de 1 mês a contar do recebimento integral dos itens 3.1 a 3.3 |
| Cláusula 7ª | Escopo fechado; qualquer acréscimo exige acordo prévio e por escrito |
| Cláusula 8.1–8.2 | Cessão total da titularidade após quitação, com direito de repasse ao cliente final |

### 2.2 Restrições de projeto (definidas na conversa)

- Teto de custo operacional: aproximadamente R$ 60/mês, pagos pela CONTRATANTE.
- Sem Redis, sem RabbitMQ, sem BullMQ (que é uma camada sobre Redis).
- Escala esperada: centenas de clientes finais no primeiro ano.
- Construção assistida por agentes de código (Codex e Claude Code).
- Envio de e-mail via Resend.
- Gateway: AbacatePay.
- Fluxo de senha inicial substituído por token com link de redefinição.

### 2.3 Premissas assumidas

- Volume de tráfego baixo e concentrado em horário comercial brasileiro.
- Um único escritório cliente. Multi-tenancy foi descartada como hipótese: não é objetivo deste projeto.
- Região `southamerica-east1` (São Paulo) para todos os recursos que permitem escolha.

---

## 3. Visão de contêineres

```
Navegador
   |
   v
Firebase Hosting  ..............  SPA Angular, conteúdo estático, CDN
   |
   v
API NestJS (Cloud Run)  ........  artefato de domínio único, min-instances = 0
   |
   +--> Firestore  ..............  dados de domínio + outbox
   +--> Cloud Storage  ..........  buckets de quarentena e de arquivos limpos
   +--> Firebase Auth  ..........  identidade e tokens
   +--> Cloud Tasks  ............  entrega assíncrona por push HTTP
   +--> Cloud Scheduler  ........  três jobs cron
   |
   +--> AbacatePay  .............  cobrança e webhook de confirmação
   +--> Resend  .................  e-mail transacional
   +--> (Meet: link fixo por advogado, sem chamada de API)

Scanner ClamAV (Cloud Run)  ....  contêiner isolado, sem lógica de domínio
```

### 3.1 Por que a API é um contêiner único e não funções

A alternativa considerada era usar gatilhos do Firestore, que rodam como Cloud Functions. Ela foi descartada porque cria um segundo artefato de deploy contendo lógica de domínio, o que implica dois pipelines, código compartilhado virando problema de build em monorepo, duas configurações de IAM e segredos, duas superfícies de observabilidade e duas configurações de teste.

Esse último ponto foi decisivo: o projeto exige cobertura agregada, análise de mutação e métricas de complexidade ciclomática e tamanho de módulo. Medir isso em dois runtimes é significativamente mais trabalhoso, e o custo recai justamente sobre os requisitos de qualidade que dão valor ao entregável da cláusula 4.3.

**Risco aceito:** cold start. Com `min-instances = 0`, a primeira requisição após ociosidade custa de 1 a 3 segundos. Mitigação arquitetural: home, vitrine e páginas institucionais são conteúdo estático servido pelo Hosting, sem tocar a API. O usuário só encontra o cold start depois de já estar engajado (pré-cadastro, checkout, login).

### 3.2 Por que o scanner é a exceção

O ClamAV carrega cerca de 1 GB de assinaturas em memória. Colocá-lo dentro do contêiner do Nest inflaria o cold start de toda a API. Ele vive isolado, com memória própria e ciclo de atualização próprio.

A exceção se justifica porque o scanner não contém regra de negócio: recebe um caminho, devolve um veredito. Ele não entra nas métricas de complexidade de domínio nem compartilha código com o Nest — que era precisamente o problema da Cloud Function.

---

## 4. Decisões arquiteturais registradas

### ADR-01 — Firestore como banco de dados

**Contexto.** O pedido original era PostgreSQL, mas a cláusula 2.8.1 especifica Firebase, e o critério dominante declarado foi o menor custo possível.

**Análise.** Foram comparadas três opções. Cloud SQL via Firebase SQL Connect custa a partir de US$ 9,37/mês após três meses de trial, o que consumiria mais de 80% do teto e traria uma armadilha de comunicação: a conta chegaria depois do fim da garantia contratual. Neon no plano gratuito custa zero, mas adiciona operador estrangeiro à cadeia LGPD, soma cold start ao do Cloud Run e tem cota de 100 CU-hours mensais que, se estourada, suspende o compute até o próximo ciclo. Firestore custa zero e cumpre o contrato sem aditivo.

Na escala de centenas de clientes, a principal objeção ao Firestore se dissolve: as cotas gratuitas são de 50 mil leituras e 20 mil escritas por dia, e uma busca administrativa que varra 500 clientes gasta 500 leituras.

**Decisão.** Firestore, região São Paulo.

**Riscos aceitos.**
- Ausência de schema versionado dificulta a manutenção por terceiros exigida pela cláusula 4.3. Mitigação: schemas de validação em código (Zod ou equivalente) como contrato explícito, documentados e testados.
- Lock-in no Google, o que atrita com a cessão de titularidade da cláusula 8.2. Mitigação: rotina de exportação documentada na entrega.
- Busca textual por substring não é nativa. Mitigação: campos normalizados e filtragem em memória enquanto o volume permitir. **Este é o item que envelhece pior — ver seção 14.**

### ADR-02 — Sem Redis, RabbitMQ ou BullMQ

**Contexto.** Levantamento anterior indicou que essas tecnologias elevariam muito o custo.

**Análise.** Memorystore Redis Basic de 1 GB custa entre R$ 190 e R$ 265 mensais, três a quatro vezes o teto sozinho. RabbitMQ autogerido exigiria uma VM em região norte-americana para caber no free tier, o que fere a premissa de dados no Brasil e transforma o desenvolvedor em administrador de sistema.

Mais importante que o custo: o trabalho assíncrono deste projeto se resume a envio de e-mail, varredura de malware e três rotinas periódicas. Nenhum deles exige broker próprio. Cloud Tasks oferece entrega por push HTTP com retry de backoff exponencial e dead-letter, escala a zero e tem 1 milhão de operações gratuitas por mês. Cloud Scheduler cobre o cron com 3 jobs gratuitos por conta de faturamento.

Cache distribuído não se justifica porque o Firebase Auth é stateless (JWT) e não há sessão a compartilhar. Cache de leitura, no volume previsto, cabe em memória no próprio processo.

**Decisão.** Cloud Tasks e Cloud Scheduler. Nenhum broker.

**Risco aceito.** Rate limiting fica por instância, não distribuído. Com número máximo de instâncias baixo e App Check habilitado no frontend, a aproximação é tolerável — mas é uma decisão consciente, não um esquecimento, e deve ser registrada na documentação de entrega.

### ADR-03 — Padrão outbox com Cloud Tasks

**Contexto.** Eventos que não podem ser perdidos: liberação de senha após pagamento, confirmação de agendamento, e tudo relacionado a pagamento.

**Decisão.** Toda notificação nasce como documento na coleção `outbox`, escrito dentro da mesma transação que produz o fato de negócio. Em seguida, a API enfileira uma task no Cloud Tasks apontando para um endpoint dela mesma. Um job do Scheduler varre periodicamente o outbox atrás de pendências não entregues e reenfileira.

**Por que um mecanismo só para eventos críticos e não críticos.** O que diferencia um evento crítico de um tolerante não é o mecanismo, é a política: número de tentativas, agressividade do backoff e se dispara alerta. Um caminho de código único reduz superfície de erro, e o requisito de "detectar e reenviar" sai de graça, porque o outbox já é o registro de quem falhou. Isso vira uma tela de reenvio no painel do administrador global e, de quebra, trilha de auditoria útil para a LGPD.

**Falha conhecida.** Escrever no outbox e criar a task são operações separadas. Se o processo morrer entre as duas, sobra um registro pendente sem task. O varredor do Scheduler transforma essa janela em atraso de minutos, não em perda. É por isso que o varredor não é opcional.

**Segunda falha conhecida.** Transações do Firestore são reexecutadas automaticamente sob contenção. Qualquer efeito colateral dentro do corpo da transação pode acontecer duas vezes. Regra absoluta: nenhuma chamada a Resend ou AbacatePay dentro de transação — apenas escrita no outbox.

**Terceira falha conhecida, descoberta ao implementar (Etapa 7).** Os dois mecanismos de retentativa são independentes: a fila reentrega sozinha, e o varredor reenfileira o que parece perdido. Nada impede que os dois — mais o reenvio manual do painel — cheguem ao mesmo registro na mesma janela, e enviar e-mail não é idempotente: duas entregas são dois e-mails. Ler o estado antes de enviar não resolve, porque leitura seguida de ação não é atômica: duas tarefas leem `pendente`, ambas passam pela conferência e ambas enviam.

São **três camadas**, com propósitos diferentes e nenhuma substituindo a outra:

1. **Nome determinístico da tarefa** (`{id}-c{ciclo}-t{tentativa}`). O Cloud Tasks deduplica por nome, o que impede o varredor de criar uma segunda tarefa para um registro cuja tarefa ainda está viva. O nome inclui a tentativa de propósito: depois de uma falha real queremos tarefa nova, e tarefa nova precisa de nome novo — senão a deduplicação que protege no caso comum passaria a impedir a reentrega no caso que mais precisa dela.
2. **Arrendamento transacional** (`OutboxService.reivindicar`). É a trava de verdade: uma transação do Firestore lê e decide, e isso é um compare-and-set — uma commita, a outra reexecuta e vê o arrendamento. É o único lugar do sistema que decide se vale enviar, e os três caminhos de entrada passam por ele.
3. **Chave de idempotência no provedor** (`Idempotency-Key` do Resend). Fecha a janela que trava local nenhuma fecha: o provedor aceita a mensagem e o processo morre antes de gravar `enviado`. A chave carrega o **ciclo** e não a tentativa — uma reentrega depois de falha real não deve produzir segunda entrega, mas o reenvio manual do administrador tem que produzir.

**Entrega exatamente-uma-vez não existe, e é melhor registrar isso do que deixar implícito.** O arrendamento remove a duplicata concorrente; a chave de idempotência remove a duplicata por processo morto, dentro da janela de idempotência do provedor. Fora dela, um registro reaberto manualmente meses depois entrega de novo — que é o comportamento desejado.

**O contador de tentativas anda na reivindicação, não na conclusão.** É o que faz um processo que morre no meio consumir uma tentativa, e portanto o que torna o teto real. O teto da política é menor que o `max_attempts` da fila, porque o desfecho que se quer é `abandonado` — com alerta e registro visível no painel — e não uma tarefa que some da fila sem deixar rastro.

**Desde a Etapa 8, o outbox carrega um efeito que não é e-mail.** O evento `estorno-integral` (ADR-12) passa pela mesma fila, pelo mesmo arrendamento e pela mesma política crítica, e o despachante, em vez do transporte, chama `GatewayPagamento.estornar`. É a regra 2 aplicada ao dinheiro: o estorno real nasce na transação que decide o estorno, e nunca de um endpoint síncrono. A terceira camada, aqui, é a idempotência do próprio gateway — um segundo estorno da mesma cobrança é tratado como sucesso. O outro evento novo, `acesso-cliente`, é o e-mail de definição de senha do cliente, no mesmo caminho do `definir-senha` do advogado.

### ADR-04 — Idempotência por ID determinístico

**Contexto.** O Firestore garante unicidade do ID do documento dentro da coleção, e a operação `create` falha se o documento já existir. Isso é funcionalmente equivalente a uma restrição `UNIQUE` com `ON CONFLICT DO NOTHING`.

**Decisão.** Três usos:

1. **Webhook do AbacatePay** — o ID do evento vira o ID do documento de pagamento. Reentrega do webhook falha na criação e é tratada como duplicata esperada.
2. **Slots de reunião** — o ID no formato `{advogadoId}_{inícioISO}` faz do próprio documento a trava contra agendamento duplo. Dois clientes disputando o mesmo horário viram uma transação em que só uma escrita sobrevive.
3. **Entrega de e-mail** — marcador de envio atualizado transacionalmente, já que a entrega via Cloud Tasks é "pelo menos uma vez".

**Limitação estrutural.** Só se ganha unicidade em uma chave natural por coleção — a do ID. Se uma entidade precisar de duas restrições independentes (por exemplo, e-mail único e CPF único), é necessário criar coleções-índice auxiliares escritas dentro da mesma transação. Isso é complexidade que o PostgreSQL daria de graça, e é o preço concreto do ADR-01.

**Errata da Etapa 8 — o ID do pagamento é o da COBRANÇA, não o do evento.** O item 1 dizia "o ID do evento vira o ID do documento de pagamento". Na API v2 do AbacatePay, o `id` do envelope do webhook é o id do **log** de entrega: dois eventos distintos sobre a mesma cobrança teriam ids diferentes e produziriam dois pagamentos, que é exatamente o que a regra existe para impedir. A chave natural do fato "esta cobrança foi paga" é a cobrança. Então:

- `pagamentos/{cobrancaId}`, criado com `create` — a reentrega estoura com `ALREADY_EXISTS` e é duplicata esperada;
- `pedidos/{cobrancaId}_{nnn}`, na ordem do carrinho congelado, para que a reexecução da transação escreva os mesmos documentos e não um segundo jogo;
- o id do evento continua registrado no pagamento (`eventoId`), como trilha.

Provado contra o emulador, por HTTP, com três entregas sequenciais **e** três concorrentes: um pagamento, dois pedidos, um cliente, uma conta no Auth, um evento de acesso no outbox (`pagamentos/webhook/confirmacao.integration-spec.ts`).

**Segunda errata, da rodada no sandbox (16/09/2026): o evento real nem traz `id` na raiz.** A documentação mostra o envelope com `id` de log; o `transparent.completed` real de um PIX chegou só com `event`, `apiVersion`, `devMode` e `data`, com a cobrança em `data.transparent`. O parser exigia o `id`, e todo pagamento real voltava 422 — nenhum pedido nascia. A decisão desta errata saiu **reforçada**: a idempotência nunca dependeu do id do evento. O `id` passou a ser opcional, e quando ele não vem a trilha em `eventoId` é `evento:cobrança` (`transparent.completed:pix_char_…`). O payload real está verbatim em `apps/api/src/arnes-webhook.ts`, e os testes de integração e o simulador de desenvolvimento passaram a mandar esse formato.

### ADR-05 — Microsoft Teams via Graph API para o link de reunião, iCalendar para o convite

**Contexto.** O item 2.7.3 pede geração do link por integração com a API do Google Meet, e o 3.3 prevê que a CONTRATANTE forneça essa credencial. A API REST do Meet exige Google Workspace e não funciona com service account comum. Versões anteriores desta arquitetura avaliaram o Google Calendar API e depois um link fixo por advogado como saídas para esse impasse.

**Decisão, confirmada na reunião com o Marcos.** A B&C opera em Microsoft 365, não Google Workspace. A geração do link passa a ser feita pela Microsoft Graph API, criando uma reunião do Teams por aplicação (app-only), sem consentimento individual de cada advogado. O convite ao cliente continua sendo iCalendar (RFC 5545) montado pelo próprio backend. O calendário do advogado continua sendo o interno da plataforma (ADR-06) — a reunião não precisa ser escrita na agenda pessoal dele no Outlook.

**Mecanismo.** Registro de aplicativo no Microsoft Entra ID do tenant da B&C, com a permissão de aplicação `OnlineMeetings.ReadWrite.All` concedida com consentimento do administrador. Além da permissão, é necessária uma **application access policy**, configurada via PowerShell por um administrador do tenant, autorizando explicitamente o aplicativo a criar reuniões em nome dos advogados (por grupo de segurança ou lista de usuários). A chamada é `POST /users/{advogadoId}/onlineMeetings`.

**Por que isso não repete o problema do Google.** Diferente da verificação OAuth do Google para escopos sensíveis, não há revisão pública nem processo de aprovação externo pela Microsoft — a autorização é inteiramente interna ao tenant, decidida pelo administrador da B&C. Não é necessária tela de consentimento pública, política de privacidade prévia nem vídeo de demonstração.

**Risco documentado, mesmo sendo interno.** Relatos de terceiros mostram propagação da application access policy levando até 48 horas para valer, e casos de erro `No application access policy found for this app` mesmo com a permissão e o consentimento corretos, exigindo suporte da Microsoft para diagnosticar. Ou seja: configuração simples, mas não instantânea, e com histórico de comportamento inconsistente. **Deve ser a primeira tarefa técnica da Etapa 10, não a última**, para a espera de propagação não consumir prazo de outra coisa.

**Escopo de permissão, por decisão deliberada.** Como o calendário do advogado permanece interno à plataforma (não há sincronização com o Outlook dele), a única permissão necessária é `OnlineMeetings.ReadWrite.All`. Não é preciso `Calendars.ReadWrite`, o que reduz a superfície de acesso concedida ao aplicativo — o app cria salas de reunião, não lê nem escreve a agenda de ninguém.

**Pré-requisito de licenciamento.** Cada advogado precisa de licença Microsoft 365 que inclua Teams (Business Standard ou superior). Confirmar com o Marcos que é o caso de todos.

**Convite de calendário ao cliente, via iCalendar.** A confirmação prevista no 2.7.4 leva um convite iCalendar montado pelo próprio backend, sem serviço externo. Funciona em Gmail, Outlook e Apple Mail.

Campos obrigatórios: `UID` estável por reunião, `DTSTART` e `DTEND` com fuso `America/Sao_Paulo`, `ORGANIZER` no domínio que assina o e-mail, `ATTENDEE`, e o link do Teams na descrição. `METHOD:REQUEST` no convite inicial.

**O detalhe que decide se funciona: `SEQUENCE`.** Remarcação reenvia o mesmo `UID` com `SEQUENCE` incrementado, e o calendário do destinatário atualiza o evento existente em vez de criar um segundo. Cancelamento envia `METHOD:CANCEL` com o mesmo `UID`. `uid` e `sequence` são campos persistidos do documento de reunião.

**Risco de entregabilidade.** O cartão de resposta do Gmail é mais confiável quando o calendário vai como parte alternativa do e-mail, não apenas como anexo. Verificar por teste se o Resend expõe esse controle ou apenas permite anexo — é o spike já previsto na Etapa 7.

**Ação contratual.** Trocar Meet por Teams é acréscimo de escopo sobre o que o 2.7.3 pede — tecnicamente mais alinhado ao ambiente real do cliente, mas ainda assim um desvio do texto contratual, e precisa do mesmo registro por escrito que o ADR-07.

**O que foi eliminado com essa decisão.** Toda a cadeia de verificação pública do Google (tela de consentimento, política de privacidade publicada antes de submeter, vídeo de demonstração, semanas de espera), a fragilidade do refresh token de 7 dias em modo de teste, e o link fixo por advogado da Trilha A anterior — junto com o risco de colisão que ele carregava (duas reuniões do mesmo advogado compartilhando link).

### ADR-06 — Disponibilidade registrada na plataforma

**Decisão.** A plataforma é a fonte da verdade, conforme o item 2.6.3: o advogado registra semanalmente, às segundas, seus dias e horários. O calendário é interno, como diz o 2.7.1, e nenhuma agenda externa alimenta ou consome a disponibilidade.

**Justificativa.** Alternativa seria ler a disponibilidade da agenda pessoal de cada advogado por API, o que eliminaria o registro manual — mas mudaria o produto descrito no contrato e criaria dependência da qualidade da agenda pessoal de cada um.

**Risco.** Duplo agendamento fora da plataforma: o advogado marca compromisso pessoal em horário que declarou livre na LexIntegra. Sem leitura da agenda externa, não há detecção automática — a mitigação é organizacional, não técnica.

**Errata (07/10/2026): calendário do mês e janela de doze meses.** A publicação continua por semana (`PUT` de substituição, regra de "toda leitura antes de toda escrita"), mas deixou de se limitar à semana corrente e à seguinte: vai da corrente até 52 semanas à frente (`SEMANAS_EDITAVEIS = 53`, `packages/shared/src/semana.ts`), que é o maior prazo de serviço do catálogo inicial. O motivo é o calendário do mês: o cliente navega mês a mês até o fim da validade do pedido, e com duas semanas os meses seguintes apareciam sempre vazios. A tela do advogado juntou "Disponibilidade" e "Agenda" num calendário do mês (`/advogado/agenda`; `/advogado/disponibilidade` redireciona); a do cliente trocou a lista de horários por um calendário do mês dentro do cartão do pedido. As consultas continuam de igualdade por semana (`semanasDoMes`, de 4 a 6 por mês), sobre o índice que já existia. Os feriados nacionais e os pontos facultativos federais (Carnaval e Corpus Christi) aparecem marcados (`packages/shared/src/feriados.ts`), sem bloquear nada: o advogado decide se atende.

### ADR-07 — Redefinição de senha por token em vez de senha inicial

**Emenda de 07/10/2026 — senha opcional antes da compra (pedido do titular do projeto).**
Quem já fez o pré-cadastro pode solicitar a criação de senha mesmo com a
liberação expirada. O endpoint existente de redefinição procura primeiro a conta;
na ausência, cria exclusivamente o perfil cliente a partir do pré-cadastro
existente e enfileira o link pelo outbox. Não cria documento de cliente nem pedido:
isso continua acontecendo na compra. A resposta pública permanece genérica; não
há consulta pública de existência ao digitar o e-mail. A posse do e-mail é
comprovada pelo link para definir a senha.

Ao consultar o catálogo autenticado, `POST /api/catalogo/acesso` renova o
pré-cadastro do e-mail da sessão, sem aceitar um e-mail arbitrário no corpo.
A home continua sem chamadas de API. A ficha inicial só é exigida depois da
primeira compra. Contas opcionais sem compra seguem o prazo de seis meses do
pré-cadastro e o protocolo existente de eliminação da conta, com aviso prévio.

**Contexto.** Os itens 2.2.4 e 2.4.5 preveem envio de senha por e-mail. Isso foi substituído a pedido.

**Decisão.** Usar os action links nativos do Firebase Auth. A API gera o link pelo Admin SDK e o envia pelo Resend com identidade visual própria, em vez de usar o e-mail padrão do Firebase, que tem remetente e template limitados.

**Justificativa de segurança.** Senha trafegando em e-mail fica registrada na caixa de entrada indefinidamente e não expira. Token de uso único com validade curta elimina esse passivo.

**Ação contratual.** É desvio do texto do contrato, ainda que favorável. Deve constar por escrito.

### ADR-07.1 — Provedor de e-mail isolado atrás de um adaptador

**Contexto.** Resend é o provedor escolhido. Independentemente do provedor, há valor em não acoplar o restante do sistema a ele diretamente.

**Decisão.** O envio de e-mail é isolado atrás de uma interface única (`EmailTransport` ou equivalente), de forma que o provedor seja configuração, não decisão estrutural.

```
// ADAPTE: nomes e tipos conforme o domínio do projeto
interface EmailTransport {
  enviar(mensagem: EmailMensagem): Promise<EmailResultado>;
}
```

Duas implementações cabem atrás dessa interface: **produção** (Resend) e **testes automatizados** (um transporte falso, que não toca rede nenhuma e permite ao teste inspecionar a mensagem construída ou simplesmente ler o registro já gravado no outbox). **As duas foram escritas na Etapa 4**, e não na 7 como previsto: o fluxo de redefinição de senha do ADR-07 precisa entregar e-mail de verdade, e adiar o adaptador significaria a Etapa 4 chamar o SDK direto de um handler — exatamente o acoplamento que este ADR evita. O que permaneceu na Etapa 7 é a entrega assíncrona: Cloud Tasks, reentrega e política de tentativa. Conferência visual de renderização, quando necessária, usa a própria conta de desenvolvimento do Resend, enviando para a caixa do desenvolvedor — sem provedor adicional.

**Por que o transporte falso e não uma chamada real na suíte automatizada.** Um teste que depende de rede externa é mais lento e mais instável do que um teste que verifica apenas o estado do próprio outbox. A suíte deve provar que a mensagem certa foi produzida e registrada, não que um provedor de terceiro está no ar.

**O que não pode vazar para dentro do adaptador.** Nenhuma decisão de reentrega. Se o provedor falhar, a responsabilidade de tentar de novo é do outbox e do Cloud Tasks (ADR-03), não do transporte — o adaptador só reporta sucesso ou falha.

**A chave de idempotência não é uma exceção a isso** (acrescentada na Etapa 7). `EmailMensagem` carrega um `chaveIdempotencia` opcional, que o adaptador repassa ao provedor como `Idempotency-Key`. Quem a escolhe é o outbox; o adaptador só repassa o cabeçalho e continua sem decidir nada. A distinção que importa: decidir *tentar de novo* é do outbox, e dizer ao provedor *qual mensagem é esta* é do chamador.

**Sequenciamento.** A verificação de domínio no Resend depende do domínio estar comprado e do DNS sob controle, então essa ordem é: domínio primeiro, verificação do Resend depois. Recomenda-se um subdomínio dedicado ao envio (por exemplo `notificacoes.<dominio>`), para isolar a reputação de envio transacional do domínio institucional. Durante o desenvolvimento, antes de o domínio existir, uma conta pessoal de desenvolvimento sem domínio verificado já permite enviar — com a restrição de só entregar ao próprio endereço cadastrado — e é descartada ao final do projeto sem nunca entrar no entregável da cláusula 4.3.

### ADR-08 — Sentry avaliado e descartado

**Contexto.** Considerou-se adicionar Sentry para observabilidade, especialmente de erros no frontend.

**Análise.** O ganho real estaria no frontend Angular: o Cloud Error Reporting não processa source maps, então stack traces de browser chegam minificados. No backend o ganho seria marginal, já que log estruturado, trace e error reporting nativos já cobrem o caso e estão integrados ao IAM do projeto.

Três fatores pesaram contra:

- **Cota.** O plano gratuito é de 5.000 erros por mês e 1 usuário, e descarta eventos em silêncio ao estourar — a mesma armadilha do limite diário do Resend. O plano Team custa US$ 26/mês, cerca de R$ 140, o que ultrapassa o teto sozinho.
- **Cláusula 4.3.** Com um único usuário, ou a conta nasce no nome da CONTRATANTE e vira parte do entregável, ou o terceiro que assumir a manutenção não terá acesso à ferramenta.
- **LGPD.** O SDK captura breadcrumbs, corpo de requisição e contexto de usuário por padrão. Numa plataforma jurídica, isso pode arrastar trecho de anamnese para fora do país. O Sentry oferece região nos EUA ou na União Europeia, não no Brasil, e seria o terceiro subprocessador internacional do projeto.

**Decisão.** Não adotar.

**Alternativa adotada.** `ErrorHandler` global do Angular, somado a listeners de `error` e `unhandledrejection`, enviando a exceção para endpoint próprio da API, que a registra como log estruturado no Cloud Logging. Source maps mantidos em bucket privado, nunca publicados com o bundle, usados para desmontar o stack trace sob demanda.

**Perda aceita.** Sem agrupamento automático de issues, sem rastreamento por release e sem conforto de triagem. Investigação de erro de frontend passa a ser manual.

**Nota.** Se o volume de usuários crescer a ponto de tornar a triagem manual inviável, esta decisão deve ser revisitada — mas aí como decisão do controlador, não só técnica.

### ADR-09 — Angular no frontend

**Contexto.** Houve uma passagem por React, motivada pela adoção do Claude Design, que produz HTML, CSS e React. A decisão foi revertida a pedido da CONTRATADO.

**Decisão.** Angular com TypeScript, build estático publicado no Firebase Hosting.

**Justificativa.** Três razões sustentam a volta:

- **Simetria com o backend.** Angular e NestJS compartilham o mesmo modelo mental — módulos, injeção de dependência por decorador, serviços. Num projeto de um desenvolvedor só, alternar entre as duas pontas custa menos atrito.
- **Um único executor de testes.** Ambos rodam em Jest, o que produz um relatório de cobertura consolidado em vez de dois. Isso importa porque cobertura, mutação e complexidade agregadas são requisitos do projeto.
- **Pré-renderização nativa.** O Angular traz geração estática de rotas no próprio CLI, sem plugin adicional. Como as rotas públicas provavelmente precisam de HTML servido de verdade (ver abaixo), isso deixa de ser trabalho extra.

**Consequência assumida sobre o Claude Design.** A ferramenta gera React. A saída passa a ser tratada como **especificação visual** — estrutura, tokens, espaçamento, hierarquia e comportamento — e não como código a portar. Tentar converter componente React em Angular linha a linha custa mais do que reimplementar a partir do design, e produz código pior.

**Consequência que precisa de atenção: SEO e compartilhamento da página pública.** Um SPA puro entrega HTML vazio ao rastreador. O Google executa JavaScript e acaba indexando; o problema real são WhatsApp, Instagram, LinkedIn e Telegram, que não executam JavaScript e leem apenas as tags Open Graph do HTML servido. Link compartilhado chega sem título, descrição ou imagem.

A saída é a pré-renderização em build das rotas públicas, nativa do Angular. Custo zero de infraestrutura, preserva o Hosting estático e mantém a mitigação de cold start. Depende da resposta da CONTRATANTE sobre a estratégia de divulgação.

### ADR-10 — Identidade visual derivada do portfólio da B&C; textos originais

**Contexto e decisão, confirmada na reunião com o Marcos.** A plataforma usa o portfólio institucional do escritório como **referência visual** — cores e, quando definida, tipografia. Os **textos** seguem caminho oposto: nada do conteúdo escrito é herdado do escritório. O CONTRATADO escreve todos os textos da plataforma, podendo se apoiar em geração por IA como rascunho, com validação final do próprio CONTRATADO antes de publicar. Isso resolve, na prática, a dependência que travava o item 3.1 do lado dos textos — o CONTRATANTE deixa de ser o gargalo dessa entrega específica, ainda que a aprovação final continue sendo dele.

**Nome definitivo, decidido em reunião com o Marcos e o escritório: LexIntegra**, com domínio `lexintegra.com.br` já registrado. O que era pendência de identidade (seção 15) está resolvido; o que resta é atualizar os artefatos visuais que ainda carregam o nome de trabalho anterior — ver nota ao final desta seção sobre a logo.

**Conflito contratual que precisa ser resolvido antes da execução.** O item 2.1.1 exige identidade visual, nome e marca "próprios, autônomos e **dissociados** da identidade visual e da denominação do cliente final". Herdar a paleta e a tipografia da B&C é o oposto literal dessa cláusula, ainda que os textos permaneçam originais.

A cláusula existe para preservar a possibilidade de a plataforma ser um produto da CONTRATANTE, ainda que a revenda a outros escritórios não seja objetivo deste projeto. Se a LexIntegra vestir a paleta visual da B&C, essa possibilidade futura fica mais restrita, mesmo com nome e textos próprios.

Quem fornece a identidade é a CONTRATANTE, pelo item 3.1, e portanto ela pode dispensar a exigência quanto à parte visual. Mas isso precisa ser registrado por escrito, porque hoje a entrega estaria fora do contrato assinado, e a aprovação final prevista no item 6.2 poderia ser questionada com base no próprio 2.1.1.

**Paleta extraída dos arquivos fornecidos.** Valores medidos diretamente das páginas do portfólio e da logo:

| Papel | Hex | Origem |
|---|---|---|
| Vinho profundo (fundos, capa) | `#340106` | Fundo da capa do portfólio |
| Vinho da marca LexIntegra | `#6C0C0C` | Extraído da logo original, lado esquerdo da balança |
| Dourado da marca LexIntegra | `#A8783C` | Extraído da logo original, lado direito da balança |
| Dourado institucional | `#998443` | Página de abertura dourada do portfólio |
| Creme de fundo | `#ECEDE7` | Fundo das páginas de conteúdo |
| Grafite | `#414045` | Página do sócio colaborador |
| Azul-acinzentado | `#DEE2EE` | Página de direito trabalhista |

Observação importante: os dois dourados **não são o mesmo**, e os dois vinhos também não. O vinho da logo original é mais claro e mais saturado que o vinho do portfólio. Isso precisa ser resolvido antes da fase de design — ou a logo é ajustada, ou a paleta do site é, ou os dois convivem com papéis distintos e declarados.

**Nova pendência criada pela decisão do nome.** A logo enviada originalmente traz a palavra "JUSUP" no próprio desenho — não é só um nome de arquivo, é texto dentro da arte. Com o nome definido como LexIntegra, essa logo precisa ser refeita ou ter o texto substituído antes de entrar em uso público. As cores extraídas dela continuam válidas; o wordmark, não. Isso é trabalho da Etapa 1 (três direções visuais), não pode ser resolvido só com busca e substituição de texto nos documentos.

**Tipografia: [PENDENTE].** Os arquivos recebidos são páginas rasterizadas, sem camada de texto — não é possível extrair o nome das fontes deles. O portfólio usa uma serifada de transição no logotipo e uma sem serifa de traço humanista no corpo. Os nomes exatos precisam vir do arquivo-fonte (Canva, InDesign ou manual de marca). Sem isso, a fase de design trabalha com substitutas aproximadas que depois exigem retrabalho.

**Direitos de uso: [PENDENTE].** O portfólio contém fotografias dos sócios, logotipos de clientes assessorados e imagens de banco. Fotos de sócios num site que deveria ser marca independente é uma escolha estranha e precisa ser confirmada. Logotipos de terceiros (Andrade Gutierrez, Anacapri, Griletto e outros) exigem autorização para uso em site público — licença para portfólio comercial impresso não se estende automaticamente à web. Imagens de banco licenciadas para uso editorial não cobrem uso em site.

### ADR-11 — Máquina de estados fixa no código, com revisões configuráveis por produto

**Contexto.** Uma direção anterior desta arquitetura assumia status configuráveis pelo administrador, com a sequência congelada no snapshot do pedido para preservar o 2.5.9. Essa direção foi revertida na reunião com o Marcos.

**Decisão.** Os status do entregável são fixos no código, não editáveis pelo administrador: `solicitado`, `em_elaboracao`, `em_revisao`, `entregue`. O que o administrador configura por produto é apenas o **número de revisões permitidas** — um inteiro, não uma lista de estados.

**Máquina de estados.**

```
solicitado
   |  (advogado inicia o trabalho)
   v
em_elaboracao  <---------------------+
   |  (advogado sobe o arquivo)      |
   v                                 |
[cliente revisa o PDF renderizado]   |
   |                        |        |
   | confirma               | pede revisão (se ainda houver saldo)
   v                        v        |
entregue              em_revisao ----+
(estado final)
```

Não existe transição manual de volta de status feita por administrador ou advogado. As únicas transições são disparadas por eventos de domínio: upload de arquivo, confirmação do cliente, ou pedido de revisão do cliente. Isso é a "trava de segurança" citada na reunião: `entregue` só é alcançado depois de upload **e** confirmação do cliente, nunca por edição direta de campo.

**O gate de revisão.** Ao fazer upload, o backend gera uma renderização do PDF para o cliente conferir antes de decidir. Se o número de revisões já usadas for menor que o configurado para o produto, o cliente vê as duas opções: confirmar (vai para `entregue`) ou pedir revisão (volta para `em_revisao`, contador incrementado, advogado notificado). Esgotado o saldo de revisões, só resta confirmar — o botão de revisão desaparece da interface, e o backend rejeita a chamada mesmo que alguém tente forçá-la, porque a contagem de revisões usadas é validada no servidor, não só ocultada na tela.

**Por que isso é mais simples que a direção anterior.** Elimina de uma vez a pergunta em aberto sobre onde a sequência de status deveria morar (catálogo global, snapshot ou híbrido) e a pergunta sobre quem pode reverter status manualmente — nenhuma das duas existe mais, porque não há edição manual de status. O que o snapshot do pedido ainda precisa congelar, do 2.5.9, é apenas o **número de revisões contratado**, não mais uma sequência inteira de estados.

**Consequência para a subcoleção `transicoes`.** Continua existindo, mas agora registra transições de uma máquina de estados fixa, o que a torna mais fácil de testar: o conjunto de transições válidas é finito e conhecido em tempo de compilação, e cada uma tem exatamente um evento de domínio que a dispara.

**Nota da Etapa 5 — `[cliente revisa o PDF renderizado]` não é um estado.** No diagrama acima ele aparece entre `em_elaboracao` e a bifurcação, mas é um momento da interface: o entregável **permanece em `em_elaboracao`** enquanto o cliente decide. Logo, o upload não transiciona nada — ele grava `arquivoAtual` no entregável.

Isso tem uma consequência que precisa estar escrita, porque não se lê no diagrama: **a existência de `arquivoAtual` é a segunda metade da trava de `entregue`**. Sem ela, `confirmar-entrega` seria aceito num entregável em `em_elaboracao` que o advogado nunca tocou — o estado de origem estaria certo e o ADR exige upload *e* confirmação. As duas metades são verificadas no servidor, em `EntregaveisService`, e há uma terceira: só o `clienteId` do pedido pode disparar a confirmação, comparado dentro da transação.

Os eventos de domínio, com a aresta de cada um, vivem em `packages/shared/src/estado-entregavel.ts` (`TRANSICAO_DO_EVENTO`), ao lado do grafo — e um teste prova que os dois cobrem exatamente as mesmas quatro arestas, para que não exista transição sem evento que a dispare.

### ADR-12 — Estorno, cancelamento e reunião por pedido

**Decisão sobre estorno, confirmada na reunião.** Estorno só é permitido enquanto o pedido está em `solicitado` — antes de qualquer trabalho iniciado. A partir do momento em que o status avança para `em_elaboracao`, o pedido deixa de ser elegível a estorno, porque o serviço passa a ser considerado personalizado e já em execução. Essa regra precisa constar explicitamente nos termos de serviço aceitos no checkout, não só no código.

**Cancelamento sem estorno.** Se o cliente comprou e nada foi feito (pedido ainda em `solicitado`), ele pode cancelar o pedido. O cancelamento afeta apenas aquele pedido — a conta do cliente permanece ativa, e os demais pedidos dele, se houver, não são tocados. Isso é consistente com o ADR-04: pedidos são unidades independentes.

**Reunião amarrada ao pedido, não ao cliente.** Quando o cliente tem mais de um pedido, o agendamento de reunião acontece **dentro do cartão daquele pedido especificamente** na interface — não existe uma tela genérica de "marcar reunião" desconectada do produto. Isso resolve por design a lacuna antes registrada sobre "de qual saldo debitar": não há ambiguidade, porque a reunião nasce dentro do contexto do pedido que a origina. Reforça o ADR-04 (saldos isolados por pedido) também na camada de interface, não só no modelo de dados.

**Cancelamento de reunião.** Cancelar com antecedência mínima de 24 horas devolve a reunião ao saldo do pedido. Cancelamento com menos de 24 horas de antecedência, ou não comparecimento, consome a reunião do saldo sem devolução. Essa janela precisa ser validada no servidor no momento do cancelamento, comparando o horário da solicitação com o `DTSTART` da reunião.

**Errata da Etapa 8 — o gateway só estorna a cobrança inteira, e isso mudou a forma do estorno.** O ADR supunha estorno por pedido. A API v2 do AbacatePay estorna só integral, por cobrança — e um carrinho com três pedidos é uma cobrança. Estornar um pedido isolado não tem chamada correspondente no gateway. As decisões, tomadas pelo desenvolvedor na Etapa 8:

- **O administrador estorna; o cliente cancela.** São duas operações, com donos diferentes. O cancelamento **não devolve dinheiro** — encerra o pedido, e a tela diz isso com todas as letras. O estorno é a devolução, e é decisão do escritório.
- **As duas só valem sem trabalho iniciado**, isto é, com todos os entregáveis em `solicitado`. A elegibilidade vive em `packages/shared/src/situacao-pedido.ts` (`podeCancelar`, `podeEstornar`), é a mesma função na tela e no servidor, e o servidor a lê **dentro da transação**. Com um entregável em `em_elaboracao`, os dois endpoints respondem 409.
- **Estorno de pedido isolado é registrado e executado à mão.** O servidor valida e grava `estornos/{pedidoId}` com `execucao: manual_pendente`; o escritório devolve o valor por fora e registra a devolução no painel (`manual_executado`).
- **Quando todos os pedidos da cobrança ficam estornados**, e nenhum deles já foi devolvido à mão, sai o **estorno integral pelo gateway**: os pendentes manuais são absorvidos (`gateway_pendente`) e nasce o evento `estorno-integral` no outbox, na mesma transação. O webhook `*.refunded` confirma (`gateway_confirmado`). Com um `manual_executado` no grupo, o integral **não** sai — devolveria de novo o que o escritório já devolveu —, e o restante segue manual.
- **Nenhuma chamada ao estorno real acontece fora do outbox** (regra inviolável 20). O endpoint do administrador só grava; quem chama `GatewayPagamento.estornar` é o despachante, que trata "já estornado" como sucesso — a reentrega depois de a baixa falhar não pode virar erro.

**A situação do pedido é um eixo separado do estado dos entregáveis.** `pedidos.situacao` ∈ `ativo | cancelado | estornado`, sempre escrita; documento anterior à Etapa 8 sem o campo é lido como `ativo`. O ADR-11 continua intacto: cancelar não é transição de entregável. O outro lado da corrida está em `EntregaveisService`, que recusa `iniciar-trabalho` em pedido que não esteja `ativo`, também dentro da transação — o estorno e o início do trabalho leem o mesmo pedido, e um dos dois reexecuta.

**B2 (`docs/decisoes.md`, 3.3 e 5.4, construída no Bloco B) — três condições, o que vai junto, e a pausa.**

- **Estorno exige as três condições juntas:** pedido em `solicitado` (nenhum trabalho iniciado — e portanto nenhum entregável enviado, porque o upload só existe em `em_elaboracao`), **nenhuma reunião com início já passado** (realizada ou não comparecimento), e o pedido **fora de contestação**. Anexos enviados pelo cliente não bloqueiam. O **cancelamento pelo cliente segue as mesmas condições** (regra inviolável 15; decisoes.md, Anexo B). As duas elegibilidades vivem em `packages/shared/src/situacao-pedido.ts` (`impedimentoDoEstorno`, `impedimentoDoCancelamento`), devolvem o **motivo** e não um booleano, e o 409 carrega esse motivo (`motivo` no corpo, ao lado de `message`) — a recusa diz qual condição falhou.
- **Reunião futura não bloqueia: vai junto.** Na mesma transação do cancelamento ou do estorno, as reuniões ativas que ainda não começaram viram `cancelada_com_devolucao`, o slot é liberado e o `METHOD:CANCEL` sai pelo outbox para quem recebeu o convite.
- **`produtosContratados` reflete só pedidos ativos.** Cancelar ou estornar tira o produto, a não ser que outro pedido ativo do mesmo cliente tenha o mesmo produto. Recalculado na mesma transação, a partir dos pedidos do cliente (`pedidos/encerramento.ts`).
- **Contestação (chargeback) pausa o pedido.** É um **marcador** (`pedidos.contestacao`), e não uma situação nova: a contestação provável é a de um pedido já cancelado, porque cancelar não devolve dinheiro, e uma situação `pausado` apagaria o que ele era. O webhook `*.disputed` abre a contestação em `contestacoes/{cobrancaId}` e pausa **todos os pedidos da cobrança** na mesma transação: reuniões futuras canceladas com devolução, e e-mail ao cliente (`pausa-contestacao`, outbox). Enquanto aberta, **nenhuma alteração** passa — cliente, advogado ou administrador: cancelamento, estorno, devolução manual, agendar/remarcar/cancelar reunião, observação, anexo, aceite de termos, eventos de entregável e upload, distribuição. Cada ponto de entrada confere no servidor (`pedidos/pausa.ts`); ler continua livre. O administrador registra o resultado em `/admin/contestacoes`: **ganha** tira a pausa; **perdida** leva os pedidos a `estornado` com estorno de execução `contestacao` (o dinheiro já voltou pelo meio de pagamento, então não há devolução manual nem pelo gateway) e tira o produto de `produtosContratados`. Estorno que o escritório **já tinha devolvido** e contestação perdida na mesma cobrança vira alerta crítico (`pagamento.contestacao-sobre-estorno`). Contestação aberta também impede a eliminação de dados do titular (`lgpd/politica.ts`, `temContestacaoAberta`).

**O texto jurídico da regra ainda não existe.** O aceite no checkout sai com o marcador literal `{{TODO-TEXTO-REGRA-ESTORNO-ADR-12}}` e a versão `checkout-v0-pendente-adr-12`, e o cancelamento com `{{TODO-TEXTO-CANCELAMENTO-JURIDICO}}`, cada um com teste que cai quando o marcador for substituído. A evidência do aceite (`termosVersao`, `termosAceitosEm`) é **copiada para o pagamento** na confirmação: o checkout some pela TTL, e a prova de que o cliente aceitou a regra não pode sumir com ele.

### ADR-13 — Projeto Google Cloud/Firebase no nome do CONTRATADO, faturamento separado

**Contexto.** Ficou decidido que o CONTRATADO cria o projeto Google Cloud/Firebase, não o Marcos (ver Etapa 0.4 do plano de execução). Faltava resolver como o pagamento recorrente, que pela cláusula 3.4 é da CONTRATANTE, acontece sem o Marcos precisar de acesso administrativo ao projeto.

**Mecanismo, confirmado pela documentação do Google Cloud.** Titularidade de projeto (quem administra os recursos, via IAM) e vínculo de pagamento (de onde sai o dinheiro) são conceitos deliberadamente separados na plataforma. Uma conta de faturamento pode pagar por projetos de titularidade de outra pessoa ou organização.

**Decisão.** O CONTRATADO cria e mantém o projeto como `Owner` durante todo o desenvolvimento. O Marcos cria, à parte, sua própria **conta de faturamento** (com o cartão dele e o perfil de pagamentos do Google preenchido por ele), recebe o papel de **Billing Account Administrator** nela, e vincula essa conta de faturamento ao projeto do CONTRATADO. O Marcos nunca precisa de acesso de IAM dentro do projeto para isso.

**Errata (29/09/2026): o estado real é outro.** A conta de faturamento vinculada (`018245-5481E8-45B906`) é do dono do escritório, Auan Bastos, e tem dois `billing.admin`: ele e o CONTRATADO. O Marcos não tem papel nela. O mecanismo acima vale igual; muda só quem é o pagador. Antes da transferência, o escritório indica um segundo `billing.admin` ([`transferencia.md`](entrega/transferencia.md), 1.2 e 6.2).

**Proteção adicional.** O vínculo entre projeto e conta de faturamento pode ser travado (*lock the link*), exigindo permissão nos dois lados para ser desfeito — evita que alguém troque o pagador do projeto por engano ou sem autorização.

**Por que isso não é uma questão nova de LGPD.** A superfície de tratamento de dado pessoal já era a mesma antes desta decisão — Firestore, Firebase Auth e os demais serviços já processavam dado do titular final independentemente de quem fosse o dono técnico do projeto. O que muda é apenas *quem* detém acesso administrativo durante o desenvolvimento, o que já era esperado do CONTRATADO na condição de suboperador (seção 13). Isso não adiciona restrição de serviço nem de residência de dado — as que já existiam (Firebase Auth e Resend fora do Brasil, seção 13) continuam sendo as mesmas, independentemente de quem paga a conta.

**Consequência para a Etapa 13.** Reforça, e não substitui, a necessidade de rotacionar credenciais e transferir a propriedade do projeto ao final — o acesso administrativo do CONTRATADO precisa ser encerrado por completo na entrega, exatamente como já previsto.

### ADR-14 — Google Analytics desativado na criação do projeto

**Contexto.** O console do Firebase oferece a opção de vincular Google Analytics já na criação do projeto.

**Análise, no mesmo raciocínio do ADR-08 (Sentry).** O Analytics processa IP, identificador de dispositivo e comportamento de navegação — dado pessoal pela LGPD — e é mais um subprocessador internacional além dos já mapeados (Firebase Auth, Resend, seção 13). Ele provavelmente exigiria banner de consentimento de cookies na página pública, adicionando atrito de UX exatamente na vitrine que a arquitetura já otimizou para conversão (cold start, pré-renderização). A observabilidade técnica do projeto já está coberta pela seção 9 (Cloud Logging, Cloud Trace); o que o Analytics mediria — conversão de visitante em pré-cadastro — é métrica de marketing, não de infraestrutura, e não estava no escopo original.

**Decisão.** Desativado na criação do projeto.

**Reversibilidade.** Pode ser ligado depois, sob demanda, se o Marcos ou o escritório quiserem medir tráfego da vitrine. Custo de esperar é zero; custo de já nascer ligado sem necessidade clara é mais uma linha na política de privacidade e no mapeamento de subprocessadores por um benefício ainda não solicitado.

**Nota sobre a localização, caso seja ativado no futuro.** O campo de "localização" pedido na configuração do Analytics é o país da conta, usado para moeda e fuso horário dos relatórios — não é onde o dado fica armazenado. Escolher Brasil ali não resolve residência de dado nem substitui a checagem de LGPD que qualquer serviço novo fora do Brasil exige (seção 13).

### ADR-15 — Topologia de domínio: rewrite do Firebase Hosting para o Cloud Run (sem subdomínio de API)

**Contexto.** Definir como o domínio único `lexintegra.com.br` se divide entre o frontend (Firebase Hosting) e o backend (Cloud Run), na Etapa 2.

**Tentativa descartada: subdomínio próprio via Domain Mapping.** A primeira decisão foi mapear `api.lexintegra.com.br` diretamente no Cloud Run via "Domain Mapping". Na prática, essa funcionalidade do Cloud Run **não está disponível na região `southamerica-east1`** (limitação de produto do Google Cloud, restrita a um conjunto fixo de regiões como `us-central1`, `europe-west1`, etc.). A alternativa oferecida pelo próprio console — Load Balancer + NEG serverless — adiciona custo fixo mensal (regra de encaminhamento, na casa de US$ 18-20/mês) incompatível com a estimativa de custo do projeto (R$ 5 a R$ 10/mês, ver seção 12).

**Decisão final.** Domínio raiz (`lexintegra.com.br`) aponta para o Firebase Hosting, servindo o build estático do Angular. A API NestJS é acessada através do próprio domínio raiz, em `lexintegra.com.br/api/**` (e `/api` isoladamente, com uma segunda regra dedicada), via **rewrite do Firebase Hosting** para o serviço Cloud Run (mecanismo do `firebase.json`, diferente do "Domain Mapping" — sem a restrição de região):

```json
{
  "hosting": {
    "rewrites": [
      { "source": "/api", "run": { "serviceId": "api-lexintegra", "region": "southamerica-east1" } },
      { "source": "/api/**", "run": { "serviceId": "api-lexintegra", "region": "southamerica-east1" } },
      { "source": "**", "destination": "/index.html" }
    ]
  }
}
```

A ordem importa: os rewrites de `/api` e `/api/**` precisam vir antes do catch-all `**` do SPA.

**Consequência: sem CORS necessário.** Frontend e backend passam a compartilhar a mesma origem (`lexintegra.com.br`), eliminando a necessidade de configuração de CORS no NestJS.

**Consequência: sem subdomínio nem CNAME de API.** Não há registro DNS separado para `api.lexintegra.com.br` — um mapeamento a menos para propagar e manter no Registro.br.

**Pré-requisito no serviço Cloud Run.** Precisa aceitar invocações não autenticadas (`--allow-unauthenticated`), senão o rewrite do Hosting não consegue alcançá-lo.

**Consequência para o Terraform da Etapa 2.** O `firebase.json` com esses rewrites, e o serviço Cloud Run com `allUsers` como invocador, precisam ser tratados como parte do entregável da Etapa 2 — não é configuração incidental, é a decisão de topologia registrada aqui.

---

### ADR-16 — Defesas da fronteira pública, e por que elas não são simétricas

**Contexto.** A seção 6 lista três defesas para a fronteira 1 (pública, sem identidade): App Check, rate limiting e validação de entrada. A Etapa 6 as implementou, e as três acabaram com escopos diferentes — o que merece registro, porque cada assimetria foi uma escolha e não um esquecimento.

**Decisões.**

1. **App Check só nas rotas `@Publico()`.** As rotas autenticadas já passam por `verifyIdToken(token, true)` a cada requisição, que é barreira mais forte; exigir App Check também nelas não acrescentaria quase nada e quebraria o painel administrativo enquanto as chaves não existirem. O health é a única rota pública isenta: o startup probe do Cloud Run não é um navegador e não tem como produzir token.

2. **A verificação é ligada por variável, e a ausência derruba o boot em produção.** `APP_CHECK_ENFORCE` aceita `"true"` ou `"false"`, e nada mais. Um padrão silencioso escolheria sozinho entre recusar todo tráfego legítimo e não verificar nada, e as duas são decisões grandes demais para um valor omitido tomar. Enquanto o provedor não existir no console do Firebase, o valor correto em produção é `"false"` declarado de propósito.

3. **O App Check é inicializado sob demanda no navegador, no primeiro toque no formulário — não no carregamento da página.** O provedor baixa o script do reCAPTCHA, e esse script recebe IP e sinais de navegação de quem só está lendo a home. É o mesmo raciocínio do ADR-14 contra o Analytics: dado de visitante indo para terceiro sem necessidade é mais uma linha na política de privacidade e no mapeamento de subprocessadores. O custo é um score de reCAPTCHA um pouco pior, por observar a pessoa por menos tempo.

4. **O rate limiting é um guard próprio, em memória, sem dependência nova.** `@nestjs/throttler` declara par `@nestjs/common ^11` e o projeto está no 12; um par insatisfeito num guard de segurança é risco desnecessário, e o extrator de IP teria de ser substituído de qualquer forma por causa dos saltos de proxy. É por instância, como o ADR-02 já registrou. O guard é o primeiro da cadeia: recusar cedo custa uma consulta a um `Map`, recusar depois custa um `verifyIdToken` — uma ida ao Firebase por requisição.

5. **A liberação da vitrine é um token opaco, verificado no servidor.** O pré-cadastro emite `<id>.<segredo>`; o servidor guarda só o hash. O navegador lembra a liberação em `localStorage`, com o mesmo prazo que o servidor promete — mas isso é a lembrança da autorização, não a autorização: armazenamento de navegador é editável, e sem a verificação no `PreCadastroGuard` a regra "o catálogo só aparece depois do cadastro" seria uma sugestão.

**Consequência assumida.** O rate limiting por instância tolera até três vezes o limite configurado (`max_instance_count = 3`), e um atacante com muitos endereços consegue zerar o contador de uma vítima ao encher o mapa. As duas aproximações são conhecidas; a defesa contra automação em massa é o App Check, não o contador.

### ADR-17 — Armazenamento atrás de uma porta, com adaptador falso

**Contexto.** A Etapa 11 precisa emitir URL assinada, ler faixa de bytes, mover objeto entre buckets e excluir. O projeto **não tem emulador de Cloud Storage** configurado no `firebase.json`, e não há um oficial que cubra URL assinada com a fidelidade necessária.

**Decisão.** O SDK do Cloud Storage vive atrás da interface `Armazenamento` (`apps/api/src/armazenamento/`), com dois adaptadores: `GcsArmazenamento` em produção e `ArmazenamentoFalso` em memória para desenvolvimento e testes. É a mesma forma do ADR-07.1 para e-mail, e pelo mesmo motivo.

**Consequências.**

- A suíte de integração roda o ciclo inteiro — pedido de URL, confirmação, veredito, movimentação, exclusão — sem tocar a rede. Sem a porta, "testar contra o de verdade" significaria testar contra o bucket de produção.
- Em produção, `BUCKET_QUARENTENA` e `BUCKET_ARQUIVOS` ausentes são **erro de inicialização**, não degradação para o falso. Um serviço que sobe "saudável" guardando arquivos num `Map` só aparece quando um cliente diz que o entregável sumiu.
- Sob emulador, o falso é usado **mesmo com os buckets definidos** — senão a suíte de integração falaria com o Cloud Storage real.
- Uma regra de `dependency-cruiser` impede que qualquer módulo fora de `armazenamento/` importe `@google-cloud/storage`.

**A armadilha que isto documenta.** O Cloud Run usa credencial de ambiente, sem chave privada em disco. Assinar uma URL passa pela API de IAM (`signBlob`), o que exige `roles/iam.serviceAccountTokenCreator` da service account **sobre si mesma** (`infra/terraform/varredura.tf`). Sem essa concessão, a emissão falha em produção e **funciona na máquina do desenvolvedor**, que tem credencial de usuário com chave.

---

### ADR-18 — Topologia da varredura: Cloud Tasks → API → scanner

**Contexto.** O ClamAV precisa rodar isolado (seção 3.2). A questão é quem orquestra: o scanner poderia receber a tarefa da fila e escrever o resultado no banco sozinho.

**Decisão.** A fila chama a **API**; a API chama o scanner e decide. O scanner recebe um caminho e devolve um veredito — não lê Firestore, não conhece pedido, entregável nem cliente, e não escreve nada.

**Por quê.** É o que mantém a exceção da seção 3.2 honesta. O contêiner separado se justifica "porque o scanner não contém regra de negócio"; um scanner que escrevesse status no banco recriaria exatamente o problema que a Cloud Function tinha — lógica de domínio num segundo artefato de deploy, com dois pipelines, dois IAM e duas suítes de teste.

**Consequências.**

- **A conferência de magic bytes fica na API**, que lê os primeiros bytes por faixa (`Range: bytes=0-N`). Pô-la no scanner economizaria uma leitura e traria conhecimento de política de upload para dentro do contêiner burro.
- **São duas conferências, e nenhuma cobre a outra.** O ClamAV responde "tem malware conhecido?"; os magic bytes respondem "isto é mesmo um PDF?". Um HTML com extensão `.pdf` passa limpo pelo antivírus e, servido de um domínio que compartilhe cookie com a aplicação, vira XSS na própria origem.
- **`indisponivel` não é `infectado`.** Scanner fora do ar faz a tarefa falhar para o Cloud Tasks reentregar; tratá-lo como reprovação apagaria arquivo legítimo por indisponibilidade de infraestrutura.
- O scanner **não aceita invocação anônima** — diferente da API, que precisa aceitar por causa do rewrite do Hosting (ADR-15). Só a service account da API tem `run.invoker`.
- Primeira fila do Cloud Tasks do projeto. A Etapa 7 reusa a mesma infraestrutura para o outbox.

---

### ADR-19 — Pagamento: PIX transparente, cartão pelo checkout hospedado, e a trava contra produção no código

**Contexto.** A seção 7.1 e o escopo da Etapa 8 pediam "checkout transparente do AbacatePay com Pix e cartão", sem redirecionamento. A documentação atual da API v2, lida no início da Etapa 8, diz outra coisa:

- o checkout **transparente** aceita **só PIX**;
- **cartão** existe só no checkout **hospedado**, que redireciona o cliente para a página do gateway e exige os produtos cadastrados antes no gateway;
- o estorno é **só integral**, por cobrança (ver a errata do ADR-12);
- sandbox e produção usam **a mesma URL** — o ambiente é decidido pela chave (`abc_dev_…` ou `abc_prod_…`);
- o webhook se autentica por `?webhookSecret=` na URL **e** por `X-Webhook-Signature` (HMAC-SHA256 em base64 sobre o corpo cru), e o envelope traz `id` (do log), `event`, `devMode` e `data`. **Errata do Bloco B:** a chave do HMAC é pública; quem autentica é o segredo (ver abaixo).

**Decisões.**

1. **PIX pelo transparente, cartão pelo hospedado.** O QR do PIX aparece na própria página; o cartão leva à página do gateway e volta para `/checkout?id=`, onde o polling mostra o resultado. **É desvio da 7.1** ("sem redirecionamento"), e precisa ser comunicado à CONTRATANTE.
2. **O produto no gateway é função do snapshot**, e não do produto vivo: `lex_{produtoId}_{hash(nome, descrição, preço)}`, com o mapeamento guardado em `produtos-gateway/{externalId}`. O CRUD do catálogo continua sem efeito colateral externo; mudar o preço gera outro produto no gateway na próxima compra, e a cobrança sai sempre pelo preço congelado.
3. **A intenção de compra existe antes da cobrança**, como a 7.1 já exigia. `checkouts/{checkoutId}` guarda o snapshot de cada item (regra inviolável 5), e `checkoutId = hash(carrinhoId + hashItens + metodo)`:
   - repetir o checkout com o mesmo carrinho devolve a cobrança já criada;
   - carrinho alterado gera outro documento, e o anterior vira `substituido`;
   - se o QR do substituído for pago mesmo assim, o pagamento é honrado com o snapshot **dele** e emite alerta de aviso — o administrador decide estornar.
   O `externalId` da cobrança é o `checkoutId`, e é por ele que o webhook acha a intenção.
4. **Sem CPF.** No transparente, `customer` é opcional — e, se enviado, exige nome, CPF, e-mail **e celular** juntos. Foi **confirmado na documentação**, e não assumido, que a cobrança sai sem ele. O checkout pede só nome e e-mail, e a minimização da seção 13 continua de pé.
5. **A trava contra produção vive no código**, porque a URL não separa os ambientes e a chave errada no secret certo não falharia em lugar nenhum — só cobraria de verdade:
   - `PAGAMENTOS_MODO` aceita `desligado` ou `sandbox`, e em produção é obrigatória;
   - `producao` **recusa subir** (regra inviolável 20);
   - `sandbox` só aceita chave `abc_dev_`, e confere `devMode === true` em **toda** resposta do gateway e em **todo** webhook — evento simulado nunca cria conta paga;
   - sem chave e fora de produção, o gateway é o **falso**, com segredos de webhook de desenvolvimento que só valem nesse caso;
   - o Terraform declara `PAGAMENTOS_MODO = "desligado"` sem referenciar secret novo, e o hook do agente bloqueia `abc_prod_`.
6. **O webhook recusa antes de ler.** `AssinaturaWebhookGuard` confere o segredo e o HMAC do corpo cru em tempo constante, e qualquer falha é 401 sem nenhuma escrita. O corpo cru chega porque `rawBody: true` está em `OPCOES_DA_APLICACAO`, usada por `main.ts` e por todo arnês HTTP de teste — uma opção só em `main.ts` faria a suíte validar um HMAC que produção nunca veria. Evento assinado e ilegível responde 422 com alerta crítico.
7. **A confirmação é uma transação, com a conta resolvida antes dela.** A conta no Auth é criada fora da transação (efeito externo, regra 2), de forma idempotente, por `ContasClienteService` — o segundo escritor de claim da regra 17 emendada (o terceiro, só de `admin`, é `AdministradoresService`, da B2). Dentro da transação: o pagamento (`create`), os pedidos a partir do snapshot, o documento do cliente, o evento `acesso-cliente` no outbox e o checkout em `pago`.

**Casos anômalos**, todos gravando o pagamento e nenhum respondendo 200 em silêncio:

| Caso | `pagamentos.situacao` | Pedidos | Alerta |
|---|---|---|---|
| valor cobrado ≠ total congelado | `divergente` | não cria | crítico |
| e-mail já é conta de advogado ou administrador | `conflito_de_conta` | não cria | crítico |
| checkout inexistente (apagado pela TTL, ou desconhecido) | `orfao` | não cria | crítico |
| checkout `substituido` pago | `confirmado`, com `checkoutSubstituido` | cria, com o snapshot dele | aviso |

**Evento assinado que não vira pagamento nem estorno também não é silencioso** (acrescentado na revisão do PR #21). A tabela de eventos da documentação v2 (consultada em 15/09/2026) lista `checkout.completed` como o evento do checkout hospedado — mas **não mostra payload de evento nenhum, nem diz se o hospedado pago com cartão emite o mesmo nome** que o pago com PIX. Se o nome real for outro, responder "200, ignorado" seria cliente pago sem pedido e sem conta, sem nada falhar. Então o evento que não é pagamento nem estorno cai em três casos:

| Evento | Resposta | Alerta |
|---|---|---|
| documentado e alheio a este sistema (`subscription.*`, `transfer.*`, `payout.*`) | 200, `ignorado` | nenhum |
| chargeback (`checkout.disputed`, `transparent.disputed`) | 200, `alertado` — **desde a B2, pausa os pedidos da cobrança** (errata do ADR-12) | crítico, `pagamento.contestacao`, com o id da cobrança |
| qualquer outro nome | 200, `alertado` | crítico, `pagamento.webhook-evento-desconhecido`, com nome, id do log e da cobrança |

200 e não 5xx: reentregar não faria o código entender o evento, e um webhook que recusa em série pode ser desativado pelo gateway. O nome do evento de conclusão do cartão é o **item 1** do roteiro do sandbox; se ele desmentir a documentação, a correção é uma linha em `EVENTOS` (`pagamentos/webhook/evento.ts`).

**Não há coleção de eventos recebidos ("inbox").** A idempotência do pagamento é o próprio `pagamentos/{cobrancaId}` (errata do ADR-04), e a do estorno é o estado de `estornos` e `pagamentos.estornoGateway` — um `*.refunded` reentregue encontra `gateway_confirmado` e responde 200 sem escrita.

**O `webhookSecret` na URL e o log de requisição — mitigado no Bloco B (23/09/2026).**

*O problema.* O AbacatePay autentica o webhook pondo o segredo na query string ("cada webhook tem um secret único, que vai na query string"), e é a URL que a plataforma registra. A checagem de 15/09/2026, na configuração do projeto `plataforma-juridica-36bda`, achou:

- **o log de requisição do Cloud Run guarda a query.** O `httpRequest.requestUrl` de `run.googleapis.com/requests` vem com a parte depois do `?`. O Firebase Hosting não gravava log no Cloud Logging (nenhuma entrada `firebase_domain` em 30 dias);
- **nenhuma exclusão.** O bucket `_Default` retém 30 dias, sem campo restrito;
- **quem lê esse log.** A conta humana com `roles/owner`, que já lê o Secret Manager, e a **SA padrão do Compute**, com `roles/editor`: essa tem `logging.logEntries.list` e **não** tem `secretmanager.versions.access`, então o log ampliaria o acesso dela. Indiretamente, também quem emite token para essa SA (`api-lexintegra-run` e `firebase-adminsdk-fbsvc`, com `serviceAccountTokenCreator` no projeto inteiro). *(Bloco D: a concessão de projeto da `api-lexintegra-run` saiu, e ela só emite token para si mesma, que é o que a assinatura de URL exige — ADR-17. A da `firebase-adminsdk-fbsvc` é gerida pelo Firebase e segue no projeto, pendente de decisão.)*

*O inventário completo do Bloco B* — todo lugar por onde a URL passa:

| Lugar | O segredo aparecia? | Depois do Bloco B |
|---|---|---|
| Log de requisição do Cloud Run | sim | exclusão no Cloud Logging |
| Log da aplicação | não — nenhum código loga URL, e o guard loga só o motivo | teste que falha se a query aparecer (`webhook-sem-segredo-no-log.integration-spec.ts`) |
| Spans do OpenTelemetry (Cloud Trace) | **sim**, quando amostrado: o `instrumentation-http` grava `url.query`, e a lista de redação padrão dele não tem `webhookSecret` | `webhookSecret` redigido (`observabilidade/instrumentacao-http.ts`), com teste sobre a instrumentação de verdade |
| Spans que o próprio Cloud Run gera | desconhecido — é da plataforma | roteiro de conferência manual |
| Error Reporting | não — nossas entradas não levam `httpRequest` nem URL | roteiro de conferência manual |
| Log do Firebase Hosting | não, integração desligada; gravaria a query se ligada | a mesma exclusão já cobre |
| Painel do AbacatePay | sim — a configuração do webhook e os Webhook Logs | fora do nosso controle: **acesso ao painel equivale a acesso ao segredo** |

*A errata que o inventário trouxe: o segredo é a trava, e o HMAC não autentica ninguém.* Este ADR dizia que "a trava de verdade é o HMAC; o segredo da URL é a segunda fechadura". Está invertido. A documentação de segurança de webhooks do AbacatePay (`docs.abacatepay.com/pages/webhooks/security`, lida em 23/09/2026) publica a chave do HMAC na própria página, **igual para todas as contas**: quem lê a página assina um evento válido. E a confirmação não consulta o gateway — lê a cobrança do próprio evento. Então o `webhookSecret` é a **única** autenticação real do webhook: sem ele, um comprador que conhece o próprio `checkoutId` (está no `?id=` da tela de checkout) e o total poderia forjar o `transparent.completed` e receber o serviço sem pagar.

*As opções.*

1. **Webhook sem o segredo na URL.** **Inviável.** A documentação trata o secret como campo obrigatório na criação do webhook e diz que ele vai sempre na query, sem alternativa por cabeçalho (`docs.abacatepay.com/pages/webhooks`). E mesmo que fosse possível, o HMAC de chave pública ficaria sozinho — nenhuma autenticação.
2. **O segredo continua na URL e não chega a log nenhum.** **Escolhida.** `google_logging_project_exclusion` com filtro pelo **nome do parâmetro** (`httpRequest.requestUrl:"webhookSecret="`), e não pelo caminho: cobre o Cloud Run e, de antemão, o Hosting; não quebra se a rota mudar de nome; e `assinatura.spec.ts` lê o `.tf` para conferir que o filtro usa o mesmo nome que o guard (`PARAMETRO_SEGREDO_WEBHOOK`). Redação do mesmo nome nos spans. O que se perde: o log de plataforma de cada chamada ao webhook (status, latência, origem). A compensação é a linha `webhook.recebido` da própria aplicação — evento, id e resultado, sem URL —, somada ao WARNING do guard em cada recusa; as métricas de plataforma do Cloud Run não vêm de log e continuam. Nenhuma métrica nem alerta lia o log de requisição. O papel `roles/logging.configWriter` já tinha sido concedido a `terraform-ci` na Etapa 12.
3. **Aceitar conscientemente**, tratando acesso ao Cloud Logging e ao Trace como acesso a credencial. Descartada: o log amplia o acesso da SA do Compute, e a opção 2 custa pouco.

Campo restrito no bucket (`httpRequest.requestUrl`) continua descartado: esconderia a URL de todas as rotas.

*Limites da opção 2, conhecidos.* A exclusão de projeto vale para o sink `_Default`: um sink novo não a herda e precisa repeti-la. O que foi gravado antes do apply fica até vencer os 30 dias — hoje não há segredo de produção, então não há o que limpar. O painel do AbacatePay continua mostrando o segredo.

*O que fica para depois, e por quê.* A defesa que tira do segredo o papel de trava única é **a confirmação consultar a cobrança no gateway** (status pago e valor) antes de criar o pedido — um segredo vazado passaria a permitir só ruído, e não serviço grátis. Fica para o bloco seguinte: depende de `/transparents/check` e `/checkouts/get`, cujos formatos de resposta nunca foram observados no sandbox, e entraria no caminho crítico do pagamento. A limpeza do IAM (tirar `roles/editor` da SA do Compute e reduzir o `serviceAccountTokenCreator` ao escopo da própria SA) foi o Bloco D: a remoção do `roles/editor` é operação humana, com inventário, conferência e caminho de volta em `docs/runbooks/limpeza-infra.md`, seção 2; o `serviceAccountTokenCreator` da `api-lexintegra-run` ficou só sobre ela mesma, com a conferência de produção na seção 3.

*Rotação.* O segredo de produção **só deve ser gerado depois deste bloco mesclado e da exclusão aplicada**. Os segredos das rodadas de sandbox eram descartáveis e locais (`openssl rand`, no roteiro), e o log local é apagado ao fim de cada rodada.

**O texto que sai para o gateway passa por um filtro, e isso veio da rodada no
sandbox (16/09/2026).** A descrição da cobrança PIX ia como `LexIntegra — 2
servico(s)`, e o AbacatePay respondeu **HTTP 400, "Disallowed character in
description"**: ele recusa o travessão. A suíte inteira passava porque o gateway
falso aceitava qualquer texto — o falso agora recusa igual, que é a correção que
importa. O literal era o menor dos problemas: o **nome e a descrição do produto**
no checkout hospedado vêm do catálogo, escrito por gente, e texto jurídico usa
travessão, reticências e aspas curvas o tempo todo; o catálogo que o escritório
criar pelo painel levaria a compra por cartão ao mesmo 400 em produção. `pagamentos/gateway/texto-do-gateway.ts`
é o único lugar que prepara esse texto: troca a pontuação tipográfica pelo
equivalente ASCII, descarta o que sobra e corta num teto conservador. **Acento
fica** — nada na rodada disse que incomoda, e é nome de produto e de gente. O
conjunto exato de caracteres aceitos continua não documentado, e é uma linha do
roteiro.

**Riscos aceitos.**

- **O formato dos eventos veio da documentação, e o sandbox já desmentiu uma parte.** Observado em 16/09/2026, no `transparent.completed` de um PIX: **sem `id` na raiz** (corrigido — ver a segunda errata do ADR-04), `devMode` na raiz, e a cobrança em `data.transparent`, com `id`, `externalId` e `amount`. A leitura procura primeiro na chave do prefixo do evento. `transparent.refunded` também foi observado e processado de ponta a ponta no fim da rodada; para `checkout.*` (cartão), `data.checkout` é **analogia ainda não observada** — o cartão está bloqueado por homologação de conta, e as outras chaves conhecidas seguem como alternativa. Toda resposta do gateway continua validada por schema. O resto da conferência está no roteiro `docs/runbooks/checkout-sandbox.md`, em andamento.
- **A validade do link do checkout hospedado não está documentada.** Vinte e quatro horas foi o valor conservador (`VALIDADE_CHECKOUT_HOSPEDADO_MS`); ele só decide quando a tela para de oferecer o link e quando a TTL apaga o documento.
- **A resposta a um segundo estorno da mesma cobrança não está documentada.** Quando o gateway recusa, o adaptador consulta a cobrança e trata `REFUNDED` como "já estornado".
- **O cartão redireciona**, e a experiência deixa a plataforma no momento mais sensível da compra.
- **O cartão depende de homologação da conta pelo AbacatePay, e isso não está no nosso controle.** Na rodada do sandbox (16/09/2026), o checkout hospedado com cartão foi recusado com `HTTP 400: CARD is not available for this store`. Não há endpoint para consultar ou pedir a habilitação, e nenhuma configuração visível no painel resolve — é processo da conta, com prazo de terceiro. Sem ela, **o cartão não funciona em ambiente nenhum, nem em produção**; o PIX não é afetado, e foi validado de ponta a ponta. Consequência para esta decisão: o caminho do cartão segue **não testado** contra o gateway, e com ele o nome do evento de conclusão (`checkout.completed` ou outro). A proteção enquanto isso é o alerta crítico de evento desconhecido, acima. O que fazer — quem pede a homologação, se ela vale por conta ou por ambiente, e o que a tela mostra se o lançamento chegar antes dela — está no "Só você" da Etapa 8, em `docs/plano-de-execucao.md`. **Decidido na B2 (decisões 3.4): se a homologação não sair antes do lançamento, o cartão aparece desabilitado com "em breve" e o lançamento segue só com PIX.** O interruptor é `PAGAMENTOS_CARTAO` (`habilitado | desabilitado`, obrigatória em produção, Terraform `pagamentos_cartao` com padrão `desabilitado`, `pagamentos/gateway/cartao.ts`). O servidor recusa `metodo: cartao` com 422 antes de qualquer leitura; a tela lê `GET /api/checkout/metodos` (pública no mesmo sentido do checkout: token do pré-cadastro e App Check) só para não oferecer o que vai ser recusado. Ligar é trocar o padrão da variável em PR, sem mudar código.


**Emenda de 18/11/2026 — o teto de parcelas vai na cobrança (`card.maxInstallments`).** Até aqui o site só **anunciava** a parcela: o pedido de checkout hospedado não levava campo de parcelas, e a página do gateway oferecia até 12x em qualquer compra. A documentação da API v2 passou a descrever `card.maxInstallments` (inteiro de 1 a 12) em `POST /checkouts/create`, e o adaptador agora o envia em toda cobrança de cartão. O número sai de `parcelasDoCarrinho`, calculado **no servidor sobre os snapshots congelados** da intenção, nunca do navegador: o menor entre os itens, e 1 quando há um serviço avulso (o carrinho misto vai inteiro à vista, decisão de 18/11/2026, porque o gateway aceita um teto só por cobrança). É o que faz "parcelamento só em assinatura" valer fora da tela. Teto fora de 1 a 12 é recusado nos dois adaptadores antes de qualquer chamada. **Não provado no sandbox:** o campo veio da documentação, e a conferência (a página respeita o teto; o mínimo de R$ 10,00 por parcela que a documentação cita) está no CHECKLIST e em `docs/runbooks/checkout-sandbox.md`, seção 4.

**Emenda de 04/12/2026 — o tipo sai da conta das parcelas.** O escritório devolveu o questionário de 01/12/2026 com a tabela do catálogo anotada: quantas vezes **cada** serviço parcela no cartão, avulsos inclusive (2x e 3x em dezenove deles; quatro só à vista; o Prime de 3 meses passou a 6x). A regra "parcelamento só em assinatura" deixa de existir: `parcelasAnunciadas` devolve o `parcelas` gravado no produto, em qualquer tipo, e `esquemaNovoProduto` não cruza mais tipo com parcelas (o teto de 1 a 12 continua). O resto desta emenda fica: o teto vai na cobrança, é calculado no servidor sobre os snapshots e é o **menor** entre os itens, porque o gateway aceita um teto só por cobrança — um item à vista ainda leva a compra inteira para a vista, e um avulso em 3x limita um plano de 12x a 3x. O aviso do carrinho (`carrinhoLimitaParcelamento`) aparece sempre que algum item parcelaria mais sozinho.

---

### ADR-21 — Agendamento de reunião: as regras que o contrato não fixa

**Estado: CONFIRMADO em 29/09/2026** (`docs/decisoes.md`, 3.2 e Anexo B): as oito decisões
de produto abaixo, a antecedência mínima para marcar (**F**) e o cancelamento pelo escritório
(**H**), que ganhou o e-mail de convite a remarcar. O ADR-05 decidiu *como* a sala nasce
(Graph API, app-only) e o ADR-12 decidiu a janela de 24 horas do cancelamento; entre os dois
sobrava um conjunto de regras que a Etapa 10 precisava responder para existir e que nenhum
documento fixava. Elas continuam isoladas o suficiente para mudar sem reescrever o módulo.

#### As oito decisões de produto

1. **Quais horários o cliente vê.** Só os slots do advogado **distribuído para aquele
   pedido** (`pedidos.advogadoId`). Pedido com `distribuido == false` não agenda, e a tela
   diz isso ("seu pedido ainda está em análise"). A alternativa — mostrar a grade de todos
   os advogados e atribuir quem tiver o horário — inverteria a distribuição do item 2.5.6,
   que é decisão do administrador e não do cliente.

2. **Pré-condições para agendar.** Pedido com `situacao == 'ativo'`. Pedido cancelado ou
   estornado não marca reunião; é o mesmo eixo que o ADR-12 separou do estado do entregável.

3. **Janela de validade.** Conta a partir de `pedidos.criadoEm`, que é o momento da
   confirmação do pagamento. O início da reunião precisa cair dentro de
   `criadoEm + prazoValidadeReunioesDias`, lido do **snapshot** (regra inviolável 5).
   **A expiração é calculada na leitura, sem job no Cloud Scheduler**, como a semana da
   disponibilidade (seção 8). O job de "expiração da janela de 12 meses" que a seção 8
   listava **deixa de existir**: ele não tem nada a fazer que a leitura não faça, e um job
   a mais é uma peça móvel que falha em silêncio. Já são cinco jobs; um sexto só se
   justificaria com um **e-mail de aviso de vencimento**, e **ele não entra no
   lançamento** (decisoes.md, 3.2): sem sexto job.

4. **Consumo do saldo.** Saldo = `quantidadeReunioes` do snapshot menos as reuniões do
   pedido em qualquer estado **exceto** `cancelada_com_devolucao`. Não comparecimento
   consome o saldo (ADR-12) **sem precisar de marcação manual de "realizada"**: a reunião
   agendada já consumiu, e ninguém precisa lembrar de fechar nada. É o que evita um estado
   "compareceu?" que só existiria para ser preenchido errado.

5. **Intervalo mínimo.** A distância entre o início da nova reunião e o início de cada
   reunião **ativa daquele pedido** precisa ser ≥ `intervaloMinimoReunioesDias × 24h`.
   Reuniões `cancelada_com_devolucao` não contam. Na remarcação, a própria reunião sendo
   remarcada não conta contra si mesma. **Pedidos diferentes não se afetam** (seção 5.4) —
   a consequência de negócio já registrada lá: um cliente com três pedidos ativos pode
   marcar três reuniões na mesma semana.

6. **Regra das 24h.** Cancelamento com `agora <= inicio − 24h` devolve o crédito
   (`cancelada_com_devolucao`); com menos que isso, consome (`cancelada_sem_devolucao`).
   **A remarcação segue a mesma janela**, medida contra o `inicio` **atual** da reunião:
   com menos de 24 horas o cliente só pode cancelar, sem devolução. Remarcar dentro das 24h
   seria a forma óbvia de contornar a regra do ADR-12 — marca-se outro horário em vez de
   cancelar, e o crédito nunca se perde.

7. **A sala do Teams na remarcação e no cancelamento.** Na remarcação o link é
   **reaproveitado**, sem chamar o Graph de novo: só o convite muda. No cancelamento a sala
   **não é apagada** no Teams — um link órfão é inofensivo, e apagá-lo seria mais um efeito
   externo com falha própria, retentativa própria e um alerta a mais para alguém ignorar.
   **Ponto a revisitar** se o escritório passar a considerar sala órfã um problema de
   conformidade.

   **Errata (01/11/2026, `feat/ligar-teams`).** Revisitado: com as salas numa conta
   organizadora só, uma sala de reunião cancelada é um link que ainda abre uma sala do
   escritório. **No cancelamento a sala é apagada** (`DELETE`, evento
   `remover-sala-reuniao` no outbox) e **na remarcação ela muda de horário** (`PATCH`,
   evento `atualizar-sala-reuniao`), porque a sala expira a partir do horário que tem. O
   link continua o mesmo na remarcação. Os dois usam o organizador e a sala gravados na
   reunião.

8. **Horários.** Guardados em UTC, como o slot já faz. Exibidos e escritos no convite em
   `America/Sao_Paulo`. O fuso é explícito em todo cálculo (ver `packages/shared/src/semana.ts`):
   o Cloud Run roda em UTC, e às 22h de um domingo brasileiro um cálculo sem fuso responde
   pela semana seguinte.

#### As decisões que o código impôs

Estas não são de produto: saíram de restrições reais do Firestore, do Graph e das suítes
que já existem. Estão aqui porque mudá-las é mudar o módulo, não um parâmetro.

**A. O ID da reunião é estável e sequencial (`r001`, `r002`, …), e não é o ID do slot.**
A regra inviolável 4 sugere o ID determinístico do slot, e ele **não serve** aqui. A
remarcação **atualiza o mesmo documento** — troca `slotId`, `inicio` e `fim`, incrementa
`sequence`, libera o slot antigo e reserva o novo. Três razões, e cada uma sozinha já
derruba a alternativa:

- o `externalId` que identifica a sala no Graph **é o `reuniaoId`**, e um ID que muda
  criaria uma segunda sala a cada remarcação;
- uma reunião cancelada continuaria ocupando o ID do slot, e uma reserva futura no mesmo
  horário colidiria com ela;
- eventos de outbox em trânsito referenciam `reuniaoId`, e ficariam órfãos.

A regra 4 continua honrada onde ela funciona: a **exclusividade** vive no campo `reserva`
do documento do slot (`disponibilidades/{advogadoId}_{inicioISO}`), lido e escrito dentro
da transação, **sempre presente** pela armadilha de sempre — `where(campo,'!=',null)`
ignora documento sem o campo. Duas reservas concorrentes no mesmo slot: uma reexecuta e
perde. Duplo clique no slot **já reservado pelo mesmo pedido** devolve a reunião existente
(200), e não 409 — é duplicata esperada, não conflito.

**A.1 A serialização por PEDIDO é um segundo mecanismo, e é obrigatória.** Agendar,
remarcar e cancelar **leem e escrevem o documento do pedido** (`reunioesEmitidas`, um
contador **fora do snapshot**, que é imutável), e é dele que sai o próximo `rNNN`. A
transação do Firestore só entra em conflito nos documentos que ela **toca**: duas
requisições do mesmo pedido para **slots diferentes** tocariam documentos diferentes, não
conflitariam, e passariam as duas — furando o saldo e o intervalo, colidindo no `rNNN`, e
fazendo a leitura de duplicata devolver a reunião errada. O campo `reserva` do slot não
cobre esse caso, porque os slots são outros. Escrever o pedido é o que põe as duas em série.

**B. O advogado no Microsoft 365 é identificado por `usuarioTeams`, só object ID do Entra.**
`POST /users/{userId}/onlineMeetings/createOrGet` aceita permissão de aplicação
(`OnlineMeetings.ReadWrite.All` mais a application access policy), `externalId` é
obrigatório, a resposta é 201 ao criar e 200 ao reaproveitar, e a reunião **não aparece no
calendário do usuário** — o que confirma que `Calendars.ReadWrite` continua desnecessária
(ADR-05). Mas o `{userId}` é o **object ID do Entra**, e não o uid do Firebase: o documento
`advogados/{uid}` ganhou `usuarioTeams`, **validado como GUID**. Aceitar UPN no lugar seria
mais cômodo e faria a integração depender de o e-mail da plataforma ser o mesmo do
Microsoft 365 do escritório — suposição que quebra em silêncio no dia em que um advogado se
cadastrar com outro endereço. O adaptador do Graph recusa com erro claro e **reentregável**
quando o campo está vazio.

**Errata de B (01/11/2026, `feat/ligar-teams`): a sala é da conta organizadora.** Por
decisão do escritório, as salas são criadas por uma **conta organizadora** do tenant
(`operacional@`, Business Basic), e advogado e cliente entram como convidados anônimos.
O `{userId}` do caminho passa a ser `TEAMS_ORGANIZADOR_PADRAO`, obrigatório no modo
`graph`; o campo do advogado foi **renomeado para `organizadorTeams`**, continua só GUID e
opcional, e sobrepõe a conta quando o advogado tiver licença própria (a leitura aceita o
nome antigo). O organizador escolhido é **gravado na reunião** (`organizadorId`) antes da
primeira chamada, e a nova tentativa, o PATCH e o DELETE usam o gravado. Três
consequências:

- o `externalId` passou a ser `{pedidoId}-{rNNN}`. A identidade da sala no `createOrGet` é
  o trio (tenant, organizador, `externalId`), e com um organizador só o `r001` de dois
  pedidos casaria — o segundo pedido receberia a sala do primeiro;
- a criação são duas chamadas: `createOrGet` (idempotente) e `PATCH` com as opções da
  sala (todos apresentam, sem chat, sem gravação automática, ninguém no lobby), porque o
  `createOrGet` não aceita essas opções. O link só sai depois do PATCH;
- a conferência do object ID no tenant (`GET /users`, `User.Read.All`) saiu: o aplicativo
  fica só com `OnlineMeetings.ReadWrite.All`.

A trava contra agendamento duplo continua **por advogado** (`{advogadoId}_{inicio}`): a
conta organizadora tem reuniões simultâneas de advogados diferentes.

**D. Atribuição e suspensão respeitam reunião futura.** Atribuir, remover atribuição e
suspender advogado respondem **409 enquanto houver reunião futura ativa** do pedido — ou do
advogado, na suspensão. Sem isso, trocar o advogado de um pedido deixaria uma reunião
marcada com quem não atende mais o caso, e a sala já criada em nome dele.

**E. `VTIMEZONE` fixo em −03:00, sem bloco `DAYLIGHT`.** O Brasil não tem horário de verão
hoje. Um bloco `DAYLIGHT` escrito "por precaução" descreveria uma regra que não existe, e
os clientes de calendário a aplicariam — deslocando reuniões em uma hora numa parte do ano.
Se o horário de verão voltar, **este** é o ponto único a mudar, como o `hora + 3` da grade
de disponibilidade.

**F. Antecedência mínima para agendar: 24 horas. Confirmada em 29/09/2026.** Marcar para
daqui a dez minutos não dá ao advogado tempo de se preparar nem à sala tempo de ser criada —
a criação passa pelo outbox e pode ser reentregue. Vive numa constante em
`packages/shared/src/regras-reuniao.ts`.

**G. Advogado suspenso não recebe reunião.** A transação de agendar e a de remarcar leem
`advogados/{advogadoId}` e recusam se estiver suspenso. É o outro lado de **D**: sem as
duas, marcar na agenda de quem acabou de perder o acesso seria o caso comum, e não o raro.
As duas juntas **estreitam** a corrida entre "suspender" e "marcar", mas não a fecham — ver
"Um risco aceito", abaixo.

**H. Cancelamento pelo escritório, sempre com devolução. Confirmada em 29/09/2026.** O
escritório precisa poder desmarcar — advogado doente, agenda remanejada — e nesse caso a culpa
não é do cliente: a reunião volta ao saldo (`cancelada_com_devolucao`) **com qualquer
antecedência**, inclusive dentro das 24 horas. Reaproveita o mesmo serviço do cancelamento do
cliente, com o ator vindo do token. **O cliente recebe e-mail** (`reuniao-desmarcada-escritorio`,
pelo outbox) avisando e convidando a remarcar — sempre, inclusive quando a reunião nunca ganhou
sala e não há `METHOD:CANCEL` a mandar.

#### O que fica fora desta branch

A integração real com o Teams. Ela depende de licença Teams confirmada para cada advogado,
do registro do aplicativo no Entra ID com consentimento do administrador do tenant, e da
application access policy configurada por PowerShell — com propagação relatada de até 48
horas (ADR-05, risco 1). Enquanto isso não existe, a etapa fica no mesmo estado em que a
Etapa 8 ficou: **código completo e testado contra um adaptador falso**, com a trava de modo
no código (`REUNIOES_MODO`, que **não aceita `graph`**) no mesmo espírito da regra
inviolável 20. O adaptador do Graph está escrito, não é alcançável, e não foi validado
contra tenant nenhum.

#### Um risco aceito: a corrida entre suspender e marcar

A decisão **D** confere, na suspensão, se o advogado tem reunião futura ativa; a **G**
confere, no agendamento, se o advogado está suspenso. As duas juntas estreitam a janela,
mas **não a fecham**, e a razão é que as conferências vivem em transações diferentes — a da
suspensão vive fora de qualquer transação.

O entrelaçamento que sobra:

1. o administrador suspende; a conferência lê as reuniões do advogado e não acha nenhuma futura;
2. **nesse intervalo**, um cliente marca. A transação de agendar lê `advogados/{id}`, encontra `ativo`, reserva o slot e grava a reunião;
3. a suspensão grava `status: suspenso` e revoga os tokens.

O resultado é exatamente o que **D** existe para evitar: advogado suspenso com reunião
futura marcada, e a sala criada em nome dele.

**Por que é aceito.** A janela são as centenas de milissegundos entre a leitura do passo 1 e
a escrita do passo 3, e as duas operações são raras e humanas — suspender é ato do
administrador, marcar é ato de um cliente *daquele* advogado. Mais importante: o resultado
é **visível e reparável**. A reunião aparece na agenda e no painel do administrador, que a
cancela pela decisão **H** — sempre com devolução do crédito — e redistribui o pedido. Nada
fica silenciosamente errado: nenhum dinheiro se move, e nenhum convite com link de outra
reunião sai. O custo real é uma sala do Teams criada em nome de quem não vai comparecer.

**Por que não é fechado.** Fechar exigiria uma transação cobrindo três sistemas, e só um
deles é transacional: o documento do advogado está no Firestore, mas `revokeRefreshTokens` e
a custom claim estão no Firebase Auth, que não participa de transação do Firestore. A
alternativa seria um documento de trava por advogado, escrito por **toda** marcação de
reunião — uma escrita a mais no caminho mais quente do módulo, para proteger contra uma
corrida cuja reparação é um clique.

**O gatilho para revisitar:** se a suspensão deixar de ser um ato manual raro — por exemplo,
se passar a ser automática por inatividade ou por integração de RH. Aí a frequência muda, e
com ela a conta.

#### Pontos a revisitar

**A consulta de grupo de coleções.** O painel do administrador lista as reuniões
`reservada_sem_link` de **todos** os pedidos, e `reunioes` é subcoleção de `pedidos` — a
consulta é de **grupo de coleções**, com índice próprio. É o oposto do que a Etapa 8 fez
com `estornos`, que virou coleção raiz justamente para evitar isso. A diferença é que a
subcoleção já estava fixada pela seção 5.1, e mover a reunião para a raiz a separaria do
pedido que lhe dá saldo, janela e intervalo — que é exatamente o acoplamento que o ADR-12
quer preservar.

**O que as consultas de reunião leem cresce sem limite, e o filtro por estado não
resolve.** `ConsultaReunioesService` consulta por igualdade de `estado` e recorta o futuro
em memória, porque o dublê do Firestore não implementa faixa e um `>=` sobre `inicio`
exigiria implementá-lo lá. O comentário no serviço afirmava que filtrar por estado cortava
"o que cresce sem limite" — **isso estava errado, e foi corrigido na revisão do PR #26.**
O filtro tira as canceladas e só isso: **`confirmada` acumula para sempre**, porque reunião
que já aconteceu continua confirmada. Não existe estado "realizada", e não havia por que
inventar um só para a máquina de estados ter mais um nó.

Então a agenda do advogado e a conferência da suspensão leem *toda reunião ativa que aquele
advogado já teve*. No volume previsto — algumas centenas por advogado por ano, lidas na
abertura da agenda e na suspensão — isso é aceitável, e trocar agora seria otimizar contra
um número imaginado.

**O gatilho para revisitar:** quando a agenda de um advogado passar de ~1.000 reuniões
acumuladas, ou quando a leitura aparecer no custo do Firestore. A saída é a faixa sobre
`inicio` na própria consulta, com o índice correspondente e `>=` implementado no dublê —
**não** um estado novo na máquina, que mudaria a semântica do domínio para resolver um
problema de leitura.


### ADR-23 — Backups agendados do Firestore, com alerta por idade

**Contexto (lote de novembro de 2026, ajuste 12).** O banco tinha uma defesa contra perda de dado: o PITR de 7 dias, ligado desde a Etapa 2. Ele resolve o erro percebido depressa e não resolve o que demora a aparecer — um documento estragado em outubro e notado em novembro não tinha conserto. O pedido era backup periódico, com retenção definida, alerta de falha e restauração ensaiada.

**Decisões.**

1. **Os backups são os nativos do Firestore**, declarados em `infra/terraform/firestore.tf`: um agendamento **diário, guardado 7 dias**, e um **semanal (domingo), guardado 8 semanas**. É o máximo que o serviço aceita por banco (um de cada), ficam na mesma região e **não usam o Cloud Scheduler**: o agendamento é recurso do próprio banco, e a conta de jobs da seção 8 não muda. Exportar para um bucket por rotina própria foi descartado: seria mais um job, mais um bucket com dado pessoal e mais um caminho a manter, para o mesmo resultado.
2. **O PITR continua, e os dois se completam.** PITR volta a qualquer minuto dos últimos 7 dias; o backup semanal estende a recuperação a 8 semanas, com granularidade de uma semana. O diário é a segunda cópia da janela do PITR.
3. **O alerta é de IDADE, e não de falha.** O Firestore não emite métrica nem log documentado quando um backup agendado falha. A sonda de sinais (`apps/api/src/sinais/backups.ts`) lê, pela API de administração, o backup pronto mais recente e escreve a idade; a política *Backup do Firestore atrasado* dispara acima de 30 horas, sustentadas por uma hora. Três detalhes de desenho:
   - antes do primeiro backup, a idade medida é a do **agendamento**, para o dia do deploy não alarmar e um agendamento que nunca produz backup alarmar;
   - sem agendamento, ou com a leitura recusada, a sonda escreve uma **idade desconhecida de 30 dias**: falha fechada. Zero ali significaria "tudo em dia" para sempre;
   - a falha de leitura **não derruba os outros sinais** da sonda.
4. **A conta de runtime só LISTA.** Ganhou `roles/datastore.backupsViewer` e `roles/datastore.backupSchedulesViewer`. Restaurar e apagar backup são operações humanas, com papéis que a aplicação não tem.
5. **Os arquivos dos buckets não ganham backup.** O bucket de arquivos tem o soft delete de 7 dias, e a retenção apaga entregáveis e anexos 30 dias depois da entrega (decisões 2.2 e 2.3): qualquer cópia mais longa ressuscitaria o que a política mandou apagar. Versionamento de objeto foi retirado no Bloco E pelo mesmo motivo, e não volta.
6. **Backup é dado pessoal, e os prazos são públicos.** Cada cópia guarda todos os titulares até expirar, sem eliminação seletiva. Os três prazos (PITR, diário, semanal) vivem em `packages/shared/src/politica-de-guarda.ts`, a política de privacidade publica o maior deles (8 semanas), a exportação do titular declara as cópias (`MAPA_COPIAS`), e **um teste compara as constantes com o Terraform**: mudar a retenção na infraestrutura sem mudar o texto público quebra a suíte.
7. **Restaurar uma cópia obriga a refazer as eliminações posteriores a ela.** É passo do roteiro (`docs/runbooks/restaurar-backup.md`, seção 5), e é o que o texto da política promete.

**Consequências.**

- **A restauração cria sempre um banco novo**; não existe restaurar por cima. Recuperar alguns documentos a partir do banco restaurado é o caso coberto. **Trocar produção inteira para um banco restaurado não está automatizado nem ensaiado**: a API fala com `(default)`, e o id do banco não é configurável. Fica como pendência registrada, com os dois caminhos possíveis no roteiro.
- **O backup não traz regras de segurança nem TTL.** As regras estão no repositório e negam tudo; a TTL de `checkouts` precisa ser recriada num banco restaurado.
- **Um backup restaurado pode apontar para arquivo que a retenção já apagou.** É o esperado, e o download responde "não encontrado".
- **Custo:** até 15 cópias do banco, cobradas por GiB-mês. Com o banco em dezenas de MB, centavos por mês. O preço por GiB em São Paulo não foi confirmado (seção 12).
- **O teste de restauração é humano**, porque cria e apaga um banco no projeto de produção. Os tempos medidos entram no roteiro na primeira execução.

---

## 5. Modelo de dados

### 5.1 Coleções raiz

| Coleção | Papel |
|---|---|
| `produtos` | Catálogo vivo e editável pelo administrador global |
| `pre-cadastros` | Leads da área pública, antes de existir conta (item 2.1.4) |
| `clientes` | Conta do cliente final, com subcoleção de anamnese |
| `checkouts` | Intenção de compra com o snapshot dos itens; apagada pela TTL (Etapa 8) |
| `pagamentos` | Um por cobrança do gateway, com a situação da confirmação (Etapa 8, ADR-19) |
| `pedidos` | Um por produto comprado; snapshot imutável |
| `estornos` | Um por pedido estornado, com a forma de execução (Etapa 8, ADR-12) |
| `contestacoes` | Uma por cobrança contestada (chargeback): a pausa e o resultado (B2, ADR-12) |
| `produtos-gateway` | Cache do produto cadastrado no gateway para o cartão (Etapa 8) |
| `advogados` | Perfil e licença Microsoft confirmada |
| `disponibilidades` | Slots com ID determinístico |
| `outbox` | Eventos pendentes de entrega |
| `aceites-de-termos` | Evidência de aceite antes do download (Etapa 11) |

**Sobre `checkouts` (Etapa 8).** É a coleção de vida mais curta do sistema, e a que mais carrega dado de quem ainda não é cliente: nome e e-mail do comprador e o carrinho. Dois carimbos, com papéis diferentes de propósito — `expiraEm` é até quando a cobrança pode ser paga; `apagarApos` é quando o documento some, igual ao vencimento da cobrança mais 48 horas, e **sempre escrito**. A **TTL nativa do Firestore** sobre `apagarApos` está declarada em `infra/terraform/firestore.tf`. O emulador não executa TTL: a prova é o `terraform plan` e um teste de unidade que garante o campo presente. A folga de 48 horas cobre o webhook tardio; depois dela, o pagamento vira `orfao` com alerta (ADR-19), e a evidência do aceite dos termos já foi copiada para o pagamento. A TTL cobre o carrinho abandonado **e também o pago**: a confirmação não mexe no prazo, e o que precisa ficar do checkout pago já foi copiado para o pagamento. A eliminação a pedido do titular é outro caminho: o Bloco A inventaria e exporta `checkouts` por `preCadastroId` (`apps/api/src/lgpd/mapa.ts`), e o executor destrutivo segue bloqueado até a política de guarda (seção 13).

**Conferido no Bloco B (23/09/2026): todo caminho que escreve em `checkouts` deixa `apagarApos` no documento.** `abrir` grava o documento inteiro com o prazo; `registrar` regrava o prazo pelo vencimento real da cobrança; `substituir`, `falhar` e a confirmação fazem `update` e o preservam. Um teste de integração passa pelos cinco e confere o campo em todos os documentos, e morde se um `update` o apagar. Nada do checkout fica fora dele com dado pessoal: os pagamentos `orfao`, `divergente` e `conflito_de_conta` guardam só ids e valor, o `confirmado` se liga ao cliente e não ao checkout, o checkout não gera evento de outbox, `produtos-gateway` não tem dado pessoal e o PIX sai sem `customer`. O que o comprador digita na página hospedada do cartão fica no AbacatePay, com a retenção dele.

**Sobre `pagamentos` e `pedidos` (Etapa 8).** O id do pagamento é o da cobrança, e o do pedido é `{cobrançaId}_{nnn}` (errata do ADR-04). O pedido ganhou `situacao` (`ativo | cancelado | estornado`), sempre escrita, e os carimbos de quem cancelou. O pagamento carrega a situação da confirmação (`confirmado | divergente | conflito_de_conta | orfao`), a evidência do aceite dos termos e, quando houver, o estado do estorno integral (`estornoGateway`). **B2 (decisões 4.2):** os três anômalos ganham `resolucao: {em, por, nota}` quando o administrador os marca como resolvidos em `/admin/pagamentos` (`pagamentos/admin/`), com linha de auditoria na mesma transação. A tela lê o comprador do checkout enquanto ele existir — nada é copiado para o pagamento — e a consulta usa o índice `situacao + registradoEm`; aberto e resolvido são filtrados em memória, porque os registros anteriores não têm o campo.

**Sobre `estornos` (Etapa 8).** Id do pedido — um segundo pedido de estorno do mesmo pedido estoura no `create`. Coleção raiz e não subcoleção do pagamento, porque o painel lista os pendentes de todas as cobranças, e consulta sobre subcoleção exigiria índice de grupo de coleções. Um índice composto novo, `estornos_pendentes` (`execucao` + `solicitadoEm`), para essa lista.

**Sobre a atribuição de pedidos a advogados (Etapa 9).** Ela mora no **pedido** (`pedidos.advogadoId`), não no advogado — esta tabela dizia "atribuições" em `advogados`, e foi corrigida acima. A razão é a consulta que existe de verdade: "quais pedidos são meus", feita pelo advogado a cada abertura de tela. Do lado do advogado, seria um array que cresce sem limite dentro de um documento e que precisa ser lido inteiro para filtrar; no pedido, é uma igualdade indexada (`advogadoId` + `criadoEm`). O documento carrega ainda `distribuido`, um booleano redundante com `advogadoId !== null` que existe porque igualdade contra `null` no Firestore mistura o campo ausente com o campo nulo — e um pedido gravado antes do campo existir cairia do lado errado do filtro da caixa de entrada sem erro nenhum.

**Sobre `pre-cadastros`.** ID determinístico do e-mail normalizado (ADR-04), o que faz a mesma pessoa ocupar um documento e não três. Guarda nome, e-mail, telefone, a contagem de envios e o hash do token que destrava a vitrine — **e nada além disso**: sem IP, sem user-agent, sem referenciador. São dados que um formulário de captação coleta por reflexo e que ninguém neste projeto vai usar, e a minimização da seção 13 é medida, não boa intenção. É também a coleção com o caminho de eliminação mais simples do sistema: um documento por titular.

Subcoleções: `clientes/{id}/anamnese`, `pedidos/{id}/ficha` (Bloco B do lote de novembro de 2026), `pedidos/{id}/entregaveis`, `pedidos/{id}/reunioes`, `pedidos/{id}/entregaveis/{id}/transicoes`, `pedidos/{id}/observacoes` e `pedidos/{id}/anexos` (as duas últimas, da Etapa 9).

**A anamnese é a ficha definitiva do escritório desde o Bloco A da B2** (`docs/decisoes.md`, 1.1 e Anexo A). Uma por cliente, preenchida uma vez depois da primeira compra, em `clientes/{id}/anamnese/definitiva-v1`: as respostas estruturadas (`respostas`, `outros`) e os pares `campos[{rotulo, valor}]` derivados delas, que a tela do advogado lê sem conhecer nome de campo. As perguntas são declaradas uma vez em `packages/shared/src/anamnese.ts`, e o schema, a tela e os pares saem dessa declaração. O stub da Etapa 8 (`provisoria-v0`, três perguntas) não é mais preenchido, mas o que foi respondido nele continua legível ao lado: o id do documento carrega o modelo. Quem só respondeu o stub é levado à definitiva.

Os dados são **da empresa** do cliente, e nenhum é dado sensível do art. 5º, II, da LGPD. Faturamento, passivo trabalhista, autuações e reclamações são **confidenciais**: ficam na subcoleção, que nenhuma leitura de `clientes/{id}` arrasta junto, e só dois endpoints a leem — o do advogado atribuído a um pedido daquele cliente e o do administrador. A guarda segue a política pendente (`decisoes.md`, 2.1).

**Desde o Bloco B do lote de novembro de 2026, a ficha é POR PEDIDO** (emenda de 04/12/2026 à decisão 1.1 de `docs/decisoes.md`, com as respostas do escritório). O que vale acima sobre o conteúdo, a confidencialidade e quem lê continua valendo; muda onde a ficha mora e quando ela pode mudar.

- **Onde.** Um documento por pedido, em `pedidos/{id}/ficha/atual` (`apps/api/src/fichas/`), e não um campo do pedido: o pedido é lido em toda tela, e a ficha tem faturamento e passivo. O documento guarda a **parte fixa** (`fixa: {respostas, outros}`, os dez blocos de `shared/anamnese`, iguais para todo serviço e que o administrador não apaga) e as **respostas às perguntas do serviço** (`servico`, pelo id de cada pergunta), mais `clienteId`, `modelo: pedido-v1`, `modeloFixo`, `edicoes` e os carimbos. Os pares rótulo/valor **não são gravados**: saem na leitura (`secoesDaFichaFixa`, `camposDoServico`), a partir das respostas e das perguntas do snapshot.
- **As perguntas do serviço são do produto e congeladas no snapshot.** O administrador as cria no formulário do produto (`perguntasDoServico`: id estável, texto, um de seis tipos — texto curto, texto longo, uma opção, várias opções, data, sim e não —, opções quando houver, obrigatória). O checkout as congela com o resto do produto (`congelarProduto`, regra inviolável 5): o pedido responde às perguntas do dia da compra, e editar o produto não o alcança. Pedido anterior ao campo não tem perguntas do serviço, não é reescrito, e é lido por `perguntasDoServicoDe`. Os tetos (20 perguntas, 200 caracteres, 10 opções de 80, resposta longa de 2000) existem pelo pior carrinho (`compra-maxima.integration-spec.ts`) e pelo corpo de 100 kB da requisição.
- **A janela de edição.** O cliente grava e corrige (`PUT /api/pedidos/{id}/ficha`) enquanto o pedido está ativo, sem contestação aberta e **nunca atribuído**. A regra é pura e compartilhada (`motivoDaFichaFechada`), e a API a confere **dentro da transação** que grava, contra o pedido lido ali. `DistribuicaoService.atribuir` grava `fichaFechadaEm` na mesma transação da atribuição, e só na primeira vez; `remover` não o apaga — **devolver o pedido à fila não reabre a janela**, porque o advogado já pode ter lido a ficha. Pedido atribuído antes do marcador existir conta como fechado por `atribuidoEm`. Fechada, a gravação é 409 com `motivo` (`pedido-com-advogado`, `pedido-encerrado` ou `contestacao-aberta`).
- **Pré-preenchimento.** A ficha nova vem com a parte fixa da **última** ficha do cliente: a de outro pedido gravada por último ou, sem nenhuma, a ficha por cliente `definitiva-v1`. A busca usa a consulta que o cartão já faz (`clienteId` + `criadoEm`) e lê as fichas por id — sem índice de grupo de coleções novo.
- **Quem lê.** O cliente dono (`GET /api/pedidos/{id}/ficha`), o advogado atribuído (`GET /api/advogado/pedidos/{id}/ficha`, só leitura) e o administrador (`GET /api/admin/pedidos/{id}/ficha`, só leitura), todos pela mesma conferência de `AcessoPedidoService`. Pedido sem ficha própria — os antigos, e o novo de quem ainda não a preencheu — mostra a ficha por cliente anterior, marcada como tal (`origem: anterior`). A rota `GET /api/advogado/pedidos/{id}/anamnese` e o módulo `anamnese/` (`POST /api/anamnese`) saíram: a ficha por cliente não é mais escrita, só lida.
- **Sem histórico de correções.** A ficha é reescrita a cada correção, e `edicoes` só conta. Antes da atribuição ninguém do escritório trabalhou sobre ela; depois, ela não muda mais. É a mesma razão de `observacoes` ser append-only, vista do outro lado.
- **LGPD.** Grupo `fichas` em `apps/api/src/lgpd/mapa.ts` (filho de `pedidos`, guarda `contrato`), exportado e eliminado com o pedido. As regras do Firestore continuam negando tudo, e a suíte de `packages/regras-firestore` enumera o caminho novo.

**`observacoes` é append-only**, e isso é decisão e não limitação: o advogado trabalha a partir do que o cliente escreveu, e texto reescrito faz "o cliente pediu X" virar "o cliente sempre pediu Y", sem trilha. A API não expõe edição nem exclusão, e há teste que defende a ausência.

**Sobre `pedidos/{id}/reunioes` (Etapa 10, ADR-21).** O id é **sequencial e estável por pedido** (`r001`), e não o id do slot: o `externalId` que identifica a sala no Graph *é* esse id, e um id que mudasse na remarcação criaria uma segunda sala a cada vez. Remarcar **atualiza o mesmo documento** — troca `slotId`, `inicio` e `fim`, incrementa `sequence` e empilha `historico[]`. O número sai de `pedidos.reunioesEmitidas`, um contador **fora do snapshot** (o snapshot é imutável, seção 5.3), e não da contagem dos documentos existentes: contar documentos daria o mesmo número depois de um cancelamento, e duas reuniões acabariam com o mesmo id.

Esse contador é também a **serialização por pedido**, e não é redundante com a reserva do slot. A transação do Firestore só entra em conflito nos documentos que toca: duas requisições do mesmo pedido para **slots diferentes** tocariam documentos diferentes, não conflitariam e passariam as duas, furando saldo e intervalo. Agendar, remarcar e cancelar escrevem o documento do pedido justamente para se porem em fila.

`sequenceComunicada` é o último `SEQUENCE` cujo convite foi **escrito no outbox** — não "entregue". É o que decide se o `METHOD:CANCEL` sai: cancelar uma reunião que nunca chegou ao calendário de ninguém produziria um cancelamento para um `UID` que o destinatário nunca viu.

**Índices compostos.** Declarados no Terraform — os das consultas da aplicação em `infra/terraform/firestore.tf`, os da sonda de sinais em `infra/terraform/sinais.tf` —, nunca criados à mão no console. O número não fica escrito aqui, porque envelhecia: `grep -c 'resource "google_firestore_index"' infra/terraform/*.tf` dá a contagem (14 em 25/09/2026, 4 deles de grupo de coleções) — o emulador não exige índice, então uma consulta sem índice declarado passa local e falha em produção. A regra é um índice por consulta que existe, não por consulta imaginável: índice composto custa escrita em toda gravação da coleção.

Os dois da Etapa 10 são **de grupo de coleções** (`reunioes_por_advogado` e `reunioes_sem_sala`), porque `reunioes` é subcoleção do pedido e as duas consultas atravessam todos os pedidos. O precedente contrário é `estornos`, que virou coleção raiz justamente para evitar isso — aqui a subcoleção está fixada pela seção 5.1, e o preço é o índice de grupo. **O emulador não impõe índice nenhum**, então estes dois só existem de verdade depois do `apply`; a prova local é o `terraform plan`.

### 5.2 O agregado de compra

Como o checkout é um carrinho com vários produtos, o pagamento deixou de ser sinônimo de pedido:

```
pagamento (1)  ->  pedido (N)  ->  entregáveis e reuniões
```

O webhook precisa criar o pagamento e todos os pedidos numa única transação. Cliente que pagou três produtos e recebeu dois é falha inaceitável. O Firestore não limita mais o número de escritas por transação (o limite de 500 caiu em 29/03/2023); o que resta é o tamanho da requisição, 10 MiB. O pior carrinho — 10 produtos com o teto de 60 entregáveis e textos no tamanho máximo — fica abaixo de 1 MiB, e `apps/api/src/pagamentos/webhook/compra-maxima.integration-spec.ts` o confirma contra o emulador.

### 5.3 Snapshot imutável

O item 2.5.9 exige que alterações de produto não retroajam. No momento da compra, o pedido copia para dentro de si os doze campos do produto — todos menos `ativo`, porque tirar um produto da vitrine não cancela a compra de quem já pagou:

| Campo | Tipo |
|---|---|
| `nome` | string |
| `descricao` | string |
| `precoCentavos` | inteiro, em centavos |
| `entregaveis` | array de string, ao menos um |
| `textosOrientativos` | array de string, pode ser vazio |
| `quantidadeReunioes` | inteiro ≥ 0 |
| `prazoValidadeReunioesDias` | inteiro > 0, dias a partir da compra |
| `intervaloMinimoReunioesDias` | inteiro ≥ 0 |
| `numeroRevisoesPermitidas` | inteiro ≥ 0 (ver 5.6) |
| `parcelas` | inteiro de 1 a 12, em quantas vezes o site anuncia no cartão (01/11/2026); ausente nos pedidos anteriores, vale 1 |
| `tipoCobranca` | `assinatura` ou `avulso` (lote de novembro de 2026); **ausente nos pedidos anteriores**, que são "legado" |
| `descricaoDetalhada` | string de 20 a 5000 caracteres no cadastro; vazia ou ausente nos pedidos anteriores |

**Tipo de cobrança e descrição detalhada (lote de novembro de 2026, ajustes 1, 9 e 11).** `tipoCobranca` decidia **uma** coisa, o parcelamento: só `assinatura` parcelava. **Desde 04/12/2026 não decide mais** (resposta do escritório, emenda de 04/12/2026 ao ADR-19): as parcelas são o campo `parcelas` do produto, nos dois tipos, e o tipo fica como classificação (selo no painel e no catálogo). **O nome não significa cobrança recorrente**: todo produto continua sendo compra única, e os eventos `subscription.*` do gateway continuam descartados. A regra pedida incluía "reunião só em assinatura"; ficou como exceção decidida em 18/11/2026 e confirmada pelo escritório em 04/12/2026 ("reunião avulsa = único serviço avulso que tem reunião; assinatura = todas têm reunião"), porque o catálogo tem a "Reunião avulsa estratégica": **quem diz se o pedido tem reunião é `quantidadeReunioes` do snapshot** (`ofereceReunioes`, em `packages/shared/src/tipo-cobranca.ts`), e o pedido sem reunião responde `sem-reunioes` ao agendamento, não "saldo esgotado".

**Nenhum pedido foi reescrito.** Pedido e produto gravados antes dos dois campos não os têm; a leitura usa `tipoCobrancaDe` (que devolve `null`, "legado") e `descricaoDetalhadaDe` (que devolve vazio), e o legado se comporta como antes: anuncia as parcelas gravadas e honra o saldo de reuniões do snapshot. Por isso há **dois schemas** em `esquemas/produto.ts`: `esquemaProduto`, tolerante, reidrata o snapshot do checkout (um checkout aberto antes do deploy precisa virar pedido quando o pagamento chega); `esquemaNovoProduto`, estrito, é a porta de entrada do administrador, exige os dois campos (até 04/12/2026 também recusava avulso com mais de uma parcela). Produto antigo continua vendável sem tipo, e editar qualquer campo dele obriga a classificá-lo.

**A unidade está no nome do campo, não só no comentário.** `precoCentavos` e não `preco`; `prazoValidadeReunioesDias` e não `prazoValidadeReunioes`. Trocar reais por centavos não falha em lugar nenhum — só cobra cem vezes menos, e o snapshot congela o engano para sempre.

Uma função só sabe quais campos entram no snapshot: `congelarProduto`, em `packages/shared/src/esquemas/produto.ts`. Ela é usada nos dois lugares que precisam da lista — a escrita do catálogo e o congelamento no pedido — então um campo novo entra nos dois de uma vez, ou em nenhum. Ela lista campo a campo em vez de espalhar o objeto: um spread levaria `ativo`, `id` e os carimbos para dentro do pedido.

O documento do pedido guarda ainda `clienteId`, `pagamentoId`, `criadoEm` e `produtoOrigemId`. **`produtoOrigemId` existe só para auditoria** — nenhum caminho de leitura o resolve para mostrar dado ao cliente. O nome carrega o aviso; `produtoId` convidaria ao contrário.

`produtos` permanece editável. `pedidos` é imutável. Isso resolve o requisito sem versionamento explícito de produto, que seria a solução relacional.

**Como a escrita acontece (Etapa 5).** `PedidosService` expõe duas fases, e não uma: `preparar` só lê, `gravar` só escreve. A restrição do Firestore — toda leitura antes de toda escrita — vale para a *transação inteira*, não para cada chamada, então uma função única que lesse o produto e escrevesse o pedido funcionaria com um item do carrinho e falharia com dois. `gravar` só aceita o resultado de `preparar`, o que faz a ordem ser garantida pelo tipo.

**Errata da Etapa 8 — o snapshot era tirado na hora errada.** O `preparar` da Etapa 5 lia o produto **vivo** dentro da transação. Chamado pelo webhook, congelaria o produto na **confirmação** — exatamente o risco que o plano de execução apontava para esta etapa. Agora são três passos: `congelar` lê os produtos **no checkout**, fora de transação, recusa inativo e devolve os snapshots que vão para `checkouts`; `preparar` passou a ser síncrono e só reidrata esses snapshots, validando cada um pelo schema do produto; `gravar` continua escrevendo. O teste "alterar o produto não altera o pedido" foi migrado para o intervalo que importa: o administrador muda nome e preço **entre o checkout e o webhook**, e o pedido sai com os valores antigos.

### 5.4 Saldos isolados

Pedidos do mesmo produto são independentes: cada um tem contador de reuniões próprio, janela de validade própria e intervalo mínimo calculado apenas contra suas próprias reuniões.

**Consequência de negócio a validar:** um cliente com três pedidos ativos pode marcar três reuniões na mesma semana, porque cada intervalo é medido isoladamente. Se não for o desejado, é mudança de regra de negócio, não de arquitetura.

**Lacuna de fluxo, resolvida pelo ADR-12:** a reunião é agendada dentro do cartão do pedido específico na interface, então não existe ambiguidade sobre qual saldo debitar — o pedido já está determinado antes de o cliente escolher o horário.

### 5.5 Denormalização para busca

O item 2.5.8 exige busca por nome, e-mail ou produto contratado. O documento do cliente carrega `nomeNormalizado` e `emailNormalizado` (minúsculas, sem acento) e um array `produtosContratados` para consulta por `array-contains`.

Enquanto o volume estiver na casa das centenas, busca por substring é resolvida carregando e filtrando no servidor.

**Andamento dos advogados (lote de novembro, ajuste 5).** A tela `/admin/andamento` segue a mesma estratégia: `GET /api/admin/andamento` lê os 200 pedidos mais recentes (ou os de um advogado, pelo índice `advogadoId + criadoEm` que a lista de demandas já usa) e os entregáveis de cada um; estado, produto, cliente e o limite de "parado há N dias" são filtrados **no navegador**, com as regras puras de `packages/shared/src/andamento.ts` e o relógio do servidor (`geradoEm`). Nenhum índice novo. O filtro por nome de cliente não vai à query string de propósito: ela fica no registro de acesso.

**Onde isso deixa de servir, com número.** Cada carga lê até 200 pedidos mais os entregáveis de cada um, e mais uma leitura por entregável anterior a `estadoDesde` (5.6). Por volta de **200 pedidos em aberto, ou 5 mil entregáveis por carga**, a tela leva segundos para abrir, cobra milhares de leituras a cada abertura e começa a esconder pedido antigo ainda em andamento (a resposta avisa quando o teto cortou, e o filtro por advogado alcança os mais antigos dele). O passo seguinte é guardar um resumo de andamento no documento do pedido, escrito na transação da transição, e paginar por ele.

### 5.6 Status de entregáveis

Ver ADR-11. Os status são fixos no código (`solicitado`, `em_elaboracao`, `em_revisao`, `entregue`), não configuráveis pelo administrador. O que o pedido congela do produto, quanto a isso, é apenas o **número de revisões contratadas** — um inteiro, definido por produto e copiado para o pedido no checkout, seguindo a mesma lógica de imutabilidade do restante do snapshot (5.3).

A subcoleção `transicoes` registra quem mudou, de qual status para qual e quando — nesse caso sempre "o sistema", já que não há transição manual. Deixa de ser luxo quando o cliente vê o progresso — é a defesa em caso de questionamento e serve de trilha de auditoria.

**Forma dos documentos (Etapa 5).**

`pedidos/{id}/entregaveis/{ordem}` — id é a posição no snapshot com zero à esquerda (`001`), determinístico para que reprocessar o webhook não abra um segundo jogo de entregáveis:

| Campo | Papel |
|---|---|
| `nome`, `ordem` | copiados de `snapshot.entregaveis[i]` |
| `estado` | um dos quatro do ADR-11 |
| `revisoesUsadas` | contador; o limite vem de `pedido.snapshot.numeroRevisoesPermitidas`, nunca do produto vivo |
| `arquivoAtual` | `null` até o primeiro upload; `{ nome, versao, enviadoPor, enviadoEm }` depois |
| `transicoes` | quantas transições já foram registradas; dá o id da próxima |
| `estadoDesde` | quando o entregável **entrou** no estado atual; escrito na criação e em cada transição, na mesma transação (lote de novembro) |

`pedidos/{id}/entregaveis/{id}/transicoes/{sequencia}` — id é a sequência com zero à esquerda (`0001`). Como ele sai do contador lido na mesma transação, duas chamadas concorrentes calculam a mesma sequência e a segunda estoura em vez de sobrescrever a trilha da primeira:

| Campo | Papel |
|---|---|
| `de` | estado anterior; `null` só no documento de criação |
| `para` | estado novo |
| `evento` | o evento de domínio que disparou |
| `por` | sempre `'sistema'` — não há transição manual |
| `atorUid` | quem disparou o evento; é o que sobra de útil numa contestação |
| `em` | carimbo do servidor |

A trilha registra **mudança de estado**. Upload não muda estado (ver ADR-11), então não entra nela — a trilha do arquivo é `arquivoAtual.versao`.

**`estadoDesde` não é `atualizadoEm` (lote de novembro, ajuste 5).** `atualizadoEm` é reescrito pelo upload e pela varredura, que não mudam o estado: usado como "desde quando", "em elaboração há 20 dias" viraria "há 2 horas" a cada arquivo enviado. **Nada foi migrado**: o entregável anterior ao campo tem o mesmo instante na última transição da trilha, cujo id sai do contador `transicoes`, e a leitura busca lá. É uma leitura a mais só para os antigos, e ela some sozinha, porque a primeira transição escreve o campo.

**De quem é a vez.** O estado sozinho não diz quem precisa agir, e a tela do administrador existe para isso (`packages/shared/src/andamento.ts`): `em_elaboracao` com arquivo é a vez do **cliente**, mas só se o arquivo chegou **depois** da entrada no estado — depois de uma revisão o advogado retoma com a versão recusada ainda em `arquivoAtual`. Pedido sem advogado é a vez da **distribuição**; entregue, cancelado, estornado ou pausado por contestação não é de ninguém. **"Parado"** é só a vez do advogado há N dias inteiros ou mais (N escolhido na tela: 3, 7, 15 ou 30; padrão 7); o relógio recomeça quando o pedido muda de mãos, e o tempo do cliente decidindo aparece, mas não conta como atraso do advogado.

---

## 6. Segurança e fronteiras de confiança

Quatro fronteiras, cada uma com forma distinta de autenticação:

**1. Pública sem identidade** — home, vitrine e pré-cadastro (2.1). Defesas: App Check, rate limiting, validação de entrada. O pré-cadastro coleta nome, e-mail e telefone antes de existir conta, portanto já é tratamento de dado pessoal e exige base legal e aviso de privacidade na própria tela.

**2. Webhook do AbacatePay** — sem usuário, autenticado por assinatura. É a única rota que aceita chamada externa sem sessão. A validação da assinatura é o que separa "pagamento confirmado" de "qualquer um cria conta paga". Falha aqui é a mais grave do sistema.

**3. Autenticada** — cliente e advogado, separados por custom claim no token do Firebase Auth. Pelos itens 2.6.1 e 2.6.2, o advogado só enxerga o que lhe foi distribuído — e a **Etapa 4 fixou onde isso é verificado**: nos guards e serviços da API, não nas regras do Firestore. A razão está em 6.1.

**4. Administrativa** — administrador global, provisionado fora da aplicação conforme o 2.4.2, sem autocadastro possível. **Emenda da B2 (decisões 5.5):** um administrador pode convidar outro dentro da plataforma (`/admin/administradores`, `AdministradoresService`, o terceiro escritor de claim da regra 17, só de `admin`). O convidado define a própria senha por link (ADR-07). Remover tira a claim e revoga os tokens; a plataforma recusa remover o último administrador e remover a si mesmo, com a contagem sobre `administradores/{uid}` lida na transação. Convite e remoção ficam em `auditoria/`. Continua sem autocadastro: só quem já é administrador convida.

**O administrador vê o andamento dos advogados, e não age nele (lote de novembro, ajuste 5).** `GET /api/admin/andamento` e `GET /api/admin/andamento/pedidos/{id}` (`apps/api/src/andamento/`) são as únicas rotas, as duas de leitura: o módulo não importa nada que escreva em entregável, e `controladores.spec.ts` confere que o controlador só tem `GET`. Iniciar trabalho, enviar arquivo e confirmar entrega continuam sendo eventos do advogado e do cliente (regra inviolável 14). A resposta leva **andamento, não conteúdo**: nenhuma observação, ficha, nome de arquivo ou link de sala. Se o administrador deve ler o que o advogado lê é decisão do escritório ainda em aberto (CHECKLIST). **Perfil errado recebe 403**, como em toda a superfície administrativa, e não 404: quem recusa é o `PerfisGuard` global, e o caminho da rota está no pacote público do frontend, então um 404 só aqui seria uma exceção que não esconde nada. Os dois identificadores que chegam do navegador são validados por lista de caracteres, porque viram segmento de caminho no Firestore.

### 6.1 Regras do Firestore

Como o acesso ao banco passa sempre pela API, as regras do Firestore devem ser restritivas por padrão e negar acesso direto do cliente. O SDK do Firebase no Angular é usado apenas para autenticação, não para leitura de dados. Isso simplifica as regras e concentra a autorização em um lugar auditável.

**Decidido na Etapa 4: as regras negam tudo, e essa é a forma final delas.** Não é um estado provisório a afrouxar quando as coleções existirem.

O motivo é que a API usa o Admin SDK, que **ignora** as regras. Uma regra que permitisse ao advogado ler o que lhe foi distribuído nunca seria atravessada por código de produção, nunca falharia num teste de aplicação se estivesse errada, e ficaria como porta aberta que ninguém visita — protegendo menos do que aparenta. A autorização por perfil e por atribuição vive em `apps/api/src/autenticacao`, onde é exercitada a cada requisição.

O que as regras fazem, então, é provar que **o navegador não tem caminho nenhum** até o banco. A suíte em `packages/regras-firestore` verifica isso de forma tabular — quatro perfis × cada caminho de 5.1 × cinco operações, 264 asserções — e inclui um controle positivo, sem o qual um arnês quebrado faria a suíte passar verde negando tudo por acidente.

Do lado do frontend, a mesma garantia é fechada por uma regra de `dependency-cruiser`: `apps/web` não pode importar `firebase/firestore`. As regras provam que o acesso seria negado; o lint impede que o import chegue a existir.

### 6.2 Superfície de upload

Ver seção 7.3. Resumo de autorização: **apenas o advogado envia entregáveis** (os arquivos que fazem o pedido avançar no ADR-11). O **cliente envia arquivos de apoio** — documentos de identificação e afins — apenas no contexto de "adicionar informações ao pedido", nunca como entregável. São dois fluxos de upload distintos, com regras de autorização e de retenção próprias, e não devem compartilhar o mesmo endpoint nem o mesmo bucket lógico.

---

## 7. Fluxos críticos

### 7.1 Pagamento e liberação de acesso

Sequência:

1. Cliente conclui pré-cadastro, monta o carrinho e vai ao checkout.
2. API cria a cobrança no AbacatePay e devolve os dados de pagamento ao frontend (checkout transparente, sem redirecionamento).
3. AbacatePay confirma por webhook.
4. API valida a assinatura, cria o documento de pagamento com ID determinístico do evento e, na mesma transação, cria os pedidos com seus snapshots, cria ou vincula a conta do cliente e escreve o evento de boas-vindas no outbox.
5. Task do Cloud Tasks dispara o envio pelo Resend, com o link de redefinição de senha gerado pelo Admin SDK.
6. Cliente define a senha e é levado à ficha de anamnese, de preenchimento obrigatório (2.2.5).

**Falhas previstas e tratamento.**

- Webhook duplicado: absorvido pelo ID determinístico.
- Webhook que chega antes da resposta síncrona da criação da cobrança: possível. O documento de intenção de compra precisa existir antes de a cobrança ser criada, não depois.
- Falha no Resend: o outbox retém, o varredor reenfileira, o admin pode reenviar manualmente.
- Pagamento confirmado para um produto que foi alterado ou desativado entre o checkout e a confirmação: o snapshot precisa ser tirado no momento do **checkout**, não no da confirmação, senão o cliente pode pagar um preço e receber outro produto.

**Estorno e cancelamento — ver ADR-12.** Estorno só é permitido com o pedido em `solicitado`; a partir de `em_elaboracao`, o pedido não é mais elegível, regra que precisa constar nos termos aceitos no checkout. Cancelamento de pedido sem trabalho iniciado não afeta a conta do cliente nem os demais pedidos.

**Errata da Etapa 8 — como a sequência ficou.** O desenho acima continua valendo, com quatro diferenças:

- **Passo 2.** Só o PIX é transparente; o cartão redireciona para o checkout hospedado (ADR-19).
- **Passo 4.** O pagamento tem o id da **cobrança**, não do evento (errata do ADR-04). A conta do cliente é criada **antes** da transação, e não dentro dela: criar usuário no Auth é efeito externo (regra 2), e é idempotente por e-mail. Os pedidos saem do snapshot guardado no checkout, nunca do produto vivo.
- **Passo 5.** O evento é `acesso-cliente`, e o link é o mesmo da definição de senha do advogado (`/definir-senha?oobCode=`).
- **Passo 6.** A ficha obrigatória é a definitiva do escritório (`definitiva-v1`, seção 5.1), e o guard da área do cliente leva a ela até ser respondida. Nome, e-mail e telefone vêm preenchidos do cadastro e do pré-cadastro.

O caminho inteiro — pré-cadastro, dois produtos, checkout, webhook assinado, conta, link capturado no transporte falso, senha definida, login, ficha, dois cartões — é um teste só, contra os emuladores: `apps/api/src/compra.integration-spec.ts`. Em desenvolvimento, `scripts/simular-webhook.mjs` faz o papel do gateway.

### 7.2 Agendamento de reunião

Transação única que precisa: verificar que o slot existe e está livre, verificar que o pedido tem saldo de reuniões, verificar que está dentro da janela de validade, verificar o intervalo mínimo contra as reuniões daquele pedido, reservar o slot e criar a reunião.

Nada de envio de e-mail dentro da transação. O evento vai para o outbox, e o convite iCalendar é montado e despachado depois, assincronamente.

**Falha prevista.** Se a chamada à Graph API para criar a reunião do Teams falhar no momento da confirmação (application access policy ainda propagando, licença do advogado incompleta, token expirado), existe reunião reservada no slot sem link de videoconferência. Precisa virar estado visível e acionável no painel do admin, não erro silencioso — e o reagendamento automático de nova tentativa deve passar pelo outbox, como qualquer outro evento que não pode ser simplesmente perdido.

**Regra de cancelamento com 24 horas, ver ADR-12.** A verificação da antecedência mínima acontece no servidor, comparando o momento da solicitação de cancelamento com o `DTSTART` da reunião — nunca confiando em validação só de interface.

**Como ficou, na Etapa 10 (ver ADR-21).** A transação acima ganhou duas leituras que o texto original não previa: `advogados/{id}`, para recusar advogado suspenso — o que **estreita**, sem fechar, a corrida entre "suspender" e "marcar"; o resto dela é risco aceito e registrado no ADR-21 —, e o documento do pedido, que ela também **escreve**, porque a reserva do slot sozinha não serializa duas marcações do mesmo pedido em slots diferentes (seção 5.1).

A falha prevista acima é o estado `reservada_sem_link`, e ele é desenhado e não excepcional: com a integração ainda desligada, **toda** reunião nasce assim. O painel do administrador lista essas reuniões com o id do registro do outbox, e o botão de tentar de novo reenvia **aquele** registro pelo caminho normal — regra inviolável 3, nada de quarto caminho de entrega.

O despachante **relê a reunião dentro da transação** antes de gravar o link, porque ele roda depois do commit e pode chegar tarde: a reunião pode ter sido cancelada (não cria sala) ou remarcada (o convite sai com o `sequence` atual, não com o do registro). Convite só sai com link; `METHOD:CANCEL` só sai se algum convite chegou a ser emitido.

**A antecedência mínima para marcar é de 24 horas** (ADR-21, decisão F, **provisória**) e é uma constante separada da janela de cancelamento, embora hoje valham o mesmo número: são regras diferentes, e confundi-las faria uma mudança em uma alterar a outra em silêncio.

### 7.3 Upload de arquivos

Fluxo: navegador envia direto ao bucket de quarentena via URL assinada de escrita, emitida pela API com validação de quem envia, para qual entregável ou pedido, com qual `content-type` e tamanho máximo. O arquivo nunca passa pelo Cloud Run — o que economiza exatamente o recurso que o Cloud Run cobra.

Concluído o envio, a API enfileira a varredura. O scanner baixa, analisa e move para o bucket limpo ou descarta.

**Errata de 19/11/2026 — a URL assinada vai com os cabeçalhos assinados, e `pendente_upload` não é arquivo.** O tipo e o tamanho máximo entram na assinatura como cabeçalhos (`Content-Type` e `x-goog-content-length-range`), e cabeçalho assinado precisa chegar igual no `PUT`. A API devolvia só a URL, o navegador mandava só o `Content-Type`, e **nenhum arquivo subiu em produção**: o único envio tentado, no teste manual de 13/11/2026, pediu a URL e nunca chegou à confirmação, e o bucket de quarentena estava vazio. Nenhuma suíte acusou, porque o armazenamento falso aceitava qualquer `PUT`. Três correções:

- `Armazenamento.urlDeEscrita` devolve `{ url, cabecalhos }`, e os cabeçalhos devolvidos saem do **mesmo objeto** usado para assinar (`cabecalhosDaEscrita`). O navegador os envia como vieram (`enviarParaUrlAssinada`), sem escrever nome de cabeçalho por conta própria.
- **O armazenamento falso recusa o que o Cloud Storage recusa**: escrita em URL não emitida, cabeçalho assinado ausente ou diferente, corpo fora da faixa. Com o envio no comportamento antigo, as três jornadas de arquivo falham contra ele.
- **`pendente_upload` é a URL emitida, não o arquivo.** O registro nasce antes do `PUT` e fica quando o `PUT` falha. Ele fazia o cliente ler "em verificação de segurança" para sempre e, pior, deixava **confirmar a entrega** de um arquivo que nunca chegou, contra a regra inviolável 14. `arquivoFoiEnviado` (`packages/shared/src/esquemas/upload.ts`) é a pergunta única da tela e do servidor.

A prova que falta é humana: o primeiro envio real depois do deploy (CHECKLIST).

**Regra de ouro, codificada em um único lugar:** nada é servido enquanto o status não for `limpo`. O documento nasce como `pendente_scan`.

**Tipos do advogado: PDF e DOCX, até 20 MB** (`docs/decisoes.md`, 3.1, construído no Bloco E da B2). `.doc` e `.docm` continuam recusados — pelo tipo e pela extensão já no pedido da URL, e pela estrutura na varredura. O tipo não é confiado à extensão nem ao `Content-Type`: depois do ClamAV e do magic bytes, o DOCX passa por uma conferência estrutural (`apps/api/src/varredura/docx.ts`) que lê por faixa o diretório central do ZIP e o `[Content_Types].xml`, exige `wordprocessingml.document.main+xml` e `word/document.xml`, e recusa `macroEnabled`, `vbaProject.bin`, entrada cifrada e ZIP64. Sem dependência nova. **O ClamAV cobre o DOCX como cobre o PDF:** a imagem usa a configuração padrão do `clamav-daemon` do Debian, com `ScanArchive` e `ScanOLE2` ligados e limite de 25 MB por arquivo, acima dos 20 MB do upload — o conteúdo do ZIP é varrido por dentro.

**Regras de negócio, definidas na reunião com o Marcos.** Tipos aceitos: `jpg` e `pdf` apenas. Máximo de 3 arquivos por envio do cliente (documentos de apoio como RG, cartão de CNPJ e afins). Tamanho máximo de 5 MB por arquivo. Essas regras valem para o upload do **cliente**; o upload do **advogado** (entregável) pode precisar de tipo diferente — a ser confirmado, mas a validação de tipo e tamanho deve ser parametrizada por perfil de quem envia, não hardcoded uma vez só.

**Retenção: 30 dias a partir de `entregue`** — confirmado em `docs/decisoes.md`, 2.2: conta de quando o **último** entregável do pedido chega a `entregue`, com lembrete por e-mail 7 dias antes da remoção. O escritório guarda a própria cópia fora da plataforma. A marca é escrita pela transação da confirmação (`EntregaveisService`), e a exclusão nunca acontece antes de 7 dias depois do aviso; contestação aberta suspende as duas (B2, Bloco D).

**Gate de termos antes do download.** Antes de baixar um entregável, a interface exibe um botão de aceite dos termos de serviço, que precisa ser clicado para o link assinado de leitura ser emitido. O aceite deve ser registrado com timestamp e associado ao usuário e ao arquivo específico — é evidência de conformidade, não só UX.

Defesas complementares ao ClamAV: verificação de magic bytes contra a extensão declarada, `Content-Disposition: attachment` sempre, e leitura exclusivamente por URL assinada de curta duração — nunca a partir de um domínio que compartilhe cookies com a aplicação, para não transformar um HTML malicioso em XSS na própria origem.

**Falha operacional prevista.** Com `min-instances = 0`, a instância do scanner morre e a base de assinaturas envelhece. Um job diário atualiza a base num bucket, de onde o scanner carrega no boot.

**Retenção dos anexos do cliente: 30 dias, no mesmo ciclo** (`docs/decisoes.md`, 2.3). Os arquivos de apoio saem 30 dias depois de todos os entregáveis do pedido chegarem a `entregue`, avisados no mesmo e-mail dos entregáveis. Anexo ligado ao cliente, e não ao pedido, contaria do fim do último pedido do cliente — mas não existe hoje: todo anexo pende de um pedido.

**Medição da varredura (lote de novembro, ajuste 13).** A queixa era "a verificação de segurança é lenta", e nenhuma fase registrava duração: sobravam os horários das linhas de log e a latência da rota interna inteira. Desde `feat/medir-varredura`, cada arquivo que recebe veredito deixa **uma linha `arquivo.varrido`** (`apps/api/src/varredura/medicao.ts`) com a duração de cada fase: envio pelo navegador (`envioMs`), espera na fila (`filaMs`), chamada ao scanner (`scannerMs`, com `bootMs`, `downloadMs` e `clamMs` devolvidos pelo próprio scanner junto do veredito, e `scannerFrio`), conferência do conteúdo, movimentação e total, mais a `tentativa` do Cloud Tasks. O scanner registra `scanner.pronto` uma vez por instância, com o tempo de baixar a base e de subir o `clamd`. **É log, e não span:** o rastreio amostra uma fração das requisições e o scanner não tem OpenTelemetry, então com poucos envios por dia span não daria tabela. A linha tem só números, o fluxo e o veredito; não leva nome de arquivo nem caminho. Para a conta existir, o registro do arquivo ganhou dois carimbos, **`confirmadoEm`** (o navegador confirmou o envio) e **`varridoEm`** (o veredito foi gravado), porque `atualizadoEm` é sobrescrito a cada escrita; nada foi migrado, e arquivo anterior sai com a duração `null`. Medir não muda o que a varredura faz. Quem lê é `scripts/medir-varredura.mjs`, e o roteiro de coleta está em `docs/runbooks/medir-varredura.md`. **O que a medição não cobre:** a tela não se atualiza quando o arquivo é liberado (não há polling), então o tempo até a pessoa ver o resultado não está em linha nenhuma.

**Observação contratual.** Upload de arquivos não consta na cláusula 2ª. É acréscimo de escopo.

### 7.3.1 Avisos (lote de novembro, Bloco C)

Respostas do escritório de 04/12/2026: o administrador "só recebe e-mail de pedido novo" (4.1); o cliente recebe e-mail quando o documento fica disponível (4.3); e **nenhum e-mail por mensagem**, para ninguém, "desde que a advogada consiga ter ciência dessa mensagem do cliente enquanto estiver logado (aviso ativo)" (4.5, que prevalece sobre o "avisar os mesmos destinatários" do 4.2). São dois eventos novos no outbox e uma leitura nova, sem serviço externo novo.

- **`pedido-novo`, ao administrador.** Nasce na transação da confirmação do pagamento (`pagamentos/webhook/confirmacao.service.ts`), **um por compra e por administrador ativo** (`administradores/`, `ativo == true`, lido na transação): a compra de três serviços gera três pedidos e um aviso que lista os três, com o valor e o link para `/admin/distribuicao`. A chave é `{cobrança}_{uid}`, e o webhook repetido cai no mesmo documento. O registro guarda `compra` (nomes do snapshot e valor), e nada do cliente — o e-mail fica numa caixa que ninguém audita. O acesso do cliente e os avisos vão num lote só (`registrarSeAusenteEmLote`), porque toda leitura tem de vir antes de toda escrita; todos são enfileirados depois do commit. **Sem administrador registrado, a compra confirma assim mesmo** e o log avisa (`pedido-novo.sem-administrador`, só com a cobrança). O primeiro administrador, provisionado fora da aplicação, só ganha documento ao abrir `/admin/administradores` (regra inviolável 17): passo humano antes do deploy, no CHECKLIST.
- **`documento-disponivel`, ao cliente.** Nasce quando o arquivo do **advogado** vira `limpo`, e não no envio: antes do veredito o portão não serve o arquivo (regra inviolável 6), e o aviso falaria de um documento que o cliente não consegue baixar. A gravação do veredito `limpo` do entregável passou a ser uma transação (`varredura/varredura.service.ts`, `liberarEntregavel`) que lê o entregável, o pedido e o outbox, e escreve o aviso e o estado juntos (regras invioláveis 2 e 3). A chave é `{pedido}_{entregável}_v{versão}`: a tarefa reentregue cai no mesmo documento, e a versão seguinte tem o seu. O e-mail diz o nome do serviço e leva a `/painel`; **não leva o arquivo nem o nome dele**. O anexo do cliente não avisa ninguém (regra inviolável 16). De carona, a tarefa de uma versão já superada (o advogado pediu o envio da seguinte) **não grava mais `limpo` na versão nova**, que ninguém varreu.
- **O aviso ativo do advogado, sem e-mail.** O pedido ganhou `observacoesNaoVistas` e `temObservacaoNaoVista` (o booleano é redundante, pela razão de `distribuido`: duas igualdades não pedem índice composto). A mensagem do **cliente** soma um na mesma transação que a cria, também antes da distribuição; a lista de observações do **advogado atribuído** zera os dois na mesma transação que lê — uma mensagem gravada entre a leitura e o zero faria a transação reexecutar, em vez de sumir sem ter sido mostrada; e a distribuição para **outro** advogado reconta as mensagens do cliente, para quem recebe ver o que o anterior já tinha lido. Pedido pausado por contestação não muda nem no "lido" (regra inviolável 15), e fica fora da contagem. `GET /api/advogado/avisos` (`observacoes/avisos.controller.ts`, `@Perfis('advogado')`, só `GET`) devolve o total e o número por pedido, só dos pedidos do advogado do token. A tela consulta **uma vez por minuto, só com a aba visível** (`comum/avisos-do-advogado.ts`), e o número aparece no item "Demandas" do menu e no cartão da demanda. Nada foi migrado: mensagem anterior ao deploy não acende o aviso.

**Custo do aviso ativo.** Só leituras do Firestore: a consulta de um advogado sem mensagem nova custa uma leitura (o mínimo cobrado por consulta), e com mensagem nova, uma por pedido que a tem. Com a aba visível 8 horas por dia, são cerca de 480 leituras por advogado por dia; três advogados ficam perto de 1.500, bem dentro da cota gratuita de 50 mil leituras diárias. A escrita do "lido" só acontece quando há o que apagar.

**Volume de e-mail.** A conta com os números do escritório está em `docs/entrega/operacao.md`, seção do Resend: o pior dia de hoje fica entre 41 e 57 e-mails, abaixo do teto de 100 e acima da metade dele no pico com dois administradores.

### 7.3.2 Solicitação de atendimento (13/12/2026)

Pedido do escritório: "uma forma do cliente nos chamar caso queira nos contratar para uma defesa de processo, propositura de um processo, realização de audiência e diligências administrativas, só não quero que seja por WhatsApp". Não é produto do catálogo nem compra: é uma **mensagem ao escritório**, que responde por fora, com proposta própria.

- **Só o cliente autenticado envia** (`POST /api/atendimentos`, `@Perfis('cliente')`). Um formulário na home seria a primeira chamada à API de rota pública (regra inviolável 10) e um canal aberto a spam sem identidade. O uid e o e-mail saem do token; o nome, de `clientes/{uid}` quando existe. Tipo (quatro, em `shared/esquemas/atendimento`), mensagem de 20 a 4.000 caracteres e telefone opcional conferido por `shared/telefone`.
- **Coleção raiz `solicitacoes-atendimento`**, id **determinístico** (regra inviolável 4): hash de cliente, tipo, mensagem e dia. O duplo clique cai no mesmo documento e não gera segundo aviso; o hash, e não `{uid}_…`, porque o id vai ao registro do outbox do **administrador**.
- **Freio:** até 3 não encerradas por cliente (409 com `motivo: limite-de-abertos`, conferido **dentro** da transação) e 5 envios a cada 10 minutos por endereço (`@Limite`).
- **Aviso `solicitacao-atendimento`**, um por solicitação e por administrador **ativo**, na mesma transação que cria a solicitação (regras invioláveis 2 e 3), pelo mesmo lote de `pedido-novo` (`registrarSeAusenteEmLote`). O registro guarda só o id e o tipo; o e-mail diz o tipo e leva a `/admin/atendimentos`, **sem** nome, contato nem mensagem. Sem administrador ativo, a solicitação nasce e o log avisa (`atendimento.sem-administrador`).
- **Caixa do administrador** (`GET /api/admin/atendimentos`, até 200, e `POST …/{id}/estado`): estados `nova`, `em_atendimento` e `encerrada`, livres entre si — é caixa de entrada, não máquina de estados de entrega. A lista é **leitura auditada** (`atendimentos.consultados`), e a mudança de estado é auditada na mesma transação com o cliente como `alvo` (`atendimento.estado-alterado`). Não há edição da mensagem nem exclusão: a eliminação é a da LGPD (grupo `atendimentos`, guarda `contrato`, `lgpd/mapa.ts`).
- **Sem serviço externo novo e sem índice novo**: a consulta do cliente é só por `clienteId` e a ordenação é feita na memória; a do administrador ordena por `criadoEm`.

### 7.4 Provisionamento de advogados

Pelos itens 2.4.3 a 2.4.7, apenas o administrador global cria acessos de advogado. Com o ADR-07, em vez de senha inicial, o advogado recebe link de definição de senha. O administrador mantém a capacidade de editar, suspender, excluir e redefinir.

**Edição (B2, decisões 4.1).** `PUT /api/admin/advogados/{uid}` edita nome, e-mail e `organizadorTeams` (`advogados/edicao.service.ts`; até `feat/ligar-teams` o campo se chamava `usuarioTeams`, e era conferido no Graph com `User.Read.All` — a conferência saiu, e só o formato GUID é validado, ver a errata de B no ADR-21). Trocar o e-mail atualiza o Auth **antes** da transação (efeito externo, regra 2; 409 se o endereço é de outra conta) e, na transação, grava o documento, a linha de auditoria e o evento `acesso-advogado-atualizado`, com a chave na versão do acesso — cada troca, o seu e-mail. Não mexe na claim, no status nem na distribuição: a atribuição mora no pedido, pelo uid, e o uid não muda.

**Log de auditoria (B2).** `auditoria/{id}` guarda `acao`, `atorUid`, `alvo`, `antes`, `depois` e `em`, escrito na mesma transação da ação administrativa (`auditoria/auditoria.ts`). É append-only: nenhuma rota altera ou apaga. Está no mapa da LGPD pelo `alvo`.

**Leitura auditada (lote de novembro, ajuste 5).** As duas rotas de andamento são as primeiras **leituras** que deixam linha: `andamento.consultado`, uma por carga da lista, com o filtro de advogado e a quantidade de pedidos, e `pedido.consultado`, uma por pedido aberto no detalhe, com o **cliente** como `alvo` — é o que faz a consulta aparecer na exportação LGPD daquele titular. Leitura não tem transação onde pendurar o registro, então `registrarConsulta` abre uma só de escrita e é **esperada antes de a resposta sair**: se a gravação falha, a leitura falha. `antes` é sempre `null`, e `depois` leva o que foi consultado, nunca o conteúdo devolvido.

Suspensão precisa revogar tokens ativos, não apenas marcar um campo — senão o advogado suspenso continua acessando até o token expirar.

---

## 8. Assincronia e jobs

O Cloud Scheduler dá três jobs gratuitos. **Hoje são quatro**, e o quarto é deliberado:

1. **Varredor do outbox** — reenfileira pendências não entregues. *Implementado na Etapa 7, a cada minuto.*
2. **Atualização da base ClamAV** — mantém assinaturas atuais no bucket. *Duas vezes por dia, e o motivo é o alerta de ausência, não a base — ver seção 9.*
3. **Retenção de arquivos** — avisa no 23º dia e exclui no 30º. *Implementado na Etapa 11.*
4. **Sonda de sinais operacionais** — `POST /api/interno/sinais`, porque o Monitoring não consulta o Firestore. *Implementado na Etapa 12, US$ 0,10/mês.*

Cada job além do terceiro custa US$ 0,10/mês — irrelevante em dinheiro, e relevante como sinal de que uma rotina nova está sendo criada. É esse sinal que importa, não a economia.

**Os backups do Firestore não são job** (ADR-23): o agendamento é recurso do próprio banco, não passa pelo Cloud Scheduler e não entra nesta conta.

**Duas rotinas que este documento previu e que NÃO existem, por decisão:**

- **Expiração da janela de validade das reuniões** (item 2.7.2), listada aqui como job obrigatório até a Etapa 10. A janela é **calculada na leitura**, a partir de `criadoEm` do pedido mais o prazo do snapshot — uma rotina que "encerrasse saldos vencidos" seria uma peça móvel para produzir um número que a leitura já produz, e ainda poderia estar atrasada no momento em que alguém perguntasse.
- **Abertura do registro semanal de disponibilidade** (item 2.6.3), pelo mesmo raciocínio e desde a Etapa 9: a semana corrente é calculada, nunca aberta.

São o mesmo padrão, e vale enunciá-lo: **estado derivável do tempo se calcula na leitura; rotina agendada é para efeito externo** — entregar e-mail, apagar arquivo, atualizar base de antivírus. As duas rotinas descartadas não tinham efeito externo nenhum.

**Candidatos a uma rotina nova, em ordem de probabilidade:**

- **Lembrete de reunião próxima**, cogitado mas não solicitado no contrato. Tem efeito externo, então seria job de verdade.
- **Limpeza de pré-cadastros abandonados**, se a política de dados exigir descarte de quem nunca comprou.

**Duas advertências sobre esse limite.** Primeira: ele é por **conta de faturamento**, não por projeto — se um ambiente de staging replicar as rotinas de produção, o total dobra e quase tudo passa a ser pago, o que é fácil de não perceber ao decidir sobre staging (seção 15, item de staging). Segunda: existe a alternativa estrutural de consolidar tudo numa única rotina agendada de alta frequência, que decide internamente quais tarefas executar a cada disparo. Isso elimina o limite por completo, ao custo de forçar todas as tarefas para a mesma cadência — ruim quando elas têm ritmos naturalmente diferentes, como o varredor do outbox (idealmente a cada minuto) e a atualização do ClamAV (uma vez por dia) — e de exigir isolamento de falha entre tarefas, para que uma travar não impeça as demais de rodar. Não adotada como padrão; fica registrada como saída caso o número de rotinas necessárias ultrapasse o que compensa pagar.

---

## 9. Observabilidade

- **Logs estruturados** em JSON no Cloud Logging (50 GB gratuitos por mês), com `traceId` propagado do frontend até a task.
- **Traces** via OpenTelemetry exportando para o Cloud Trace, cobrindo o salto entre a API e o Cloud Tasks — que é onde se perde a visibilidade em arquiteturas assíncronas.
- **Métricas de negócio como sinal operacional**, não só técnicas: outbox pendente há mais de N minutos, taxa de falha do webhook, arquivos parados em quarentena, advogados com disponibilidade publicada e sem link de reunião.
- **Alertas** com política diferente por criticidade do evento, conforme o ADR-03.
- **Uptime check** apontando para um endpoint de health, com a vantagem colateral de manter uma instância aquecida em horário comercial se isso for desejado.
- **Erros de frontend** capturados pelo `ErrorHandler` global do Angular e por listeners globais de `error` e `unhandledrejection`, enviados a endpoint próprio da API, conforme o ADR-08. Esse endpoint precisa de rate limiting agressivo: ele é público por natureza e um laço de erro no navegador pode inundá-lo.

**Limitação a documentar.** Cloud Trace e Cloud Monitoring têm cotas gratuitas generosas, mas amostragem agressiva de traces em produção pode ultrapassá-las. A taxa de amostragem deve ser configurável por variável de ambiente.

### O que foi construído na Etapa 12 — e o que mudou desta seção

- **O log estruturado é um `LoggerService` próprio** (`observabilidade/logger-estruturado.ts`), e não o `json: true` do Nest: aquele escreve `level` e um `timestamp` numérico, e o Cloud Logging lê `severity`. Sem isso, o alerta crítico chegava como linha de texto comum e **nenhuma política conseguiria casar com ele** — que era o estado até aqui.
- **A amostragem não usa as variáveis padrão do OpenTelemetry.** `OTEL_TRACES_SAMPLER=parentbased_traceidratio` deixa `remoteParentNotSampled` em `AlwaysOff`, e esse é justamente o caso comum: o Cloud Run popula o `traceparent` de entrada com amostragem própria, quase sempre negativa. Com o padrão, nenhum trace nosso existiria. Ver `observabilidade/amostragem.ts`.
- **As métricas de negócio vêm de uma sonda**, e não do Monitoring: ele não consulta o Firestore. `POST /api/interno/sinais`, chamada a cada cinco minutos pelo Scheduler, lê a idade do outbox mais antigo e do arquivo mais antigo em quarentena e escreve os dois números num log estruturado, que as métricas por log consomem. A sonda **só lê e loga** — corrigir o que ela mede seria um segundo caminho de entrega do outbox, contra a regra inviolável 3.
- **A atualizacao da base do ClamAV passou a rodar duas vezes por dia, e o motivo e o alerta.** A condicao de ausencia do Cloud Monitoring tem teto de 23h30m; com publicacao diaria, o intervalo normal entre dois sinais (24h) e maior que qualquer janela que a API aceite, e o alerta dispararia todo dia meia hora antes da proxima execucao. Com 12 horas de intervalo, a janela de 23h so fecha quando o job de fato para. Efeito colateral bem-vindo: a base fica no maximo 12 horas atras do mirror.
- **"Taxa de falha do webhook" virou contagem de falhas de ENTREGA por janela.** Razão é ruim no volume previsto: uma entrega e uma falha dariam 100%. A falha sustentada é coberta pelo alerta de outbox parado.
- **"Advogados com disponibilidade publicada e sem link de reunião" existe como métrica e política, sem emissor.** Não há campo de reunião no modelo — é Etapa 10. A política dispara com `> 0` e, sem dado, não dispara nunca; emitir `0` seria fingir medição. *(Nota de 25/09/2026, Bloco E: a Etapa 10 não chegou a emitir o sinal. Ele passou a ser emitido pela sonda de sinais, só com o Teams ligado, e ganhou um par: a idade da reunião em `reservada_sem_link`. Ver `apps/api/src/sinais/reunioes.ts` e o runbook `reuniao-sem-link.md`.)*
- **Os listeners globais de `error` e `unhandledrejection` não são nossos.** O Angular já os registra (`provideBrowserGlobalErrorListeners`), e acrescentar os nossos duplicaria cada relato. O que a Etapa 12 acrescentou foi o `ErrorHandler` — e a regra inviolável 10 ganha dele: na home, antes do pré-cadastro, o relato espera em memória e não vira requisição.

---

### ADR-20 — Rastreio pelo endpoint OTLP, e não pelo exportador do Cloud Trace

**Contexto.** A seção 9 pede traces via OpenTelemetry exportando para o Cloud Trace. O caminho óbvio era `@google-cloud/opentelemetry-cloud-trace-exporter`, que a Etapa 12 chegou a instalar.

**O que apareceu.** O pacote emite, em tempo de execução, um aviso de depreciação: ele **será arquivado depois de 30/10/2026** — semanas depois desta etapa, e antes da entrega prevista na cláusula 4.3. O Google publicou a Telemetry API (`telemetry.googleapis.com`), que recebe OTLP nativamente e grava no mesmo Cloud Trace.

**Decisão.** Exportar por OTLP para `https://telemetry.googleapis.com/v1/traces`, com `@opentelemetry/exporter-trace-otlp-proto` e credencial do ambiente (ADC). Entregar a um terceiro um componente que morre em semanas seria transferir o problema junto com o sistema.

**Custo da decisão.** Duas mudanças de infraestrutura: a API `telemetry.googleapis.com` habilitada e o papel `roles/telemetry.tracesWriter` na conta de runtime. O papel `roles/cloudtrace.agent` ficou até a primeira exportação ser confirmada em produção — remover os dois de uma vez deixaria a etapa sem caminho de volta. Saiu no Bloco D, depois da conferência de `docs/runbooks/limpeza-infra.md`, seção 4.

**Armadilha que o desenho evita.** O token do Google expira em uma hora. O exportador OTLP aceita callback assíncrono de cabeçalho exatamente por isso; fixar o token na criação faria o rastreio funcionar por sessenta minutos e parar depois, sem erro nenhum — a instância continuaria de pé, só sem trace.

**Sobre a instrumentação sob ESM.** `apps/api` é ESM-only, e a leitura corrente é que instrumentação automática exigiria o gancho de carregamento (`import-in-the-middle`). Não exige: `instrumentation-http` embrulha `Server.prototype.emit` e `http.request`, e quem carrega `node:http` é o Express 5, que é CommonJS. Verificado com servidor CJS sob entrada ESM, span ativo no handler. O gancho de ESM roda com `internals: true` — reescreve todo módulo do grafo a cada partida a frio, num serviço com `min = 0` — e por isso fica atrás de `RASTREIO_HOOK_ESM`, desligado. `instrumentation-nestjs-core` **não entra**: declara compatibilidade `>=4 <12` e o projeto está no Nest 12, então o patch nunca se aplicaria.

*Nota de 25/09/2026 (Bloco E, achado 4.9): `RASTREIO_HOOK_ESM` nunca existiu no código — nenhum commit em `apps/` a menciona; ela entrou só na documentação. A decisão acima vale como está: o gancho de ESM não é carregado. Mas não há variável que o ligue; ligá-lo seria mudar `apps/api/src/observabilidade/instrumentacao.ts`.*

---

## 10. Testes e qualidade

| Camada | Ferramenta | Alvo |
|---|---|---|
| Unitário do backend | Jest | Domínio isolado, sem infraestrutura |
| Unitário do frontend | Jest e Angular TestBed | Componentes e serviços, comportamento sobre implementação |
| Integração | Emulador do Firestore | Transações, regras de segurança, índices |
| Mutação | Stryker | Núcleo de regras de negócio, não o projeto inteiro |
| End-to-end | Playwright | Jornadas críticas: compra, primeiro acesso, agendamento |
| Regressão visual | Playwright snapshots | Telas públicas e painéis |
| Dependências | dependency-cruiser | Fronteiras entre módulos, ciclos proibidos |
| Complexidade | ESLint com regra de complexidade | Ciclomática por função, tamanho de arquivo |

**Nota sobre o executor de testes.** Angular e Nest rodam ambos em Jest, o que dá um único relatório de cobertura consolidado, uma única configuração de limiar e um único alvo para o Stryker. É um ganho direto sobre a alternativa React, que exigiria consolidar relatórios de dois runners distintos.

**Onde concentrar a análise de mutação.** Rodar Stryker no projeto inteiro é caro em tempo de CI e produz ruído. Os alvos que valem: cálculo de saldo e intervalo de reuniões, validação de transição de status, verificação de assinatura do webhook e as regras de autorização.

**Testes de regras do Firestore são obrigatórios, não opcionais.** Elas são código de segurança sem cobertura por padrão, e o emulador permite testá-las.

**Risco conhecido.** O emulador do Firestore diverge do serviço real em comportamento de índices compostos. Testes de consulta que passam localmente podem falhar em produção por índice ausente. Mitigação: declarar os índices no Terraform e ter um teste de fumaça pós-deploy que exercite cada consulta indexada.

---

## 11. Infraestrutura como código e deploy

**Terraform** cobrindo: projeto e APIs habilitadas, Firestore e seus índices compostos, buckets com políticas de ciclo de vida e acesso uniforme, serviços do Cloud Run, filas do Cloud Tasks, jobs do Cloud Scheduler, contas de serviço e vinculações IAM, segredos no Secret Manager, chaves do KMS, domínio e mapeamentos do Hosting, políticas de alerta.

State remoto num bucket GCS com versionamento — custo desprezível.

**Pipeline** no GitHub Actions, que oferece 2.000 minutos mensais gratuitos em repositório privado. Isso evita o Cloud Build e mantém tudo em cota gratuita. Etapas: lint e métricas de complexidade, testes unitários com limiar de cobertura, testes de integração contra o emulador, build da imagem, push para o Artifact Registry, `terraform plan` em pull request e `terraform apply` no merge, deploy no Cloud Run, testes e2e contra o ambiente publicado.

**Política de limpeza no Artifact Registry** é necessária: são 0,5 GB gratuitos, e a imagem do ClamAV sozinha se aproxima disso. Sem política de retenção, esse é o item que silenciosamente começa a custar.

**Ambientes.** **[PENDENTE]** — a decisão sobre staging separado ficou condicionada ao custo. Com Firestore, um segundo projeto Firebase custa zero, o que remove a objeção. A ressalva é o Resend: o plano gratuito permite **um único domínio verificado**, então staging não pode enviar e-mail pelo domínio de produção e precisa usar o domínio de teste do provedor, com envios restritos ao próprio desenvolvedor.

---

## 12. Custos

Estimativa mensal em regime permanente, com câmbio aproximado de R$ 5,40:

| Item | Custo |
|---|---|
| Firebase Hosting | R$ 0 |
| Cloud Run (API, `min = 0`) | R$ 0 dentro do free tier |
| Cloud Run (scanner, `min = 0`) | R$ 0 dentro do free tier |
| Firestore | R$ 0 (cotas diárias muito acima do uso previsto) |
| Firebase Auth | R$ 0 |
| Cloud Storage (5 GB) | R$ 0 |
| Cloud Tasks (1 M operações) | R$ 0 |
| Cloud Scheduler (3 jobs gratuitos + 2) | ~R$ 1 |
| Secret Manager, KMS, Logging | R$ 0 a R$ 2 |
| Cloud Monitoring (alertas, uptime check, painel) | R$ 0 até 09/2027, depois ~R$ 16 |
| Artifact Registry | R$ 1 a R$ 3 |
| Resend | R$ 0 |
| Domínio `.com.br` amortizado | ~R$ 3,50 |
| **Total estimado** | **R$ 5 a R$ 10** |

Custos variáveis por transação: R$ 0,80 por Pix recebido, ou 3,5% + R$ 0,60 por transação no cartão. Confirmado na reunião: a conta do AbacatePay é criada e mantida pelo **escritório B&C**, não pela CONTRATANTE nem pelo CONTRATADO — é para lá que o dinheiro das vendas vai. O Marcos repassa a credencial de acesso ao CONTRATADO depois de criada.

**Alerta de comunicação.** Como a cláusula 3.4 põe os custos recorrentes na CONTRATANTE, a planilha de custo em regime permanente deve ser entregue por escrito **antes** da aprovação da plataforma prevista no 6.2. Sem isso, quando a primeira fatura chegar, a ligação vem para o CONTRATADO.

Essa planilha (`LexIntegra-custos-mensais.xlsx`) já foi preparada como artefato separado, com abas de premissas editáveis, custos fixos, custos por venda, resumo e cenários de aumento de custo. Ela é o insumo do item 5 (bloco de formalizações) na mensagem enviada ao Marcos, e deve ser anexada ao documento de abertura da Etapa 0.

**Duas notas da Etapa 12.** O quarto e o quinto jobs do Scheduler — retenção (Etapa 11) e sonda de sinais — custam US$ 0,10/mês cada; os três gratuitos já estavam ocupados. E o Cloud Monitoring passa a cobrar alertas **a partir de 1º de setembro de 2027** (US$ 0,35/mês por referência de métrica em política): com as oito políticas de hoje, algo em torno de US$ 3/mês. Nenhum dos dois muda a conta agora, e os dois precisam estar na planilha entregue à CONTRATANTE antes da aprovação do 6.2 — surpresa em fatura recorrente é o tipo de coisa que a cláusula 3.4 transforma em ligação para o CONTRATADO.

**Backups do Firestore (ADR-23, novembro de 2026).** Dois agendamentos, até 15 cópias do banco ao mesmo tempo, cobradas por GiB-mês de cópia; a restauração é cobrada à parte, pelo tamanho do backup. Com o banco em dezenas de MB, é ordem de centavos por mês, e por isso não muda o total acima. O preço por GiB em São Paulo não foi confirmado: entra como estimativa em `docs/entrega/operacao.md`, seção 9, e na planilha.

**Onde essa conta quebra.** Limite de 100 e-mails por dia do Resend no plano gratuito. É a trava mais provável de ser atingida primeiro, e ela **pausa o envio** em vez de cobrar excedente — o que significa cliente sem link de senha e sem confirmação de agendamento. Precisa de alerta antes do teto e de plano de contingência.

---

## 13. LGPD

**Papéis, confirmados na reunião.** O escritório B&C é controlador dos dados dos seus clientes finais e é formalmente **responsável pelos dados** tratados na plataforma. A CONTRATANTE opera a plataforma. O CONTRATADO atua como suboperador durante o desenvolvimento. O contrato de operador entre CONTRATANTE e B&C, e entre CONTRATANTE e CONTRATADO, ainda precisa existir como documento — a confirmação verbal de papéis não substitui o anexo de tratamento de dados.

**Dados tratados.** Pré-cadastro (nome, e-mail, telefone) antes de qualquer relação contratual. Anamnese jurídica, que pode conter informação sensível a depender do conteúdo definido pela CONTRATANTE. Dados de pagamento, que não transitam pela plataforma graças ao gateway. Arquivos enviados, de conteúdo desconhecido.

**Medidas arquiteturais.**
- Região São Paulo para tudo que permite escolha. Registrar que Firebase Auth e Resend mantêm dados fora do Brasil — isso precisa constar na política de privacidade e no mapeamento de subprocessadores.
- Anamnese em subcoleção separada, permitindo regra de acesso mais restrita que a do documento pai e caminho único para eliminação.
- Trilha de auditoria pela subcoleção de transições e pelo outbox.
- Minimização: não coletar campo que ninguém vai usar. Isso precisa ser aplicado ao definir a ficha de anamnese.

**Aviso prévio de exclusão, definido na reunião.** Antes de qualquer exclusão de dado, o titular recebe e-mail avisando com antecedência que a exclusão vai ocorrer. O gatilho que marca o "fim do contrato" para efeito de contagem de retenção é definido como o momento em que **todos os entregáveis do pedido chegam a `entregue`** (ADR-11) — não a data da compra, nem uma data fixa após ela. Isso significa que o job de retenção precisa consultar o estado de todos os entregáveis do pedido, não apenas uma data armazenada, e disparar o aviso antes de executar a exclusão de fato — não simultaneamente.

**Tensão não resolvida.** O direito de eliminação do titular colide com a obrigação de sigilo e conservação da cláusula 4.6 e com eventuais deveres de guarda da advocacia. A política de retenção precisa ser definida pelo controlador, não pelo desenvolvedor. A retenção de 30 dias dos entregáveis (seção 7.3) é uma peça dessa política, não a política inteira — falta ainda definir a retenção do restante dos dados do cliente (anamnese, cadastro) após o fim do contrato.

**Exclusão automática: só `checkouts`.** É a única coleção com TTL — o documento some depois do vencimento da cobrança mais 48 horas (seção 5.1). Dois fatos que valem para a política, sem decidi-la: o Firestore apaga pela TTL normalmente em até 24 horas depois do prazo, e o **PITR está ligado** (`infra/terraform/firestore.tf`), então a versão apagada continua recuperável por até 7 dias. O restante — cadastro, pré-cadastro, anamnese, pedidos — não tem prazo automático, e isso é a tensão acima.

**Cópias do banco (ADR-23, novembro de 2026).** Além do PITR, há backups agendados: diário guardado 7 dias e semanal guardado 8 semanas. São dado pessoal em cópia, sem eliminação seletiva: **um titular eliminado hoje continua nas cópias já tiradas por até 8 semanas**, e a política de privacidade diz isso. Restaurar uma cópia obriga a refazer as eliminações posteriores a ela (`docs/runbooks/restaurar-backup.md`).

**Ponto operacional.** Apagar um titular no Firestore é varredura manual entre coleções, não `ON DELETE CASCADE`. Isso precisa ser uma rotina implementada e testada, não um procedimento improvisado quando o pedido chegar.

**Bloco A — preparacao sob demanda (setembro de 2026).** O mapa canonico em
`apps/api/src/lgpd/mapa.ts` alimenta inventario, exportacao administrativa e
simulacao. O pacote TAR contem JSON e bytes dos arquivos atuais limpos, passando
pelo portao de arquivos; objetos antigos sem metadados de liberacao e quarentena
entram apenas no inventario. A exportacao e uma operacao administrativa de
atendimento ao titular, sem exigir o aceite comercial de download. Nao cria
bucket, Scheduler nem URL de acesso persistida.

A solicitacao de eliminacao fica em `solicitacoes-lgpd`, com autor e protocolo
retomavel. **Desde 05/10/2026 a eliminacao executa** (`lgpd/eliminacao.service.ts`),
pela politica de guarda decidida (decisoes 2.1, proposta sujeita a aprovacao
do escritorio): aviso pelo outbox, execucao 7 dias depois do envio confirmado,
escopo parcial dentro dos 5 anos de guarda e total depois, retencao legal como
impedimento, e a rotina por prazo dentro da `retencao-diaria`. Preservar
evidencia identificavel nao e anonimizacao. O caminho
de retomada, as limitacoes e os criterios estao em `docs/runbooks/lgpd-titular.md`.

**Governança de contas, definida na reunião.** O Marcos vai orientar o escritório a criar todas as contas de serviço (Resend, AbacatePay, e demais) usando e-mails no domínio próprio da B&C, não e-mails pessoais dos sócios. Isso facilita a transferência de titularidade na Etapa 13 e reduz a chance de uma conta crítica ficar amarrada à saída de uma pessoa específica do escritório.

---

## 14. Riscos e possíveis falhas

Ordenados por probabilidade multiplicada por impacto.

**1. Propagação e fragilidade da application access policy do Teams.** A permissão pode levar até 48 horas para valer, e há relatos de erro mesmo com tudo configurado corretamente, exigindo suporte da Microsoft. Impacto: bloqueia a Etapa 10 inteira até resolver. Mitigação: ser a primeira tarefa técnica da etapa, com folga de tempo antes de precisar funcionar.

**2. Falha de validação da assinatura do webhook.** Impacto: qualquer pessoa cria conta paga sem pagar. Probabilidade baixa se implementado com cuidado, impacto máximo. Merece teste dedicado e análise de mutação.

**3. Convite iCalendar não renderizando corretamente no Gmail.** Impacto: o cliente recebe a confirmação, mas sem o cartão de resposta e sem o evento na agenda, o que degrada a percepção do 2.7.4. Mitigável pelo link de adicionar à agenda no corpo do e-mail. Testado por spike na Etapa 7, não durante a Etapa 10.

**4. Teto diário do Resend atingido.** Impacto: clientes sem acesso e sem confirmação. Probabilidade média em dia de lançamento ou campanha.

**5. Escopo acrescido sem aditivo.** Carrinho, upload de arquivos e a troca de Meet por Teams estão fora ou divergem da cláusula 2ª. Impacto: trabalho não remunerado sobre um contrato de R$ 1.600, e discussão sobre o que é entrega devida. Probabilidade alta de virar atrito se não for formalizado antes.

**6. Busca no Firestore envelhecendo.** A estratégia de carregar e filtrar funciona em centenas de clientes e degrada em milhares. Impacto: reescrita da funcionalidade de busca no futuro. Probabilidade dependente do sucesso comercial do produto.

**7. Cold start no checkout.** Mitigado pela separação estático/dinâmico, mas não eliminado.

**8. Advogado com compromisso pessoal em horário declarado livre.** Consequência direta do ADR-06. Sem leitura de agenda externa, não há detecção automática.

**9. Cliente forçando confirmação de revisão após esgotar o saldo.** Mitigado pela validação no servidor prevista no ADR-11 — a interface esconde o botão, mas o backend também rejeita a chamada, então a defesa não depende só da UI.

**10. Base do ClamAV desatualizada.** Mitigado pelo job diário, mas a falha é silenciosa: o scanner continua respondendo "limpo" com assinaturas velhas. Precisa de alerta sobre a idade da base, não só sobre falha do job.

**11. Estouro do Artifact Registry.** Único custo que cresce sozinho sem ninguém perceber.

**12. [RESOLVIDO] Nome da plataforma.** Definido como LexIntegra antes do início da Etapa 1, conforme a mitigação recomendada. O risco remanescente, menor, é a logo original ainda trazer o wordmark antigo embutido na arte — ver nota na seção 4 (ADR-10).

---

## 15. Informações que faltam

Boa parte do que travava o cronograma foi resolvido na reunião com o Marcos. O que resta é mais estreito e mais concreto.

### 15.1 Bloqueiam o início

1. **Tipografia oficial**, se houver manual de marca do escritório além do portfólio em PDF. Sem ela, a fase de design (Etapa 1) trabalha com substituta aproximada, sujeita a retrabalho depois.
2. **Direitos de uso** das fotografias de sócios, logotipos de clientes assessorados e imagens de banco presentes no portfólio, caso algum desses elementos seja aproveitado além da paleta de cores.
3. **Ficha de anamnese**, ainda não recebida. Segue como item 3.2 do contrato, bloqueando a Etapa 6 (upload) e a Etapa 8 (checkout).
4. **Licenciamento Microsoft Teams de cada advogado**, confirmando que o plano de todos inclui Teams (ADR-05).
5. **Aprovação final da conta AbacatePay do escritório.** Conta criada, documentos enviados (contrato social, RG/CNH do sócio, dados bancários), aguardando resposta da análise (até 24h, podendo chegar a 3 dias úteis). A chave de Dev só é gerada após essa aprovação.

### 15.2 Formalizações a obter por escrito

6. **Registro escrito da dispensa do item 2.1.1** quanto à identidade visual (ADR-10) — os textos permanecem originais, o que não precisa desse mesmo registro.
7. **Registro escrito da troca de Meet por Teams** (ADR-05), da regra de estorno restrita a pedidos em `solicitado` (ADR-12), do carrinho com múltiplos produtos e do upload de arquivos — todos acréscimos ou desvios da cláusula 2ª/7ª.
8. **Contrato de operador** entre a CONTRATANTE e a B&C, e entre a CONTRATANTE e o CONTRATADO, cobrindo a cadeia de tratamento de dados da seção 13. Os papéis já foram confirmados verbalmente; falta o documento.
9. **O contrato entre a CONTRATANTE e a B&C impõe requisito técnico** que ainda não conheço?

### 15.3 Ficam melhores com resposta, mas não bloqueiam

10. Ponto de partida exato da retenção de 30 dias do entregável (seção 7.3): a partir do upload ou a partir da confirmação de `entregue`? Assumido como a partir de `entregue` até confirmação em contrário.
11. Tipos e tamanho máximo aceitos no upload do **advogado** (entregável) — as regras confirmadas (jpg/pdf, 3 arquivos, 5 MB) valem para o upload do cliente; o do advogado pode precisar de outro conjunto.
12. Volume esperado de e-mails por dia, para dimensionar contra o teto do Resend.
13. Se staging separado é desejado agora que o custo é zero.
14. Se a LexIntegra precisa emitir nota fiscal ou integrar com sistema contábil.
15. Se existe requisito de acessibilidade formal além da boa prática.

---

## 16. Ordem sugerida de construção

Pensada para uso com agentes de código, priorizando o que destrava o resto e o que tem maior risco de descoberta tardia.

1. Nome definitivo da plataforma e compra do domínio, que travam a verificação do Resend e o mapeamento do Hosting.
2. Terraform do esqueleto: projeto, Firestore, buckets, Cloud Run vazio, IAM.
3. Pipeline de CI com lint, cobertura e limiares desde o primeiro commit.
4. Autenticação e perfis: Firebase Auth, custom claims, regras do Firestore com testes.
5. Modelo de dados e schemas de validação, com testes de integração no emulador.
6. Administração de produtos e entregáveis.
7. Área pública, pré-cadastro e vitrine.
8. Checkout, webhook e liberação de acesso — o fluxo de maior risco.
9. Outbox, Cloud Tasks e integração com Resend.
10. Área do cliente e painel do advogado.
11. Disponibilidade, agendamento e convite iCalendar.
12. Upload e scanner.
13. Observabilidade, alertas e testes e2e completos.
14. Documentação de entrega exigida pela cláusula 4.3 e planilha de custos.

Os itens 6 a 12 dependem de respostas da seção 15 e podem precisar de reordenação.
