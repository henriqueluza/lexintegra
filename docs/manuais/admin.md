# Manual do administrador

Como administrar a LexIntegra pelo painel em
**https://lexintegra.com.br/admin**. Para quem opera o dia a dia do escritório
na plataforma. O que exige acesso técnico (Google Cloud, Secret Manager,
painéis de terceiros) está em [`operacao.md`](../entrega/operacao.md) e nos
[runbooks](../README.md#runbooks-quando-algo-dá-errado).

> As imagens foram feitas num ambiente de teste, com empresas e pessoas
> fictícias.

O menu tem duas partes: o trabalho de rotina (**Distribuição, Atendimentos,
Andamento, Clientes, Advogados, Produtos, Estornos, Administradores**) e, sob **Quando
algo falha**, as telas de exceção (**Contestações, Pagamentos, Entregas,
Reuniões**). Toda ação sobre contas e pagamentos fica registrada no log de
auditoria, e também cada consulta às telas de **Andamento** e de
**Atendimentos**.

---

## 1. Produtos (catálogo)

Em **Produtos** (`/admin/produtos`) ficam os serviços do catálogo. O catálogo
de produção nasce vazio: é o escritório quem cria os produtos.

![Produtos](imagens/admin-02-produtos.png)

Para criar, preencha o formulário do topo; para alterar, clique em **Editar**
na linha do produto.

![Editar produto](imagens/admin-06-editar-produto.png)

| Campo | O que é |
|---|---|
| Nome e descrição | O que o cliente vê no catálogo |
| **Descrição detalhada** | O texto que o cliente abre no botão **+** do cartão do catálogo, e que fica guardado no pedido. Obrigatória, de 20 a 5000 caracteres. Uma linha em branco separa os parágrafos |
| **Tipo de cobrança** | **Assinatura** (os planos) ou **Serviço avulso**. Obrigatório. Os dois podem ser parcelados no cartão (veja **Parcelas no cartão**). O nome não significa cobrança mensal: todo produto é pago de uma vez |
| **Preço** | Em reais. O cliente paga esse valor, no PIX ou no cartão |
| Reuniões incluídas | Quantas reuniões o pedido dá direito a marcar. Num **serviço avulso**, os três campos de reunião só aparecem se você marcar **Inclui reunião**; desmarcado, o produto é gravado sem reunião, e o cliente não vê o bloco de reuniões no pedido |
| Prazo das reuniões | Em dias a partir da compra; depois disso, o saldo de reuniões vence |
| Intervalo mínimo | Dias entre uma reunião e outra do mesmo pedido |
| Revisões permitidas | Quantas revisões o cliente pode pedir **por documento** |
| **Parcelas no cartão** | Em qualquer tipo: de 1 a 12, e 1 é "só à vista". O catálogo anuncia a parcela ("6x de R$ 533,33") e a página do AbacatePay oferece **no máximo** esse número. Se o cliente puser no mesmo carrinho serviços com números diferentes, a compra inteira parcela no **menor** deles (um serviço só à vista leva tudo à vista), e o carrinho avisa |
| **Entregáveis** | Cada item vira um documento próprio no pedido, com estado e revisões. Pelo menos um, até 60 |
| Textos orientativos | Dicas que o cliente lê no cartão do pedido. Opcionais |
| **Perguntas da ficha deste serviço** | As perguntas que só quem comprar este serviço responde, na ficha do pedido. Para cada uma: o texto, o **tipo de resposta** (texto curto, texto longo, uma opção entre várias, várias opções, data, sim e não), as **opções** (uma por linha, de 2 a 10, só nos tipos de marcar) e se é **obrigatória**. **Subir** e **Descer** mudam a ordem; **Remover** tira a pergunta. Até 20 por serviço. Os dez blocos sobre a empresa valem para todos os serviços e não aparecem aqui: não podem ser apagados pelo painel. Uma pergunta que valha para vários serviços é cadastrada em cada um |

**O que for salvo vale só para compras novas.** Pedidos já comprados mantêm as
condições da compra (preço, reuniões, revisões, entregáveis, tipo de cobrança,
descrição detalhada e as perguntas da ficha).

**Produto marcado "Sem tipo" na lista.** É um produto cadastrado antes de
novembro de 2026, ainda sem tipo de cobrança nem descrição detalhada. Ele
continua à venda como estava. Clique em **Editar**, escolha o tipo, escreva a
descrição detalhada e salve: enquanto os dois não forem preenchidos, a edição
não é aceita.

Não há exclusão de produto: use **Desativar** para tirar da vitrine, e
**Reativar** para voltar.

## 2. Advogados

Em **Advogados** (`/admin/advogados`):

![Advogados](imagens/admin-01-advogados.png)

- **Cadastrar:** nome completo e e-mail, depois **Cadastrar e enviar link**.
  O advogado recebe por e-mail o link para definir a senha. Não existe outra
  forma de criar acesso de advogado.
- **Editar:** nome e e-mail. Trocar o e-mail muda o login e manda um link novo
  para o endereço novo.
- **Reuniões no Teams:** não há nada a preencher. As salas são criadas pela
  conta organizadora do escritório, e o advogado entra como convidado. A coluna
  **Organizador no Teams** da lista só mostra valor para o advogado que tiver
  licença própria, configurada pelo desenvolvedor
  ([`ligar-terceiros.md`](../runbooks/ligar-terceiros.md), 2.6).
- **Suspender:** corta o acesso **na hora**, inclusive de quem está com a
  sessão aberta. Recusado se o advogado tiver reunião futura marcada: cancele
  ou redistribua antes. **Reativar** devolve o acesso.

![Editar advogado](imagens/admin-05-editar-advogado.png)

## 3. Distribuição

Em **Distribuição** (`/admin/distribuicao`), o filtro **A distribuir** mostra
os pedidos pagos que ainda não têm advogado. Escolha o advogado na linha e
clique em **Distribuir**. O pedido aparece nas demandas dele, e o cliente passa
a poder marcar reuniões.

![Distribuição](imagens/admin-03-distribuicao.png)

Trocar o advogado de um pedido com reunião futura marcada é recusado: cancele
a reunião antes.

**Ver ficha**, ao lado do nome do produto, abre a ficha do pedido, só para
leitura. **Distribuir fecha a ficha:** a partir daí o cliente não corrige mais,
e devolver o pedido à fila não a reabre. Se a ficha ainda não foi preenchida, a
distribuição não é impedida, mas o advogado recebe o pedido sem ela.

**E-mail de pedido novo.** A cada compra paga, **cada administrador ativo**
recebe um e-mail com os serviços comprados, o valor e o botão **Abrir a
distribuição**. É um e-mail por compra, não por pedido: uma compra de três
serviços gera três pedidos e um e-mail. O e-mail não traz dados do cliente;
eles estão na plataforma. É o único e-mail que o administrador recebe da
rotina de pedidos — mensagens de clientes não geram e-mail.

**Quem recebe.** Recebe quem está ativo em **Administradores**. O primeiro
administrador só passa a constar ali depois de abrir **Administradores** uma
vez; até lá, as compras são confirmadas normalmente, mas o aviso não tem a
quem ir.

### Atendimentos: serviços fora do catálogo

Em **Atendimentos** (`/admin/atendimentos`) chegam os pedidos de **defesa em
processo, propositura de ação, realização de audiência e diligência
administrativa** que os clientes fazem pela plataforma, em **Fale com o
escritório** — o canal no lugar do WhatsApp. Cada cartão mostra o tipo de
serviço, a data, o nome do cliente, o e-mail e o telefone (quando ele deixou)
e a mensagem.

- **A resposta ao cliente é por fora da plataforma**, pelo e-mail ou pelo
  telefone do cartão. A tela só registra em que pé está: **Em atendimento**,
  **Encerrar** e **Reabrir**. O cliente vê o estado na tela dele.
- O filtro começa em **Não encerradas**. A tela mostra as 200 mais recentes.
- **E-mail de aviso:** cada administrador ativo recebe um e-mail por
  solicitação, com o tipo de serviço e o botão **Abrir as solicitações**. O
  e-mail **não traz** o nome do cliente nem a mensagem; eles estão na
  plataforma, depois do login.
- Um cliente pode ter até **3** solicitações não encerradas. Encerrar as já
  respondidas libera o cliente para pedir de novo.
- Cada abertura da tela e cada mudança de estado ficam no log de auditoria.

### Andamento: o que cada advogado tem em mãos

Em **Andamento** (`/admin/andamento`) há uma linha por entregável de cada
pedido: em que estado está, **desde quando**, há quantos dias e **de quem é a
vez**.

| De quem é a vez | O que significa |
|---|---|
| **Com o advogado** | O entregável foi solicitado, está em elaboração sem arquivo enviado, ou voltou de um pedido de revisão |
| **Aguardando o cliente** | O advogado enviou o arquivo e o cliente ainda não confirmou nem pediu revisão |
| **Sem advogado** | O pedido não foi distribuído (ou voltou para a fila). Resolva em **Distribuição** |
| **Sem pendência** | Entregue, ou pedido cancelado, estornado ou pausado por contestação |

- **Parado** é o entregável que está **com o advogado** há 7 dias ou mais. O
  prazo é escolhido na própria tela (3, 7, 15 ou 30 dias). A contagem recomeça
  quando o pedido muda de advogado. O tempo do cliente decidindo aparece na
  linha, mas não conta como atraso do advogado.
- Os números do topo resumem: parados, aguardando o cliente, em revisão,
  pedidos presos com **advogado suspenso** (a suspensão não redistribui nada:
  redistribua em **Distribuição**) e reuniões sem sala.
- Os filtros de situação, estado, produto, cliente e prazo agem sobre o que já
  foi carregado. Só o filtro de **advogado** consulta de novo, e é ele que
  alcança pedidos mais antigos que os 200 mais recentes.
- **Ver trilha** mostra, por entregável, cada mudança de estado com a data, e
  as reuniões do pedido.

A tela é **só de leitura**: não há como iniciar trabalho, enviar arquivo ou
confirmar entrega por ela, e ela não mostra o conteúdo do trabalho
(observações, ficha, arquivos). Cada abertura da tela e cada trilha aberta
ficam no log de auditoria, com quem consultou.

## 4. Clientes

Em **Clientes** (`/admin/clientes`), busque por nome ou e-mail e filtre por
produto contratado. A lista mostra nome, e-mail e produtos contratados. A
ficha de cada pedido se abre em **Distribuição**, no botão **Ver ficha**. A
ficha inicial por cliente, de antes da ficha por pedido, continua na rota
`GET /api/admin/clientes/{uid}/anamnese` ([`operacao.md`](../entrega/operacao.md), seção 8).

![Clientes](imagens/admin-04-clientes.png)

## 5. Estornos

O estorno se pede na **Distribuição**, pelo botão **Estornar** da linha do
pedido. Informe o **motivo** e clique em **Confirmar estorno**.

![Estornar pedido](imagens/admin-07a-estornar-pedido.png)

O estorno só é aceito com o pedido **antes de qualquer trabalho**: documentos
em *Solicitado*, nenhuma reunião já realizada e nenhuma contestação aberta. Se
uma condição falhar, a tela diz qual. Reuniões futuras do pedido são canceladas
junto.

O que acontece com o dinheiro depende da compra:

- **Era o último pedido ativo da cobrança:** o estorno **integral** sai
  sozinho pelo AbacatePay (PIX ou cartão). Acompanhe em **Entregas**.
- **A cobrança tinha outros pedidos ativos** (carrinho com vários serviços): o
  AbacatePay só estorna cobrança inteira, então **a devolução deste pedido é
  feita pelo escritório, por fora** (PIX ou transferência). O pedido aparece em
  **Estornos** (`/admin/estornos`); depois de devolver, registre ali.

![Estornos pendentes](imagens/admin-07-estornos.png)

Prazo combinado: iniciar a devolução em até **5 dias úteis** depois de
aprovado o estorno.

O **cancelamento pelo cliente** não devolve dinheiro: se ele pedir a
devolução, é você quem decide e estorna.

## 6. Pagamentos com problema

Em **Pagamentos** (`/admin/pagamentos`) aparecem os pagamentos que **não
viraram pedido**. O cliente pagou e não recebeu nada; cada caso também gera um
alerta por e-mail para o suporte.

![Pagamentos com problema](imagens/admin-08-pagamentos.png)

| Tipo | O que houve |
|---|---|
| **Órfão** | O pagamento chegou e a intenção de compra não existe mais (por exemplo, o PIX foi pago muito depois de vencer) |
| **Valor divergente** | O valor cobrado é diferente do total do carrinho |
| **Conflito de conta** | O e-mail do comprador já é de um advogado ou administrador |

A correção é feita **no painel do AbacatePay** (devolver o dinheiro, ou
combinar com o comprador uma nova compra). Depois, escreva o que foi feito e
clique em **Marcar como resolvido**. A tela não move dinheiro. Prazos: associar
um órfão em até **2 dias úteis**; sem identificação em **30 dias**, devolver à
origem. Passo a passo: [`pagamento-orfao.md`](../runbooks/pagamento-orfao.md).

## 7. Contestações

Quando o cliente contesta a cobrança no banco ou no cartão (chargeback), a
plataforma **pausa** todos os pedidos daquela cobrança: nada neles muda, as
reuniões futuras são canceladas com devolução ao saldo, e o cliente recebe um
e-mail.

![Contestações](imagens/admin-09-contestacoes.png)

1. Responda à contestação **no painel do AbacatePay**, com as provas que a
   plataforma guarda: termos aceitos, downloads, reuniões realizadas.
2. Quando sair a decisão, escreva a nota (número do caso, data) e registre:
   - **Ganha:** a pausa sai e os pedidos seguem;
   - **Perdida:** os pedidos são estornados, sem devolução a fazer (o dinheiro
     já voltou ao cliente pelo meio de pagamento).

## 8. Entregas (e-mails, salas e estornos)

Em **Entregas** (`/admin/entregas`) está tudo o que a plataforma manda para
fora: e-mails, convites de reunião, salas do Teams e estornos no AbacatePay.
Filtre pela situação.

![Entregas](imagens/admin-10-entregas.png)

Um item **com falha** ou **abandonado** (desistiu depois de várias tentativas)
tem o botão **Reenviar agora**, que tenta de novo pelo mesmo caminho, sem
duplicar. Antes, leia o motivo do erro: se for o provedor fora do ar ou uma
credencial vencida, o reenvio só funciona depois da correção
([`outbox-parado.md`](../runbooks/outbox-parado.md)).

## 9. Reuniões sem sala

Em **Reuniões** (`/admin/reunioes`) aparecem as reuniões marcadas cuja sala do
Teams **não foi criada**: o cliente vê "Link a caminho…" e não recebeu o
convite. Uma lista vazia é o normal.

![Reuniões sem sala](imagens/admin-11-reunioes.png)

- **Tentar de novo:** depois de corrigida a causa (por exemplo, o segredo do
  aplicativo da Microsoft vencido, que **vence em 01/11/2027**), a sala é
  criada e o convite sai. Não cria sala duplicada. Causas e correções:
  [`reuniao-sem-link.md`](../runbooks/reuniao-sem-link.md).
- **Cancelar reunião:** desmarca pelo escritório. A reunião sempre volta ao
  saldo do cliente, que recebe e-mail para marcar outro horário.

**Nunca** mande ao cliente um link de reunião feito à mão ou de outra reunião.

## 10. Administradores

Em **Administradores** (`/admin/administradores`):

![Administradores](imagens/admin-12-administradores.png)

- **Convidar:** nome completo e e-mail, depois **Convidar e enviar link**. A
  pessoa recebe o link para definir a senha. E-mail que já é de cliente ou de
  advogado é recusado: use outro endereço.
- **Remover acesso:** tira o acesso na hora. A plataforma não deixa você
  remover a si mesmo nem o **último** administrador.

**Na entrega do projeto:** o desenvolvedor convida o Auan; depois que o Auan
entrar, **o Auan remove o acesso do desenvolvedor** nesta tela
([`transferencia.md`](../entrega/transferencia.md), 6.4a).

## 11. LGPD: pedidos de titular

**Não há tela para LGPD.** Os pedidos chegam ao encarregado pelo
`suportelexintegra@gmail.com` e são atendidos em até **15 dias corridos**:

- **cópia dos dados:** um pacote com os dados e os arquivos do titular;
- **eliminação:** a plataforma registra o pedido, avisa o titular por e-mail e
  elimina **7 dias** depois. O que a lei manda guardar (pedidos, pagamentos e
  aceites, por 5 anos depois do último pedido) fica, e a resposta ao titular
  diz até quando;
- **retenção legal:** processo, obrigação legal ou pedido de autoridade
  suspende a eliminação; é registrada pelo administrador.

As três são feitas por chamadas à API com a sessão de administrador, por quem
opera a plataforma, seguindo o roteiro
[`lgpd-titular.md`](../runbooks/lgpd-titular.md). O que o escritório decide e
guarda está em [`lgpd.md`](../entrega/lgpd.md).
