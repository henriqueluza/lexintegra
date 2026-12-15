import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import type { PedidoParaDistribuir } from 'shared/esquemas/pedido';
import type { FichaDoPedidoLeitura } from 'shared/ficha-do-pedido';
import { ApiDistribuicaoService } from '../../autenticacao/api-distribuicao.service';
import { FichaLeitura } from '../../comum/ficha-leitura/ficha-leitura';
import { Botao } from '../../ui/botao/botao';
import { Carregando } from '../../ui/carregando/carregando';
import { MensagemErro } from '../../ui/mensagem-erro/mensagem-erro';
import { mensagemDoErro } from '../erros';

/**
 * A ficha de um pedido, aberta pelo administrador a partir da caixa de
 * entrada (Bloco B do lote de novembro). So leitura: quem preenche e o
 * cliente, e a ficha e "informacao estrategica para venda" (resposta 3.5 do
 * escritorio). Abre uma por vez, e so quando pedida — a lista nao a carrega.
 */
@Component({
  selector: 'app-ficha-do-pedido-admin',
  imports: [Botao, Carregando, FichaLeitura, MensagemErro],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ficha-do-pedido.html',
  styleUrl: './estorno-pedido.css',
})
export class FichaDoPedidoAdmin {
  private readonly api = inject(ApiDistribuicaoService);

  readonly pedido = input.required<PedidoParaDistribuir>();
  readonly fechar = output();

  protected readonly ficha = signal<FichaDoPedidoLeitura | null>(null);
  protected readonly falha = signal<string | null>(null);

  constructor() {
    effect(() => {
      void this.carregar(this.pedido().id);
    });
  }

  private async carregar(pedidoId: string): Promise<void> {
    this.ficha.set(null);
    this.falha.set(null);
    try {
      this.ficha.set(await this.api.obterFichaDoPedido(pedidoId));
    } catch (erro) {
      this.falha.set(mensagemDoErro(erro));
    }
  }
}
