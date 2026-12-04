import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  effect,
  inject,
  input,
} from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import {
  ROTULO_DO_TIPO_DE_PERGUNTA,
  TETO_PERGUNTAS_DO_SERVICO,
  TIPOS_PERGUNTA_DO_SERVICO,
  tipoTemOpcoes,
} from 'shared/ficha-do-pedido';
import { Botao } from '../../ui/botao/botao';
import { Campo } from '../../ui/campo/campo';
import { Selecao, type OpcaoSelecao } from '../../ui/selecao/selecao';
import {
  moverPergunta,
  perguntaEmBranco,
  type ListaDePerguntas,
  type PerguntaEditavel,
} from './formulario-perguntas';

/**
 * O editor das perguntas da ficha que sao DESTE servico, dentro do formulario
 * do produto: criar, editar, reordenar e remover. Quem salva e o formulario do
 * produto; o editor so mexe na lista que recebe.
 *
 * A PARTE FIXA NAO APARECE AQUI como editavel (resposta 3.2 do escritorio): a
 * tela so a menciona, para o administrador saber que ela existe e vale para
 * todos os servicos.
 */
@Component({
  selector: 'app-perguntas-do-servico',
  imports: [ReactiveFormsModule, Botao, Campo, Selecao],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './perguntas-do-servico.html',
  styleUrl: './perguntas-do-servico.css',
})
export class PerguntasDoServico {
  readonly lista = input.required<ListaDePerguntas>();

  protected readonly teto = TETO_PERGUNTAS_DO_SERVICO;
  protected readonly tipos: readonly OpcaoSelecao[] =
    TIPOS_PERGUNTA_DO_SERVICO.map((tipo) => ({
      valor: tipo,
      rotulo: ROTULO_DO_TIPO_DE_PERGUNTA[tipo],
    }));

  /*
   * A LISTA MUDA POR FORA: abrir um produto para editar troca as perguntas no
   * componente pai, e o `FormArray` e o mesmo objeto — o input nao muda, e um
   * componente OnPush nao se redesenharia. Cada mudanca da lista marca a view.
   */
  constructor() {
    const deteccao = inject(ChangeDetectorRef);
    effect((aoLimpar) => {
      const inscricao = this.lista().valueChanges.subscribe(() =>
        deteccao.markForCheck(),
      );
      aoLimpar(() => inscricao.unsubscribe());
    });
  }

  protected temOpcoes(pergunta: PerguntaEditavel): boolean {
    return tipoTemOpcoes(pergunta.controls.tipo.value);
  }

  protected erroDoTexto(pergunta: PerguntaEditavel): string | null {
    const controle = pergunta.controls.texto;
    if (!controle.touched || controle.valid) return null;
    return controle.hasError('maxlength')
      ? 'A pergunta está longa demais.'
      : 'Escreva a pergunta, com pelo menos 3 caracteres.';
  }

  protected erroDasOpcoes(pergunta: PerguntaEditavel): string | null {
    if (!pergunta.controls.opcoes.touched && !pergunta.touched) return null;
    return (pergunta.errors?.['opcoes'] as string | undefined) ?? null;
  }

  protected acrescentar(): void {
    const lista = this.lista();
    if (lista.length >= this.teto) return;
    lista.push(perguntaEmBranco(lista));
  }

  protected mover(indice: number, passo: -1 | 1): void {
    moverPergunta(this.lista(), indice, passo);
  }

  protected remover(indice: number): void {
    this.lista().removeAt(indice);
  }
}
