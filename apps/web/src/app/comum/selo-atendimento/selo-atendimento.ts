import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import {
  ROTULO_DO_ESTADO_DO_ATENDIMENTO,
  type EstadoDoAtendimento,
} from 'shared/esquemas/atendimento';

/**
 * O estado de uma solicitacao de atendimento, nas duas telas. Reaproveita as
 * cores dos tres primeiros selos de entregavel (azul, ouro, verde) para nao
 * abrir uma paleta nova: recebida, em atendimento, encerrada.
 */
@Component({
  selector: 'app-selo-atendimento',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './selo-atendimento.html',
  styleUrl: './selo-atendimento.css',
})
export class SeloAtendimento {
  readonly estado = input.required<EstadoDoAtendimento>();
  protected readonly rotulo = computed(
    () => ROTULO_DO_ESTADO_DO_ATENDIMENTO[this.estado()],
  );
}
