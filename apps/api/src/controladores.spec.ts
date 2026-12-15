import type { CanActivate, ExecutionContext, Type } from '@nestjs/common';
import {
  BadRequestException,
  RequestMethod,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  GUARDS_METADATA,
  METHOD_METADATA,
  ROUTE_ARGS_METADATA,
} from '@nestjs/common/constants.js';
import { Reflector } from '@nestjs/core';
import type { Perfil } from 'shared';
import { AdvogadosController } from './advogados/advogados.controller.js';
import { AndamentoController } from './andamento/andamento.controller.js';
import {
  AtendimentosAdminController,
  AtendimentosClienteController,
} from './atendimentos/atendimentos.controller.js';
import type { AtendimentosService } from './atendimentos/atendimentos.service.js';
import {
  FichasAdminController,
  FichasAdvogadoController,
  FichasClienteController,
} from './fichas/fichas.controller.js';
import { ContestacoesAdminController } from './contestacoes/contestacoes.admin.controller.js';
import { PagamentosAdminController } from './pagamentos/admin/pagamentos.admin.controller.js';
import { AdministradoresController } from './administradores/administradores.controller.js';
import type { FichasService } from './fichas/fichas.service.js';
import type { AdvogadosService } from './advogados/advogados.service.js';
import type { EdicaoDeAdvogadoService } from './advogados/edicao.service.js';
import {
  CHAVE_PERFIS,
  CHAVE_PUBLICO,
  UsuarioAtual,
} from './autenticacao/decoradores.js';
import { AutenticacaoController } from './autenticacao/senha/redefinicao.controller.js';
import type { RedefinicaoSenhaService } from './autenticacao/senha/redefinicao.service.js';
import type { UsuarioAutenticado } from './autenticacao/usuario.js';
import { ErrosDoNavegadorController } from './erros-do-navegador/erros-do-navegador.controller.js';
import { HealthController } from './health/health.controller.js';
import { OutboxAdminController } from './outbox/outbox.admin.controller.js';
import type { OutboxAdminService } from './outbox/outbox.admin.service.js';
import type {
  DespachanteOutbox,
  ResultadoDoDespacho,
} from './outbox/despachante.service.js';
import type { VarredorDoOutbox } from './outbox/varredor.service.js';
import { OutboxController } from './outbox/outbox.controller.js';
import type { Limite as ConfiguracaoDeLimite } from './limite/contador.js';
import { CHAVE_SEM_APP_CHECK } from './app-check/decoradores.js';
import { CHAVE_LIMITE, CHAVE_SEM_LIMITE } from './limite/decoradores.js';
import { AnexosService } from './anexos/anexos.service.js';
import type { PortaoDeArquivos } from './arquivos/portao.js';
import type { UploadDeEntregavelService } from './entregaveis/upload.service.js';
import type { TermosService } from './termos/termos.service.js';
import { AlertaFalso } from './alertas/alerta.js';
import { EstornosAdminController } from './estornos/estornos.admin.controller.js';
import type { EstornosService } from './estornos/estornos.service.js';
import { CheckoutController } from './checkout/checkout.controller.js';
import type { CheckoutService } from './checkout/checkout.service.js';
import { ClientesAdminController } from './clientes/clientes.admin.controller.js';
import type { ClientesService } from './clientes/clientes.service.js';
import { DisponibilidadesController } from './disponibilidades/disponibilidades.controller.js';
import type { DisponibilidadesService } from './disponibilidades/disponibilidades.service.js';
import type { EntregaveisService } from './entregaveis/entregaveis.service.js';
import type { ObservacoesService } from './observacoes/observacoes.service.js';
import type { ConsultaPedidosService } from './pedidos/consulta.service.js';
import type { DistribuicaoService } from './pedidos/distribuicao.service.js';
import { PedidosAdminController } from './pedidos/pedidos.admin.controller.js';
import { PedidosAdvogadoController } from './pedidos/pedidos.advogado.controller.js';
import { AvisosAdvogadoController } from './observacoes/avisos.controller.js';
import type { CancelamentoService } from './pedidos/cancelamento.service.js';
import type { AlteracoesDeReuniaoService } from './reunioes/alteracoes.service.js';
import type { CancelamentoDeReuniaoService } from './reunioes/cancelamento.service.js';
import { ReunioesAdminController } from './reunioes/reunioes.admin.controller.js';
import { ReunioesAdvogadoController } from './reunioes/reunioes.advogado.controller.js';
import type { HorariosService } from './reunioes/horarios.service.js';
import type { ReunioesService } from './reunioes/reunioes.service.js';
import { PedidosClienteController } from './pedidos/pedidos.cliente.controller.js';
import { PreCadastrosAdminController } from './pre-cadastros/pre-cadastros.admin.controller.js';
import { RetencaoController } from './retencao/retencao.controller.js';
import { SinaisController } from './sinais/sinais.controller.js';
import { CHAVE_TAREFA_INTERNA } from './tarefas/tarefa.guard.js';
import { VarreduraController } from './varredura/varredura.controller.js';
import { PreCadastrosController } from './pre-cadastros/pre-cadastros.controller.js';
import type { PreCadastrosService } from './pre-cadastros/pre-cadastros.service.js';
import { ProdutosController } from './produtos/produtos.controller.js';
import type { ProdutosService } from './produtos/produtos.service.js';
import { AssinaturaWebhookGuard } from './pagamentos/webhook/assinatura.guard.js';
import type { ProcessadorDeEventos } from './pagamentos/webhook/processador.service.js';
import { WebhookController } from './pagamentos/webhook/webhook.controller.js';
import { PreCadastroGuard } from './vitrine/pre-cadastro.guard.js';
import { CatalogoController } from './vitrine/catalogo.controller.js';
import { VitrineController } from './vitrine/vitrine.controller.js';
import type { VitrineService } from './vitrine/vitrine.service.js';
import { LgpdController } from './lgpd/lgpd.controller.js';

const reflector = new Reflector();

const ADMIN: UsuarioAutenticado = {
  uid: 'uid-admin',
  email: 'admin@escritorio.test',
  perfil: 'admin',
};

const CLIENTE: UsuarioAutenticado = {
  uid: 'uid-clara',
  email: 'clara@exemplo.test',
  perfil: 'cliente',
};

const ADVOGADO: UsuarioAutenticado = {
  uid: 'uid-ana',
  email: 'ana@escritorio.test',
  perfil: 'advogado',
};

/* -------------------------------------------------------------------------- */
/* Metadados de seguranca                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Estes testes olham para a ANOTACAO, nao para o comportamento, e e de proposito.
 *
 * Os guards ja tem teste proprio: dado `@Perfis('admin')`, negam quem nao e
 * admin. O que falta cobrir e o outro lado — que a anotacao esta la. Apagar um
 * `@Perfis` do controlador administrativo nao quebra teste de guard nenhum;
 * quebra estes.
 */
describe('anotacoes de seguranca dos controladores', () => {
  it.each([
    ['advogados', AdvogadosController],
    ['produtos', ProdutosController],
    ['pre-cadastros', PreCadastrosAdminController],
    ['distribuicao de pedidos', PedidosAdminController],
    ['clientes', ClientesAdminController],
    ['LGPD do titular', LgpdController],
    ['entregas do outbox', OutboxAdminController],
    ['estornos (Etapa 8)', EstornosAdminController],
    ['reunioes sem sala (Etapa 10)', ReunioesAdminController],
    ['contestacoes (B2)', ContestacoesAdminController],
    ['pagamentos problematicos (B2)', PagamentosAdminController],
    ['administradores (B2)', AdministradoresController],
    ['andamento dos advogados (lote de novembro)', AndamentoController],
    ['solicitacoes de atendimento (13/12/2026)', AtendimentosAdminController],
  ])(
    'a superficie administrativa de %s exige admin, na classe',
    (_nome, classe) => {
      const exigidos = reflector.get<readonly Perfil[]>(CHAVE_PERFIS, classe);
      expect(exigidos).toEqual(['admin']);
    },
  );

  it.each([
    ['listar', AdvogadosController.prototype.listar],
    ['criar', AdvogadosController.prototype.criar],
    ['suspender', AdvogadosController.prototype.suspender],
    ['reativar', AdvogadosController.prototype.reativar],
    ['editar (B2)', AdvogadosController.prototype.editar],
    ['produtos.listar', ProdutosController.prototype.listar],
    ['produtos.obter', ProdutosController.prototype.obter],
    ['produtos.criar', ProdutosController.prototype.criar],
    ['produtos.editar', ProdutosController.prototype.editar],
    ['produtos.ativar', ProdutosController.prototype.ativar],
    ['produtos.desativar', ProdutosController.prototype.desativar],
    ['pre-cadastros.listar', PreCadastrosAdminController.prototype.listar],
    ['outbox.listar', OutboxAdminController.prototype.listar],
    ['outbox.reenviar', OutboxAdminController.prototype.reenviar],
    [
      'contestacoes.listarAbertas',
      ContestacoesAdminController.prototype.listarAbertas,
    ],
    [
      'contestacoes.registrarResultado',
      ContestacoesAdminController.prototype.registrarResultado,
    ],
    ['pagamentos.listar', PagamentosAdminController.prototype.listar],
    ['pagamentos.resolver', PagamentosAdminController.prototype.resolver],
    ['administradores.listar', AdministradoresController.prototype.listar],
    ['administradores.convidar', AdministradoresController.prototype.convidar],
    ['administradores.remover', AdministradoresController.prototype.remover],
    ['andamento.listar', AndamentoController.prototype.listar],
    ['andamento.detalhar', AndamentoController.prototype.detalhar],
  ])('o metodo administrativo %s nao se declara publico', (_nome, metodo) => {
    expect(reflector.get(CHAVE_PUBLICO, metodo)).toBeUndefined();
  });

  /**
   * O ADMINISTRADOR VE O ANDAMENTO, E NAO AGE NELE (lote de novembro, ajuste 5).
   * Um `POST` neste controlador seria o administrador disparando evento de
   * entregavel em nome do advogado — a transicao manual que a regra inviolavel
   * 14 proibe. A lista de metodos e lida do prototipo, e nao escrita aqui: um
   * metodo novo entra na conferencia sem ninguem lembrar de acrescenta-lo.
   */
  it('o controlador de andamento so tem rotas de leitura', () => {
    const metodos = Object.getOwnPropertyNames(
      AndamentoController.prototype,
    ).filter((nome) => nome !== 'constructor');

    expect(metodos.sort()).toEqual(['detalhar', 'listar']);
    for (const nome of metodos) {
      const rota = (AndamentoController.prototype as Record<string, unknown>)[
        nome
      ] as object;
      expect(Reflect.getMetadata(METHOD_METADATA, rota)).toBe(
        RequestMethod.GET,
      );
    }
  });

  /**
   * A ausencia de exclusao e uma decisao, e decisao que so existe como ausencia
   * ninguem defende numa revisao futura. Produto sai da vitrine por desativacao;
   * apagar a linha deixaria `pedidos.produtoOrigemId` apontando para o vazio.
   */
  it('nao expoe exclusao de produto', () => {
    expect(
      (ProdutosController.prototype as Record<string, unknown>)['excluir'],
    ).toBeUndefined();
    expect(
      (ProdutosController.prototype as Record<string, unknown>)['remover'],
    ).toBeUndefined();
  });

  /**
   * As unicas rotas publicas do sistema hoje. Cada linha aqui e uma decisao que
   * precisou de justificativa: o health e alvo do startup probe do Cloud Run, que
   * nao tem token; o pedido de redefinicao e para quem esqueceu a senha e
   * portanto nao consegue autenticar; o pre-cadastro e a porta de entrada de quem
   * ainda nao existe como usuario (arquitetura, secao 6, fronteira 1).
   *
   * As quatro internas sao publicas num sentido diferente, e o teste logo abaixo
   * e que cobra a contrapartida: elas exigem credencial de tarefa.
   *
   * A lista e nominal para que ABRIR uma rota nova exija editar este arquivo.
   * Uma contagem (`expect(publicas).toHaveLength(8)`) passaria a mesma sensacao
   * de rigor e aceitaria a troca de uma rota por outra sem ninguem notar.
   */
  it.each([
    ['health', HealthController.prototype.obter],
    ['redefinicao de senha', AutenticacaoController.prototype.redefinirSenha],
    ['pre-cadastro', PreCadastrosController.prototype.registrar],
    ['vitrine', VitrineController.prototype.listar],
    ['checkout (Etapa 8)', CheckoutController.prototype.iniciar],
    ['situacao do checkout (Etapa 8)', CheckoutController.prototype.situacao],
    ['metodos do checkout (B2)', CheckoutController.prototype.metodos],
    ['webhook do gateway (Etapa 8)', WebhookController.prototype.receber],
    [
      'relato de erro do navegador (Etapa 12)',
      ErrosDoNavegadorController.prototype.registrar,
    ],
    ['varredura (interna)', VarreduraController.prototype.processar],
    ['retencao (interna)', RetencaoController.prototype.executar],
    ['entrega do outbox (interna)', OutboxController.prototype.entregar],
    ['varredura do outbox (interna)', OutboxController.prototype.varrer],
    [
      'sinais operacionais (interna, Etapa 12)',
      SinaisController.prototype.medir,
    ],
  ])('%s e publico', (_nome, metodo) => {
    expect(reflector.get(CHAVE_PUBLICO, metodo)).toBe(true);
  });

  /**
   * AS ROTAS INTERNAS SAO `@Publico()` NUM SENTIDO ESTREITO:
   * nao ha usuario. Elas nao sao abertas — sao chamadas por Cloud Tasks e Cloud
   * Scheduler, e autenticadas por assinatura OIDC do Google, na mesma familia do
   * webhook do AbacatePay (arquitetura, secao 6, fronteira 2).
   *
   * `TarefaGuard` so age no que esta anotado com `@TarefaInterna()`. Sem a
   * anotacao, a rota fica aberta DE VERDADE — e nada mais quebraria. Este teste e
   * o que impede isso: uma rota interna nova sem a marca cai aqui.
   */
  it.each([
    ['varredura', VarreduraController.prototype.processar],
    ['retencao', RetencaoController.prototype.executar],
    ['entrega do outbox', OutboxController.prototype.entregar],
    ['varredura do outbox', OutboxController.prototype.varrer],
    ['sinais operacionais', SinaisController.prototype.medir],
  ])('a rota interna de %s exige credencial de tarefa', (_nome, metodo) => {
    expect(reflector.get(CHAVE_TAREFA_INTERNA, metodo)).toBe(true);
  });

  /**
   * E o reverso: NENHUMA rota de usuario pode se declarar tarefa interna. A
   * anotacao trocada de lugar transformaria uma rota da area do cliente em algo
   * que o `TarefaGuard` tenta verificar com token de service account — e que
   * passaria a recusar todo cliente legitimo.
   */
  it.each([
    ['health', HealthController.prototype.obter],
    ['pre-cadastro', PreCadastrosController.prototype.registrar],
    ['vitrine', VitrineController.prototype.listar],
    ['checkout', CheckoutController.prototype.iniciar],
    ['webhook do gateway', WebhookController.prototype.receber],
    [
      'relato de erro do navegador',
      ErrosDoNavegadorController.prototype.registrar,
    ],
    ['cliente.listar', PedidosClienteController.prototype.listar],
    ['outbox.reenviar (painel)', OutboxAdminController.prototype.reenviar],
  ])('%s NAO e tarefa interna', (_nome, metodo) => {
    expect(reflector.get(CHAVE_TAREFA_INTERNA, metodo)).toBeUndefined();
  });

  /**
   * O reverso: a consulta administrativa de leads NAO e publica. Ela e vizinha de
   * arquivo da rota que e, e o erro de anotar a classe errada nao produziria
   * sintoma nenhum — produziria a base de leads inteira aberta na internet.
   */
  it('a consulta de pre-cadastros NAO e publica', () => {
    expect(
      reflector.get(
        CHAVE_PUBLICO,
        PreCadastrosAdminController.prototype.listar,
      ),
    ).toBeUndefined();
    expect(
      reflector.get(CHAVE_PUBLICO, PreCadastrosAdminController),
    ).toBeUndefined();
  });

  it('a rota `eu` NAO e publica', () => {
    expect(
      reflector.get(CHAVE_PUBLICO, AutenticacaoController.prototype.eu),
    ).toBeUndefined();
  });
});

/* -------------------------------------------------------------------------- */
/* Limite de requisicoes                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Os testes do guard provam que ele barra quando anotado. O que falta cobrir e o
 * outro lado — que a anotacao esta no lugar certo. Tirar o `@Limite` do
 * formulario publico nao quebraria teste de guard nenhum, e o sintoma so
 * apareceria na conta do Firestore.
 */
describe('limite de requisicoes das rotas publicas', () => {
  it.each([
    ['pre-cadastro', PreCadastrosController.prototype.registrar],
    ['redefinicao de senha', AutenticacaoController.prototype.redefinirSenha],
    ['vitrine', VitrineController.prototype.listar],
    ['checkout', CheckoutController.prototype.iniciar],
    ['situacao do checkout', CheckoutController.prototype.situacao],
    ['metodos do checkout', CheckoutController.prototype.metodos],
    ['webhook do gateway', WebhookController.prototype.receber],
    [
      'relato de erro do navegador',
      ErrosDoNavegadorController.prototype.registrar,
    ],
  ])('%s declara limite proprio', (_nome, metodo) => {
    const limite = reflector.get<ConfiguracaoDeLimite | undefined>(
      CHAVE_LIMITE,
      metodo,
    );

    expect(limite?.maximo).toBeGreaterThan(0);
    expect(limite?.janelaMs).toBeGreaterThan(0);
  });

  /**
   * O formulario tem que ser mais apertado que a leitura da vitrine. Se um dia os
   * dois numeros se aproximarem por edicao distraida, este teste avisa: escrever
   * lead e caro e raro, ler catalogo e barato e repetido.
   */
  it('o formulario e mais apertado que a vitrine', () => {
    const formulario = reflector.get<ConfiguracaoDeLimite>(
      CHAVE_LIMITE,
      PreCadastrosController.prototype.registrar,
    );
    const vitrine = reflector.get<ConfiguracaoDeLimite>(
      CHAVE_LIMITE,
      VitrineController.prototype.listar,
    );

    const porMinuto = (limite: ConfiguracaoDeLimite): number =>
      limite.maximo / (limite.janelaMs / 60_000);

    expect(porMinuto(formulario)).toBeLessThan(porMinuto(vitrine));
  });

  /**
   * O relato de erro e o endpoint mais exposto do sistema: publico, sem App
   * Check e alcancavel quando tudo o mais falhou. Ele precisa ser mais apertado
   * que a leitura da vitrine — um laco de erro no navegador de um cliente so
   * dispara relato a cada repintura, e isso nao pode custar o log de todo mundo.
   */
  it('o relato de erro e mais apertado que a vitrine', () => {
    const porMinuto = (limite: ConfiguracaoDeLimite): number =>
      limite.maximo / (limite.janelaMs / 60_000);

    const relato = reflector.get<ConfiguracaoDeLimite>(
      CHAVE_LIMITE,
      ErrosDoNavegadorController.prototype.registrar,
    );
    const vitrine = reflector.get<ConfiguracaoDeLimite>(
      CHAVE_LIMITE,
      VitrineController.prototype.listar,
    );

    expect(porMinuto(relato)).toBeLessThan(porMinuto(vitrine));
  });

  /**
   * Cada chamada ao checkout pode criar uma cobranca no gateway. O limite dele
   * tem que ser mais apertado que o do polling, que e leitura repetida de
   * proposito.
   */
  it('o checkout e mais apertado que o polling da situacao', () => {
    const porMinuto = (metodo: object): number => {
      const limite = reflector.get<ConfiguracaoDeLimite>(CHAVE_LIMITE, metodo);
      return limite.maximo / (limite.janelaMs / 60_000);
    };

    expect(porMinuto(CheckoutController.prototype.iniciar)).toBeLessThan(
      porMinuto(CheckoutController.prototype.situacao),
    );
  });

  /**
   * E o health tem que ficar de fora. O startup probe do Cloud Run bate em
   * cadencia fixa e nao sabe reagir a 429: uma instancia que responde 429 ao
   * proprio probe nao entra em servico, e o deploy falha no smoke test sem dizer
   * por que.
   */
  it('o health e isento', () => {
    expect(
      reflector.get(CHAVE_SEM_LIMITE, HealthController.prototype.obter),
    ).toBe(true);
  });

  /**
   * O App Check prova que a chamada veio do NOSSO frontend. Quem nao e navegador
   * nao tem como produzir o token, e por isso ha duas listas aqui, as duas
   * nominais: quem e isento e quem e verificado.
   *
   * O health e isento porque o startup probe do Cloud Run nao e um navegador. As
   * internas, porque Cloud Tasks e Cloud Scheduler tambem nao sao — e elas nao
   * ficam desprotegidas por isso: `@TarefaInterna()` exige token OIDC do Google,
   * o que o teste acima cobra.
   *
   * Tirar uma rota de navegador da verificacao exige editar este arquivo, e e
   * esse o ponto. Uma rota publica de navegador sem App Check e um formulario
   * aberto a qualquer script.
   */
  it.each([
    ['health', HealthController.prototype.obter],
    /*
     * O gateway nao e navegador e nao produz token de App Check. A contrapartida
     * e a assinatura, que o teste da classe logo abaixo cobra.
     */
    ['webhook do gateway (Etapa 8)', WebhookController.prototype.receber],
    /*
     * Etapa 12, e e excecao consciente. Exigir App Check aqui violaria a regra
     * inviolavel 10 — obter o token e chamada de rede, e a home nao chama nada
     * antes do pre-cadastro — e deixaria invisivel justamente o erro que mais
     * interessa: o da propria inicializacao do App Check. Ver o comentario do
     * controlador.
     */
    [
      'relato de erro do navegador (Etapa 12)',
      ErrosDoNavegadorController.prototype.registrar,
    ],
    ['varredura (interna)', VarreduraController.prototype.processar],
    ['retencao (interna)', RetencaoController.prototype.executar],
    ['entrega do outbox (interna)', OutboxController.prototype.entregar],
    ['varredura do outbox (interna)', OutboxController.prototype.varrer],
    [
      'sinais operacionais (interna, Etapa 12)',
      SinaisController.prototype.medir,
    ],
  ])('%s e isento de App Check', (_nome, metodo) => {
    expect(reflector.get(CHAVE_SEM_APP_CHECK, metodo)).toBe(true);
  });

  it.each([
    ['pre-cadastro', PreCadastrosController.prototype.registrar],
    ['redefinicao de senha', AutenticacaoController.prototype.redefinirSenha],
    ['vitrine', VitrineController.prototype.listar],
    ['checkout', CheckoutController.prototype.iniciar],
    ['situacao do checkout', CheckoutController.prototype.situacao],
    ['metodos do checkout', CheckoutController.prototype.metodos],
  ])('%s e verificado pelo App Check', (_nome, metodo) => {
    expect(reflector.get(CHAVE_SEM_APP_CHECK, metodo)).toBeUndefined();
  });

  /**
   * As internas tambem ficam fora do limitador: uma rajada de reentregas
   * legitima nao pode ser barrada por um contador que conta por instancia e veria
   * todas as tarefas vindo do mesmo endereco.
   */
  it.each([
    ['entrega do outbox', OutboxController.prototype.entregar],
    ['varredura do outbox', OutboxController.prototype.varrer],
  ])('a rota interna de %s e isenta do limitador', (_nome, metodo) => {
    expect(reflector.get(CHAVE_SEM_LIMITE, metodo)).toBe(true);
  });
});

/* -------------------------------------------------------------------------- */
/* Delegacao                                                                   */
/* -------------------------------------------------------------------------- */

describe('AdvogadosController', () => {
  function montar(): {
    controlador: AdvogadosController;
    chamadas: string[];
  } {
    const chamadas: string[] = [];
    const servico = {
      listar: () => {
        chamadas.push('listar');
        return Promise.resolve([]);
      },
      criar: (dados: { email: string }, admin: string) => {
        chamadas.push(`criar ${dados.email} por ${admin}`);
        return Promise.resolve({});
      },
      suspender: (uid: string, admin: string) => {
        chamadas.push(`suspender ${uid} por ${admin}`);
        return Promise.resolve({});
      },
      reativar: (uid: string, admin: string) => {
        chamadas.push(`reativar ${uid} por ${admin}`);
        return Promise.resolve({});
      },
    } as unknown as AdvogadosService;
    const edicao = {
      editar: (uid: string, dados: { email: string }, admin: string) => {
        chamadas.push(`editar ${uid} para ${dados.email} por ${admin}`);
        return Promise.resolve({});
      },
    } as unknown as EdicaoDeAdvogadoService;

    return { controlador: new AdvogadosController(servico, edicao), chamadas };
  }

  it('lista', async () => {
    const { controlador, chamadas } = montar();
    await controlador.listar();
    expect(chamadas).toEqual(['listar']);
  });

  /**
   * O `criadoPor` vem do TOKEN, nunca do corpo. Se viesse do corpo, um
   * administrador poderia registrar a criacao em nome de outro — e a trilha de
   * auditoria de quem provisionou qual acesso deixaria de valer alguma coisa.
   */
  it('cria atribuindo a autoria ao administrador autenticado', async () => {
    const { controlador, chamadas } = montar();
    await controlador.criar(
      { nome: 'Ana Souza', email: 'ana@escritorio.test' },
      ADMIN,
    );
    expect(chamadas).toEqual(['criar ana@escritorio.test por uid-admin']);
  });

  it('edita pelo uid do caminho, com a autoria do token', async () => {
    const { controlador, chamadas } = montar();
    await controlador.editar(
      'uid-advogado',
      {
        nome: 'Ana Souza',
        email: 'nova@escritorio.test',
        organizadorTeams: null,
      },
      ADMIN,
    );
    expect(chamadas).toEqual([
      'editar uid-advogado para nova@escritorio.test por uid-admin',
    ]);
  });

  it('suspende e reativa pelo uid do caminho', async () => {
    const { controlador, chamadas } = montar();
    await controlador.suspender('uid-advogado', ADMIN);
    await controlador.reativar('uid-advogado', ADMIN);
    expect(chamadas).toEqual([
      'suspender uid-advogado por uid-admin',
      'reativar uid-advogado por uid-admin',
    ]);
  });
});

describe('ProdutosController', () => {
  function montar(): { controlador: ProdutosController; chamadas: string[] } {
    const chamadas: string[] = [];
    const servico = {
      listar: (situacao: string) => {
        chamadas.push(`listar ${situacao}`);
        return Promise.resolve([]);
      },
      obter: (id: string) => {
        chamadas.push(`obter ${id}`);
        return Promise.resolve({});
      },
      criar: (dados: { nome: string }, admin: string) => {
        chamadas.push(`criar ${dados.nome} por ${admin}`);
        return Promise.resolve({});
      },
      editar: (id: string, dados: { nome: string }, admin: string) => {
        chamadas.push(`editar ${id} para ${dados.nome} por ${admin}`);
        return Promise.resolve({});
      },
      ativar: (id: string, admin: string) => {
        chamadas.push(`ativar ${id} por ${admin}`);
        return Promise.resolve({});
      },
      desativar: (id: string, admin: string) => {
        chamadas.push(`desativar ${id} por ${admin}`);
        return Promise.resolve({});
      },
    } as unknown as ProdutosService;

    return { controlador: new ProdutosController(servico), chamadas };
  }

  /**
   * `situacao` chega da query string, e query string e texto livre. O `catch` do
   * schema faz um valor desconhecido cair no filtro mais amplo em vez de derrubar
   * a tela do administrador com 400 — e a consulta continua sendo uma das tres
   * que o indice composto cobre.
   */
  it.each([
    ['ativos', 'ativos'],
    ['inativos', 'inativos'],
    ['todos', 'todos'],
    [undefined, 'todos'],
    ['arquivados', 'todos'],
  ])('lista com situacao %s', async (recebido, esperado) => {
    const { controlador, chamadas } = montar();
    await controlador.listar(recebido);
    expect(chamadas).toEqual([`listar ${esperado}`]);
  });

  it('cria e edita atribuindo a autoria ao administrador autenticado', async () => {
    const { controlador, chamadas } = montar();
    const corpo = { nome: 'Parecer' } as never;

    await controlador.criar(corpo, ADMIN);
    await controlador.editar('produto-1', corpo, ADMIN);

    expect(chamadas).toEqual([
      'criar Parecer por uid-admin',
      'editar produto-1 para Parecer por uid-admin',
    ]);
  });

  it('ativa e desativa pelo id do caminho', async () => {
    const { controlador, chamadas } = montar();

    await controlador.ativar('produto-1', ADMIN);
    await controlador.desativar('produto-1', ADMIN);
    await controlador.obter('produto-1');

    expect(chamadas).toEqual([
      'ativar produto-1 por uid-admin',
      'desativar produto-1 por uid-admin',
      'obter produto-1',
    ]);
  });
});

/**
 * A vitrine e a unica rota `@Publico()` que mesmo assim exige autorizacao — o
 * token de pre-cadastro. Como o guard e de CONTROLADOR e nao global, apagar o
 * `@UseGuards` nao quebraria teste de guard nenhum: quebraria o sigilo do
 * catalogo, em silencio. Este teste olha para a anotacao pela mesma razao que os
 * de `@Perfis` olham.
 */
describe('a vitrine e o checkout exigem o token de pre-cadastro, na classe', () => {
  it.each([
    ['vitrine', VitrineController],
    ['checkout (Etapa 8)', CheckoutController],
  ])('%s declara o guard no controlador', (_nome, classe) => {
    const guards = Reflect.getMetadata(GUARDS_METADATA, classe) as
      ReadonlyArray<Type<CanActivate>> | undefined;

    expect(guards).toContain(PreCadastroGuard);
  });
});

/**
 * O webhook e `@Publico()` e isento de App Check — as duas coisas que o deixariam
 * aberto a qualquer um, se o guard da assinatura sumisse da classe. Apagar o
 * `@UseGuards` nao quebraria teste de guard nenhum; quebraria este.
 */
describe('o webhook exige assinatura, na classe', () => {
  it('declara o guard da assinatura no controlador', () => {
    const guards = Reflect.getMetadata(GUARDS_METADATA, WebhookController) as
      ReadonlyArray<Type<CanActivate>> | undefined;

    expect(guards).toEqual([AssinaturaWebhookGuard]);
  });
});

describe('WebhookController', () => {
  const EVENTO = {
    id: 'log_1',
    event: 'transparent.completed',
    devMode: true,
    data: { id: 'pix_1', externalId: 'checkout-1', amount: 100 },
  };

  function montar(devModeEsperado = true): {
    controlador: WebhookController;
    processados: string[];
    alertas: AlertaFalso;
  } {
    const processados: string[] = [];
    const alertas = new AlertaFalso();
    const controlador = new WebhookController(
      {
        modo: 'sandbox',
        chaveApi: null,
        segredoWebhook: 's',
        chaveHmacWebhook: 'h',
        devModeEsperado,
      },
      alertas,
      {
        processar: (evento: { eventoId: string }) => {
          processados.push(evento.eventoId);
          return Promise.resolve('recebido');
        },
      } as unknown as ProcessadorDeEventos,
    );
    return { controlador, processados, alertas };
  }

  it('entrega o evento lido ao processador', async () => {
    const { controlador, processados } = montar();

    await expect(controlador.receber(EVENTO)).resolves.toEqual({
      recebido: true,
      resultado: 'recebido',
    });
    expect(processados).toEqual(['log_1']);
  });

  /** Pagamento de teste nunca cria conta paga — nem chega ao processador. */
  it('recusa devMode divergente sem processar', async () => {
    const { controlador, processados } = montar(false);

    await expect(controlador.receber(EVENTO)).rejects.toThrow(
      'Assinatura invalida.',
    );
    expect(processados).toEqual([]);
  });

  it('evento assinado e ilegivel vira alerta critico e 422', async () => {
    const { controlador, processados, alertas } = montar();

    await expect(
      controlador.receber({ ...EVENTO, data: { id: 'pix_1' } }),
    ).rejects.toThrow('Evento fora do formato esperado.');
    expect(processados).toEqual([]);
    expect(alertas.emitidos).toMatchObject([
      { nivel: 'critico', assunto: 'pagamento.webhook-ilegivel' },
    ]);
  });
});

/**
 * A ficha por pedido (Bloco B): um controlador por perfil, a anotacao na
 * classe, e o uid sempre do token. So o cliente grava.
 */
describe('Fichas*Controller', () => {
  it.each([
    [FichasClienteController, 'cliente'],
    [FichasAdvogadoController, 'advogado'],
    [FichasAdminController, 'admin'],
  ] as const)('%p exige o perfil na classe', (controlador, perfil) => {
    expect(reflector.get<readonly Perfil[]>(CHAVE_PERFIS, controlador)).toEqual(
      [perfil],
    );
    expect(
      reflector.get(CHAVE_PUBLICO, controlador.prototype.obter),
    ).toBeUndefined();
  });

  it('advogado e administrador nao tem rota de escrita', () => {
    for (const controlador of [
      FichasAdvogadoController,
      FichasAdminController,
    ]) {
      const metodos = Object.getOwnPropertyNames(controlador.prototype).filter(
        (nome) => nome !== 'constructor',
      );
      expect(metodos).toEqual(['obter']);
      expect(
        Reflect.getMetadata(METHOD_METADATA, controlador.prototype.obter),
      ).toBe(RequestMethod.GET);
    }
  });

  /** O uid sai do token: o servico nao tem por onde receber o de outra pessoa. */
  it('usa o uid do token', async () => {
    const chamadas: string[] = [];
    const servico = {
      paraCliente: (pedido: string, uid: string) => {
        chamadas.push(`ler ${pedido} ${uid}`);
        return Promise.resolve({});
      },
      gravar: (pedido: string, uid: string) => {
        chamadas.push(`gravar ${pedido} ${uid}`);
        return Promise.resolve({});
      },
      leitura: (pedido: string, quem: { uid: string; perfil: string }) => {
        chamadas.push(`leitura ${pedido} ${quem.uid} ${quem.perfil}`);
        return Promise.resolve({});
      },
    } as unknown as FichasService;

    await new FichasClienteController(servico).obter('p1', CLIENTE);
    await new FichasClienteController(servico).gravar('p1', {}, CLIENTE);
    await new FichasAdvogadoController(servico).obter('p1', ADVOGADO);

    expect(chamadas).toEqual([
      'ler p1 uid-clara',
      'gravar p1 uid-clara',
      'leitura p1 uid-ana advogado',
    ]);
  });
});

/**
 * O estorno e acao do administrador (ADR-12). Quem estorna e quem registra a
 * devolucao saem do token, nunca do corpo.
 */
describe('EstornosAdminController', () => {
  it('delega com o uid do token', async () => {
    const chamadas: string[] = [];
    const controlador = new EstornosAdminController({
      estornar: (pedidoId: string, motivo: string, uid: string) => {
        chamadas.push(`estornar ${pedidoId} ${motivo} ${uid}`);
        return Promise.resolve({});
      },
      listarPendentes: () => {
        chamadas.push('listar');
        return Promise.resolve([]);
      },
      registrarExecucaoManual: (pedidoId: string, uid: string, obs: string) => {
        chamadas.push(`manual ${pedidoId} ${uid} ${obs}`);
        return Promise.resolve({});
      },
    } as unknown as EstornosService);

    await controlador.estornar('p-1', { motivo: 'desistiu' }, ADMIN);
    await controlador.listarPendentes();
    await controlador.registrarExecucaoManual(
      'p-1',
      { observacao: 'pix' },
      ADMIN,
    );

    expect(chamadas).toEqual([
      'estornar p-1 desistiu uid-admin',
      'listar',
      'manual p-1 uid-admin pix',
    ]);
  });
});

describe('CheckoutController', () => {
  function montar(cartao = true): {
    controlador: CheckoutController;
    chamadas: string[];
  } {
    const chamadas: string[] = [];
    const controlador = new CheckoutController(
      {
        iniciar: (_dados: unknown, preCadastroId: string) => {
          chamadas.push(`iniciar ${preCadastroId}`);
          return Promise.resolve({});
        },
        situacao: (checkoutId: string, preCadastroId: string) => {
          chamadas.push(`situacao ${checkoutId} ${preCadastroId}`);
          return Promise.resolve({ estado: 'pago' });
        },
      } as unknown as CheckoutService,
      cartao,
    );
    return { controlador, chamadas };
  }

  /** B2, decisoes.md 3.4: o interruptor do cartao, no servidor. */
  it('recusa cartao com 422 quando o interruptor esta desligado', () => {
    const { controlador, chamadas } = montar(false);

    expect(() =>
      controlador.iniciar({ metodo: 'cartao' } as never, 'id.segredo'),
    ).toThrow('ainda não está disponível');
    expect(chamadas).toEqual([]);
  });

  it('com o cartao desligado, o PIX continua', async () => {
    const { controlador, chamadas } = montar(false);
    await controlador.iniciar({ metodo: 'pix' } as never, 'id.segredo');
    expect(chamadas).toEqual(['iniciar id']);
  });

  it('informa os metodos disponiveis', () => {
    expect(montar(false).controlador.metodos()).toEqual({
      pix: true,
      cartao: false,
    });
    expect(montar(true).controlador.metodos()).toEqual({
      pix: true,
      cartao: true,
    });
  });

  /** O id sai do token que o guard ja validou — o segredo nunca chega ao servico. */
  it('passa ao servico so o id do pre-cadastro', async () => {
    const { controlador, chamadas } = montar();

    await controlador.iniciar({} as never, 'id-do-lead.segredo');
    await controlador.situacao('checkout-1', 'id-do-lead.segredo');

    expect(chamadas).toEqual([
      'iniciar id-do-lead',
      'situacao checkout-1 id-do-lead',
    ]);
  });

  it.each([
    ['sem token', undefined],
    ['token sem segredo', 'so-o-id'],
  ])('recusa %s', (_caso, token) => {
    const { controlador } = montar();

    expect(() => controlador.iniciar({} as never, token)).toThrow(
      'Conclua o pre-cadastro',
    );
  });
});

describe('VitrineController', () => {
  it('delega a listagem ao servico', async () => {
    const chamadas: string[] = [];
    const controlador = new VitrineController(
      {
        listar: () => {
          chamadas.push('listar');
          return Promise.resolve([]);
        },
      } as unknown as VitrineService,
      {} as PreCadastrosService,
    );

    await expect(controlador.listar()).resolves.toEqual([]);
    expect(chamadas).toEqual(['listar']);
  });
});

/**
 * O catalogo para quem esta logado (05/10/2026). E a vitrine sem o token de
 * pre-cadastro, e por isso a rota NAO pode ser publica: um `@Publico()` aqui
 * abriria o catalogo inteiro a qualquer um, sem cadastro nenhum. E tambem nao
 * restringe perfil — cliente, advogado e administrador veem a mesma lista.
 */
describe('CatalogoController', () => {
  it('nao e publico, na classe nem no metodo', () => {
    expect(reflector.get(CHAVE_PUBLICO, CatalogoController)).toBeUndefined();
    expect(
      reflector.get(CHAVE_PUBLICO, CatalogoController.prototype.listar),
    ).toBeUndefined();
  });

  it('aceita os tres perfis autenticados', () => {
    expect(reflector.get(CHAVE_PERFIS, CatalogoController)).toBeUndefined();
    expect(
      reflector.get(CHAVE_PERFIS, CatalogoController.prototype.listar),
    ).toBeUndefined();
  });

  it('nao exige o token de pre-cadastro', () => {
    expect(
      Reflect.getMetadata(GUARDS_METADATA, CatalogoController),
    ).toBeUndefined();
  });

  it('declara o mesmo limite da vitrine publica', () => {
    expect(
      reflector.get(CHAVE_LIMITE, CatalogoController.prototype.listar),
    ).toEqual(reflector.get(CHAVE_LIMITE, VitrineController.prototype.listar));
  });

  it('delega a listagem ao servico da vitrine', async () => {
    const chamadas: string[] = [];
    const controlador = new CatalogoController(
      {
        listar: () => {
          chamadas.push('listar');
          return Promise.resolve([]);
        },
      } as unknown as VitrineService,
      {} as PreCadastrosService,
    );

    await expect(controlador.listar()).resolves.toEqual([]);
    expect(chamadas).toEqual(['listar']);
  });
});

/**
 * O catalogo para quem esta logado (05/10/2026). E a vitrine sem o token de
 * pre-cadastro, e por isso a rota NAO pode ser publica: um `@Publico()` aqui
 * abriria o catalogo inteiro a qualquer um, sem cadastro nenhum. E tambem nao
 * restringe perfil — cliente, advogado e administrador veem a mesma lista.
 */
describe('CatalogoController', () => {
  it('nao e publico, na classe nem no metodo', () => {
    expect(reflector.get(CHAVE_PUBLICO, CatalogoController)).toBeUndefined();
    expect(
      reflector.get(CHAVE_PUBLICO, CatalogoController.prototype.listar),
    ).toBeUndefined();
  });

  it('aceita os tres perfis autenticados', () => {
    expect(reflector.get(CHAVE_PERFIS, CatalogoController)).toBeUndefined();
    expect(
      reflector.get(CHAVE_PERFIS, CatalogoController.prototype.listar),
    ).toBeUndefined();
  });

  it('nao exige o token de pre-cadastro', () => {
    expect(
      Reflect.getMetadata(GUARDS_METADATA, CatalogoController),
    ).toBeUndefined();
  });

  it('declara o mesmo limite da vitrine publica', () => {
    expect(
      reflector.get(CHAVE_LIMITE, CatalogoController.prototype.listar),
    ).toEqual(reflector.get(CHAVE_LIMITE, VitrineController.prototype.listar));
  });

  it('delega a listagem ao servico da vitrine', async () => {
    const chamadas: string[] = [];
    const controlador = new CatalogoController({
      listar: () => {
        chamadas.push('listar');
        return Promise.resolve([]);
      },
    } as unknown as VitrineService);

    await expect(controlador.listar()).resolves.toEqual([]);
    expect(chamadas).toEqual(['listar']);
  });
});

describe('PreCadastrosController', () => {
  function montar(): {
    publico: PreCadastrosController;
    admin: PreCadastrosAdminController;
    chamadas: string[];
  } {
    const chamadas: string[] = [];
    const servico = {
      registrar: (dados: { email: string }) => {
        chamadas.push(`registrar ${dados.email}`);
        return Promise.resolve({ token: 'id.segredo', expiraEm: '2026-01-01' });
      },
      listar: (limite: number) => {
        chamadas.push(`listar ${limite}`);
        return Promise.resolve([]);
      },
    } as unknown as PreCadastrosService;

    return {
      publico: new PreCadastrosController(servico),
      admin: new PreCadastrosAdminController(servico),
      chamadas,
    };
  }

  it('devolve o token de liberacao no corpo', async () => {
    const { publico } = montar();

    const resposta = await publico.registrar({
      nome: 'Ana Ribeiro Salgado',
      email: 'ana@empresa.com.br',
      telefone: '61990000000',
    });

    expect(resposta).toEqual({ token: 'id.segredo', expiraEm: '2026-01-01' });
  });

  /**
   * `limite` chega da query string, que e texto livre. O `catch` do schema faz
   * um valor absurdo cair no padrao em vez de derrubar a tela do administrador
   * com 400 — e impede que `?limite=999999` vire uma varredura da colecao.
   */
  it.each([
    ['10', 'listar 10'],
    [undefined, 'listar 50'],
    ['nao-e-numero', 'listar 50'],
    ['0', 'listar 50'],
    ['99999', 'listar 50'],
  ])('lista com limite %s', async (recebido, esperado) => {
    const { admin, chamadas } = montar();

    await admin.listar(recebido);

    expect(chamadas).toEqual([esperado]);
  });
});

describe('AutenticacaoController', () => {
  it('aceita o pedido de redefinicao e responde sempre igual', async () => {
    const pedidos: string[] = [];
    const controlador = new AutenticacaoController({
      solicitar: (email: string) => {
        pedidos.push(email);
        return Promise.resolve();
      },
    } as unknown as RedefinicaoSenhaService);

    const conhecido = await controlador.redefinirSenha({
      email: 'ana@escritorio.test',
    });
    const desconhecido = await controlador.redefinirSenha({
      email: 'ninguem@escritorio.test',
    });

    expect(conhecido).toEqual({ aceito: true });
    expect(desconhecido).toEqual(conhecido);
    expect(pedidos).toEqual(['ana@escritorio.test', 'ninguem@escritorio.test']);
  });

  it('devolve o usuario que o guard validou', () => {
    const controlador = new AutenticacaoController(
      {} as unknown as RedefinicaoSenhaService,
    );
    expect(controlador.eu(ADMIN)).toEqual(ADMIN);
  });
});

/* -------------------------------------------------------------------------- */
/* @UsuarioAtual                                                               */
/* -------------------------------------------------------------------------- */

type FabricaDeParametro = (
  dado: unknown,
  contexto: ExecutionContext,
) => UsuarioAutenticado;

/**
 * `createParamDecorator` guarda a fabrica nos metadados da rota. Aplicar o
 * decorador numa classe de teste e ler de volta e a unica forma de exercitar a
 * fabrica sem subir um servidor HTTP inteiro.
 */
function fabricaDeUsuarioAtual(): FabricaDeParametro {
  class Alvo {
    metodo(@UsuarioAtual() _usuario: UsuarioAutenticado): void {}
  }

  const argumentos = Reflect.getMetadata(
    ROUTE_ARGS_METADATA,
    Alvo,
    'metodo',
  ) as Record<string, { factory: FabricaDeParametro }>;

  return argumentos[Object.keys(argumentos)[0]].factory;
}

describe('@UsuarioAtual', () => {
  function contextoCom(usuario?: UsuarioAutenticado): ExecutionContext {
    return {
      switchToHttp: () => ({ getRequest: () => ({ headers: {}, usuario }) }),
    } as unknown as ExecutionContext;
  }

  it('devolve o usuario anexado pelo guard', () => {
    expect(fabricaDeUsuarioAtual()(undefined, contextoCom(ADMIN))).toEqual(
      ADMIN,
    );
  });

  /**
   * Chegar aqui sem usuario significa guard global removido, ou rota `@Publico()`
   * pedindo usuario. Devolver `undefined` empurraria a falha para dentro do
   * servico, onde ela apareceria como `usuario.uid` estourando longe da causa.
   */
  it('lanca quando nao ha usuario, em vez de devolver undefined', () => {
    expect(() => fabricaDeUsuarioAtual()(undefined, contextoCom())).toThrow(
      /sem autenticacao/,
    );
  });
});

/* -------------------------------------------------------------------------- */
/* Etapa 9 — as areas de cliente e de advogado                                 */
/* -------------------------------------------------------------------------- */

/**
 * A Etapa 9 acrescentou tres controladores separados POR PERFIL, e nao um
 * controlador de pedidos com perfis por metodo.
 *
 * A diferenca importa: com `@Perfis` na classe, um endpoint novo em qualquer um
 * dos tres nasce restrito ao perfil daquele arquivo. Num controlador unico, o
 * endpoint novo nasceria aberto aos tres perfis autenticados — e o que nasceria
 * aberto ali e a leitura de pedido alheio.
 */
describe('perfis das areas autenticadas', () => {
  it.each([
    ['cliente', PedidosClienteController, ['cliente']],
    ['advogado', PedidosAdvogadoController, ['advogado']],
    ['disponibilidade', DisponibilidadesController, ['advogado']],
    ['agenda do advogado (Etapa 10)', ReunioesAdvogadoController, ['advogado']],
    ['avisos do advogado (Bloco C)', AvisosAdvogadoController, ['advogado']],
  ])('a area de %s declara o perfil na classe', (_nome, classe, esperado) => {
    expect(reflector.get<readonly Perfil[]>(CHAVE_PERFIS, classe)).toEqual(
      esperado,
    );
  });

  /**
   * O reverso da lista nominal de rotas publicas: nenhuma rota da area
   * autenticada pode se declarar publica. Um `@Publico()` distraido em
   * `PedidosClienteController` abriria os cartoes de todos os clientes.
   */
  it.each([
    ['cliente.listar', PedidosClienteController.prototype.listar],
    ['cliente.obter', PedidosClienteController.prototype.obter],
    ['cliente.anexar', PedidosClienteController.prototype.pedirEnvioDeAnexos],
    [
      'cliente.marcarReuniao (Etapa 10)',
      PedidosClienteController.prototype.marcarReuniao,
    ],
    [
      'cliente.horariosDeReuniao (Etapa 10)',
      PedidosClienteController.prototype.horariosDeReuniao,
    ],
    [
      'cliente.remarcarReuniao (Etapa 10)',
      PedidosClienteController.prototype.remarcarReuniao,
    ],
    [
      'cliente.cancelarReuniao (Etapa 10)',
      PedidosClienteController.prototype.cancelarReuniao,
    ],
    ['advogado.agenda (Etapa 10)', ReunioesAdvogadoController.prototype.agenda],
    [
      'admin.reunioesSemSala (Etapa 10)',
      ReunioesAdminController.prototype.semSala,
    ],
    [
      'admin.cancelarReuniao (Etapa 10)',
      ReunioesAdminController.prototype.cancelar,
    ],
    ['advogado.listar', PedidosAdvogadoController.prototype.listar],
    ['advogado.avisos (Bloco C)', AvisosAdvogadoController.prototype.obter],
    ['advogado.ficha', FichasAdvogadoController.prototype.obter],
    ['cliente.gravarFicha', FichasClienteController.prototype.gravar],
    ['admin.ficha', FichasAdminController.prototype.obter],
    ['admin.atribuir', PedidosAdminController.prototype.atribuir],
    ['clientes.buscar', ClientesAdminController.prototype.buscar],
    ['disponibilidade.publicar', DisponibilidadesController.prototype.publicar],
  ])('%s NAO e publico', (_nome, metodo) => {
    expect(reflector.get(CHAVE_PUBLICO, metodo)).toBeUndefined();
  });

  /*
   * O aviso ativo do advogado (Bloco C) e consultado a cada minuto pelo painel:
   * so leitura. Um `POST` aqui seria um "marcar como lido" fora da transacao
   * que lista as mensagens — a janela que `ObservacoesService` fecha.
   */
  it('os avisos do advogado so tem rota de leitura', () => {
    const metodos = Object.getOwnPropertyNames(
      AvisosAdvogadoController.prototype,
    ).filter((nome) => nome !== 'constructor');

    expect(metodos).toEqual(['obter']);
    expect(
      Reflect.getMetadata(
        METHOD_METADATA,
        AvisosAdvogadoController.prototype.obter,
      ),
    ).toBe(RequestMethod.GET);
  });

  /**
   * A area do cliente nao expoe exclusao de observacao, e a ausencia e a decisao
   * (item 2.3.3): observacao e append-only porque o advogado trabalha a partir
   * do que o cliente escreveu. Decisao que so existe como ausencia ninguem
   * defende numa revisao futura.
   */
  it('nao expoe exclusao nem edicao de observacao', () => {
    const metodos = PedidosClienteController.prototype as unknown as Record<
      string,
      unknown
    >;

    expect(metodos['excluirObservacao']).toBeUndefined();
    expect(metodos['editarObservacao']).toBeUndefined();
  });
});

describe('PedidosClienteController', () => {
  function montar(): {
    controlador: PedidosClienteController;
    chamadas: string[];
  } {
    const chamadas: string[] = [];
    const registrar =
      (nome: string) =>
      (...argumentos: unknown[]): Promise<unknown> => {
        chamadas.push(`${nome} ${argumentos.map(String).join(' ')}`);
        return Promise.resolve([]);
      };

    return {
      controlador: new PedidosClienteController(
        {
          listarDoCliente: registrar('listarDoCliente'),
          obterCartao: registrar('obterCartao'),
        } as unknown as ConsultaPedidosService,
        {
          confirmarEntrega: (alvo: { pedidoId: string }, uid: string) =>
            registrar('confirmar')(alvo.pedidoId, uid),
          pedirRevisao: (alvo: { pedidoId: string }, uid: string) =>
            registrar('revisao')(alvo.pedidoId, uid),
        } as unknown as EntregaveisService,
        {
          listar: registrar('observacoes.listar'),
          registrar: registrar('observacoes.registrar'),
        } as unknown as ObservacoesService,
        {
          listar: registrar('anexos.listar'),
          pedirEnvio: registrar('anexos.pedirEnvio'),
          confirmarEnvio: registrar('anexos.confirmarEnvio'),
        } as unknown as AnexosService,
        {
          linkDoEntregavel: registrar('portao.entregavel'),
          linkDoAnexo: registrar('portao.anexo'),
        } as unknown as PortaoDeArquivos,
        {
          registrar: registrar('termos.registrar'),
        } as unknown as TermosService,
        {
          cancelar: registrar('cancelar'),
        } as unknown as CancelamentoService,
        {
          agendar: registrar('reunioes.agendar'),
        } as unknown as ReunioesService,
        {
          listar: registrar('horarios.listar'),
        } as unknown as HorariosService,
        {
          remarcar: registrar('alteracoes.remarcar'),
        } as unknown as AlteracoesDeReuniaoService,
        {
          cancelar: registrar('reuniao.cancelar'),
        } as unknown as CancelamentoDeReuniaoService,
      ),
      chamadas,
    };
  }

  /**
   * O cancelamento (Etapa 8, ADR-12) tambem usa o uid do token: nenhum cliente
   * cancela o pedido de outro passando o id dele.
   */
  it('cancela usando o uid do token', async () => {
    const { controlador, chamadas } = montar();

    await controlador.cancelar('pedido-1', CLIENTE);

    expect(chamadas).toEqual(['cancelar pedido-1 uid-clara']);
  });

  /**
   * O `clienteId` sai do TOKEN em toda rota — nenhuma delas o aceita no caminho
   * ou na query. Um `GET /pedidos?clienteId=...` funcionaria e seria a forma mais
   * direta de um cliente ler os pedidos de outro; estes testes fixam que o uid
   * usado e sempre o do usuario autenticado.
   */
  it('lista e obtem usando o uid do token', async () => {
    const { controlador, chamadas } = montar();

    await controlador.listar(CLIENTE);
    await controlador.obter('pedido-1', CLIENTE);

    expect(chamadas).toEqual([
      'listarDoCliente uid-clara',
      'obterCartao pedido-1 uid-clara',
    ]);
  });

  /**
   * As acoes do entregavel sao EVENTOS, nao estados de destino: nao existe
   * `PATCH { estado }` neste controlador. E a diferenca entre "mude para
   * entregue" — a transicao manual que o ADR-11 proibe — e "o cliente
   * confirmou".
   */
  it('dispara os dois eventos do cliente pelo uid do token', async () => {
    const { controlador, chamadas } = montar();

    await controlador.confirmar('pedido-1', '001', CLIENTE);
    await controlador.pedirRevisao('pedido-1', '001', CLIENTE);

    expect(chamadas).toEqual([
      'confirmar pedido-1 uid-clara',
      'revisao pedido-1 uid-clara',
    ]);
  });

  it('delega observacoes e anexos com o autor do token', async () => {
    const { controlador, chamadas } = montar();
    const envio = { anexos: [] } as never;

    await controlador.listarObservacoes('pedido-1', CLIENTE);
    await controlador.registrarObservacao('pedido-1', { texto: 'oi' }, CLIENTE);
    await controlador.listarAnexos('pedido-1', CLIENTE);
    await controlador.pedirEnvioDeAnexos('pedido-1', envio, CLIENTE);

    expect(chamadas).toEqual([
      'observacoes.listar pedido-1 [object Object]',
      'observacoes.registrar pedido-1 [object Object] [object Object]',
      'anexos.listar pedido-1 [object Object]',
      'anexos.pedirEnvio pedido-1 [object Object] undefined',
    ]);
  });

  /**
   * O DOWNLOAD PASSA PELO PORTAO, sempre. Nenhuma rota deste controlador emite
   * link por conta propria — e a regra inviolavel 6 depende disso: a checagem de
   * `limpo` vive num lugar so, e o controlador nao e esse lugar.
   */
  it('os dois downloads delegam ao portao', async () => {
    const { controlador, chamadas } = montar();

    await controlador.baixarEntregavel('pedido-1', '001', CLIENTE);
    await controlador.baixarAnexo('pedido-1', 'anexo-1', CLIENTE);

    expect(chamadas).toEqual([
      'portao.entregavel [object Object] [object Object]',
      'portao.anexo [object Object] [object Object]',
    ]);
  });

  /** O aceite de termos e por VERSAO do arquivo, e o uid sai do token. */
  it('registra o aceite com o usuario do token e a versao', async () => {
    const { controlador, chamadas } = montar();

    await controlador.aceitarTermos(
      'pedido-1',
      '001',
      { versaoArquivo: 2 },
      CLIENTE,
    );

    expect(chamadas).toEqual(['termos.registrar [object Object]']);
  });
});

describe('PedidosAdvogadoController', () => {
  function montar(): {
    controlador: PedidosAdvogadoController;
    chamadas: string[];
  } {
    const chamadas: string[] = [];
    const registrar =
      (nome: string) =>
      (...argumentos: unknown[]): Promise<unknown> => {
        chamadas.push(`${nome} ${argumentos.map(String).join(' ')}`);
        return Promise.resolve([]);
      };

    return {
      controlador: new PedidosAdvogadoController(
        {
          listarDoAdvogado: registrar('listarDoAdvogado'),
          obterDemanda: (pedidoId: string, uid: string) => {
            chamadas.push(`obterDemanda ${pedidoId} ${uid}`);
            return Promise.resolve({ cliente: { uid: 'uid-clara' } });
          },
        } as unknown as ConsultaPedidosService,
        {
          iniciarTrabalho: (alvo: { pedidoId: string }, uid: string) =>
            registrar('iniciar')(alvo.pedidoId, uid),
          retomarTrabalho: (alvo: { pedidoId: string }, uid: string) =>
            registrar('retomar')(alvo.pedidoId, uid),
        } as unknown as EntregaveisService,
        {
          listar: registrar('observacoes.listar'),
          registrar: registrar('observacoes.registrar'),
        } as unknown as ObservacoesService,
        { listar: registrar('anexos.listar') } as unknown as AnexosService,
        {
          pedirEnvio: (
            alvo: { pedidoId: string },
            uid: string,
            arquivo: { nome: string },
          ) => registrar('arquivo')(alvo.pedidoId, arquivo.nome, uid),
          confirmarEnvio: (alvo: { pedidoId: string }, uid: string) =>
            registrar('arquivo.confirmar')(alvo.pedidoId, uid),
        } as unknown as UploadDeEntregavelService,
        {
          linkDoEntregavel: registrar('portao.entregavel'),
          linkDoAnexo: registrar('portao.anexo'),
        } as unknown as PortaoDeArquivos,
      ),
      chamadas,
    };
  }

  it('lista e obtem usando o uid do token', async () => {
    const { controlador, chamadas } = montar();

    await controlador.listar(ADVOGADO);
    await controlador.obter('pedido-1', ADVOGADO);

    expect(chamadas).toEqual([
      'listarDoAdvogado uid-ana',
      'obterDemanda pedido-1 uid-ana',
    ]);
  });

  it('dispara os eventos do advogado pelo uid do token', async () => {
    const { controlador, chamadas } = montar();

    await controlador.iniciar('pedido-1', '001', ADVOGADO);
    await controlador.retomar('pedido-1', '001', ADVOGADO);
    await controlador.pedirEnvioDeArquivo(
      'pedido-1',
      '001',
      { nome: 'minuta.pdf', tipo: 'application/pdf', tamanhoBytes: 1000 },
      ADVOGADO,
    );
    await controlador.confirmarArquivo('pedido-1', '001', ADVOGADO);

    expect(chamadas).toEqual([
      'iniciar pedido-1 uid-ana',
      'retomar pedido-1 uid-ana',
      'arquivo pedido-1 minuta.pdf uid-ana',
      'arquivo.confirmar pedido-1 uid-ana',
    ]);
  });

  it('le observacoes e anexos da demanda', async () => {
    const { controlador, chamadas } = montar();

    await controlador.listarObservacoes('pedido-1', ADVOGADO);
    await controlador.registrarObservacao(
      'pedido-1',
      { texto: 'ok' },
      ADVOGADO,
    );
    await controlador.listarAnexos('pedido-1', ADVOGADO);

    expect(chamadas).toHaveLength(3);
  });
});

describe('PedidosAdminController', () => {
  function montar(): {
    controlador: PedidosAdminController;
    chamadas: string[];
  } {
    const chamadas: string[] = [];

    return {
      controlador: new PedidosAdminController({
        listar: (situacao: string) => {
          chamadas.push(`listar ${situacao}`);
          return Promise.resolve([]);
        },
        atribuir: (pedidoId: string, advogadoId: string, admin: string) => {
          chamadas.push(`atribuir ${pedidoId} a ${advogadoId} por ${admin}`);
          return Promise.resolve({});
        },
        remover: (pedidoId: string, admin: string) => {
          chamadas.push(`remover ${pedidoId} por ${admin}`);
          return Promise.resolve({});
        },
      } as unknown as DistribuicaoService),
      chamadas,
    };
  }

  /**
   * O padrao e `nao_distribuidos`, e nao `todos`: a caixa de entrada existe para
   * mostrar o que ainda precisa de acao. Valor desconhecido cai no padrao em vez
   * de derrubar a tela com 400, como em `produtos`.
   */
  it.each([
    ['nao_distribuidos', 'nao_distribuidos'],
    ['distribuidos', 'distribuidos'],
    ['todos', 'todos'],
    [undefined, 'nao_distribuidos'],
    ['inventado', 'nao_distribuidos'],
  ])('lista com situacao %s', async (recebido, esperado) => {
    const { controlador, chamadas } = montar();

    await controlador.listar(recebido);

    expect(chamadas).toEqual([`listar ${esperado}`]);
  });

  /** O autor da distribuicao sai do TOKEN, nunca do corpo: se viesse do corpo, um
   * administrador poderia registrar a distribuicao em nome de outro. */
  it('atribui e remove registrando o administrador autenticado', async () => {
    const { controlador, chamadas } = montar();

    await controlador.atribuir('pedido-1', { advogadoId: 'uid-ana' }, ADMIN);
    await controlador.remover('pedido-1', ADMIN);

    expect(chamadas).toEqual([
      'atribuir pedido-1 a uid-ana por uid-admin',
      'remover pedido-1 por uid-admin',
    ]);
  });
});

describe('ClientesAdminController', () => {
  function montar(): {
    controlador: ClientesAdminController;
    chamadas: string[];
  } {
    const chamadas: string[] = [];

    return {
      controlador: new ClientesAdminController({
        buscar: (filtro: Record<string, unknown>) => {
          chamadas.push(`buscar ${JSON.stringify(filtro)}`);
          return Promise.resolve([]);
        },
        anamneseDe: (uid: string) => {
          chamadas.push(`anamnese ${uid}`);
          return Promise.resolve([]);
        },
      } as unknown as ClientesService),
      chamadas,
    };
  }

  it('passa os dois filtros aparados', async () => {
    const { controlador, chamadas } = montar();

    await controlador.buscar('  ana  ', ' Parecer ');

    expect(chamadas).toEqual(['buscar {"busca":"ana","produto":"Parecer"}']);
  });

  /** Query string e texto livre: termo absurdo deixa de filtrar em vez de
   * derrubar a tela com 400. */
  it('descarta termo longo demais sem estourar', async () => {
    const { controlador, chamadas } = montar();

    await controlador.buscar('a'.repeat(500));

    expect(chamadas).toEqual(['buscar {}']);
  });

  it('le a anamnese pelo uid do caminho', async () => {
    const { controlador, chamadas } = montar();

    await controlador.anamnese('uid-clara');

    expect(chamadas).toEqual(['anamnese uid-clara']);
  });

  /** Nao ha exclusao de cliente: eliminacao de titular e rotina com varredura
   * entre colecoes (arquitetura, secao 13), nao botao numa tabela. */
  it('nao expoe exclusao de cliente', () => {
    const metodos = ClientesAdminController.prototype as unknown as Record<
      string,
      unknown
    >;

    expect(metodos['excluir']).toBeUndefined();
    expect(metodos['remover']).toBeUndefined();
  });
});

describe('DisponibilidadesController', () => {
  function montar(): {
    controlador: DisponibilidadesController;
    chamadas: string[];
  } {
    const chamadas: string[] = [];

    return {
      controlador: new DisponibilidadesController({
        obter: (advogadoId: string, semana?: string) => {
          chamadas.push(`obter ${advogadoId} ${String(semana)}`);
          return Promise.resolve([]);
        },
        obterDoMes: (advogadoId: string, mes: string) => {
          chamadas.push(`mes ${advogadoId} ${mes}`);
          return Promise.resolve([]);
        },
        publicar: (advogadoId: string, corpo: { semana: string }) => {
          chamadas.push(`publicar ${advogadoId} ${corpo.semana}`);
          return Promise.resolve([]);
        },
      } as unknown as DisponibilidadesService),
      chamadas,
    };
  }

  /**
   * `semanas` viaja na resposta para a tela nao repetir a aritmetica de
   * calendario. Duas implementacoes do "que semana e hoje" — uma no servidor, uma
   * no navegador — discordam na noite de domingo, quando o navegador esta em
   * Sao Paulo e o Cloud Run em UTC.
   */
  it('devolve a janela editavel junto da grade', async () => {
    const { controlador, chamadas } = montar();

    const resposta = await controlador.obter(ADVOGADO, '2026-09-07');

    /* Errata do ADR-06 (07/10/2026): da corrente a doze meses a frente. */
    expect(resposta.semanas).toHaveLength(53);
    expect(chamadas).toEqual(['obter uid-ana 2026-09-07']);
  });

  /* O calendario do mes: as semanas inteiras que tocam o mes. */
  it('com mes, pede a grade do mes', async () => {
    const { controlador, chamadas } = montar();

    await controlador.obter(ADVOGADO, undefined, '2026-10');

    expect(chamadas).toEqual(['mes uid-ana 2026-10']);
  });

  it('recusa mes em formato errado, em vez de responder outro', async () => {
    const { controlador } = montar();

    await expect(
      controlador.obter(ADVOGADO, undefined, '2026-13'),
    ).rejects.toThrow(BadRequestException);
  });

  it('sem semana, deixa o servico calcular a corrente', async () => {
    const { controlador, chamadas } = montar();

    await controlador.obter(ADVOGADO);

    expect(chamadas).toEqual(['obter uid-ana undefined']);
  });

  /** O advogado publica a PROPRIA grade: o uid sai do token, e o servico nao tem
   * parametro por onde receber outro. */
  it('publica com o uid do token', async () => {
    const { controlador, chamadas } = montar();

    await controlador.publicar({ semana: '2026-09-07', slots: [] }, ADVOGADO);

    expect(chamadas).toEqual(['publicar uid-ana 2026-09-07']);
  });
});

describe('OutboxController', () => {
  function montar(situacao: ResultadoDoDespacho): {
    controlador: OutboxController;
    chamadas: string[];
  } {
    const chamadas: string[] = [];

    const despachante = {
      despachar: (id: string) => {
        chamadas.push(`despachar ${id}`);
        return Promise.resolve(situacao);
      },
    } as unknown as DespachanteOutbox;

    const varredor = {
      varrer: () => {
        chamadas.push('varrer');
        return Promise.resolve({ pendentes: 2, falhados: 1 });
      },
    } as unknown as VarredorDoOutbox;

    return {
      controlador: new OutboxController(despachante, varredor),
      chamadas,
    };
  }

  /**
   * O STATUS HTTP E O QUE CONTROLA A REENTREGA, e nao detalhe de apresentacao: o
   * Cloud Tasks reentrega o que respondeu erro e conclui o que respondeu 2xx. Um
   * `falhou` respondendo 200 seria uma fila que nunca tenta de novo, com toda a
   * aparencia de um sistema resiliente.
   */
  it('so `falhou` vira erro, para a fila tentar de novo', async () => {
    const { controlador } = montar('falhou');

    await expect(controlador.entregar({ id: 'id-1' })).rejects.toThrow(
      ServiceUnavailableException,
    );
  });

  /**
   * `abandonado` responde 2xx porque o orcamento acabou e insistir nao e o que se
   * quer; `em-andamento` porque outra tarefa esta com o registro, e insistir em
   * cima de quem ja trabalha so gastaria a fila; os outros dois porque nao ha
   * nada a fazer.
   */
  it.each([
    ['entregue'],
    ['abandonado'],
    ['em-andamento'],
    ['ja-entregue'],
    ['inexistente'],
  ] as ResultadoDoDespacho[][])('%s conclui a tarefa', async (situacao) => {
    const { controlador, chamadas } = montar(situacao);

    await expect(controlador.entregar({ id: 'id-1' })).resolves.toEqual({
      situacao,
    });
    expect(chamadas).toEqual(['despachar id-1']);
  });

  it('delega a varredura e devolve o resumo', async () => {
    const { controlador, chamadas } = montar('entregue');

    await expect(controlador.varrer()).resolves.toEqual({
      pendentes: 2,
      falhados: 1,
    });
    expect(chamadas).toEqual(['varrer']);
  });
});

describe('OutboxAdminController', () => {
  function montar(): {
    controlador: OutboxAdminController;
    chamadas: string[];
  } {
    const chamadas: string[] = [];
    const servico = {
      listar: (situacao?: string) => {
        chamadas.push(`listar ${situacao ?? 'todos'}`);
        return Promise.resolve([]);
      },
      reenviar: (id: string, admin: string) => {
        chamadas.push(`reenviar ${id} por ${admin}`);
        return Promise.resolve({ reenviado: true });
      },
    } as unknown as OutboxAdminService;

    return { controlador: new OutboxAdminController(servico), chamadas };
  }

  it('repassa o filtro de situacao', async () => {
    const { controlador, chamadas } = montar();
    await controlador.listar('falhou');
    expect(chamadas).toEqual(['listar falhou']);
  });

  it('lista tudo quando nao ha filtro', async () => {
    const { controlador, chamadas } = montar();
    await controlador.listar();
    expect(chamadas).toEqual(['listar todos']);
  });

  /** Quem reenviou vem do TOKEN, nunca do corpo — e o unico registro de autoria
   * que esta acao tem. */
  it('reenvia atribuindo a autoria ao administrador autenticado', async () => {
    const { controlador, chamadas } = montar();

    await controlador.reenviar('id-1', ADMIN);

    expect(chamadas).toEqual(['reenviar id-1 por uid-admin']);
  });
});

/**
 * A solicitacao de atendimento (pedido do escritorio de 13/12/2026): o cliente
 * envia e le as proprias, o administrador le todas e muda o estado. Nenhuma
 * das duas superficies edita a mensagem nem apaga — a eliminacao e a da LGPD.
 */
describe('Atendimentos*Controller', () => {
  it.each([
    [AtendimentosClienteController, 'cliente'],
    [AtendimentosAdminController, 'admin'],
  ] as const)('%p exige o perfil na classe', (controlador, perfil) => {
    expect(reflector.get<readonly Perfil[]>(CHAVE_PERFIS, controlador)).toEqual(
      [perfil],
    );
  });

  it.each([
    ['cliente.listar', AtendimentosClienteController.prototype.listar],
    ['cliente.solicitar', AtendimentosClienteController.prototype.solicitar],
    ['admin.listar', AtendimentosAdminController.prototype.listar],
    ['admin.mudarEstado', AtendimentosAdminController.prototype.mudarEstado],
  ])('%s NAO e publico nem tarefa interna', (_nome, metodo) => {
    expect(reflector.get(CHAVE_PUBLICO, metodo)).toBeUndefined();
    expect(reflector.get(CHAVE_TAREFA_INTERNA, metodo)).toBeUndefined();
  });

  it('as rotas sao so as quatro, sem edicao nem exclusao', () => {
    const metodosDe = (classe: { prototype: object }): string[] =>
      Object.getOwnPropertyNames(classe.prototype)
        .filter((nome) => nome !== 'constructor')
        .sort();

    expect(metodosDe(AtendimentosClienteController)).toEqual([
      'listar',
      'solicitar',
    ]);
    expect(metodosDe(AtendimentosAdminController)).toEqual([
      'listar',
      'mudarEstado',
    ]);
    for (const metodo of [
      AtendimentosClienteController.prototype.listar,
      AtendimentosAdminController.prototype.listar,
    ]) {
      expect(Reflect.getMetadata(METHOD_METADATA, metodo)).toBe(
        RequestMethod.GET,
      );
    }
  });

  /** Cada envio vira e-mail para cada administrador: a rota tem limite proprio. */
  it('o envio do cliente tem limite apertado', () => {
    expect(
      reflector.get(
        CHAVE_LIMITE,
        AtendimentosClienteController.prototype.solicitar,
      ),
    ).toEqual({ janelaMs: 10 * 60_000, maximo: 5 });
  });

  it('o uid e o e-mail saem do token, e o administrador tambem', async () => {
    const chamadas: unknown[][] = [];
    const servico = {
      doCliente: (...args: unknown[]) => {
        chamadas.push(['doCliente', ...args]);
        return Promise.resolve([]);
      },
      solicitar: (...args: unknown[]) => {
        chamadas.push(['solicitar', ...args]);
        return Promise.resolve({});
      },
      todas: (...args: unknown[]) => {
        chamadas.push(['todas', ...args]);
        return Promise.resolve([]);
      },
      mudarEstado: (...args: unknown[]) => {
        chamadas.push(['mudarEstado', ...args]);
        return Promise.resolve({});
      },
    } as unknown as AtendimentosService;
    const corpo = {
      tipo: 'audiencia' as const,
      mensagem: 'x'.repeat(30),
      telefone: null,
    };

    await new AtendimentosClienteController(servico).listar(CLIENTE);
    await new AtendimentosClienteController(servico).solicitar(corpo, CLIENTE);
    await new AtendimentosAdminController(servico).listar(ADMIN);
    await new AtendimentosAdminController(servico).mudarEstado(
      'a1',
      { estado: 'encerrada' },
      ADMIN,
    );

    expect(chamadas).toEqual([
      ['doCliente', CLIENTE.uid],
      ['solicitar', { uid: CLIENTE.uid, email: CLIENTE.email }, corpo],
      ['todas', ADMIN.uid],
      ['mudarEstado', 'a1', 'encerrada', ADMIN.uid],
    ]);
  });
});
