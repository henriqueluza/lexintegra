# Operação

Como o sistema sobe, como está configurado hoje, como desligar e religar cada
integração com segurança e o que o administrador faz no dia a dia. Índice geral
da documentação: [`docs/README.md`](../README.md). Toda afirmação aponta para o arquivo de
onde saiu. **Se este documento e o código divergirem, o código vale.** Corrija
o texto.

Projeto GCP: `plataforma-juridica-36bda` (número `616781378293`). Região:
`southamerica-east1`. Domínio: `lexintegra.com.br`.

---

## 1. Do push na `main` ao tráfego em produção

Não existe deploy manual. O único caminho é
[`.github/workflows/deploy.yml`](../../.github/workflows/deploy.yml), disparado a
cada push na `main` (ou pelo botão *Run workflow*). Nunca rodam dois deploys ao
mesmo tempo (`concurrency: deploy-producao`), e um deploy em andamento não é
cancelado, para não deixar preso o lock do state.

| # | Passo | Quem executa | O que faz |
|---|---|---|---|
| 1 | *Versão do Playwright* | runner do GitHub | Lê a versão de `@playwright/test` para escolher a imagem de teste |
| 2 | *Acessibilidade e regressão visual* | runner, na imagem do Playwright | `pnpm exec playwright test` em `apps/web`. Falhou, nada é publicado |
| 3 | *Lint e testes* | runner | `pnpm lint && pnpm test:coverage` |
| 4 | *Regras do Firestore e integração* | runner | `pnpm test:integration`, contra os emuladores |
| 5 | *Autenticar no Google Cloud* | `terraform-ci@plataforma-juridica-36bda.iam.gserviceaccount.com`, por Workload Identity Federation, sem chave | Troca o token OIDC do GitHub por credencial de curta duração |
| 6 | *Terraform init* | `terraform-ci` | Backend em `gs://lexintegra-tfstate-36bda`, prefixo `etapa-2` ([`backend.tf`](../../infra/terraform/backend.tf)) |
| 7 | *Garantir o Artifact Registry* | `terraform-ci` | `terraform apply -target=google_artifact_registry_repository.lexintegra`. O repositório precisa existir antes do push |
| 8 | *Construir e enviar a imagem da API* | `terraform-ci` (Docker no runner) | `southamerica-east1-docker.pkg.dev/plataforma-juridica-36bda/lexintegra/api:<sha>`. Se a tag já existe, pula |
| 9 | *Construir e enviar a imagem do scanner* | `terraform-ci` | `.../lexintegra/scanner:<sha>`, do mesmo commit |
| 10 | *Aplicar a infraestrutura* | `terraform-ci` | `terraform apply` completo, com `TF_VAR_api_image`, `TF_VAR_scanner_image`, `TF_VAR_commit_sha` e `TF_VAR_alertas_email_desenvolvimento`. **É este passo que publica a nova revisão do Cloud Run** |
| 11 | *Build do Angular* | runner | `ng build` com `VERSAO_WEB=<sha>` |
| 12 | *Chave do App Check* | runner | Grava `vars.APP_CHECK_SITE_KEY` em `configuracao-publica.json` |
| 13 | *Source maps* | `terraform-ci` | Copia os `.map` para `gs://lexintegra-sourcemaps-36bda/<sha>/` e os apaga do pacote |
| 14 | *Frontend e regras* | `terraform-ci` | `firebase deploy --only hosting,firestore:rules` |
| 15 | *Smoke test* | runner | `https://lexintegra.com.br/api/health` precisa devolver `commitSha` igual ao do commit, em até 10 tentativas |
| 16 | *Landing pré-renderizada* | runner | O HTML de `/` precisa ter `ng-server-context="ssg"` |

**A ordem 10 → 14 importa.** O Cloud Run sobe antes do Hosting, porque o
rewrite do Hosting aponta para o serviço (ADR-15).

**A revisão nova só recebe tráfego se passar no startup probe** (`/api/health`
de 5 em 5 segundos, até 6 falhas, em
[`cloud_run.tf`](../../infra/terraform/cloud_run.tf)). Configuração inválida
derruba o boot, o probe reprova, e o tráfego fica na revisão anterior. Esse é
o comportamento desejado, e a seção 2 diz o que cada variável faz nesse caso.

**O deploy pode ser reexecutado no mesmo commit.** Os passos 8 e 9 pulam imagem
que já existe (`immutable_tags = true` no Artifact Registry). Quando um deploy
falha, veja [`runbooks/deploy-recusado.md`](../runbooks/deploy-recusado.md).

No PR, o [`ci.yml`](../../.github/workflows/ci.yml) roda lint, cobertura,
integração, build, a imagem do scanner, regressão visual, jornadas, mutação e
`terraform plan`, e publica o plano como comentário no PR. O plano usa os
mesmos `TF_VAR_*` do deploy. Se um PR que não toca `infra/terraform` propuser
destruir algo, o job falha.

---

## 2. Variáveis de ambiente

### 2.1 API (`api-lexintegra`)

A coluna **Produção hoje** foi conferida em 02/11/2026 contra
[`cloud_run.tf`](../../infra/terraform/cloud_run.tf) e os `default` de
[`variables.tf`](../../infra/terraform/variables.tf), que o deploy de 02/11/2026
(`d45bff6`, e depois `3ae04fb`) aplicou. A última conferência com
`gcloud run services describe api-lexintegra` é de 24/09/2026. **Recusa subir** quer dizer
que o boot lança erro, o startup probe reprova e a revisão anterior continua
servindo.

| Variável | Obrigatória em produção | Produção hoje | Se faltar ou vier inválida | Lida em |
|---|---|---|---|---|
| `NODE_ENV` | sim | `production` | Sem `production`, toda a trava de "obrigatória em produção" desliga e a API cai para os dublês (e-mail falso, armazenamento em memória). **Nunca remova** | vários; ver `cloud_run.tf` |
| `GCP_PROJECT_ID` | sim | `plataforma-juridica-36bda` | Recusa subir sem projeto e sem emulador | `firebase/firebase.module.ts`, `tarefas/criar-fila.ts`, `observabilidade/criar-logger.ts`, `observabilidade/instrumentacao.ts` |
| `GCLOUD_PROJECT` | não | — | Alternativa a `GCP_PROJECT_ID`. Sob emulador, **vence** `GCP_PROJECT_ID` | `firebase/firebase.module.ts` |
| `GCP_REGION` | sim | `southamerica-east1` | Recusa subir (filas) | `tarefas/criar-fila.ts` |
| `URL_APLICACAO` | sim | `https://lexintegra.com.br` | Recusa subir (filas). É também a audiência do OIDC das rotas internas e a base do link de senha | `tarefas/criar-fila.ts`, `tarefas/tarefa.guard.ts`, `outbox/link-de-senha.ts` |
| `COMMIT_SHA` | não | SHA do commit publicado | `/api/health` responde `desconhecido` e o smoke test do deploy falha | `health/health.service.ts` |
| `PORT` | não | definida pelo Cloud Run | Padrão `8080` | `main.ts` |
| `EMAIL_FROM` | sim | `LexIntegra <suporte@notificacoes.lexintegra.com.br>` desde 01/10/2026 (antes, `nao-responda@`; decisões 5.1). É também o `ORGANIZER` do convite de reunião | Recusa subir | `email/email.module.ts`, `reunioes/textos-de-reuniao.ts` (usada em `reunioes/convites.service.ts`) |
| `EMAIL_REPLY_TO` | não | `suportelexintegra@gmail.com` (01/10/2026) | Ausente ou vazia: os e-mails saem sem reply-to e o rodapé diz que a caixa não é lida. Valor que não seja endereço simples (`a@b.c`, sem nome) **recusa subir**, em qualquer ambiente | `email/resposta.ts`, conferida no boot por `email/email.module.ts` e aplicada em `outbox/despachante.service.ts` |
| `RESEND_API_KEY` | sim | secret `resend-api-key`, versão `latest` | Recusa subir. **Secret sem versão impede a revisão de subir** | `email/email.module.ts` |
| `BUCKET_QUARENTENA` | sim | `lexintegra-quarentena-36bda` | Recusa subir | `armazenamento/armazenamento.module.ts` |
| `BUCKET_ARQUIVOS` | sim | `lexintegra-arquivos-36bda` | Recusa subir | `armazenamento/armazenamento.module.ts` |
| `URL_SCANNER` | sim | URL do serviço `scanner-lexintegra` | Recusa subir | `varredura/varredura.module.ts` |
| `FILA_VARREDURA` | sim | `varredura` | Recusa subir | `varredura/varredura.module.ts` → `tarefas/criar-fila.ts` |
| `FILA_EVENTOS` | sim | `eventos` | Recusa subir: nenhum e-mail sairia | `outbox/outbox.module.ts` → `tarefas/criar-fila.ts` |
| `SERVICE_ACCOUNT_TAREFAS` | sim | `tarefas-lexintegra@plataforma-juridica-36bda.iam.gserviceaccount.com` | Recusa subir. O guard compara com o `email` do token OIDC | `tarefas/criar-fila.ts`, `tarefas/tarefa.guard.ts` |
| `OUTBOX_ARRENDAMENTO_SEGUNDOS` | não | `900` | Abaixo de `660`, **recusa subir** em qualquer ambiente. Ausente, usa 900 | `outbox/politica.ts` |
| `VARREDOR_ATRASO_MINUTOS` | não | `15` | Inválido ou ausente, usa 5 | `outbox/politica.ts` |
| `VARREDOR_LOTE` | não | não definida | Inválido ou ausente, usa 100 | `outbox/politica.ts` |
| `APP_CHECK_ENFORCE` | sim | `true` | Fora de `"true"`/`"false"`, **recusa subir** em produção | `app-check/exigencia.ts` |
| `PROXIES_CONFIAVEIS` | não | `2` | Inválido, usa 0. Com o número errado, o limitador conta todo mundo como um visitante só, **sem falhar** | `configurar.ts` |
| `PAGAMENTOS_MODO` | sim | `producao` (desde 01/11/2026) | Ausente ou inválido, recusa subir. `producao` recusa enquanto `PRODUCAO_DESTRAVADA` for `false` (regra 20) e, destravado, exige `NODE_ENV=production`, chave `abc_prod_` e os dois segredos do webhook | `pagamentos/gateway/modo.ts` |
| `PAGAMENTOS_CARTAO` | sim | `habilitado` (desde 01/11/2026; B2, decisões 3.4) | Ausente ou inválido, recusa subir. `desabilitado`: o checkout recusa cartão com 422 e a tela mostra "em breve" | `pagamentos/gateway/cartao.ts` |
| `ABACATEPAY_API_KEY` | com `sandbox` ou `producao` | secret `abacatepay-api-key`, versão `latest` (chave de produção, gravada em 01/11/2026). Só é referenciado com `producao` | Em `sandbox`, recusa subir sem ela e recusa chave sem o prefixo `abc_dev_`; em `producao`, sem o prefixo `abc_prod_` | `pagamentos/gateway/modo.ts` |
| `ABACATEPAY_WEBHOOK_SECRET` | com a chave | secret `abacatepay-webhook-secret`, `latest` (desde 20/10/2026) | Com a chave e sem ela, recusa subir | `pagamentos/gateway/modo.ts` |
| `ABACATEPAY_WEBHOOK_CHAVE_HMAC` | com a chave | secret `abacatepay-webhook-chave-hmac`, `latest` (desde 20/10/2026) | Com a chave e sem ela, recusa subir | `pagamentos/gateway/modo.ts` |
| `REUNIOES_MODO` | sim | `graph` (desde o destravamento de `feat/ligar-teams`) | Ausente ou inválido, recusa subir. `graph` recusa enquanto `INTEGRACAO_GRAPH_DESTRAVADA` for `false` e, destravado, exige `NODE_ENV=production` e as três `GRAPH_*`. `falso` recusa em produção. O código aceita também `sem-sala` em produção, mas a validação de `reunioes_modo` no Terraform só aceita `desligado` e `graph` | `reunioes/sala/modo.ts` |
| `GRAPH_TENANT_ID`, `GRAPH_CLIENT_ID` | com `graph` | os GUIDs do tenant e do aplicativo (variáveis `graph_tenant_id` e `graph_client_id`) | Com `graph`, ausentes ou fora do formato GUID, recusa subir | `reunioes/sala/modo.ts` |
| `GRAPH_CLIENT_SECRET` | com `graph` | secret `graph-client-secret`, versão `latest`; vence em 01/11/2027 | Com `graph` e sem ela, recusa subir | `reunioes/sala/modo.ts` |
| `TEAMS_ORGANIZADOR_PADRAO` | com `graph` | o object ID da conta organizadora, literal no `cloud_run.tf` | Object ID, no Entra, da conta organizadora que cria as salas. Com `graph`, ausente recusa subir; em qualquer modo, fora do formato GUID recusa subir. No `falso`, ausente usa um organizador fictício | `reunioes/sala/modo.ts` |
| `RELOGIO_FIXO` | **proibida** | não definida | Fora de emulador, **recusa subir** | `relogio.ts`, conferida em `reunioes/sala/sala.module.ts` |
| `RASTREIO_AMOSTRAGEM` | não | `0.1` | Vazia ou `0` desliga o rastreio. Valor fora de 0–1 **recusa subir** | `observabilidade/amostragem.ts` |
| `LOG_FORMATO` | não | `json` | Valor desconhecido recusa subir. Ausente, usa `json` em produção | `observabilidade/criar-logger.ts` |
| `FIRESTORE_EMULATOR_HOST` | **nunca** em produção | não definida | Define que a API está sob emulador: usa dublês e aceita `RELOGIO_FIXO` | `emulador.ts`, `firebase/firebase.module.ts` |
| `FIREBASE_AUTH_EMULATOR_HOST` | **nunca** em produção | não definida | Mesmo efeito da anterior | `emulador.ts`, `firebase/firebase.module.ts` |
| `ARMAZENAMENTO_FALSO_PORTA` | só em desenvolvimento | não definida | Porta HTTP do armazenamento falso em `pnpm dev` (9199, no `package.json` da API) | `armazenamento/armazenamento.module.ts` |

Os caminhos da última coluna são relativos a `apps/api/src/`. Os valores de
exemplo e os comentários estão em [`.env.example`](../../.env.example).

**Secrets ligados por modo.** `abacatepay-api-key`,
`abacatepay-webhook-secret` e `abacatepay-webhook-chave-hmac` só entram no
serviço com `pagamentos_modo = "producao"`, e `graph-client-secret` só com
`reunioes_modo = "graph"` (blocos `dynamic "env"` de `cloud_run.tf`). Os quatro
têm valor desde 01/11/2026 e `secretAccessor` para a `api-lexintegra-run`.
Secret referenciado **sem versão** impede a revisão de subir: por isso eles
nasceram fora do serviço e só entraram com o modo. Como foram gravados:
[`runbooks/ligar-terceiros.md`](../runbooks/ligar-terceiros.md).

Valores fixos no `cloud_run.tf`, sem variável do Terraform: `NODE_ENV`,
`OUTBOX_ARRENDAMENTO_SEGUNDOS`, `VARREDOR_ATRASO_MINUTOS`, `LOG_FORMATO` e
`TEAMS_ORGANIZADOR_PADRAO`. Mudar qualquer um deles é PR no `.tf`.

### 2.2 Scanner e job da base (`scanner-lexintegra`, `clamav-atualizar-base`)

| Variável | Produção | Se faltar | Lida em |
|---|---|---|---|
| `BUCKET_CLAMAV_DB` | `lexintegra-clamav-db-36bda` | Nem o scanner nem o job sobem (`entrada.sh` a exige) | `apps/scanner/entrada.sh`, `src/baixar-base.ts`, `src/atualizar-base.ts` |
| `CLAMAV_DB_DIR` | não definida | Padrão `/var/lib/clamav` | `apps/scanner/src/atualizar-base.ts`, `src/servidor.ts` |
| `PORT` | definida pelo Cloud Run | Padrão `8080` | `apps/scanner/src/servidor.ts` |

O job roda com `args = ["atualizar-base"]` (`varredura.tf`). `baixar-base.ts`
recebe a pasta por argumento, não por variável.

**Web.** O Angular não lê variável de ambiente. O deploy passa `VERSAO_WEB`
por `--define` (`observabilidade/versao.ts`) e reescreve
`configuracao-publica.json` com `vars.APP_CHECK_SITE_KEY` e
`vars.APP_CHECK_PROVEDOR` (`recaptcha-enterprise`, o padrão, ou
`recaptcha-v3`). O marcador `<preencher-no-console-do-firebase>` desliga o App
Check no navegador.

### 2.3 Variáveis do Terraform que mudam o comportamento

Ficam em [`variables.tf`](../../infra/terraform/variables.tf). Para mudar uma
delas: commit, PR e deploy. Nunca um `apply` local.

| Variável | Hoje | Efeito |
|---|---|---|
| `email_remetente` | `LexIntegra <suporte@notificacoes.lexintegra.com.br>` | Vira `EMAIL_FROM` |
| `email_resposta` | `suportelexintegra@gmail.com` | Vira `EMAIL_REPLY_TO`. Vazio desliga o reply-to |
| `pagamentos_cartao` | `habilitado` | Vira `PAGAMENTOS_CARTAO`. Habilitado em 01/11/2026, com o cartão liberado na conta; `desabilitado` é o caminho de emergência (seção 4.2) |
| `app_check_enforce` | `"true"` (padrão; o deploy não sobrescreve) | Vira `APP_CHECK_ENFORCE` |
| `proxies_confiaveis` | `2` | Vira `PROXIES_CONFIAVEIS` |
| `rastreio_amostragem` | `"0.1"` | Vira `RASTREIO_AMOSTRAGEM` |
| `pagamentos_modo` | `producao` | Vira `PAGAMENTOS_MODO`; com `producao`, liga os três secrets do AbacatePay. Destravado em 01/11/2026 junto com `PRODUCAO_DESTRAVADA` ([`ligar-terceiros.md`](../runbooks/ligar-terceiros.md)). `desligado` é o caminho de emergência |
| `reunioes_modo` | `graph` | Vira `REUNIOES_MODO`; com `graph`, liga `GRAPH_*` e `TEAMS_ORGANIZADOR_PADRAO`. Voltar atrás é `desligado` |
| `graph_tenant_id`, `graph_client_id` | os GUIDs reais | GUIDs do Entra ID; o Terraform recusa valor fora do formato com `graph` |
| `alertas_email_suporte` | `suportelexintegra@gmail.com` | Canal de e-mail que recebe **todos** os alertas (decisões 5.2) |
| `alertas_email_desenvolvimento` | vem do GitHub (`ALERTAS_EMAIL_DESENVOLVIMENTO`) | Canal provisório, sem alerta roteado desde 05/10/2026; sai na transferência |
| `limite_outbox_minutos`, `limite_falhas_de_entrega`, `limite_quarentena_minutos`, `limite_reuniao_sem_sala_minutos`, `limite_webhook_recusado`, `limite_base_clamav_horas` | 30, 5, 60, 60, 5, 48 | Limiares das políticas de alerta |
| `url_aplicacao` | `https://lexintegra.com.br` | Vira `URL_APLICACAO` |
| `project_id`, `project_number`, `region` | `plataforma-juridica-36bda`, `616781378293`, `southamerica-east1` | Projeto e região de tudo |
| `api_image`, `scanner_image`, `commit_sha` | vêm do deploy (`TF_VAR_*`) | Imagem publicada e o `COMMIT_SHA` do health. Os defaults são vazios ou placeholder de propósito (`AGENTS.md`, notas de plataforma) |
| `github_repository` | `henriqueluza/lexintegra` | Qual repositório pode assumir o CI. Ver [`transferencia.md`](transferencia.md) |
| `github_repositorios_adicionais` | `[]` | Outros repositórios aceitos pela federação; o de destino entra aqui (transferência 2.1) |

---

## 3. Modos travados

São cinco chaves que o código recusa virar por engano. Cada uma derruba o boot
em vez de assumir um valor padrão, e o startup probe segura o tráfego na revisão
anterior. **Toda mudança é por PR na variável do Terraform** (o deploy do merge
aplica), nunca por `gcloud run services update`: o próximo `apply` desfaria a
mudança manual.

| Modo | Valor em produção (02/11/2026) | O que faz agora | O que derruba o boot | Como desligar com segurança |
|---|---|---|---|---|
| `PAGAMENTOS_MODO` | `producao` (`pagamentos_modo`, destravado em 01/11/2026, #89) | Checkout cobra de verdade; o webhook cria pagamento, pedidos e conta; o estorno integral sai no gateway pelo outbox | `producao` com `PRODUCAO_DESTRAVADA = false`; sem `NODE_ENV=production`; chave sem o prefixo de produção; segredo do webhook ou chave do HMAC vazios; valor ausente ou inválido | `pagamentos_modo = "desligado"` por PR. Checkout e webhook passam a responder 503, e o Terraform deixa de referenciar os três secrets. Antes, confira nos *Webhook Logs* se há cobrança em aberto (seção 4.2) |
| `PAGAMENTOS_CARTAO` | `habilitado` (`pagamentos_cartao`, 01/11/2026) | O checkout oferece cartão (checkout hospedado do AbacatePay) e `GET /api/checkout/metodos` responde `cartao: true` | Valor ausente em produção ou inválido | `pagamentos_cartao = "desabilitado"` por PR. O cartão volta a "em breve" e o servidor recusa com 422; o PIX continua |
| `REUNIOES_MODO` | `graph` (`reunioes_modo`, #91) | Cria, remarca e apaga as salas na conta organizadora, pelo Graph | `graph` com `INTEGRACAO_GRAPH_DESTRAVADA = false`; fora de `NODE_ENV=production`; sem `TEAMS_ORGANIZADOR_PADRAO`; `GRAPH_*` ausentes ou fora do formato GUID; `falso` em produção; valor ausente ou inválido | `reunioes_modo = "desligado"` por PR: o cartão do pedido diz que o agendamento está indisponível, e as reuniões já marcadas continuam. O código aceita `sem-sala` (marca sem sala, o evento da sala nasce `estacionado`), mas a validação da variável no Terraform só aceita `desligado` e `graph`; usar `sem-sala` exige mudar essa validação no mesmo PR |
| `APP_CHECK_ENFORCE` | `true` (`app_check_enforce`, commit `67be0ca`) | Rotas `@Publico()`, fora health, webhook e relato de erro, exigem token de App Check | Em produção, qualquer valor que não seja `true` ou `false` | `app_check_enforce = "false"` por PR, só numa emergência (por exemplo, o reCAPTCHA fora do ar). As outras duas defesas da fronteira pública continuam (ADR-16) |
| `RELOGIO_FIXO` | ausente | — | Presente fora de emulador, ou fora do formato ISO | Nunca é ligado em produção. Só jornadas, capturas e regressão visual, sob emulador |

**Ordem para fechar a trava de pagamentos** (regra 20, `pagamentos/gateway/modo.ts`):

1. PR com `pagamentos_modo = "desligado"`. Espere o deploy terminar verde e
   confira que `POST /api/checkout` responde 503.
2. Só depois, se quiser fechar a trava do código, outro PR com
   `PRODUCAO_DESTRAVADA = false` (e o teste `modo.spec.ts` que a amarra).

Na ordem inversa, a revisão nova recusa subir com `producao`, o probe reprova e
a revisão **anterior, que continua cobrando**, segue servindo: a trava não
fecharia nada. Para o Teams vale o mesmo: primeiro `reunioes_modo =
"desligado"`, depois `INTEGRACAO_GRAPH_DESTRAVADA = false`
(`reunioes/sala/modo.ts`).

---

## 4. Integrações: o que está configurado e como reconfigurar

As três estão ligadas. Cada subseção diz qual conta é usada, o que foi
configurado nela, como reconfigurar do zero (conta nova, chave nova) e como
voltar atrás. Os comandos de gravação de secret estão em
[`credenciais.md`](credenciais.md), seção 3, e o roteiro que ligou o AbacatePay
e o Teams está em [`runbooks/ligar-terceiros.md`](../runbooks/ligar-terceiros.md).

### 4.1 Resend (e-mail)

**Estado em 01/10/2026** (sem mudança até 02/11/2026):

| Item | Valor | Onde |
|---|---|---|
| Remetente (`EMAIL_FROM`) | `LexIntegra <suporte@notificacoes.lexintegra.com.br>` | `default` de `email_remetente` em [`variables.tf`](../../infra/terraform/variables.tf) |
| Reply-to (`EMAIL_REPLY_TO`) | `suportelexintegra@gmail.com` | `default` de `email_resposta`, no mesmo arquivo |
| Conta | Conta do escritório (dono: Auan Bastos), onde o domínio está verificado | Painel do Resend |
| Chave | `resend-api-key` **versão 2**, chave `lexintegra-producao` da conta do escritório, permissão *Sending access* restrita ao domínio `notificacoes.lexintegra.com.br`. A versão 1 é a chave antiga, da conta pessoal do desenvolvedor, a desativar depois do deploy (passo 3) | Secret Manager; o Cloud Run lê `latest` |
| Plano | **Gratuito** | Painel do Resend, *Settings → Billing* |
| Teto | **100 e-mails por dia** (e 3.000 por mês, pela tabela de preços do Resend; confira em *Usage*) | Idem |

**O remetente não tem caixa de leitura**: o Resend só exige o domínio
verificado. Quem responde a um e-mail da plataforma fala com o reply-to, a
caixa de suporte. O despachante do outbox põe o reply-to em **todo** e-mail
(`outbox/despachante.service.ts`, a saída única), e o rodapé
(`apps/api/src/email/rodape.ts`) diz que a resposta chega ao suporte e indica
o mesmo `suportelexintegra@gmail.com` para dados pessoais — desde 05/10/2026 é
o único e-mail de contato do projeto (decisões 1.3). Sem `EMAIL_REPLY_TO`, o
e-mail sai sem o cabeçalho e o rodapé volta a dizer que a caixa não é lida. O
remetente também é o `ORGANIZER` do convite de reunião
(`reunioes/textos-de-reuniao.ts`): cliente de e-mail desconfia de convite cujo
organizador não é quem enviou.

Teste direto pela API do Resend em 01/10/2026, com a chave nova: SPF, DKIM e
DMARC `pass`, entrega na caixa de entrada do Gmail, reply-to respeitado.

Os e-mails com link de senha (acesso do cliente, acesso do advogado,
redefinição, troca de e-mail do advogado e convite de administrador) saem com
texto versionado em `apps/api/src/email/textos-de-acesso.ts`. O modelo
`password-reset` do painel do Resend **deixou de ser usado** e pode ser
arquivado lá.

1. **Confirmar a verificação do domínio.** No painel do Resend, em *Domains*,
   `notificacoes.lexintegra.com.br` precisa aparecer como *Verified*. Os
   registros ficam no Registro.br, com os valores que o próprio painel do Resend
   mostra. **Conferido em 29/09/2026: verificado, na conta do escritório.** DNS:
   DKIM em `resend._domainkey.notificacoes.lexintegra.com.br`; SPF e MX de
   retorno em `send.notificacoes.lexintegra.com.br`, via CNAME para
   `send.forge.rmta.net`; DMARC só no domínio principal, `v=DMARC1; p=none;` (o
   subdomínio herda). Com `p=none` o DMARC só monitora: endurecer para
   `quarantine` ou `reject` é decisão para depois de algumas semanas de envio
   real.
2. **Confirmar que a chave é da mesma conta.** O secret `resend-api-key` precisa
   ser de uma chave da conta onde o domínio foi verificado. Com a chave de outra
   conta, o Resend recusa o remetente ("domain is not verified") e nenhum e-mail
   sai.
3. **Trocar a chave**, sempre nesta ordem (procedimento geral em
   [`credenciais.md`](credenciais.md), seção 3):
   1. gere a chave nova no painel do Resend, na conta do domínio, com
      *Sending access* restrito a `notificacoes.lexintegra.com.br`;
   2. grave como **nova versão** do mesmo secret, pela entrada padrão (nunca
      secret com outro nome: o `cloud_run.tf` referencia `resend-api-key`):

      ```bash
      gcloud secrets versions add resend-api-key --data-file=- --project=plataforma-juridica-36bda
      ```

   3. publique uma revisão nova: um merge na `main`. O container só lê o
      secret ao iniciar, e reexecutar o deploy do mesmo commit **não** cria
      revisão;
   4. confirme que pegou: a revisão ativa é posterior à versão nova
      (`gcloud run revisions list` contra `gcloud secrets versions list`), e
      uma redefinição de senha de teste fica `enviado` em `/admin/entregas`;
   5. só então revogue a chave antiga no painel do Resend e desative a versão
      antiga:

      ```bash
      gcloud secrets versions disable <versão-antiga> --secret=resend-api-key --project=plataforma-juridica-36bda
      ```

      Nunca desative a versão que ainda é a `latest`: a revisão seguinte não
      sobe.
4. **Trocar o remetente ou o reply-to.** PR mudando `email_remetente` ou
   `email_resposta` em `variables.tf`; o deploy do merge aplica. Nenhum código
   muda: nenhum dos dois endereços aparece no código (ADR-07.1). O remetente
   precisa ser do domínio verificado. O reply-to precisa ser endereço simples,
   sem nome, senão a API recusa subir.
5. **Testar a entrega.** Em `https://lexintegra.com.br/recuperar-senha`, peça a
   redefinição para uma conta de advogado de teste cujo e-mail **não** seja o
   da conta do Resend. Confira nesta ordem:
   - o registro aparece como `enviado` em *Entregas*, no painel do
     administrador (`/admin/entregas`);
   - a mensagem aparece em *Emails* no painel do Resend;
   - o e-mail chega na caixa, fora do spam, e *Responder* endereça
     `suportelexintegra@gmail.com`.
6. **Acompanhar o teto.** No plano gratuito, ao atingir 100 e-mails no dia o
   Resend **recusa** os envios seguintes até o dia virar, em vez de cobrar. A
   recusa vira falha de entrega no outbox, que a fila reentrega por até 1 hora;
   o que passar disso fica `abandonado` e precisa de reenvio manual. Cada pedido
   pago gera ao menos um e-mail (acesso do cliente, na primeira compra), e cada
   reunião gera dois convites (cliente e advogado), mais dois a cada remarcação
   ou cancelamento. Se o uso diário passar de metade do
   teto com frequência, contratar o plano pago é decisão do escritório (custo
   recorrente). Ver
   [`runbooks/entrega-de-email-falhando.md`](../runbooks/entrega-de-email-falhando.md).

**A conta do volume com os avisos do Bloco C** (lote de novembro, respostas do
escritório de 04/12/2026). Desde o Bloco C, cada **compra** paga manda um
`pedido-novo` a **cada administrador ativo** (um por compra, não por pedido), e
cada **versão** de arquivo do advogado liberada pela verificação manda um
`documento-disponivel` ao cliente. Mensagem do cliente **não** gera e-mail
(resposta 4.5). Com o volume informado — 5 a 10 compras por dia hoje, cerca de
6 daqui a seis meses, uns 20 pedidos em andamento —, o pior dia de hoje fica
assim:

| Origem | Por dia | Conta |
|---|---|---|
| `pedido-novo` | 10 a 20 | 10 compras × 1 ou 2 administradores ativos |
| `acesso-cliente` | até 10 | só na primeira compra de cada cliente |
| `documento-disponivel` | até 10 | estimativa: 20 pedidos, cerca de 2 versões cada, entregues em duas semanas, com pico |
| Convites e cancelamentos de reunião | 6 a 12 | 2 por reunião marcada, mais 2 por remarcação ou cancelamento |
| Senha (redefinição, advogado, administrador) | até 5 | eventual |
| `solicitacao-atendimento` (desde 13/12/2026) | não medido | 1 por solicitação × administradores ativos; o cliente tem no máximo 3 abertas e a rota aceita 5 envios a cada 10 minutos por endereço |
| **Total** | **41 a 57** | abaixo de 100, e **acima da metade do teto** no pico com dois administradores |

Cada administrador a mais soma até 10 e-mails no pior dia. Se o uso diário
passar de 50 com frequência (o painel do Resend mostra em *Usage*), a
contratação do plano pago volta à mesa do escritório. Os números de
`documento-disponivel` e de reunião são estimativas, e a primeira semana depois
do deploy as confirma (CHECKLIST, Bloco C).

**Voltar atrás:** para o remetente ou o reply-to, reverta o commit do passo 4.
Para a chave, reabilite a versão antiga (`gcloud secrets versions enable`),
desative a nova e publique uma revisão — só funciona enquanto a chave antiga
não tiver sido revogada no painel.

### 4.2 AbacatePay (pagamento)

**Ligado em 01/11/2026** (#89): `PRODUCAO_DESTRAVADA = true`,
`pagamentos_modo = "producao"` e, no mesmo dia, `pagamentos_cartao =
"habilitado"`. A conta é a do escritório (operada pelo Caique). O roteiro que
foi seguido, com os comandos, está em
[`runbooks/ligar-terceiros.md`](../runbooks/ligar-terceiros.md), seção 1.

| Item | Como está | Onde |
|---|---|---|
| Chave de API | Chave de produção com as permissões da tabela abaixo, gravada em 01/11/2026 | Secret `abacatepay-api-key` |
| Webhook | **Webhook v2**, cadastrado em 20/10/2026, URL `https://lexintegra.com.br/api/pagamentos/webhook?webhookSecret=…`, seis eventos | Painel → *Integrar → Webhooks* |
| Segredo do webhook | Gerado pelo Henrique (`openssl rand -hex 24`), digitado no painel e gravado em 20/10/2026 | Secret `abacatepay-webhook-secret` |
| Chave do HMAC | A chave **pública** da [documentação de segurança de webhooks](https://docs.abacatepay.com/pages/webhooks/security), não gerada no painel | Secret `abacatepay-webhook-chave-hmac` |
| Primeira transação real | PIX de R$ 1,00 pelo painel em 01/11/2026, `503` nos *Webhook Logs* (modo ainda desligado) e o valor na conta | Runbook 1.4 |
| Cartão | Liberado no checkout da conta; parcelas até 12x, configuração **global** do painel | Painel |

**Rotas que o código chama e permissão da chave.** O adaptador
(`apps/api/src/pagamentos/gateway/abacatepay.gateway.ts`) usa a API v2,
`https://api.abacatepay.com/v2`. As permissões vêm da
[tabela oficial de permissões](https://docs.abacatepay.com/pages/authentication)
(consulta em 21/10/2026):

| Rota | Uso | Permissão da chave |
|---|---|---|
| `POST /transparents/create` | Cobrança PIX | `TRANSPARENT:CREATE` |
| `GET /transparents/check` | Situação do PIX, no estorno | `TRANSPARENT:READ` |
| `POST /transparents/refund` | Estorno integral do PIX | `REFUND:CREATE` |
| `POST /products/create` | Produto do cartão | `PRODUCT:CREATE` |
| `GET /products/list` | Reaproveitar produto, por `externalId` | `PRODUCT:READ` |
| `POST /checkouts/create` | Checkout hospedado do cartão | `CHECKOUT:CREATE` |
| `GET /checkouts/get` | Situação do checkout, no estorno | `CHECKOUT:READ` |
| `POST /checkouts/refund` | Estorno integral do cartão | `REFUND:CREATE` |

A chave recebe `TRANSPARENT:CREATE`, `TRANSPARENT:READ`, `REFUND:CREATE`,
`CHECKOUT:CREATE`, `CHECKOUT:READ`, `PRODUCT:CREATE` e `PRODUCT:READ`, e
**nenhuma** permissão de saque (`WITHDRAW:CREATE`). As permissões de uma chave
criada **não podem ser editadas**: se faltar alguma, crie outra chave e troque a
versão do secret.

**Secrets** (`infra/terraform/secrets.tf`, com valor desde 20/10 e 01/11/2026):

| Variável de ambiente | Secret |
|---|---|
| `ABACATEPAY_API_KEY` | `abacatepay-api-key` |
| `ABACATEPAY_WEBHOOK_SECRET` | `abacatepay-webhook-secret` (gerado pelo Henrique, `openssl rand -hex 24`) |
| `ABACATEPAY_WEBHOOK_CHAVE_HMAC` | `abacatepay-webhook-chave-hmac` (a chave é pública, ADR-19; fica em secret mesmo assim) |

**Reconfigurar do zero** (conta nova, ou chave e segredo comprometidos):

1. No painel da conta, crie a chave de produção com as sete permissões acima.
2. Gere um segredo novo (`openssl rand -hex 24`) e edite o webhook do painel
   para a URL com o segredo novo e os seis eventos. **A partir daqui, até a
   revisão nova subir, os eventos são recusados com 401** e o AbacatePay os
   reentrega (até ~18 h); faça o resto em seguida.
3. Grave as versões novas de `abacatepay-api-key` e de
   `abacatepay-webhook-secret` ([`credenciais.md`](credenciais.md), seção 3) e
   publique uma revisão nova (um merge na `main`).
4. Confira nos *Webhook Logs* que os eventos voltaram a receber 200, e repita
   a compra de valor baixo do runbook 1.6.

A rotação planejada só do segredo do webhook segue o mesmo roteiro, com o
alerta *Webhook do gateway recusado* esperado durante a troca
([`runbooks/webhook-recusado.md`](../runbooks/webhook-recusado.md)).

**URL do webhook de produção: `https://lexintegra.com.br/api/pagamentos/webhook`**,
pelo rewrite do Hosting, e não a URL `*.run.app` que o sandbox usa. O domínio
sobrevive a recriação do serviço e à transferência do projeto; a URL do Cloud
Run, não. Corpo e query chegam intactos, e a exclusão de log pelo nome do
parâmetro cobre também o log do Hosting. A chamada de 22/09 para
`/api/webhook` era a rota antiga, sem o prefixo `pagamentos/`: respondeu 404, e
nenhum webhook do painel deve apontar para ela. Detalhe em
[`ligar-terceiros.md`](../runbooks/ligar-terceiros.md), 1.7.

Os seis eventos: `transparent.completed`, `checkout.completed`,
`transparent.refunded`, `checkout.refunded`, `transparent.disputed` e
`checkout.disputed`. **Quem tem acesso ao painel tem acesso ao segredo**
(ADR-19).

**Cartão habilitado em 01/11/2026** (`pagamentos_cartao = "habilitado"`), com o
cartão liberado no checkout da conta. A rodada de cartão da seção 4 de
[`runbooks/checkout-sandbox.md`](../runbooks/checkout-sandbox.md) **não foi
feita**: o formato do evento `checkout.completed` nunca foi capturado. A
primeira compra por cartão em produção faz o papel dela, de valor baixo e
seguida de estorno. Se o evento não casar, a proteção é o alerta
`pagamento.webhook-evento-desconhecido` (ou `pagamento.webhook-ilegivel`), e o
evento pode ser reenviado pelos *Webhook Logs* depois da correção. Para
desligar só o cartão: `pagamentos_cartao = "desabilitado"` por PR.

**Voltar atrás:** `PAGAMENTOS_MODO = "desligado"` por PR. O checkout e o
webhook voltam a responder 503. Um QR já emitido e pago nesse intervalo depende
de o AbacatePay reenviar o evento depois. Política de
reentrega, segundo a [documentação de webhooks do AbacatePay](https://docs.abacatepay.com/pages/webhooks)
(consulta em 29/09/2026): até **7 tentativas em cerca de 18 h** (imediata, +5 s,
+5 min, +30 min, +2 h, +5 h, +10 h), com prazo de 30 s por tentativa. Reentregam
timeout, erro de conexão, `5xx`, `408` e `429`. Não reentregam `3xx` e os demais
`4xx`, e `410` desativa o webhook. Com o modo `desligado` a API responde `503`,
que entra nas reentregas, mas **passadas cerca de 18 h sem resposta `2xx` a
documentação não informa o que acontece com o evento**. O painel tem reenvio
manual de um log (ver [`webhook-fora-do-ar.md`](../runbooks/webhook-fora-do-ar.md)).
Confira nos *Webhook Logs* do painel antes de desligar com cobrança em aberto.

### 4.3 Microsoft Teams (sala de reunião)

**Ligado pelo #91** (`INTEGRACAO_GRAPH_DESTRAVADA = true`, `reunioes_modo =
"graph"`), em produção desde o deploy de 02/11/2026. O passo a passo, com os
comandos de PowerShell do teste no tenant, está em
[`runbooks/ligar-terceiros.md`](../runbooks/ligar-terceiros.md), seção 2.

> 📅 **Item de calendário: o client secret do aplicativo vence em
> 01/11/2027.** Marque na agenda de quem opera, com um mês de antecedência
> (01/10/2027). Vencido, nenhuma sala nova nasce (`AADSTS7000222`). Roteiro da
> troca: [`runbooks/secret-expirado.md`](../runbooks/secret-expirado.md).

**O modelo (decisão do escritório, 01/11/2026).** As salas são criadas por uma
**conta organizadora** do tenant (`operacional@`, licença Microsoft 365
Business Basic). Advogado e cliente entram pelo link como **convidados
anônimos**, no navegador, digitando o próprio nome; o anônimo não tem chat. O
object ID da conta organizadora é `TEAMS_ORGANIZADOR_PADRAO`
(`infra/terraform/cloud_run.tf`), e não é segredo. Um advogado pode ter
`organizadorTeams` no cadastro (`/admin/advogados`), que sobrepõe a conta —
só para o dia em que o escritório licenciar os advogados (abaixo).

**O que já está configurado no tenant (01/11/2026):**

| Item | Como ficou |
|---|---|
| Aplicativo no Entra ID | Permissão de aplicativo `OnlineMeetings.ReadWrite.All`, com consentimento do administrador. Nenhuma outra |
| Client secret | `graph-client-secret` no Secret Manager. **Expira em 01/11/2027** |
| Application access policy | `LexIntegra-Reunioes`, concedida à conta organizadora |
| Política de reunião | `LexIntegra-Organizadora`, na conta organizadora: entrada anônima, início sem organizador, lobby liberado, todos podem apresentar, sem gravação nem transcrição |
| Teste manual | Reunião criada pela API; duas pessoas anônimas entraram sem lobby, se viram e compartilharam a tela |

**Chamadas, todas com `OnlineMeetings.ReadWrite.All`**, em
`/users/{organizador}/onlineMeetings` (`GraphSalaDeReuniao`):

| Chamada | Quando |
|---|---|
| `POST …/createOrGet` | Criação da sala, com `externalId = {pedidoId}-{rNNN}`. Idempotente |
| `PATCH …/{id}` | Logo depois, com as opções da sala e os horários; e em cada remarcação. O link só chega a alguém depois deste PATCH |
| `DELETE …/{id}` | Cancelamento da reunião |

O organizador é **gravado na reunião** (`organizadorId`) antes da primeira
chamada, e a nova tentativa, a remarcação e o cancelamento usam o gravado,
nunca o cadastro atual. O token é de aplicação (client credentials, escopo
`https://graph.microsoft.com/.default`); nada de permissão delegada nem de
`Calendars.ReadWrite` (ADR-05). A conferência do object ID do advogado no
tenant (`GET /users`, que pedia `User.Read.All`) **saiu**: o cadastro confere
só o formato GUID.

**A trava de agendamento continua por advogado**, e não por organizador: a
mesma conta organizadora tem reuniões simultâneas de advogados diferentes, e o
slot continua sendo `{advogadoId}_{inicio}`.

**Renovar o client secret** antes de 01/11/2027:
[`ligar-terceiros.md`](../runbooks/ligar-terceiros.md), 2.5. Vencido, as salas
novas falham com `AADSTS7000222` e as reuniões aparecem em `/admin/reunioes`
([`secret-expirado.md`](../runbooks/secret-expirado.md)).

**Advogado novo.** Nada a fazer no tenant: crie o advogado em
`/admin/advogados` (nome e e-mail; o campo de organizador do Teams saiu da
tela em 11/11/2026). As salas das
reuniões dele nascem na conta organizadora, e ele entra como convidado, pelo
navegador, digitando o nome, como o cliente. O e-mail de convite que ele recebe
já diz isso (`reunioes/textos-de-reuniao.ts`).

**Reconfigurar do zero** (tenant novo, aplicativo apagado, conta organizadora
trocada): seguir a seção 2 de
[`ligar-terceiros.md`](../runbooks/ligar-terceiros.md) inteira. Registrar o
aplicativo com só `OnlineMeetings.ReadWrite.All` e consentimento; gravar o
segredo em `graph-client-secret`; conceder `LexIntegra-Reunioes` e aplicar
`LexIntegra-Organizadora` à conta organizadora (até 48 horas de propagação); e
trocar, por PR, `graph_tenant_id`, `graph_client_id` e o
`TEAMS_ORGANIZADOR_PADRAO` do `cloud_run.tf`. As reuniões já marcadas guardam o
`organizadorId` antigo: com a conta antiga apagada, a remarcação e o
cancelamento delas falham e aparecem em `/admin/entregas`.

**Se o escritório licenciar os advogados:** para cada um, conceder a
application access policy `LexIntegra-Reunioes` (`Grant-CsApplicationAccessPolicy`,
até 48 horas de propagação), aplicar a política de reunião
`LexIntegra-Organizadora` e, depois da propagação, preencher o
`organizadorTeams` dele em `/admin/advogados`. Comandos e ordem em
[`ligar-terceiros.md`](../runbooks/ligar-terceiros.md), 2.6. As reuniões já
marcadas continuam na conta organizadora.

**Voltar atrás:** `REUNIOES_MODO = "desligado"`. As reuniões já marcadas
continuam, e as sem sala aparecem em `/admin/reunioes`.

As regras do agendamento estão confirmadas (ADR-21, confirmado em
29/09/2026: as oito decisões, a antecedência mínima de 24 horas e a devolução
quando o escritório cancela). A decisão 7 (sala não apagada no cancelamento,
link reaproveitado sem Graph na remarcação) tem errata de 01/11/2026: a sala
é apagada no cancelamento e muda de horário na remarcação.

---

## 5. Rotinas agendadas e filas

Conferidas em 24/09/2026 com `gcloud scheduler jobs list` e
`gcloud tasks queues list`.

| Rotina | Recurso | Quando (America/Sao_Paulo) | O que faz | Se parar |
|---|---|---|---|---|
| `varredor-outbox` | Scheduler, em [`outbox.tf`](../../infra/terraform/outbox.tf) | a cada minuto | `POST /api/interno/outbox/varredura`: reenfileira o que ficou sem tarefa | Registro perdido entre gravar e enfileirar não é mais entregue. Alerta *Outbox parado* |
| `clamav-base-diaria` | Scheduler, em [`varredura.tf`](../../infra/terraform/varredura.tf) | 4h e 16h | Executa o job `clamav-atualizar-base`, que publica a base no bucket | A base envelhece e o scanner continua dizendo "limpo". Alertas *Base do ClamAV velha* e *sem publicação* |
| `retencao-diaria` | Scheduler, em `varredura.tf` | 5h e 17h | `POST /api/interno/retencao`: aviso 7 dias antes (um por pedido) e, 30 dias depois de o último entregável chegar a `entregue` — nunca antes de 7 dias depois do aviso —, exclusão de todas as versões dos entregáveis e dos anexos do cliente. Pula pedido com contestação aberta. Duas vezes por dia por causa do alerta de ausência. **Desde 05/10/2026 roda também a rotina da política de guarda** (`lgpd/eliminacao.service.ts`): elimina o cadastro inicial sem conta 6 meses depois do último envio, abre a eliminação do cliente 5 anos depois do último pedido e executa as eliminações cujo aviso já deu 7 dias | Arquivos ficam além dos 30 dias; dados além da guarda. Alerta *Retencao parada*; falha da eliminação emite `lgpd.eliminacao-falhou` |
| `sinais-operacionais` | Scheduler, em [`sinais.tf`](../../infra/terraform/sinais.tf) | a cada 5 minutos | `POST /api/interno/sinais`: mede e grava em log a idade do outbox, da quarentena, da reunião sem sala e do backup mais recente do Firestore | As métricas ficam sem dado, e os alertas que dependem delas **não disparam**. Alerta *Sonda de sinais parada* |
| fila `eventos` | Cloud Tasks, em `outbox.tf` | sob demanda | Entrega o outbox em `POST /api/interno/outbox`. Até 12 tentativas em 1 hora, backoff de 10 a 300 s | E-mail, sala e estorno param. Alerta *Outbox parado* |
| fila `varredura` | Cloud Tasks, em `varredura.tf` | sob demanda | Chama `POST /api/interno/varredura`, que chama o scanner. Até 10 tentativas em 1 hora | Arquivo parado em quarentena. Alerta *Arquivo parado em quarentena* |
| `clamav-atualizar-base` | Job do Cloud Run, em `varredura.tf` | pelo Scheduler | `freshclam` e publicação em `gs://lexintegra-clamav-db-36bda` | Mesmo que `clamav-base-diaria` |

Todos os jobs HTTP para a API assinam OIDC como
`tarefas-lexintegra@plataforma-juridica-36bda.iam.gserviceaccount.com`, com
audiência `https://lexintegra.com.br`. O job da base usa OAuth para a API do
Cloud Run.

**Pausar uma rotina numa emergência** (`gcloud scheduler jobs pause <job>
--location=southamerica-east1`) é mudança fora do Terraform. Os jobs são
declarados sem o campo `paused`, então confira no `terraform plan` do próximo
PR se o deploy vai propor religá-los. Reative à mão com `resume`. Prefira não
pausar o varredor: ele é a rede de segurança do outbox (ADR-03).

---

## 6. Buckets e retenção

Em [`storage.tf`](../../infra/terraform/storage.tf). Todos ficam em
`SOUTHAMERICA-EAST1`, classe `STANDARD`, com acesso uniforme e acesso público
bloqueado.

| Bucket | Guarda | Criptografia | Retenção | Soft delete |
|---|---|---|---|---|
| `lexintegra-quarentena-36bda` | Uploads antes do veredito | CMEK `storage-cmek` | Regra do bucket: apaga depois de **7 dias**. É rede de segurança; o normal é a varredura mover o arquivo em segundos | **nenhum** |
| `lexintegra-arquivos-36bda` | Arquivos `limpo` (entregáveis e anexos) | CMEK `storage-cmek` | **Sem versionamento.** A exclusão é feita pela aplicação, na rotina `retencao-diaria`. Uma regra apaga as versões não atuais que o versionamento deixou até o Bloco E | **7 dias** |
| `lexintegra-sourcemaps-36bda` | Source maps do Angular, por commit | Google | Apaga depois de **180 dias** | **nenhum** |
| `lexintegra-clamav-db-36bda` | Base de assinaturas do ClamAV | Google | Sem regra; o job sobrescreve | **nenhum** |
| `lexintegra-tfstate-36bda` | State do Terraform | Google | Versionado, com `prevent_destroy` | **7 dias** |

**Registros de acesso: 186 dias (Marco Civil, art. 15; desde 05/10/2026).** O
log de requisição da API vai também para o bucket de logs
`registros-de-acesso` (Cloud Logging, `southamerica-east1`), pelo sink de mesmo
nome, com retenção de 186 dias; o `_Default` continua com 30. O sink repete a
exclusão do `webhookSecret`. Declarados em `infra/terraform/registros-de-acesso.tf`.
Consulta: *Logs Explorer → Refine scope → Log bucket → registros-de-acesso*.

**Quanto tempo um arquivo sobrevive depois de excluído: até 7 dias.** A
exclusão pela aplicação (a retenção e a eliminação LGPD do titular)
apaga o objeto, e o que sobra é o soft delete de 7 dias do bucket de arquivos.
É a janela para desfazer uma exclusão errada: nesse prazo, o objeto é
restaurável no console do Cloud Storage. Os dois valores estão declarados em
`storage.tf`: `soft_delete_policy` e o versionamento desligado. Esse número
entra na política de guarda ([`lgpd.md`](lgpd.md)).

**A retenção apaga todas as versões do entregável**, e não só a atual: cada
revisão é um objeto próprio (`caminhoDaVersao`, em
`apps/api/src/entregaveis/entregavel.ts`).

**O prazo de retenção dos arquivos está decidido** (`docs/decisoes.md`, 2.2 e
2.3): 30 dias contados de quando o **último** entregável do pedido chega a
`entregue`, com lembrete 7 dias antes, e os **anexos do cliente saem no mesmo
ciclo**, avisados no mesmo e-mail (`DIAS_DE_RETENCAO` e `DIAS_DE_AVISO_PREVIO`
em [`packages/shared/src/retencao.ts`](../../packages/shared/src/retencao.ts)).
Contestação aberta suspende a exclusão. O escritório guarda a própria cópia dos
entregáveis fora da plataforma. Mudar o prazo é mudar essas constantes, com
teste, em PR.

O Firestore tem **PITR ligado** (`point_in_time_recovery_enablement` em
[`firestore.tf`](../../infra/terraform/firestore.tf)): um documento apagado
continua recuperável por até 7 dias. A única coleção com TTL é `checkouts`
(campo `apagarApos`).

**Backups agendados do Firestore (desde o lote de novembro de 2026, ADR-23).**
Dois agendamentos nativos, no mesmo `firestore.tf`: **diário, guardado 7
dias**, e **semanal (domingo), guardado 8 semanas**. O horário é escolhido pelo
Firestore. Ficam em `southamerica-east1`, não usam o Cloud Scheduler e não
trazem as regras de segurança nem a TTL. **Os arquivos dos buckets não têm
backup além do soft delete de 7 dias**, de propósito: a retenção apaga os
entregáveis 30 dias depois da entrega, e uma cópia mais longa os traria de
volta. Como restaurar, e o que refazer depois (inclusive as eliminações de
titulares): [`restaurar-backup.md`](../runbooks/restaurar-backup.md). Os
prazos são dado pessoal em cópia e estão na política de privacidade
(`packages/shared/src/politica-de-guarda.ts`, conferido contra o Terraform por
teste).

---

## 7. Painel e alertas

- **Painel:** Monitoring → Dashboards, gerado de
  [`paineis/operacao.json`](../../infra/terraform/paineis/operacao.json).
- **Políticas:** Monitoring → Alerting → Policies, declaradas em
  [`observabilidade.tf`](../../infra/terraform/observabilidade.tf). Cada
  política tem, no campo de documentação, o caminho do runbook dela.

São **15 políticas**, todas por e-mail para `suportelexintegra@gmail.com`
(canal *Suporte LexIntegra*). Nenhuma acorda ninguém.

| Política | Dispara quando | O que significa | Runbook |
|---|---|---|---|
| Alerta critico da aplicacao | A aplicação emite qualquer alerta `critico` (rótulo `assunto`) | Algo que exige gente: pagamento sem pedido, contestação, evento do gateway desconhecido, eliminação LGPD que falhou. O `assunto` diz qual | [`alerta-critico.md`](../runbooks/alerta-critico.md) |
| Outbox parado | Evento não entregue há mais de 30 min | E-mail, sala do Teams ou estorno não saiu | [`outbox-parado.md`](../runbooks/outbox-parado.md) |
| Entrega de e-mail falhando | Mais de 5 falhas de entrega em 10 min | O Resend recusa: teto diário, chave ou domínio | [`entrega-de-email-falhando.md`](../runbooks/entrega-de-email-falhando.md) |
| Arquivo parado em quarentena | Arquivo sem veredito há mais de 60 min | O scanner não responde; o cliente não consegue baixar | [`scanner-indisponivel.md`](../runbooks/scanner-indisponivel.md) |
| Base do ClamAV velha | O `daily` publicado tem mais de 48 h (só o `daily`: `main` e `bytecode` têm meses de idade por natureza) | O antivírus está varrendo com assinaturas velhas | [`scanner-indisponivel.md`](../runbooks/scanner-indisponivel.md) |
| Base do ClamAV sem publicacao | Nenhuma publicação do `daily` em 23 h | O job da base parou | [`scanner-indisponivel.md`](../runbooks/scanner-indisponivel.md) |
| ClamAV: Scheduler nao conseguiu iniciar o job | Log de erro do `clamav-base-diaria` | Permissão ou configuração do Scheduler | [`scanner-indisponivel.md`](../runbooks/scanner-indisponivel.md) |
| ClamAV: job da base terminou em erro | Log de erro do job `clamav-atualizar-base` | O `freshclam` ou a publicação falhou | [`scanner-indisponivel.md`](../runbooks/scanner-indisponivel.md) |
| ClamAV: scanner sem base de assinaturas | Log `scanner.sem-base` | O scanner subiu sem base e recusa toda varredura (nunca diz `limpo`) | [`scanner-indisponivel.md`](../runbooks/scanner-indisponivel.md) |
| Reuniao marcada sem sala do Teams | Reunião em `reservada_sem_link` há mais de 60 min | O Graph recusou: segredo vencido, policy, conta organizadora | [`reuniao-sem-link.md`](../runbooks/reuniao-sem-link.md) |
| Webhook do gateway recusado | Mais de 5 recusas do webhook em 10 min, por segredo ou assinatura | Segredo trocado de um lado só, ou tentativa de forjar | [`webhook-recusado.md`](../runbooks/webhook-recusado.md) |
| Retencao parada | Nenhuma passagem da retenção concluída em 23 h | Arquivos e dados ficam além do prazo de guarda | [`retencao-parada.md`](../runbooks/retencao-parada.md) |
| Sonda de sinais parada | A sonda não mede há 15 min | Três alertas ficam cegos: *Outbox parado*, *Arquivo parado em quarentena* e *Reuniao marcada sem sala do Teams* | [`sonda-parada.md`](../runbooks/sonda-parada.md) |
| API fora do ar | O uptime check de `https://lexintegra.com.br/api/health` falha em duas regiões ou mais | O site abre, mas nada que dependa da API funciona | [`api-fora-do-ar.md`](../runbooks/api-fora-do-ar.md) |
| Backup do Firestore atrasado | O backup mais recente tem mais de 30 h, por 1 h seguida (ou a sonda não conseguiu ler os backups) | O backup diário não saiu, um agendamento sumiu, ou a conta de runtime perdeu o papel de leitura. O PITR de 7 dias continua valendo | [`backup-atrasado.md`](../runbooks/backup-atrasado.md) |

Uma credencial vencida ou revogada não tem alerta próprio: aparece como um dos
alertas acima (*Reuniao marcada sem sala do Teams*, *Entrega de e-mail
falhando*, *Alerta critico da aplicacao*). O que fazer em cada caso:
[`runbooks/secret-expirado.md`](../runbooks/secret-expirado.md).

**Quem recebe (decidido em 05/10/2026, decisões 5.2).** Todos os alertas vão
por e-mail para `suportelexintegra@gmail.com`, pelo canal *Suporte LexIntegra*
(`alertas_email_suporte`). **Nenhum alerta acorda alguém**: sem SMS, sem
telefone, sem plantão — e isso é lint: `scripts/conferir-roteamento-alertas.mjs`
só aceita os destinos `suporte` e `registrar`. O roteamento está em
[`alertas-roteamento.json`](../../infra/terraform/alertas-roteamento.json). O
canal *Desenvolvimento (PROVISORIO)*, do secret
`ALERTAS_EMAIL_DESENVOLVIMENTO`, continua existindo sem alerta roteado e sai
na transferência. Depois do deploy que trocou o destinatário, o Henrique
dispara o alerta artificial
([`runbooks/alerta-artificial.md`](../runbooks/alerta-artificial.md)).

**Incidente do ClamAV, 14/09 a 29/09/2026.** O job `clamav-atualizar-base` nunca rodou: o Scheduler recebia
`PERMISSION_DENIED` (403), porque a conta `tarefas-lexintegra` não tinha `roles/run.invoker` no job (o
binding nunca foi declarado no Terraform). Nenhum alerta avisou: a métrica de idade nunca recebeu ponto, e uma
condição de ausência só dispara para série que já existiu. O scanner seguiu varrendo, porque o boot cai para
o mirror oficial quando o bucket está vazio. O bucket estava **vazio** até a execução manual de 29/09 e agora tem
~108 MiB. Correções: binding no Terraform, três políticas de log (*ClamAV: Scheduler nao conseguiu iniciar o job*,
*ClamAV: job da base terminou em erro* e *ClamAV: scanner sem base de assinaturas*) e
scanner que recusa toda varredura sem base. Dois falsos positivos do mesmo dia: *Base do ClamAV velha*
(a métrica media também `main.cvd` e `bytecode.cvd`, meses de idade) e *Retencao parada* / *Sonda de sinais
parada* (condição agrupada por revisão, disparando após todo deploy; corrigido e conferido em
produção em 30/09). Detalhe em `docs/achados-2026-09-29-alertas-e-clamav.md` e em
[`scanner-indisponivel.md`](../runbooks/scanner-indisponivel.md).

**Webhook recusado tem alerta desde o Bloco E**, pela linha estruturada que o
guard escreve a cada `401` (`jsonPayload.sinal="webhook.recusado"`).

---

## 8. Tarefas do administrador global

Tudo pelo painel em `https://lexintegra.com.br`, com uma conta que tenha a
claim `role: admin`.

**Próximo administrador (B2, decisões 5.5).** Um administrador convida outro
em **`/admin/administradores`**: nome e e-mail. O convidado recebe por e-mail
(outbox, `convite-administrador`) o link para definir a própria senha; a
plataforma grava a claim `admin` (regra 17, emendada na B2) e a linha
`administrador.convidado` no log de auditoria. Recusas:

- e-mail que já é de **cliente ou advogado** (409): use outro endereço;
- remover **a si mesmo** (409) e remover o **último** administrador (409).

Remover tira a claim e revoga as sessões na hora. O primeiro uso previsto é o
Henrique (administrador atual, provisionado à mão) convidar o Auan.

**Na entrega final do projeto**, depois que o Auan estiver ativo e tiver
entrado ao menos uma vez:

1. O Auan abre `/admin/administradores` e remove o acesso do Henrique.
2. Conferir que a linha `administrador.removido` está em `auditoria/` e que o
   Henrique não entra mais no painel administrativo.
3. Registrar a data em `transferencia.md`.

O primeiro administrador ganha o seu documento em `administradores/` no
primeiro acesso a essa tela; até lá, ele não aparece na contagem.

| Tarefa | Tela | Rota da API | Observação |
|---|---|---|---|
| Convidar e remover administrador | `/admin/administradores` | `GET`/`POST /api/admin/administradores`, `DELETE /api/admin/administradores/{uid}` | Recusa e-mail de cliente ou advogado, remover a si mesmo e remover o último. Fica no log de auditoria |
| Criar advogado | `/admin/advogados` | `POST /api/admin/advogados` | Grava a claim `advogado` e manda por e-mail (outbox) o link de definição de senha |
| Editar advogado (nome, e-mail, ID do Teams) | `/admin/advogados` | `PUT /api/admin/advogados/{uid}` | Trocar o e-mail atualiza o login e manda link de acesso ao endereço novo (outbox). Não redistribui pedidos. Fica no log de auditoria |
| Suspender e reativar acesso | `/admin/advogados` | `POST`/`DELETE /api/admin/advogados/{uid}/suspensao` | Revoga tokens na hora. Responde 409 se houver reunião futura (ADR-21, D) |
| Distribuir pedido | `/admin/distribuicao` | `POST`/`DELETE /api/admin/pedidos/{id}/atribuicao` | 409 com reunião futura marcada |
| Acompanhar o andamento dos advogados | `/admin/andamento` | `GET /api/admin/andamento` (`?advogado=`), `GET /api/admin/andamento/pedidos/{id}` | Só leitura, sem conteúdo do trabalho. Até 200 pedidos por carga. Cada consulta fica no log de auditoria (`andamento.consultado`, `pedido.consultado`) |
| Produtos | `/admin/produtos` | `/api/admin/produtos` | Não há exclusão, só desativação |
| Estornar pedido | `/admin/estornos` | `POST /api/admin/pedidos/{id}/estorno` | Só sem trabalho iniciado, sem reunião já realizada e fora de contestação; a recusa diz o motivo. Reunião futura é cancelada junto. Isolado: a devolução é **manual**. Registre com `POST /api/admin/estornos/{id}/execucao-manual` |
| Reenviar e-mail ou evento | `/admin/entregas` | `POST /api/admin/outbox/{id}/reenvio` | Só `falhou` ou `abandonado`. Passa pelo mesmo arrendamento (regra 3). Ver [`outbox-parado.md`](../runbooks/outbox-parado.md) |
| Reunião sem sala | `/admin/reunioes` | `GET /api/admin/reunioes` e o reenvio do outbox | Ver [`reuniao-sem-link.md`](../runbooks/reuniao-sem-link.md) |
| Cancelar reunião pelo escritório | `/admin/reunioes` | `POST /api/admin/reunioes/{pedidoId}/{reuniaoId}/cancelamento` | Sempre devolve o crédito, com qualquer antecedência, e o cliente recebe e-mail convidando a remarcar (ADR-21, H) |
| Buscar cliente e ver a ficha por cliente antiga | `/admin/clientes` | `GET /api/admin/clientes`, `GET .../{uid}/anamnese` | A ficha anterior a 04/12/2026 |
| Ver a ficha de um pedido | `/admin/distribuicao` (**Ver ficha**) | `GET /api/admin/pedidos/{id}/ficha` | Só leitura. Distribuir fecha a ficha para o cliente |
| Pagamentos com problema (órfão, divergente, conflito de conta) | `/admin/pagamentos` | `GET /api/admin/pagamentos?situacao=&tipo=`, `POST /api/admin/pagamentos/{cobrancaId}/resolucao` | A correção é no painel do AbacatePay; a tela marca como resolvido, com nota obrigatória e auditoria. O comprador só aparece enquanto o checkout existir. Ver [`pagamento-orfao.md`](../runbooks/pagamento-orfao.md) (prazos do `decisoes.md`, 5.3) |
| Registrar resultado de contestação | `/admin/contestacoes` | `GET /api/admin/contestacoes`, `POST /api/admin/contestacoes/{cobrancaId}/resultado` | Ganha tira a pausa; perdida estorna sem devolução. Ver [`alerta-critico.md`](../runbooks/alerta-critico.md) |
| Exportar dados de um titular | **sem tela** | `POST /api/admin/lgpd/{clientes\|pre-cadastros}/{id}/exportacao` | Ver [`lgpd.md`](lgpd.md) e [`runbooks/lgpd-titular.md`](../runbooks/lgpd-titular.md) |

**Chamar uma rota sem tela.** Com a sessão administrativa aberta no navegador,
o token é o ID token do Firebase da sessão, enviado em
`Authorization: Bearer`. Use uma aba privada e não cole o token em nenhum
lugar compartilhado: ele vale por uma hora e dá acesso administrativo.

---

## 9. Custos em regime permanente

Resumo para quem paga a conta. As **quantidades** saem de
[`inventario-custos.md`](inventario-custos.md), conferido contra o Terraform em
02/11/2026; a planilha
[`custos-regime-permanente.xlsx`](custos-regime-permanente.xlsx) tem as mesmas
linhas, com premissas editáveis. **Todo valor em reais abaixo é estimativa**
(câmbio de R$ 5,40, preços públicos consultados durante o projeto e o volume
previsto em `docs/arquitetura.md`, seção 12). Nenhuma fatura real foi conferida.
Quem confirma é o dono da conta de faturamento, na primeira fatura.

| Item | Quantidade hoje | Custo mensal | Natureza |
|---|---|---|---|
| Cloud Run (API e scanner, `min = 0`) e job da base do ClamAV | 2 serviços, 1 job (2 execuções/dia) | R$ 0 dentro da cota gratuita | estimativa |
| Firestore (com PITR de 7 dias) | 1 banco, 16 índices | R$ 0 a poucos reais; o PITR é SKU cobrada | estimativa |
| Backups do Firestore | 2 agendamentos (diário, 7 dias; semanal, 8 semanas): até 15 cópias do banco | **Centavos por mês** enquanto o banco tiver dezenas de MB. Cobrado por GiB-mês de cópia; ⏳ o preço por GiB em São Paulo não foi confirmado, e a restauração é cobrada à parte, pelo tamanho do backup | estimativa |
| Cloud Storage | 5 buckets (~1 GB na base do ClamAV) | R$ 0 a R$ 1 | estimativa |
| Cloud Tasks | 2 filas | R$ 0 (1 milhão de operações gratuitas) | estimativa |
| Cloud Scheduler | **4 jobs**, 1 acima dos 3 gratuitos | ~US$ 0,10 (~R$ 0,55) | preço público |
| Secret Manager | 6 secrets, ~6 versões ativas | R$ 0 no limite das 6 gratuitas; US$ 0,06 por versão a mais | preço público |
| KMS, Artifact Registry, Logging, Trace | 1 chave; ~1,75 GB de imagens; 30 dias de log e 186 dias de registros de acesso | R$ 1 a R$ 5 | estimativa |
| Cloud Monitoring | **15 políticas**, 1 uptime check | R$ 0 até 31/08/2027; a partir de 01/09/2027, ~US$ 0,35 por política (~R$ 26 com uma métrica por política) | estimativa |
| Firebase Hosting e Auth | — | R$ 0 (Auth sem custo até 50 mil usuários ativos/mês) | preço público |
| App Check (reCAPTCHA Enterprise) | 1 avaliação por interação pública | R$ 0 no volume previsto | estimativa |
| Resend | plano gratuito | R$ 0, com **teto de 100 e-mails/dia** | plano atual |
| Domínio `lexintegra.com.br` | 1 | ~R$ 3,50 (anual, amortizado) | estimativa |
| GitHub Actions | ~740 min/mês em manutenção | R$ 0 dentro da cota do plano da conta que hospedar o repositório (seção 7.1 do inventário) | estimativa |
| Microsoft 365 Business Basic | 1 conta organizadora | preço da licença do escritório, fora do projeto | ⏳ a confirmar |
| **Total da nuvem, sem Microsoft** | | **R$ 5 a R$ 15 hoje; R$ 30 a R$ 40 depois de 01/09/2027** | estimativa |

**Por venda (AbacatePay).** R$ 0,80 por PIX recebido e 3,5% + R$ 0,60 por
transação no cartão, segundo `docs/arquitetura.md`, seção 12. ⏳ Confirmar com
o contrato da conta: as tarifas não aparecem em nenhuma resposta da API.

**Onde a conta quebra primeiro.** O teto de 100 e-mails por dia do Resend: ele
**recusa** o envio em vez de cobrar (seção 4.1). Depois, a cota do GitHub
Actions, se o repositório for para uma conta no plano Free (2.000 minutos).
