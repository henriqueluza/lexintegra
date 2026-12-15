/**
 * O vocabulario do outbox (ADR-03), compartilhado entre servidor e interface.
 *
 * Vive aqui pela mesma razao de `estado-entregavel.ts`: a tela de reenvio do
 * administrador global (plano de execucao, Etapa 7) mostra tipo e estado de cada
 * registro, e precisa exibir exatamente os valores que o servidor grava. Duas
 * listas em lugares diferentes divergem — e aqui divergir significa um estado que
 * a tela nao sabe desenhar, ou um filtro que nunca casa.
 *
 * IMPORTE POR SUBCAMINHO no frontend (`shared/evento-outbox`), nunca pelo barril:
 * o barril reexporta os schemas zod, e zod entra com todos os locales. Um import
 * de barril num arquivo alcancado pelo `app.config.ts` ja levou o pacote inicial
 * de 256 kB para 722 kB.
 */

/**
 * Tipos de evento que o outbox entrega. Fixos no codigo, nao dado configuravel:
 * cada tipo tem um montador de mensagem correspondente no despachante, e um tipo
 * sem montador seria um registro que nunca sai.
 *
 * `definir-senha` e `redefinir-senha` produzem e-mails parecidos e mesmo assim
 * sao eventos DIFERENTES: "o administrador criou um acesso de advogado" e "alguem
 * pediu para redefinir a propria senha" sao fatos de negocio distintos.
 * Colapsa-los perderia a trilha de auditoria e daria aos dois o mesmo texto.
 *
 * `aviso-exclusao-arquivos` e o aviso previo da Etapa 11 (arquitetura, secao 13):
 * antes de qualquer exclusao de dado o titular recebe e-mail com antecedencia. O
 * aviso que nao chega e exatamente o que a secao 13 nao admite — e e por isso que
 * ele nasce no outbox como os outros.
 */
export const TIPOS_EVENTO = [
  'definir-senha',
  'redefinir-senha',
  'aviso-exclusao-arquivos',
  'acesso-cliente',
  'estorno-integral',
  'criar-sala-reuniao',
  'atualizar-sala-reuniao',
  'remover-sala-reuniao',
  'convite-reuniao',
  'cancelamento-reuniao',
  'pausa-contestacao',
  'reuniao-desmarcada-escritorio',
  'acesso-advogado-atualizado',
  'convite-administrador',
  'aviso-eliminacao-titular',
  'pedido-novo',
  'documento-disponivel',
  'solicitacao-atendimento',
] as const;

export type TipoEvento = (typeof TIPOS_EVENTO)[number];

/*
 * `acesso-cliente` (Etapa 8) e o link de definicao de senha de quem acabou de
 * pagar. Parecido com `definir-senha` no e-mail, e evento DIFERENTE pela mesma
 * razao que separa `definir-senha` de `redefinir-senha`: "o administrador criou
 * um acesso de advogado" e "um cliente pagou e ganhou conta" sao fatos distintos,
 * com trilhas e textos proprios.
 */

/*
 * OS TRES DA ETAPA 10, e por que sao tres e nao um.
 *
 * `criar-sala-reuniao` NAO E E-MAIL, como `estorno-integral`: e a chamada a
 * Microsoft Graph, que tem o mesmo problema de todo efeito externo — nao pode
 * sair de dentro de transacao, nao pode se perder e nao pode acontecer duas
 * vezes. E ele que faz a reuniao sair de `reservada_sem_link`, e e a reentrega
 * dele que a arquitetura 7.2 exige quando o Graph falha.
 *
 * `convite-reuniao` e o iCalendar `METHOD:REQUEST`. Nasce DEPOIS da sala, porque
 * convite sem link nao serve — e sao DOIS por reuniao, um para o cliente e um
 * para o advogado, porque o outbox tem destinatario unico. A remarcacao produz
 * outros dois, com `SEQUENCE` maior.
 *
 * `cancelamento-reuniao` e o `METHOD:CANCEL`. E evento SEPARADO do convite, e
 * nao um convite com outro estado, porque o que ele faz no calendario de quem
 * recebe e o oposto: remover o evento em vez de atualiza-lo. Colapsa-los daria
 * um so montador com um `if` no meio, e o `if` erraria no dia em que a ordem dos
 * campos do iCalendar importasse.
 */

/*
 * `atualizar-sala-reuniao` e `remover-sala-reuniao` (`feat/ligar-teams`) NAO
 * SAO E-MAIL, como `criar-sala-reuniao`: sao o PATCH dos horarios da sala na
 * remarcacao e o DELETE da sala no cancelamento, na conta organizadora do
 * escritorio. Passam pelo outbox pelo motivo de toda chamada externa — nao podem
 * sair de dentro da transacao que remarca ou cancela, e nao podem se perder: uma
 * sala remarcada sem PATCH expira no horario antigo, e uma sala cancelada sem
 * DELETE fica aberta, com um link que ainda funciona.
 */

/*
 * `acesso-advogado-atualizado` (B2, decisoes.md 4.1) e o novo link de acesso
 * quando o administrador troca o e-mail de um advogado. E evento DIFERENTE de
 * `definir-senha` porque `definir-senha` acontece uma vez por conta — a chave e
 * o uid —, e a troca de e-mail pode acontecer quantas vezes o administrador
 * quiser: a chave leva a versao do acesso, e cada troca tem o seu registro.
 */

/*
 * `convite-administrador` (B2, decisoes.md 5.5) e o link de definicao de senha
 * de quem foi convidado a administrador. Separado de `definir-senha` pela mesma
 * razao que separa os outros: "o administrador criou um advogado" e "o
 * administrador convidou outro administrador" sao fatos distintos. A chave leva
 * a versao do convite, porque quem foi removido pode ser convidado de novo.
 */

/*
 * `pausa-contestacao` (B2, decisoes.md 5.4) e o aviso ao cliente de que o
 * pagamento foi contestado no meio de pagamento, os pedidos daquela cobranca
 * ficaram pausados e as reunioes futuras foram desmarcadas com devolucao ao
 * saldo. Um por cliente por cobranca: a chave leva a cobranca.
 */

/*
 * `reuniao-desmarcada-escritorio` (B2, ADR-21 decisao H) e o aviso ao CLIENTE de
 * que o escritorio desmarcou a reuniao: o credito voltou ao saldo, e ele pode
 * marcar outro horario. Sai sempre que o administrador cancela — inclusive
 * quando a reuniao nunca ganhou sala e, portanto, nao ha `METHOD:CANCEL`.
 */

/*
 * `aviso-eliminacao-titular` (B2, decisoes.md 2.1, 05/10/2026) e o aviso de que
 * os dados do titular serao eliminados — a pedido dele ou no fim do prazo de
 * guarda. E evento DIFERENTE de `aviso-exclusao-arquivos`: aquele fala dos
 * arquivos de UM pedido e nao toca a conta; este anuncia o fim da conta. A chave
 * e a solicitacao e o ciclo dela, e a eliminacao so corre 7 dias depois do envio
 * CONFIRMADO deste registro (`estado: enviado` e `enviadoEm`).
 */

/*
 * OS DOIS DO BLOCO C DO LOTE DE NOVEMBRO (avisos, respostas do escritorio de
 * 04/12/2026).
 *
 * `pedido-novo` e o aviso ao ADMINISTRADOR de que uma compra foi paga e ha
 * pedido para distribuir (resposta 4.1: "Para o administrador. So recebe e-mail
 * de pedido novo"). UM POR COMPRA E POR ADMINISTRADOR ATIVO, e nao um por
 * pedido: a compra de tres servicos gera tres pedidos e um aviso so, que lista
 * os tres. A chave e a cobranca e o administrador; o webhook repetido cai no
 * mesmo documento.
 *
 * `documento-disponivel` e o aviso ao CLIENTE de que o arquivo do advogado
 * passou pela verificacao de seguranca e pode ser baixado (resposta 4.3). Nasce
 * na transacao que grava `limpo` no arquivo, e nao no envio: antes da varredura
 * o cliente nao teria o que baixar. Um por VERSAO do arquivo de cada
 * entregavel: a tarefa de varredura reentregue cai no mesmo documento, e a
 * versao seguinte tem o seu.
 *
 * MENSAGEM DO CLIENTE NAO E EVENTO, e a ausencia e decisao (resposta 4.5: "Nao
 * quero receber e-mail de conversa"). O advogado ve a mensagem nova pelo aviso
 * ativo do painel, que e leitura e nao passa pelo outbox.
 */

/*
 * `solicitacao-atendimento` (pedido do escritorio de 13/12/2026) e o aviso ao
 * ADMINISTRADOR de que um cliente pediu, pela plataforma, um servico fora do
 * catalogo (defesa, propositura de acao, audiencia, diligencia). UM POR
 * SOLICITACAO E POR ADMINISTRADOR ATIVO, como `pedido-novo`. O registro leva o
 * id da solicitacao e o TIPO do servico, e nada do cliente nem da mensagem: o
 * e-mail aponta para a plataforma, atras do login.
 */

/*
 * `estorno-integral` (Etapa 8, ADR-12) NAO E E-MAIL: e o pedido de estorno da
 * cobranca inteira ao gateway, quando todos os pedidos dela foram estornados. Ele
 * passa pelo outbox porque tem o mesmo problema que o e-mail — efeito colateral
 * externo que nao pode sair de dentro de transacao, nao pode se perder e nao pode
 * acontecer duas vezes — e o outbox ja resolve os tres: arrendamento, reentrega,
 * painel de reenvio e alerta.
 */

/**
 * O ciclo de vida de uma entrega.
 *
 * `abandonado` e o quarto estado, e nasceu na Etapa 7 junto com o varredor. Sem
 * ele, um registro permanentemente quebrado — usuario apagado, modelo removido do
 * provedor — seria reenfileirado a cada minuto para sempre. Ele NAO duplica o
 * `max_attempts` da fila: aquele decide quando a TAREFA morre; este decide quando
 * o VARREDOR para de criar tarefas novas. Sai de `abandonado` so por reenvio
 * manual do administrador.
 */
export const ESTADOS_ENTREGA = [
  'pendente',
  'enviado',
  'falhou',
  'abandonado',
  'estacionado',
] as const;

export type EstadoEntrega = (typeof ESTADOS_ENTREGA)[number];

/*
 * `estacionado` (07/10/2026): o registro EXISTE mas nao anda sozinho. Nao vai
 * para a fila, o varredor nao o ve (so procura `pendente` e `falhou`), a sonda
 * de idade do outbox nao o conta e `reivindicar` o recusa. Sai dai so por
 * reenvio manual do administrador, como `abandonado`. Nasceu para a sala do
 * Teams no modo `sem-sala`: o evento fica guardado, com o id deterministico que
 * o painel de reunioes sem sala ja calcula, ate a integracao ser ligada.
 */

export function ehEstadoEntrega(valor: unknown): valor is EstadoEntrega {
  return (
    typeof valor === 'string' &&
    (ESTADOS_ENTREGA as readonly string[]).includes(valor)
  );
}

/**
 * Criticidade do evento (ADR-03).
 *
 * "O que diferencia um evento critico de um tolerante nao e o mecanismo, e a
 * politica: numero de tentativas, agressividade do backoff e se dispara alerta."
 * O mecanismo e um so; isto e a politica.
 */
export const CRITICIDADES = ['aviso', 'critico'] as const;

export type Criticidade = (typeof CRITICIDADES)[number];

/**
 * Um registro so pode ser reenviado a mao quando ja parou de andar sozinho.
 *
 * Reenviar um registro `pendente` criaria uma segunda tarefa para algo que a fila
 * ainda vai entregar — e o arrendamento no servidor recusaria a segunda, o que
 * transformaria o botao numa acao que nao faz nada e nao diz por que. A interface
 * esconde o botao; o servidor recusa de qualquer jeito.
 */
export function permiteReenvioManual(estado: EstadoEntrega): boolean {
  return (
    estado === 'falhou' || estado === 'abandonado' || estado === 'estacionado'
  );
}
