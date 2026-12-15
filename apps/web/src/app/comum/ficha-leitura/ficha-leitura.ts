import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { FichaDoPedidoLeitura } from 'shared/ficha-do-pedido';

/**
 * A ficha de um pedido, SO LEITURA (Bloco B do lote de novembro). E a mesma
 * para os tres perfis: o cliente que ja nao pode corrigir, o advogado que so
 * consulta (resposta 3.5 do escritorio) e o administrador.
 *
 * RENDERIZADOR GENERICO: secoes de pares rotulo/valor montadas no servidor
 * (`shared/ficha-do-pedido`). A tela nao conhece pergunta nenhuma, e por isso
 * uma pergunta nova do servico, ou uma ficha antiga por cliente, aparece sem
 * mudar uma linha aqui. Os valores vao por interpolacao: texto puro, sem HTML.
 */
@Component({
  selector: 'app-ficha-leitura',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ficha-leitura.html',
  styleUrl: './ficha-leitura.css',
})
export class FichaLeitura {
  readonly ficha = input.required<FichaDoPedidoLeitura>();
  /** O que dizer quando nada foi preenchido; muda conforme quem le. */
  readonly vazia = input('A ficha deste pedido ainda não foi preenchida.');
}
