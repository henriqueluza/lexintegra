import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { FichaDoPedidoLeitura } from 'shared/ficha-do-pedido';
import type { ObservacaoResumo } from 'shared/esquemas/observacao';
import type { DemandaResumo } from 'shared/esquemas/pedido';
import { ApiAdvogadoService } from '../../autenticacao/api-advogado.service';
import { AvisosDoAdvogadoService } from '../../comum/avisos-do-advogado';
import {
  AdvogadoDemandas,
  CONFIRMACAO_DO_ENVIO,
  TEXTO_DA_SITUACAO,
} from './advogado-demandas';

const SOLICITADO = {
  id: '001',
  nome: 'Parecer fundamentado',
  ordem: 1,
  estado: 'solicitado' as const,
  revisoesUsadas: 0,
  temArquivo: false,
  arquivoServivel: false,
  versaoDoArquivo: null,
};

const EM_ELABORACAO = { ...SOLICITADO, estado: 'em_elaboracao' as const };
const EM_REVISAO = { ...SOLICITADO, estado: 'em_revisao' as const };
const ENTREGUE = { ...SOLICITADO, estado: 'entregue' as const };

function demanda(
  id: string,
  entregaveis: DemandaResumo['entregaveis'],
): DemandaResumo {
  return {
    id,
    criadoEm: '2026-09-01T12:00:00.000Z',
    cliente: { uid: 'uid-clara', nome: 'Clara Nunes' },
    entregaveis,
    snapshot: {
      nome: `Produto ${id}`,
      descricao: 'Descricao.',
      precoCentavos: 250_000,
      entregaveis: entregaveis.map((e) => e.nome),
      textosOrientativos: [],
      quantidadeReunioes: 1,
      prazoValidadeReunioesDias: 180,
      intervaloMinimoReunioesDias: 0,
      numeroRevisoesPermitidas: 1,
      parcelas: 1,
    },
  };
}

interface ApiDeTeste {
  demandas: DemandaResumo[];
  ficha: FichaDoPedidoLeitura;
  observacoes: ObservacaoResumo[];
  chamadas: string[];
  tipos: string[];
  erroAoListar: unknown;
  avisos: {
    observacoesNaoVistas: number;
    pedidos: { pedidoId: string; observacoesNaoVistas: number }[];
  };
}

async function montar(opcoes: Partial<ApiDeTeste> = {}): Promise<{
  fixture: ComponentFixture<AdvogadoDemandas>;
  api: ApiDeTeste;
}> {
  const api: ApiDeTeste = {
    demandas: opcoes.demandas ?? [],
    ficha: opcoes.ficha ?? {
      origem: 'nenhuma',
      secoes: [],
      atualizadaEm: null,
    },
    observacoes: opcoes.observacoes ?? [],
    chamadas: [],
    tipos: [],
    erroAoListar: opcoes.erroAoListar ?? null,
    avisos: opcoes.avisos ?? { observacoesNaoVistas: 0, pedidos: [] },
  };

  TestBed.configureTestingModule({
    imports: [AdvogadoDemandas],
    providers: [
      {
        provide: ApiAdvogadoService,
        useValue: {
          listarMinhasDemandas: () => {
            api.chamadas.push('listar');
            return api.erroAoListar === null
              ? Promise.resolve(api.demandas)
              : Promise.reject(api.erroAoListar);
          },
          obterFichaDaDemanda: (id: string) => {
            api.chamadas.push(`ficha ${id}`);
            return Promise.resolve(api.ficha);
          },
          listarObservacoesDaDemanda: (id: string) => {
            api.chamadas.push(`observacoes ${id}`);
            return Promise.resolve(api.observacoes);
          },
          registrarObservacaoNaDemanda: (
            id: string,
            dados: { texto: string },
          ) => {
            api.chamadas.push(`responder ${id}: ${dados.texto}`);
            return Promise.resolve({
              id: 'obs-1',
              texto: dados.texto,
              autorUid: 'uid-ana',
              autorPerfil: 'advogado' as const,
              criadoEm: null,
            });
          },
          iniciarTrabalho: (pedidoId: string, entregavelId: string) => {
            api.chamadas.push(`iniciar ${pedidoId}/${entregavelId}`);
            return Promise.resolve(EM_ELABORACAO);
          },
          retomarTrabalho: (pedidoId: string, entregavelId: string) => {
            api.chamadas.push(`retomar ${pedidoId}/${entregavelId}`);
            return Promise.resolve(EM_ELABORACAO);
          },
          pedirEnvioDeEntregavel: (
            pedidoId: string,
            entregavelId: string,
            arquivo: { nome: string; tipo: string },
          ) => {
            api.chamadas.push(
              `pedirUrl ${pedidoId}/${entregavelId} ${arquivo.nome}`,
            );
            api.tipos.push(arquivo.tipo);
            return Promise.resolve({
              url: 'https://bucket.example/quarentena/e1',
              /* Os cabecalhos assinados: o tipo DECLARADO e a faixa de tamanho. */
              cabecalhos: {
                'Content-Type': arquivo.tipo,
                'x-goog-content-length-range': '1,20971520',
              },
              versao: 1,
              validoPorSegundos: 900,
            });
          },
          confirmarEntregavel: (pedidoId: string, entregavelId: string) => {
            api.chamadas.push(`confirmar ${pedidoId}/${entregavelId}`);
            return Promise.resolve();
          },
          obterAvisos: () => Promise.resolve(api.avisos),
          baixarEntregavel: (pedidoId: string, entregavelId: string) => {
            api.chamadas.push(`download ${pedidoId}/${entregavelId}`);
            return Promise.resolve({
              url: 'https://bucket.example/arquivos/e1',
              validoPorSegundos: 300,
            });
          },
        },
      },
    ],
  });

  /* O aviso ativo, como a shell o deixaria: com a ultima consulta feita. */
  await TestBed.inject(AvisosDoAdvogadoService).atualizar();

  const fixture = TestBed.createComponent(AdvogadoDemandas);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, api };
}

function botaoCom(
  fixture: ComponentFixture<AdvogadoDemandas>,
  texto: string,
): HTMLButtonElement | undefined {
  return [...fixture.nativeElement.querySelectorAll('button')].find(
    (b: HTMLButtonElement) => b.textContent?.includes(texto),
  );
}

describe('AdvogadoDemandas', () => {
  it('carrega as demandas ao abrir', async () => {
    const { api } = await montar({ demandas: [demanda('p1', [SOLICITADO])] });
    expect(api.chamadas).toEqual(['listar']);
  });

  /**
   * Estado vazio LEGITIMO: o advogado ve apenas o que lhe foi distribuido (item
   * 2.6.1). Nenhuma demanda significa que o administrador ainda nao distribuiu —
   * nao que algo falhou. Confundir os dois faria o advogado abrir chamado por uma
   * tela correta.
   */
  it('sem demandas, mostra estado vazio e nao erro', async () => {
    const { fixture } = await montar();

    expect(
      fixture.nativeElement.querySelector('app-estado-vazio'),
    ).toBeTruthy();
    expect(fixture.nativeElement.querySelector('app-mensagem-erro')).toBeNull();
  });

  it('mostra o cliente da demanda', async () => {
    const { fixture } = await montar({
      demandas: [demanda('p1', [SOLICITADO])],
    });

    expect(fixture.nativeElement.textContent).toContain('Clara Nunes');
  });

  describe('acoes do entregavel, conforme o estado', () => {
    it.each([
      ['solicitado', SOLICITADO, 'Iniciar trabalho'],
      ['em_revisao', EM_REVISAO, 'Retomar'],
    ])('em %s oferece %s', async (_nome, entregavel, rotulo) => {
      const { fixture } = await montar({
        demandas: [demanda('p1', [entregavel])],
      });

      expect(botaoCom(fixture, rotulo)).toBeDefined();
    });

    /** Terminal: nao ha acao do advogado sobre entregue (ADR-11). */
    it('em entregue nao oferece acao nenhuma', async () => {
      const { fixture } = await montar({
        demandas: [demanda('p1', [ENTREGUE])],
      });

      expect(botaoCom(fixture, 'Iniciar trabalho')).toBeUndefined();
      expect(botaoCom(fixture, 'Retomar')).toBeUndefined();
    });

    /** O upload so faz sentido com o trabalho em curso. */
    it('so oferece envio de arquivo em elaboracao', async () => {
      const comElaboracao = await montar({
        demandas: [demanda('p1', [EM_ELABORACAO])],
      });
      expect(
        comElaboracao.fixture.nativeElement.querySelector('input[type=file]'),
      ).toBeTruthy();

      TestBed.resetTestingModule();

      const comSolicitado = await montar({
        demandas: [demanda('p1', [SOLICITADO])],
      });
      expect(
        comSolicitado.fixture.nativeElement.querySelector('input[type=file]'),
      ).toBeNull();
    });

    it('inicia o trabalho e recarrega', async () => {
      const { fixture, api } = await montar({
        demandas: [demanda('p1', [SOLICITADO])],
      });

      botaoCom(fixture, 'Iniciar trabalho')?.click();
      await fixture.whenStable();

      expect(api.chamadas).toEqual(['listar', 'iniciar p1/001', 'listar']);
    });
  });

  /**
   * Bloco B do lote de novembro: a ficha DO PEDIDO e as observacoes sao duas
   * secoes separadas. A ficha e so consulta (resposta 3.5 do escritorio).
   */
  describe('ficha do cliente e observacoes', () => {
    /**
     * A ORDEM E A SEGURANCA, do lado do servidor: a rota confere a atribuicao
     * antes de ler a ficha. Aqui verifica-se que a tela so pede cada coisa
     * quando o advogado abre a secao dela — nao no carregamento da lista, o que
     * traria a ficha juridica de todos os clientes de uma vez.
     */
    it('so busca a ficha quando a secao da ficha e aberta', async () => {
      const { fixture, api } = await montar({
        demandas: [demanda('p1', [SOLICITADO])],
      });

      expect(api.chamadas).toEqual(['listar']);

      botaoCom(fixture, 'Ficha do cliente')?.click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(api.chamadas).toEqual(['listar', 'ficha p1']);
      expect(fixture.nativeElement.textContent).toContain('Só para consulta');
      expect(fixture.nativeElement.querySelector('form')).toBeNull();
    });

    it('as observacoes abrem separadas da ficha', async () => {
      const { fixture, api } = await montar({
        demandas: [demanda('p1', [SOLICITADO])],
      });

      botaoCom(fixture, 'Observações')?.click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(api.chamadas).toEqual(['listar', 'observacoes p1']);
      expect(fixture.nativeElement.textContent).not.toContain(
        'Só para consulta',
      );
    });

    /** RENDERIZADOR GENERICO: secoes e pares rotulo/valor vindos do servidor. */
    it('renderiza qualquer secao e par da ficha do pedido', async () => {
      const { fixture } = await montar({
        demandas: [demanda('p1', [SOLICITADO])],
        ficha: {
          origem: 'pedido',
          atualizadaEm: null,
          secoes: [
            {
              titulo: 'Perguntas deste serviço',
              campos: [
                { rotulo: 'Campo que ninguem previu', valor: 'Valor qualquer' },
              ],
            },
          ],
        },
      });

      botaoCom(fixture, 'Ficha do cliente')?.click();
      await fixture.whenStable();
      fixture.detectChanges();

      const texto = fixture.nativeElement.textContent as string;
      expect(texto).toContain('Perguntas deste serviço');
      expect(texto).toContain('Campo que ninguem previu');
      expect(texto).toContain('Valor qualquer');
    });

    it('avisa quando a ficha nao foi preenchida', async () => {
      const { fixture } = await montar({
        demandas: [demanda('p1', [SOLICITADO])],
      });

      botaoCom(fixture, 'Ficha do cliente')?.click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(fixture.nativeElement.textContent).toContain(
        'ainda não preencheu',
      );
    });

    it('pedido antigo mostra a ficha por cliente, e diz de onde ela veio', async () => {
      const { fixture } = await montar({
        demandas: [demanda('p1', [SOLICITADO])],
        ficha: {
          origem: 'anterior',
          atualizadaEm: null,
          secoes: [
            {
              titulo: 'Ficha inicial',
              campos: [{ rotulo: 'Razão social', valor: 'Clinica' }],
            },
          ],
        },
      });

      botaoCom(fixture, 'Ficha do cliente')?.click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(fixture.nativeElement.textContent).toContain(
        'não tem ficha própria',
      );
    });
  });

  it('mostra erro quando a lista falha', async () => {
    const { fixture } = await montar({ erroAoListar: new Error('rede') });
    expect(
      fixture.nativeElement.querySelector('app-mensagem-erro'),
    ).toBeTruthy();
  });

  describe('envio do entregavel e resposta ao cliente', () => {
    async function abrir(
      fixture: ComponentFixture<AdvogadoDemandas>,
    ): Promise<void> {
      botaoCom(fixture, 'Observações')?.click();
      await fixture.whenStable();
      fixture.detectChanges();
    }

    /**
     * PLACEHOLDER DA ETAPA 9: sobe o NOME do arquivo, nao o arquivo. E o segundo
     * fluxo de upload, distinto do anexo do cliente (arquitetura 6.2) — e sem
     * validacao de politica, porque a regra do ADVOGADO ainda nao foi confirmada
     * (0.2, item 6).
     */
    /** Duas fases aqui tambem, e por um caminho separado do anexo do cliente. */
    it('pede a URL, escreve no bucket e confirma', async () => {
      const original = globalThis.fetch;
      const puts: string[] = [];
      globalThis.fetch = ((url: string) => {
        puts.push(String(url));
        return Promise.resolve({ ok: true, status: 200 } as Response);
      }) as unknown as typeof fetch;

      try {
        const { fixture, api } = await montar({
          demandas: [demanda('p1', [EM_ELABORACAO])],
        });

        const entrada = fixture.nativeElement.querySelector(
          'input[type=file]',
        ) as HTMLInputElement;
        const arquivo = new File([''], 'minuta.pdf', {
          type: 'application/pdf',
        });
        Object.defineProperty(entrada, 'files', {
          value: { 0: arquivo, length: 1, item: () => arquivo },
          configurable: true,
        });

        entrada.dispatchEvent(new Event('change'));
        await fixture.whenStable();

        expect(api.chamadas).toContain('pedirUrl p1/001 minuta.pdf');
        expect(puts).toEqual(['https://bucket.example/quarentena/e1']);
        expect(api.chamadas).toContain('confirmar p1/001');
      } finally {
        globalThis.fetch = original;
      }
    });

    /**
     * B2, decisoes.md 3.1: o DOCX que o navegador entrega com `type` vazio. O
     * tipo sai da extensao, e o MESMO vai no pedido e no PUT — e ele que entra
     * na assinatura da URL.
     */
    it('DOCX sem tipo do navegador: deduz pela extensao, no pedido e no PUT', async () => {
      const original = globalThis.fetch;
      const tiposDoPut: string[] = [];
      const faixasDoPut: string[] = [];
      globalThis.fetch = ((_url: string, opcoes: RequestInit) => {
        const cabecalhos = opcoes.headers as Record<string, string>;
        tiposDoPut.push(cabecalhos['Content-Type']);
        faixasDoPut.push(cabecalhos['x-goog-content-length-range']);
        return Promise.resolve({ ok: true, status: 200 } as Response);
      }) as unknown as typeof fetch;

      try {
        const { fixture, api } = await montar({
          demandas: [demanda('p1', [EM_ELABORACAO])],
        });
        const entrada = fixture.nativeElement.querySelector(
          'input[type=file]',
        ) as HTMLInputElement;
        expect(entrada.accept).toContain('.docx');

        const arquivo = new File([''], 'parecer.docx', { type: '' });
        Object.defineProperty(entrada, 'files', {
          value: { 0: arquivo, length: 1, item: () => arquivo },
          configurable: true,
        });
        entrada.dispatchEvent(new Event('change'));
        await fixture.whenStable();

        const docx =
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
        expect(api.tipos).toEqual([docx]);
        expect(tiposDoPut).toEqual([docx]);
        /*
         * A faixa de tamanho tambem e assinada: sem ela no PUT o Cloud Storage
         * recusa, e foi assim que nenhum arquivo subiu em producao ate
         * 19/11/2026.
         */
        expect(faixasDoPut).toEqual(['1,20971520']);
      } finally {
        globalThis.fetch = original;
      }
    });

    /*
     * Bloco C (resposta 4.3): depois do envio, a confirmacao — e ela so afirma
     * o que e verdade. O e-mail ao cliente sai quando a varredura libera o
     * arquivo, nao agora.
     */
    it('confirma o envio sem prometer o que ainda nao aconteceu', async () => {
      const original = globalThis.fetch;
      globalThis.fetch = (() =>
        Promise.resolve({
          ok: true,
          status: 200,
        } as Response)) as unknown as typeof fetch;

      try {
        const { fixture } = await montar({
          demandas: [demanda('p1', [EM_ELABORACAO])],
        });
        const entrada = fixture.nativeElement.querySelector(
          'input[type=file]',
        ) as HTMLInputElement;
        const arquivo = new File([''], 'minuta.pdf', {
          type: 'application/pdf',
        });
        Object.defineProperty(entrada, 'files', {
          value: { 0: arquivo, length: 1, item: () => arquivo },
          configurable: true,
        });

        entrada.dispatchEvent(new Event('change'));
        await fixture.whenStable();
        fixture.detectChanges();

        const status = fixture.nativeElement.querySelector(
          '[role=status].demandas__confirmacao',
        ) as HTMLElement | null;
        expect(status?.textContent?.trim()).toBe(CONFIRMACAO_DO_ENVIO);
        expect(CONFIRMACAO_DO_ENVIO).toContain('Arquivo enviado');
        expect(CONFIRMACAO_DO_ENVIO).not.toContain('notificado');
      } finally {
        globalThis.fetch = original;
      }
    });

    it.each([
      ['em_verificacao', TEXTO_DA_SITUACAO.em_verificacao],
      ['liberado', TEXTO_DA_SITUACAO.liberado],
      ['recusado', TEXTO_DA_SITUACAO.recusado],
    ] as const)(
      'arquivo %s: mostra o estado real da verificacao',
      async (situacao, texto) => {
        const { fixture } = await montar({
          demandas: [
            demanda('p1', [
              {
                ...EM_ELABORACAO,
                temArquivo: true,
                arquivoServivel: situacao === 'liberado',
                versaoDoArquivo: 1,
                situacaoDoArquivo: situacao,
              },
            ]),
          ],
        });

        expect(
          fixture.nativeElement.querySelector('.demandas__situacao')
            ?.textContent,
        ).toContain(texto);
      },
    );

    it('sem arquivo, nao ha linha de situacao', async () => {
      const { fixture } = await montar({
        demandas: [demanda('p1', [EM_ELABORACAO])],
      });

      expect(
        fixture.nativeElement.querySelector('.demandas__situacao'),
      ).toBeNull();
    });

    it('nao chama a API quando nenhum arquivo foi escolhido', async () => {
      const { fixture, api } = await montar({
        demandas: [demanda('p1', [EM_ELABORACAO])],
      });

      const entrada = fixture.nativeElement.querySelector(
        'input[type=file]',
      ) as HTMLInputElement;
      entrada.dispatchEvent(new Event('change'));
      await fixture.whenStable();

      expect(api.chamadas).toEqual(['listar']);
    });

    it('responde ao cliente e mostra a resposta', async () => {
      const { fixture, api } = await montar({
        demandas: [demanda('p1', [SOLICITADO])],
      });
      await abrir(fixture);

      const componente = fixture.componentInstance as unknown as {
        observacao: { setValue: (v: string) => void };
      };
      componente.observacao.setValue('Preparo a minuta ate sexta.');
      fixture.detectChanges();

      const formulario = fixture.nativeElement.querySelector(
        'form',
      ) as HTMLFormElement;
      formulario.dispatchEvent(new Event('submit'));
      await fixture.whenStable();
      fixture.detectChanges();

      expect(api.chamadas).toContain(
        'responder p1: Preparo a minuta ate sexta.',
      );
      expect(fixture.nativeElement.textContent).toContain(
        'Preparo a minuta ate sexta.',
      );
    });

    it('fecha a demanda ao clicar de novo', async () => {
      const { fixture } = await montar({
        demandas: [demanda('p1', [SOLICITADO])],
      });
      await abrir(fixture);
      expect(botaoCom(fixture, 'Ocultar observações')).toBeDefined();

      botaoCom(fixture, 'Ocultar observações')?.click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(botaoCom(fixture, 'Observações')).toBeDefined();
      expect(fixture.nativeElement.querySelector('form')).toBeNull();
    });
  });
});

/*
 * Bloco C (resposta 4.5 de 04/12/2026): o advogado tem ciencia da mensagem do
 * cliente enquanto esta logado, sem e-mail. O cartao da demanda mostra
 * quantas, e abrir as observacoes apaga o numero.
 */
describe('AdvogadoDemandas: mensagens novas do cliente', () => {
  const AVISOS = {
    observacoesNaoVistas: 2,
    pedidos: [{ pedidoId: 'p1', observacoesNaoVistas: 2 }],
  };

  it('mostra no cartao quantas mensagens do cliente esperam', async () => {
    const { fixture } = await montar({
      demandas: [demanda('p1', [SOLICITADO]), demanda('p2', [SOLICITADO])],
      avisos: AVISOS,
    });

    const indicadores = fixture.nativeElement.querySelectorAll(
      '.demandas__novas',
    ) as NodeListOf<HTMLElement>;
    expect(indicadores).toHaveLength(1);
    expect(indicadores[0].textContent).toContain(
      '2 mensagens novas do cliente',
    );
  });

  it('abrir as observacoes apaga o indicador', async () => {
    const { fixture } = await montar({
      demandas: [demanda('p1', [SOLICITADO])],
      avisos: AVISOS,
    });

    botaoCom(fixture, 'Observações')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.demandas__novas')).toBeNull();
    expect(TestBed.inject(AvisosDoAdvogadoService).total()).toBe(0);
  });

  /*
   * Junção dos Blocos B e C: a ficha e as observações viraram seções
   * separadas. Quem zera o aviso no servidor é a leitura das observações, então
   * abrir só a ficha não pode apagar o número na tela.
   */
  it('abrir so a ficha nao apaga o indicador', async () => {
    const { fixture } = await montar({
      demandas: [demanda('p1', [SOLICITADO])],
      avisos: AVISOS,
    });

    botaoCom(fixture, 'Ficha do cliente')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(
      fixture.nativeElement.querySelector('.demandas__novas'),
    ).not.toBeNull();
    expect(TestBed.inject(AvisosDoAdvogadoService).total()).toBe(2);
  });
});
