/**
 * Analise de mutacao dos alvos PUROS (arquitetura, secao 10).
 *
 * "Rodar Stryker no projeto inteiro e caro em tempo de CI e produz ruido. Os
 * alvos que valem: cálculo de saldo e intervalo de reuniões, validação de
 * transição de status, verificação de assinatura do webhook e as regras de
 * autorização." Deste lado ficam os dois primeiros que ja existem: a maquina de
 * estados do entregavel e a elegibilidade de cancelamento e estorno.
 *
 * POR QUE UMA CONFIGURACAO AQUI E OUTRA EM `apps/api`, e nao uma so na raiz:
 * `jest --findRelatedTests` devolve VAZIO para arquivo fora do `rootDir`. Mutar
 * `packages/shared` a partir da configuracao da API rodaria zero teste por
 * mutante e reportaria tudo como sobrevivente — uma suite de mutacao que aprova
 * qualquer coisa e pior que nenhuma. E nada em `apps/api` importa
 * `estado-entregavel`: quem mata esses mutantes e a suite deste pacote.
 *
 * `inPlace: true` PORQUE O SANDBOX QUEBRA AQUI. O Stryker copia o projeto para um
 * diretorio temporario, e sob pnpm as dependencias reais ficam em
 * `<pacote>/node_modules`, que a copia nao leva. No lugar, a resolucao e
 * exatamente a de `pnpm test`. O preco e que um `kill -9` no meio deixa arquivo
 * mutado na arvore — por isso `pnpm mutacao` confere `git status` no fim.
 */
export default {
  packageManager: 'pnpm',
  testRunner: 'jest',

  /*
   * O PLUGIN E DECLARADO, e nao descoberto. Sob pnpm, `@stryker-mutator/core`
   * mora em `.pnpm/...` e a varredura automatica dele nao enxerga o
   * `node_modules` deste pacote — o sintoma e "no TestRunner plugins were
   * loaded" com o plugin instalado ali do lado.
   */
  plugins: ['@stryker-mutator/jest-runner'],
  inPlace: true,
  reporters: ['clear-text', 'progress', 'html', 'json'],

  jest: {
    projectType: 'custom',
    configFile: 'jest.config.mjs',
    enableFindRelatedTests: true,
  },

  /*
   * O Stryker cria o processo do executor, entao a variavel dos scripts do
   * package.json nao chega ate la — sem isto, ESM nao roda.
   */
  testRunnerNodeArgs: ['--experimental-vm-modules'],

  mutate: [
    'src/estado-entregavel.ts',
    'src/situacao-pedido.ts',
    'src/perfil.ts',
    /*
     * Etapa 10. E o "calculo de saldo e intervalo de reunioes" que a
     * arquitetura, secao 10, lista como alvo desde o comeco — e que o
     * comentario de `apps/api/stryker.config.mjs` reservava como "uma linha
     * nesta lista". As bordas sao de milissegundo (24h, 24h menos 1 ms,
     * intervalo exatamente igual ao minimo), que e onde um `>=` virado em `>`
     * nao quebra nenhum teste obvio.
     */
    'src/regras-reuniao.ts',
    'src/estado-reuniao.ts',
    /*
     * A conta de parcela que o catalogo e o checkout exibem. O resto na primeira
     * parcela e a soma batendo com o total sao regra de dinheiro: um `-` virado
     * em `+` mostraria ao cliente uma parcela que ninguem cobra.
     */
    'src/parcelamento.ts',
    /*
     * Lote de novembro de 2026. Quantas vezes cada produto parcela e o teto que
     * vai ao gateway: um `<` virado em `<=` aqui faz o carrinho misto parcelar
     * mais do que o item mais restrito permite, sem nenhuma tela quebrar.
     *
     * Medido em 19/11/2026, antes da resposta do escritorio de 04/12/2026 (que
     * tirou o tipo da conta das parcelas): 49 de 50. O sobrevivente e EQUIVALENTE — em
     * `parcelasAnunciadas`, `parcelas >= 1` virado em `> 1` devolve 1 nos dois
     * codigos quando `parcelas` e 1.
     */
    'src/tipo-cobranca.ts',
    /*
     * Lote de novembro, ajuste 5. De quem e a vez e ha quantos dias: e o numero
     * com que o administrador cobra um advogado. As bordas sao de milissegundo
     * (arquivo enviado antes ou depois da retomada, o dia que vira) e de ordem
     * (o arquivo esperando o cliente vem antes da falta de advogado).
     */
    'src/andamento.ts',
  ],

  /*
   * MEDIDO, e nao chutado. A primeira corrida deu 98.46% (64 mutantes mortos, um
   * sobrevivente equivalente em `ehPerfil`, documentado la); a Etapa 10 deu
   * 98.15% com `regras-reuniao.ts` e `estado-reuniao.ts` dentro (212 de 216).
   * `break` e o piso observado menos dois pontos, a mesma folga que os limiares
   * de cobertura usam: apertar ate 98 faria um refactor legitimo quebrar a
   * build. Subir este numero e decisao deliberada, nunca automatica.
   *
   * OS TRES SOBREVIVENTES DE `regras-reuniao.ts` SAO REAIS, e ficam. Todos sao a
   * mesma guarda — `inicioMs !== null &&`, que fecha a regra quando o instante
   * gravado e ilegivel — trocada por `true`. Com a guarda solta, `null` entra na
   * aritmetica e vira zero, e o unico input que distingue os dois codigos e um
   * `agora` NEGATIVO: um instante anterior a 1970. Escrever esse teste nao
   * defenderia nada que possa acontecer; defenderia o numero. A analise de
   * mutacao e boa em apontar onde olhar, e esta e uma das vezes em que a
   * resposta certa e olhar e nao mexer — como o sobrevivente de `ehPerfil`.
   *
   * Os cinco sobreviventes ARITMETICOS que a primeira corrida da Etapa 10 achou
   * nas duas constantes de 24 horas foram mortos, e valiam: todo teste de borda
   * monta o instante a partir da propria constante, entao a suite inteira
   * continuava verde com a janela valendo 24 SEGUNDOS. O valor passou a ser
   * afirmado uma vez, em milissegundos, contra o que o ADR-12 diz em portugues.
   */
  /*
   * LOTE DE NOVEMBRO, com `tipo-cobranca.ts` e `andamento.ts` dentro: 97.57%
   * (482 de 494), medido em 22/11/2026 com os blocos juntos. Sozinho, o bloco
   * de `andamento.ts` media 97.47% (423 de 434) em 20/11/2026. A primeira
   * corrida dele deu 97.00% e achou dois sobreviventes REAIS no
   * resumo, mortos com um segundo pedido preso a advogado suspenso — com um so,
   * contar o pedido errado dava o mesmo numero. Os seis que ficam em
   * `andamento.ts` sao a mesma familia dos de `regras-reuniao.ts`: guardas de
   * `null` que a aritmetica do JavaScript ja resolve do mesmo jeito (`null > x`
   * e falso, `Date.parse(null)` e `NaN`, `suspensos.has(null)` e falso), e um
   * `>` contra `>=` entre dois instantes IGUAIS, onde as duas respostas sao o
   * mesmo instante. Nenhum input possivel distingue os codigos; os testes que os
   * matariam defenderiam o numero.
   */
  thresholds: { high: 95, low: 85, break: 96 },

  tempDirName: 'node_modules/.stryker-tmp',
  htmlReporter: { fileName: '../../reports/mutacao-shared.html' },
  jsonReporter: { fileName: '../../reports/mutacao-shared.json' },
};
