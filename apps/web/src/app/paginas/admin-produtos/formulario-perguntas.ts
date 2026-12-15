import {
  FormArray,
  FormControl,
  FormGroup,
  Validators,
  type AbstractControl,
  type ValidationErrors,
} from '@angular/forms';
import {
  TETO_TEXTO_DA_PERGUNTA,
  problemaDasOpcoes,
  tipoTemOpcoes,
  type PerguntaDoServico,
  type TipoPerguntaDoServico,
} from 'shared/ficha-do-pedido';

/**
 * As PERGUNTAS DO SERVICO no formulario do produto (Bloco B do lote de
 * novembro; resposta 3.3 do escritorio): texto, tipo, opcoes quando houver e
 * obrigatoria sim ou nao. A parte fixa da ficha nao passa por aqui — e codigo,
 * e o administrador nao a apaga.
 *
 * AS OPCOES SAO UM TEXTO, UMA POR LINHA. Uma lista dentro de uma lista
 * (pergunta -> opcoes, cada uma com adicionar e remover) pesaria a tela para
 * dez itens curtos; o servidor recebe a lista ja separada.
 */
export type PerguntaEditavel = FormGroup<{
  /** Estavel: gerado ao criar, preservado ao editar. E a chave da resposta. */
  id: FormControl<string>;
  texto: FormControl<string>;
  tipo: FormControl<TipoPerguntaDoServico>;
  opcoes: FormControl<string>;
  obrigatoria: FormControl<boolean>;
}>;

export type ListaDePerguntas = FormArray<PerguntaEditavel>;

export function linhasDe(texto: string): string[] {
  return texto
    .split('\n')
    .map((linha) => linha.trim())
    .filter((linha) => linha !== '');
}

/** O mesmo `problemaDasOpcoes` do schema do servidor, no grupo da pergunta. */
function opcoesValidas(grupo: AbstractControl): ValidationErrors | null {
  const { tipo, opcoes } = (grupo as PerguntaEditavel).getRawValue();
  const problema = problemaDasOpcoes(tipo, linhasDe(opcoes));
  return problema === null ? null : { opcoes: problema };
}

/**
 * Um id curto e unico na lista. Nao e segredo nem chave de acesso: so precisa
 * nao repetir dentro do produto, e o schema confere de novo.
 */
export function novoId(existentes: readonly string[]): string {
  let id: string;
  do {
    id = `p-${globalThis.crypto.randomUUID().slice(0, 8)}`;
  } while (existentes.includes(id));
  return id;
}

export function criarPergunta(pergunta: PerguntaDoServico): PerguntaEditavel {
  return new FormGroup(
    {
      id: new FormControl(pergunta.id, { nonNullable: true }),
      texto: new FormControl(pergunta.texto, {
        nonNullable: true,
        validators: [
          Validators.required,
          Validators.minLength(3),
          Validators.maxLength(TETO_TEXTO_DA_PERGUNTA),
        ],
      }),
      tipo: new FormControl(pergunta.tipo, { nonNullable: true }),
      opcoes: new FormControl(pergunta.opcoes.join('\n'), {
        nonNullable: true,
      }),
      obrigatoria: new FormControl(pergunta.obrigatoria, { nonNullable: true }),
    },
    { validators: [opcoesValidas] },
  );
}

export function perguntaEmBranco(lista: ListaDePerguntas): PerguntaEditavel {
  return criarPergunta({
    id: novoId(lista.getRawValue().map((pergunta) => pergunta.id)),
    texto: '',
    tipo: 'texto',
    opcoes: [],
    obrigatoria: false,
  });
}

/** Abre o produto existente: as perguntas dele, na ordem gravada. */
export function trocarPerguntas(
  lista: ListaDePerguntas,
  perguntas: readonly PerguntaDoServico[],
): void {
  lista.clear();
  for (const pergunta of perguntas) lista.push(criarPergunta(pergunta));
}

/** O que vai ao servidor. As opcoes so viajam nas de marcar. */
export function perguntasDoFormulario(
  lista: ListaDePerguntas,
): PerguntaDoServico[] {
  return lista.getRawValue().map((pergunta) => ({
    id: pergunta.id,
    texto: pergunta.texto.trim(),
    tipo: pergunta.tipo,
    opcoes: tipoTemOpcoes(pergunta.tipo) ? linhasDe(pergunta.opcoes) : [],
    obrigatoria: pergunta.obrigatoria,
  }));
}

/** Troca a pergunta de lugar com a vizinha; fora dos limites, nada. */
export function moverPergunta(
  lista: ListaDePerguntas,
  indice: number,
  passo: -1 | 1,
): void {
  const destino = indice + passo;
  if (destino < 0 || destino >= lista.length) return;
  const pergunta = lista.at(indice);
  lista.removeAt(indice);
  lista.insert(destino, pergunta);
}
