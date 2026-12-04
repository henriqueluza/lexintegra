import { TestBed } from '@angular/core/testing';
import type { AvisosDoAdvogado } from 'shared/esquemas/observacao';
import { ApiAdvogadoService } from '../autenticacao/api-advogado.service';
import {
  AvisosDoAdvogadoService,
  INTERVALO_DOS_AVISOS_MS,
} from './avisos-do-advogado';

const DOIS: AvisosDoAdvogado = {
  observacoesNaoVistas: 3,
  pedidos: [
    { pedidoId: 'p1', observacoesNaoVistas: 2 },
    { pedidoId: 'p2', observacoesNaoVistas: 1 },
  ],
};

function montar(respostas: (AvisosDoAdvogado | Error)[]): {
  avisos: AvisosDoAdvogadoService;
  chamadas: () => number;
} {
  let chamadas = 0;
  TestBed.configureTestingModule({
    providers: [
      {
        provide: ApiAdvogadoService,
        useValue: {
          obterAvisos: () => {
            const resposta =
              respostas[Math.min(chamadas, respostas.length - 1)];
            chamadas += 1;
            return resposta instanceof Error
              ? Promise.reject(resposta)
              : Promise.resolve(resposta);
          },
        },
      },
    ],
  });
  return {
    avisos: TestBed.inject(AvisosDoAdvogadoService),
    chamadas: () => chamadas,
  };
}

function definirVisibilidade(estado: 'visible' | 'hidden'): void {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => estado,
  });
}

/*
 * Bloco C (resposta 4.5 de 04/12/2026): o advogado tem ciencia da mensagem do
 * cliente enquanto esta logado — sem e-mail. Uma consulta por minuto, so com a
 * aba visivel.
 */
describe('AvisosDoAdvogadoService', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    definirVisibilidade('visible');
  });

  afterEach(() => {
    TestBed.inject(AvisosDoAdvogadoService).parar();
    jest.useRealTimers();
  });

  it('consulta ao iniciar e expoe o total e o numero por pedido', async () => {
    const { avisos } = montar([DOIS]);

    avisos.iniciar();
    await jest.advanceTimersByTimeAsync(0);

    expect(avisos.total()).toBe(3);
    expect(avisos.porPedido().get('p1')).toBe(2);
    expect(avisos.porPedido().get('p9')).toBeUndefined();
  });

  it('consulta de novo a cada minuto com a aba visivel', async () => {
    const { avisos, chamadas } = montar([DOIS]);

    avisos.iniciar();
    await jest.advanceTimersByTimeAsync(INTERVALO_DOS_AVISOS_MS * 2);

    expect(chamadas()).toBe(3);
  });

  it('com a aba escondida, o relogio nao consulta', async () => {
    const { avisos, chamadas } = montar([DOIS]);
    avisos.iniciar();
    await jest.advanceTimersByTimeAsync(0);

    definirVisibilidade('hidden');
    await jest.advanceTimersByTimeAsync(INTERVALO_DOS_AVISOS_MS * 3);

    expect(chamadas()).toBe(1);
  });

  it('a volta para a aba consulta na hora', async () => {
    const { avisos, chamadas } = montar([DOIS]);
    avisos.iniciar();
    await jest.advanceTimersByTimeAsync(0);
    definirVisibilidade('hidden');
    document.dispatchEvent(new Event('visibilitychange'));

    definirVisibilidade('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await jest.advanceTimersByTimeAsync(0);

    expect(chamadas()).toBe(2);
  });

  it('iniciar duas vezes nao cria dois relogios', async () => {
    const { avisos, chamadas } = montar([DOIS]);

    avisos.iniciar();
    avisos.iniciar();
    await jest.advanceTimersByTimeAsync(INTERVALO_DOS_AVISOS_MS);

    expect(chamadas()).toBe(2);
  });

  it('parar desliga o relogio e apaga o numero', async () => {
    const { avisos, chamadas } = montar([DOIS]);
    avisos.iniciar();
    await jest.advanceTimersByTimeAsync(0);

    avisos.parar();
    await jest.advanceTimersByTimeAsync(INTERVALO_DOS_AVISOS_MS * 2);

    expect(chamadas()).toBe(1);
    expect(avisos.total()).toBe(0);
  });

  /* Um indicador que some por erro de rede diria "nada novo" sem ser verdade. */
  it('a consulta que falha mantem o ultimo numero', async () => {
    const { avisos } = montar([DOIS, new Error('rede')]);
    avisos.iniciar();
    await jest.advanceTimersByTimeAsync(0);

    await jest.advanceTimersByTimeAsync(INTERVALO_DOS_AVISOS_MS);

    expect(avisos.total()).toBe(3);
  });

  it('abrir as observacoes de um pedido apaga o numero dele na hora', async () => {
    const { avisos } = montar([DOIS]);
    avisos.iniciar();
    await jest.advanceTimersByTimeAsync(0);

    avisos.marcarVisto('p1');

    expect(avisos.total()).toBe(1);
    expect(avisos.porPedido().get('p1')).toBeUndefined();
  });
});
