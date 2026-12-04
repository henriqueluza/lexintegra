import { CONTAS, entrar, expect, test } from '../jornadas/pilha';

/**
 * Regressao visual dos PAINEIS autenticados (Etapa 12).
 *
 * Roda sobre a pilha, e nao com a API mockada, porque a alternativa e pior: um
 * jogo de respostas escritas a mao aqui envelheceria em silencio, e a imagem de
 * referencia passaria a defender uma tela que a API nao produz mais. Com a
 * semente, o que se captura e o que o desenvolvedor ve em `pnpm dev`.
 *
 * O PRECO DISSO E O TEMPO: cada teste limpa e semeia o banco (fixture de
 * `pilha.ts`), e as capturas rodam em tres larguras. E o preco certo — baseline
 * de painel so vale se o conteudo for previsivel.
 *
 * O RELOGIO E FIXO NOS TRES LADOS desde a Etapa 10 — servidor, navegador e
 * semente —, e e isso que permitiu `advogado/disponibilidade` ENTRAR. Ela ficava
 * de fora porque a grade e calculada a partir da semana corrente
 * (`packages/shared/src/semana.ts`) e a imagem mudaria toda segunda; um baseline
 * que precisa ser regravado por calendario treina a equipe a regravar sem olhar,
 * que e como uma suite de regressao visual morre. Com o relogio parado a semana
 * e sempre a mesma, e o motivo da exclusao deixou de existir. A agenda do
 * advogado e o painel de reunioes do administrador entram pela mesma porta.
 *
 * A AGENDA E O PAINEL DE REUNIOES ENTRAM VAZIOS, e isso e deliberado: a semente
 * publica a grade do advogado mas nao marca reuniao nenhuma — marcar e um ato do
 * cliente, e faze-lo a mao aqui exigiria escrever o documento da reuniao, a
 * reserva do slot e o contador do pedido de forma coerente, uma quarta forma
 * escrita a mao que divergiria dos servicos (ver o cabecalho da semente). O que
 * essas duas referencias defendem e o ESTADO VAZIO, que e um estado desenhado; a
 * tabela cheia esta coberta pela jornada autenticada e pelas suites de unidade.
 * A grade da disponibilidade, essa sim, sai cheia — e e a tela que mais ganhou
 * com o relogio parado.
 *
 * A FICHA E DO PEDIDO desde o Bloco B do lote de novembro (antes era
 * `painel/anamnese`, uma por cliente). A captura e a do pedido que ainda esta
 * na fila (`clara-parecer`): a ficha aberta, sem resposta propria, com a parte
 * fixa pre-preenchida pela ficha por cliente que a semente grava. As
 * referencias `cliente-anamnese-*.png` ficaram orfas, e quem as remove e o
 * Henrique (nao se regrava referencia por sessao de agente).
 */
const TELAS = [
  { nome: 'cliente-pedidos', rota: '/painel', conta: CONTAS.cliente },
  {
    nome: 'cliente-ficha',
    rota: '/painel/ficha?pedido=clara-parecer',
    conta: CONTAS.cliente,
  },
  {
    nome: 'advogado-demandas',
    rota: '/advogado/demandas',
    conta: CONTAS.advogado,
  },
  /* Desde 07/10/2026 a agenda do mes inclui a antiga disponibilidade. */
  { nome: 'advogado-agenda', rota: '/advogado/agenda', conta: CONTAS.advogado },
  { nome: 'admin-advogados', rota: '/admin/advogados', conta: CONTAS.admin },
  { nome: 'admin-produtos', rota: '/admin/produtos', conta: CONTAS.admin },
  {
    nome: 'admin-distribuicao',
    rota: '/admin/distribuicao',
    conta: CONTAS.admin,
  },
  { nome: 'admin-clientes', rota: '/admin/clientes', conta: CONTAS.admin },
  { nome: 'admin-estornos', rota: '/admin/estornos', conta: CONTAS.admin },
  { nome: 'admin-entregas', rota: '/admin/entregas', conta: CONTAS.admin },
  { nome: 'admin-reunioes', rota: '/admin/reunioes', conta: CONTAS.admin },
  /* B2: as tres telas administrativas novas (5.4, 4.2 e 5.5). */
  {
    nome: 'admin-contestacoes',
    rota: '/admin/contestacoes',
    conta: CONTAS.admin,
  },
  {
    nome: 'admin-pagamentos',
    rota: '/admin/pagamentos',
    conta: CONTAS.admin,
  },
  {
    nome: 'admin-administradores',
    rota: '/admin/administradores',
    conta: CONTAS.admin,
  },
] as const;

test.describe('regressao visual dos paineis', () => {
  for (const tela of TELAS) {
    test(tela.nome, async ({ page }) => {
      await entrar(page, tela.conta);
      await page.goto(tela.rota);

      // Sem isto a captura pode sair no meio do carregamento da lista.
      await expect(page.getByRole('heading').first()).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(
        () =>
          new Promise((resolve) => requestAnimationFrame(() => resolve(null))),
      );

      await expect(page).toHaveScreenshot(`${tela.nome}.png`, {
        fullPage: true,
      });
    });
  }

  /**
   * O CARTAO COM O AGENDAMENTO FORA DO AR — que e o estado de PRODUCAO enquanto
   * a integracao com o Teams nao existir (`REUNIOES_MODO=desligado`).
   *
   * POR QUE ESTE TESTE INTERCEPTA, sendo que a suite inteira existe para NAO
   * interceptar. O modo e configuracao do processo da API, e o `webServer` desta
   * config e um so para a execucao inteira: subir a API em `desligado` apagaria
   * o agendamento de todas as outras telas e derrubaria a jornada, que precisa
   * marcar de verdade. Um segundo servidor so para uma captura custaria mais do
   * que defende.
   *
   * E A INTERCEPCAO E MINIMA DE PROPOSITO: ela pega a resposta REAL do servidor
   * e vira UM booleano, exatamente o que a configuracao de producao viraria.
   * Nao ha jogo de respostas escrito a mao — que e o que a suite recusa, porque
   * envelhece em silencio —, entao qualquer mudanca na forma do cartao continua
   * chegando aqui inteira.
   */
  test('cliente-pedidos-sem-agendamento', async ({ page }) => {
    await entrar(page, CONTAS.cliente);

    await page.route('**/api/pedidos', async (rota) => {
      const resposta = await rota.fetch();
      const cartoes = (await resposta.json()) as Record<string, unknown>[];

      await rota.fulfill({
        response: resposta,
        json: cartoes.map((cartao) => ({
          ...cartao,
          agendamentoDisponivel: false,
        })),
      });
    });

    await page.goto('/painel');

    await expect(page.getByRole('heading').first()).toBeVisible();
    await expect(
      page.getByText(/ainda não está disponível/).first(),
    ).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(
      () =>
        new Promise((resolve) => requestAnimationFrame(() => resolve(null))),
    );

    await expect(page).toHaveScreenshot('cliente-pedidos-sem-agendamento.png', {
      fullPage: true,
    });
  });

  /**
   * PEDIDO SEM REUNIAO (lote de novembro de 2026, ajuste 9): servico avulso, ou
   * plano que nao inclui reuniao. O cartao perde o bloco de reunioes inteiro e o
   * painel "Proximas reunioes" some. A captura abre tambem "Sobre este servico",
   * a descricao detalhada congelada no pedido (ajuste 1).
   *
   * Como no teste acima, so um campo da resposta REAL e trocado: a semente nao
   * tem pedido sem reuniao, e o resto do cartao continua vindo da API.
   */
  test('cliente-pedidos-sem-reuniao', async ({ page }) => {
    await entrar(page, CONTAS.cliente);

    await page.route('**/api/pedidos', async (rota) => {
      const resposta = await rota.fetch();
      const cartoes = (await resposta.json()) as {
        snapshot: Record<string, unknown>;
      }[];

      await rota.fulfill({
        response: resposta,
        json: cartoes.map((cartao) => ({
          ...cartao,
          snapshot: { ...cartao.snapshot, quantidadeReunioes: 0 },
          reunioes: [],
          saldoDeReunioes: 0,
        })),
      });
    });

    await page.goto('/painel');

    await expect(page.getByRole('heading').first()).toBeVisible();
    await expect(page.getByText('Próximas reuniões')).toHaveCount(0);
    const sobre = page
      .getByRole('button', { name: 'Sobre este serviço' })
      .first();
    /*
     * So um clique que a tela ja hidratada recebeu abre a secao. O clique so
     * se repete enquanto ela estiver fechada: um segundo clique a fecharia.
     */
    await expect(async () => {
      if ((await sobre.getAttribute('aria-expanded')) !== 'true') {
        await sobre.click();
      }
      await expect(sobre).toHaveAttribute('aria-expanded', 'true', {
        timeout: 1_000,
      });
    }).toPass({ timeout: 15_000 });
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(
      () =>
        new Promise((resolve) => requestAnimationFrame(() => resolve(null))),
    );

    await expect(page).toHaveScreenshot('cliente-pedidos-sem-reuniao.png', {
      fullPage: true,
    });
  });

  /**
   * O FORMULARIO DE PRODUTO EM "SERVICO AVULSO" (ajustes 9 e 11): os tres
   * campos de reuniao ficam atras de "Inclui reuniao", e desde 04/12/2026 as
   * parcelas continuam visiveis (avulso tambem parcela). A captura de `admin-produtos` acima e a do formulario
   * antes de escolher o tipo.
   */
  test('admin-produtos-avulso', async ({ page }) => {
    await entrar(page, CONTAS.admin);
    await page.goto('/admin/produtos');

    await expect(page.getByRole('heading').first()).toBeVisible();
    /*
     * Antes da hidratacao o clique no radio nao muda o estado do formulario
     * (mesmo motivo de `e2e/hidratacao.ts`): repete ate a tela responder.
     */
    await expect(async () => {
      await page.getByLabel('Serviço avulso').check({ timeout: 1_000 });
      await expect(page.getByLabel('Inclui reunião')).toBeVisible({
        timeout: 500,
      });
    }).toPass({ timeout: 15_000 });
    await expect(page.getByLabel(/Parcelas/)).toHaveCount(1);
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(
      () =>
        new Promise((resolve) => requestAnimationFrame(() => resolve(null))),
    );

    await expect(page).toHaveScreenshot('admin-produtos-avulso.png', {
      fullPage: true,
    });
  });

  /**
   * O ANDAMENTO COM UMA LINHA PARADA, E COM O TEMPO FIXO.
   *
   * A tela conta dias a partir de `geradoEm` e das datas dos entregaveis; a
   * semente carimba as datas com o relogio da pilha, e a imagem so seria estavel
   * se esse relogio nunca andasse. Em vez de depender disso, a intercepcao pega a
   * resposta REAL (a forma da API continua chegando inteira) e fixa so os campos
   * de TEMPO: `geradoEm` e os instantes de cada entregavel e de cada pedido. O
   * primeiro pedido DISTRIBUIDO recua para 19 dias antes, de modo que haja ao
   * menos uma linha "Parada" com o limite padrao de sete.
   */
  test('admin-andamento', async ({ page }) => {
    await entrar(page, CONTAS.admin);

    const AGORA = '2026-11-20T12:00:00.000Z';
    const ANTIGO = '2026-11-01T12:00:00.000Z';
    const RECENTE = '2026-11-18T12:00:00.000Z';

    await page.route('**/api/admin/andamento', async (rota) => {
      const resposta = await rota.fetch();
      /* Resposta de erro passa como veio: a tela mostra a falha, e o teste a ve. */
      if (resposta.status() !== 200) {
        await rota.fulfill({ response: resposta });
        return;
      }
      const corpo = (await resposta.json()) as {
        pedidos: {
          advogadoId: string | null;
          atribuidoEm: string | null;
          criadoEm: string | null;
          entregaveis: Record<string, unknown>[];
        }[];
      };
      /*
       * "Parado" e so a vez do ADVOGADO: quem recua no tempo e o primeiro pedido
       * ja distribuido, e nao o primeiro da lista, que na semente esta na fila.
       */
      const parado = corpo.pedidos.findIndex(
        (pedido) => pedido.advogadoId !== null,
      );

      await rota.fulfill({
        response: resposta,
        json: {
          ...corpo,
          geradoEm: AGORA,
          pedidos: corpo.pedidos.map((pedido, i) => {
            const quando = i === parado ? ANTIGO : RECENTE;
            return {
              ...pedido,
              criadoEm: quando,
              atribuidoEm: pedido.atribuidoEm === null ? null : quando,
              entregaveis: pedido.entregaveis.map((entregavel) => ({
                ...entregavel,
                estadoDesde: quando,
                arquivoEnviadoEm:
                  entregavel['arquivoEnviadoEm'] === null ? null : quando,
              })),
            };
          }),
        },
      });
    });

    await page.goto('/admin/andamento');

    await expect(
      page.getByRole('heading', { level: 1, name: 'Andamento' }),
    ).toBeVisible();
    await expect(
      page.getByText('Parado', { exact: true }).first(),
    ).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(
      () =>
        new Promise((resolve) => requestAnimationFrame(() => resolve(null))),
    );

    await expect(page).toHaveScreenshot('admin-andamento.png', {
      fullPage: true,
    });
  });
});
