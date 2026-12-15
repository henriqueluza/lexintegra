import {
  computed,
  DOCUMENT,
  inject,
  Injectable,
  PLATFORM_ID,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import type { AvisosDoAdvogado as Avisos } from 'shared/esquemas/observacao';
import { ApiAdvogadoService } from '../autenticacao/api-advogado.service';

/** Uma consulta por minuto, e so com a aba visivel. */
export const INTERVALO_DOS_AVISOS_MS = 60_000;

const VAZIO: Avisos = { observacoesNaoVistas: 0, pedidos: [] };

/**
 * O aviso ativo do advogado (Bloco C do lote de novembro, resposta 4.5 de
 * 04/12/2026): "desde que a advogada consiga ter ciencia dessa mensagem do
 * cliente enquanto estiver logado". Nenhum e-mail; um numero no menu e no
 * cartao da demanda, atualizado enquanto a aba esta aberta.
 *
 * UMA FONTE SO para o menu (`ShellAutenticada`) e para a lista de demandas: os
 * dois leem os mesmos sinais, e a lista apaga o numero de um pedido assim que
 * o advogado abre as observacoes dele — o servidor zerou na mesma leitura.
 *
 * O RELOGIO SO ANDA COM A ABA VISIVEL. Aba em segundo plano nao consulta nada,
 * e a volta a ela consulta na hora: o custo e de quem esta olhando, nao de quem
 * esqueceu a aba aberta. Nada disto roda em rota publica (regra inviolavel 10):
 * quem liga e a shell autenticada, e so para o perfil de advogado.
 *
 * FALHA NAO APAGA O QUE JA SE SABIA. Uma consulta que cai mantem o ultimo
 * numero e tenta de novo no minuto seguinte; um indicador que some por erro
 * de rede diria "nada novo" sem ser verdade.
 */
@Injectable({ providedIn: 'root' })
export class AvisosDoAdvogadoService {
  private readonly api = inject(ApiAdvogadoService);
  private readonly documento = inject(DOCUMENT);
  private readonly noNavegador = isPlatformBrowser(inject(PLATFORM_ID));

  private readonly estado = signal<Avisos>(VAZIO);
  private relogio: ReturnType<typeof setInterval> | null = null;

  /** Total de mensagens do cliente ainda nao vistas, em todas as demandas. */
  readonly total = computed(() => this.estado().observacoesNaoVistas);

  /** Quantas nao vistas por pedido; o que nao esta aqui e zero. */
  readonly porPedido = computed(
    () =>
      new Map(
        this.estado().pedidos.map((pedido) => [
          pedido.pedidoId,
          pedido.observacoesNaoVistas,
        ]),
      ),
  );

  private readonly aoMudarVisibilidade = (): void => {
    if (this.visivel()) void this.atualizar();
  };

  iniciar(): void {
    if (!this.noNavegador || this.relogio !== null) return;

    void this.atualizar();
    this.relogio = setInterval(() => {
      if (this.visivel()) void this.atualizar();
    }, INTERVALO_DOS_AVISOS_MS);
    this.documento.addEventListener(
      'visibilitychange',
      this.aoMudarVisibilidade,
    );
  }

  parar(): void {
    if (this.relogio !== null) clearInterval(this.relogio);
    this.relogio = null;
    this.documento.removeEventListener(
      'visibilitychange',
      this.aoMudarVisibilidade,
    );
    this.estado.set(VAZIO);
  }

  async atualizar(): Promise<void> {
    try {
      this.estado.set(await this.api.obterAvisos());
    } catch {
      /* Mantem o ultimo numero; o proximo minuto tenta de novo. */
    }
  }

  /**
   * O advogado abriu as observacoes do pedido: o servidor ja zerou o numero
   * na mesma leitura, e a tela acompanha sem esperar o proximo minuto.
   */
  marcarVisto(pedidoId: string): void {
    this.estado.update((atual) => {
      const pedidos = atual.pedidos.filter((p) => p.pedidoId !== pedidoId);
      return {
        pedidos,
        observacoesNaoVistas: pedidos.reduce(
          (soma, p) => soma + p.observacoesNaoVistas,
          0,
        ),
      };
    });
  }

  private visivel(): boolean {
    return this.documento.visibilityState !== 'hidden';
  }
}
