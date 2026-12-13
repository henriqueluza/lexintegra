import { Routes } from '@angular/router';
import { catalogoRoutes } from './catalogo/catalogo.routes';
import { exigirAutenticacao, exigirPerfil } from './autenticacao/guardas';

/**
 * Regra inviolavel 10: rota publica nao chama a API antes do pre-cadastro. E a
 * mitigacao de cold start do Cloud Run (arquitetura, secao 3.1) — quebrar isso
 * derruba a performance da pagina de captacao.
 *
 * As rotas PUBLICAS abaixo continuam sem resolver e sem guard, e `app.routes.spec.ts`
 * verifica isso nominalmente. As rotas autenticadas tem guard de proposito: elas
 * nao sao caminho de captacao, e o guard delas nao dispara HTTP nenhum — le a
 * sessao que o SDK do Firebase ja restaurou.
 */
export const ROTAS_PUBLICAS = [
  '',
  'entrar',
  'recuperar-senha',
  'definir-senha',
  'checkout',
  'cadastro',
  'servicos',
  'carrinho',
  'todas-as-imagens',
  'com-movimento',
  'privacidade',
  'termos',
];

export const routes: Routes = [
  {
    path: 'com-movimento',
    redirectTo: '',
    pathMatch: 'full',
    title: 'LexIntegra',
  },
  /*
   * O catalogo de componentes so existe em desenvolvimento: em producao o
   * angular.json troca `catalogo.routes.ts` por um arquivo que exporta lista
   * vazia, e o empacotador remove o catalogo do pacote publicado.
   */
  ...catalogoRoutes,
  {
    path: 'cadastro',
    loadComponent: () =>
      import('./paginas/cadastro/pagina-cadastro').then(
        (m) => m.PaginaCadastro,
      ),
    title: 'Cadastre-se — LexIntegra',
  },
  {
    path: 'servicos',
    loadComponent: () =>
      import('./paginas/servicos/pagina-servicos').then(
        (m) => m.PaginaServicos,
      ),
    title: 'Serviços — LexIntegra',
  },
  {
    path: 'carrinho',
    loadComponent: () =>
      import('./paginas/carrinho/carrinho').then((m) => m.Carrinho),
    title: 'Seu carrinho — LexIntegra',
  },
  {
    path: 'todas-as-imagens',
    redirectTo: '',
    pathMatch: 'full',
    title: 'LexIntegra',
  },
  {
    path: 'privacidade',
    loadComponent: () => import('./paginas/legal/legal').then((m) => m.Legal),
    title: 'Política de privacidade — LexIntegra',
  },
  {
    path: 'termos',
    loadComponent: () => import('./paginas/legal/legal').then((m) => m.Legal),
    title: 'Termos de uso — LexIntegra',
    data: { termos: true },
  },

  {
    path: '',
    loadComponent: () =>
      import('./paginas/landing/landing').then((m) => m.Landing),
    title: 'LexIntegra',
  },
  {
    path: 'entrar',
    loadComponent: () =>
      import('./paginas/entrar/entrar').then((m) => m.Entrar),
    title: 'Entrar — LexIntegra',
  },
  {
    path: 'recuperar-senha',
    loadComponent: () =>
      import('./paginas/recuperar-senha/recuperar-senha').then(
        (m) => m.RecuperarSenha,
      ),
    title: 'Redefinir senha — LexIntegra',
  },
  /*
   * Etapa 8. Publica e sem guard: a pagina decide o que mostrar pelo estado do
   * navegador (liberacao e carrinho), e nao chama a API ate a pessoa pagar.
   */
  {
    path: 'checkout',
    loadComponent: () =>
      import('./paginas/checkout/checkout').then((m) => m.Checkout),
    title: 'Finalizar compra — LexIntegra',
  },
  {
    path: 'definir-senha',
    loadComponent: () =>
      import('./paginas/definir-senha/definir-senha').then(
        (m) => m.DefinirSenha,
      ),
    title: 'Definir senha — LexIntegra',
  },

  /*
   * Area autenticada. A shell e quem declara `data-direcao="pauta"`, entao tudo
   * abaixo dela troca de direcao visual por heranca de custom property.
   *
   * `canMatch` e nao `canActivate`: com `canMatch`, a rota que nao casa nem
   * carrega o chunk do componente. O ganho nao e de seguranca — o pacote inteiro
   * esta no navegador de qualquer jeito — e sim nao baixar o codigo do painel
   * administrativo para quem nunca vai abri-lo.
   */
  /*
   * AREA DO CLIENTE e AREA DO ADVOGADO sao arvores SEPARADAS desde a Etapa 9.
   *
   * Ate a Etapa 6 `/painel` servia aos dois perfis com uma tela de espera. As
   * areas de verdade nao se parecem: uma tem cartoes de pedido, a outra tem
   * demandas distribuidas e grade de disponibilidade. Um `/painel` compartilhado
   * teria que ramificar por perfil dentro do componente — e ramificacao por
   * perfil dentro de tela e como uma delas acaba mostrando o que a outra deveria.
   */
  {
    path: 'painel',
    canMatch: [exigirAutenticacao, exigirPerfil('cliente')],
    loadComponent: () =>
      import('./shell/shell-autenticada').then((m) => m.ShellAutenticada),
    title: 'Meus pedidos — LexIntegra',
    children: [
      {
        path: '',
        loadComponent: () =>
          import('./paginas/cliente-pedidos/cliente-pedidos').then(
            (m) => m.ClientePedidos,
          ),
        title: 'Meus pedidos — LexIntegra',
      },
      /*
       * Bloco B do lote de novembro: a ficha e POR PEDIDO, e o pedido vai na
       * query (`/painel/ficha?pedido=...`). A tela e uma so para preencher, ver
       * e corrigir; a API diz se a janela esta aberta.
       *
       * QUERY E NAO PARAMETRO DE ROTA: o build pre-renderiza toda rota
       * (`app.routes.server.ts`, ADR-09), e rota com parametro exigiria listar
       * os ids no build — ou cair no `index.html` da home, que a hidratacao
       * nao casaria com esta tela.
       */
      {
        path: 'ficha',
        loadComponent: () =>
          import('./paginas/cliente-ficha/cliente-ficha').then(
            (m) => m.ClienteFicha,
          ),
        title: 'Ficha do pedido — LexIntegra',
      },
      /*
       * Servico fora do catalogo (13/12/2026): mensagem ao escritorio. Fica
       * sob `painel` porque so cliente autenticado envia (regra 10).
       */
      {
        path: 'atendimento',
        loadComponent: () =>
          import('./paginas/cliente-atendimento/cliente-atendimento').then(
            (m) => m.ClienteAtendimento,
          ),
        title: 'Fale com o escritório — LexIntegra',
      },
      /* O endereco da ficha por cliente, para quem o tinha salvo. */
      { path: 'anamnese', redirectTo: '', pathMatch: 'full' },
    ],
  },
  {
    path: 'advogado',
    canMatch: [exigirAutenticacao, exigirPerfil('advogado')],
    loadComponent: () =>
      import('./shell/shell-autenticada').then((m) => m.ShellAutenticada),
    title: 'Minhas demandas — LexIntegra',
    children: [
      {
        path: '',
        redirectTo: 'demandas',
        pathMatch: 'full',
      },
      {
        path: 'demandas',
        loadComponent: () =>
          import('./paginas/advogado-demandas/advogado-demandas').then(
            (m) => m.AdvogadoDemandas,
          ),
        title: 'Minhas demandas — LexIntegra',
      },
      /*
       * 07/10/2026: a grade semanal virou parte da agenda do mes. O endereco
       * antigo continua valendo para quem o tinha salvo.
       */
      {
        path: 'disponibilidade',
        redirectTo: 'agenda',
        pathMatch: 'full',
      },
      /*
       * Etapa 10. A agenda atravessa os pedidos, entao e tela de topo — e o
       * motivo de o CLIENTE nao poder ter uma assim nao se aplica: o advogado
       * nao debita saldo nenhum, e nao ha ambiguidade sobre de qual pedido a
       * reuniao sai (ADR-12, arquitetura 5.4). Ver `app.routes.spec.ts`.
       */
      {
        path: 'agenda',
        loadComponent: () =>
          import('./paginas/advogado-agenda/advogado-agenda').then(
            (m) => m.AdvogadoAgenda,
          ),
        title: 'Minha agenda — LexIntegra',
      },
    ],
  },
  {
    path: 'admin',
    canMatch: [exigirAutenticacao, exigirPerfil('admin')],
    loadComponent: () =>
      import('./shell/shell-autenticada').then((m) => m.ShellAutenticada),
    title: 'Administracao — LexIntegra',
    children: [
      {
        path: '',
        redirectTo: 'advogados',
        pathMatch: 'full',
      },
      {
        path: 'advogados',
        loadComponent: () =>
          import('./paginas/admin-advogados/admin-advogados').then(
            (m) => m.AdminAdvogados,
          ),
        title: 'Advogados — LexIntegra',
      },
      {
        path: 'produtos',
        loadComponent: () =>
          import('./paginas/admin-produtos/admin-produtos').then(
            (m) => m.AdminProdutos,
          ),
        title: 'Produtos — LexIntegra',
      },
      {
        path: 'distribuicao',
        loadComponent: () =>
          import('./paginas/admin-distribuicao/admin-distribuicao').then(
            (m) => m.AdminDistribuicao,
          ),
        title: 'Distribuicao — LexIntegra',
      },
      {
        path: 'atendimentos',
        loadComponent: () =>
          import('./paginas/admin-atendimentos/admin-atendimentos').then(
            (m) => m.AdminAtendimentos,
          ),
        title: 'Atendimentos — LexIntegra',
      },
      {
        path: 'andamento',
        loadComponent: () =>
          import('./paginas/admin-andamento/admin-andamento').then(
            (m) => m.AdminAndamento,
          ),
        title: 'Andamento — LexIntegra',
      },
      {
        path: 'clientes',
        loadComponent: () =>
          import('./paginas/admin-clientes/admin-clientes').then(
            (m) => m.AdminClientes,
          ),
        title: 'Clientes — LexIntegra',
      },
      {
        path: 'estornos',
        loadComponent: () =>
          import('./paginas/admin-estornos/admin-estornos').then(
            (m) => m.AdminEstornos,
          ),
        title: 'Estornos — LexIntegra',
      },
      {
        path: 'contestacoes',
        loadComponent: () =>
          import('./paginas/admin-contestacoes/admin-contestacoes').then(
            (m) => m.AdminContestacoes,
          ),
        title: 'Contestações — LexIntegra',
      },
      {
        path: 'pagamentos',
        loadComponent: () =>
          import('./paginas/admin-pagamentos/admin-pagamentos').then(
            (m) => m.AdminPagamentos,
          ),
        title: 'Pagamentos com problema — LexIntegra',
      },
      {
        path: 'administradores',
        loadComponent: () =>
          import('./paginas/admin-administradores/admin-administradores').then(
            (m) => m.AdminAdministradores,
          ),
        title: 'Administradores — LexIntegra',
      },
      {
        path: 'entregas',
        loadComponent: () =>
          import('./paginas/admin-entregas/admin-entregas').then(
            (m) => m.AdminEntregas,
          ),
        title: 'Entregas — LexIntegra',
      },
      /* Etapa 10, arquitetura 7.2: a fila de reunioes sem sala. */
      {
        path: 'reunioes',
        loadComponent: () =>
          import('./paginas/admin-reunioes/admin-reunioes').then(
            (m) => m.AdminReunioes,
          ),
        title: 'Reunioes sem sala — LexIntegra',
      },
    ],
  },

  {
    path: '**',
    loadComponent: () =>
      import('./paginas/nao-encontrado/nao-encontrado').then(
        (m) => m.NaoEncontrado,
      ),
    title: 'Pagina nao encontrada — LexIntegra',
  },
];
