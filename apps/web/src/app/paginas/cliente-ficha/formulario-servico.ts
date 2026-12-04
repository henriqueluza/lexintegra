import {
  FormControl,
  FormGroup,
  type AbstractControl,
  type ValidationErrors,
} from '@angular/forms';
import {
  erroDaResposta,
  limparRespostasDoServico,
  type PerguntaDoServico,
  type RespostasDoServico,
} from 'shared/ficha-do-pedido';
import type {
  OpcaoGrupo,
  ValorGrupo,
} from '../../ui/grupo-opcoes/grupo-opcoes';

/**
 * As PERGUNTAS DO SERVICO como formulario: as que o administrador criou no
 * produto, congeladas no pedido (resposta 3.1 do escritorio). A validacao e a
 * mesma funcao do servidor (`erroDaResposta`), e a mensagem que ela devolve e
 * o proprio erro do controle — a tela nao tem tabela de mensagens para estas.
 */

export type GrupoDoServico = FormGroup<Record<string, FormControl<ValorGrupo>>>;

const SIM_NAO: readonly OpcaoGrupo[] = [
  { valor: 'sim', rotulo: 'Sim' },
  { valor: 'nao', rotulo: 'Não' },
];

export function opcoesDa(pergunta: PerguntaDoServico): readonly OpcaoGrupo[] {
  if (pergunta.tipo === 'simNao') return SIM_NAO;
  return pergunta.opcoes.map((opcao) => ({ valor: opcao, rotulo: opcao }));
}

function validador(pergunta: PerguntaDoServico) {
  return (controle: AbstractControl): ValidationErrors | null => {
    const erro = erroDaResposta(pergunta, controle.value);
    return erro === null ? null : { resposta: erro };
  };
}

export function criarGrupoDoServico(
  perguntas: readonly PerguntaDoServico[],
  respostas: RespostasDoServico | null,
): GrupoDoServico {
  return new FormGroup(
    Object.fromEntries(
      perguntas.map((pergunta) => [
        pergunta.id,
        new FormControl<ValorGrupo>(
          respostas?.[pergunta.id] ?? (pergunta.tipo === 'multipla' ? [] : ''),
          { nonNullable: true, validators: [validador(pergunta)] },
        ),
      ]),
    ),
  );
}

/** O que vai ao servidor: so as respondidas, aparadas. */
export function respostasDoGrupo(
  perguntas: readonly PerguntaDoServico[],
  grupo: GrupoDoServico,
): Record<string, string | string[]> {
  return limparRespostasDoServico(perguntas, grupo.getRawValue());
}

export function erroDoServico(
  controle: AbstractControl | undefined,
): string | null {
  if (controle === undefined || !controle.touched || controle.valid) {
    return null;
  }
  return (controle.errors?.['resposta'] as string | undefined) ?? null;
}
