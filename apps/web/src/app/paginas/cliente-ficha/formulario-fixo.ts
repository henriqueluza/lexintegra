import {
  FormControl,
  FormGroup,
  Validators,
  type AbstractControl,
  type ValidationErrors,
  type ValidatorFn,
} from '@angular/forms';
import {
  PERGUNTAS_ANAMNESE,
  TETO_TEXTO_CURTO,
  TETO_TEXTO_LONGO,
  outroMarcado,
  perguntaVisivel,
  temOutro,
  type FichaAnamnese,
  type PerguntaAnamnese,
  type RespostaAnamnese,
  type SituacaoAnamnese,
} from 'shared/anamnese';
import { cnpjEhValido, normalizarCnpj } from 'shared/cnpj';
import { normalizarTelefone, telefoneEhValido } from 'shared/telefone';
import type { ValorGrupo } from '../../ui/grupo-opcoes/grupo-opcoes';

/**
 * A PARTE FIXA da ficha como formulario: os dez blocos de `shared/anamnese`,
 * iguais para todo servico (resposta 3.2 do escritorio). Saiu do componente
 * para ele caber no limite de linhas e para a montagem ser testavel sem DOM.
 *
 * O QUE ESTA ESCONDIDO ESTA DESABILITADO. A pergunta condicional e o "Qual?" de
 * quem nao marcou Outro sao controles desabilitados: nao validam e nao entram
 * no `value`, entao a tela nunca envia o que a pessoa nao esta vendo. O
 * servidor descarta do mesmo jeito (`esquemas/anamnese.ts`).
 */

function formato(
  validar: (valor: string) => boolean,
  erro: string,
): ValidatorFn {
  return (controle: AbstractControl): ValidationErrors | null => {
    const valor = String(controle.value ?? '').trim();
    return valor === '' || validar(valor) ? null : { [erro]: true };
  };
}

function validadoresDoTexto(pergunta: PerguntaAnamnese): ValidatorFn[] {
  const porFormato: Record<string, ValidatorFn[]> = {
    cnpj: [formato((v) => cnpjEhValido(normalizarCnpj(v)), 'cnpj')],
    telefone: [
      formato((v) => telefoneEhValido(normalizarTelefone(v)), 'telefone'),
    ],
    email: [Validators.email],
  };
  return [
    Validators.maxLength(TETO_TEXTO_CURTO),
    ...(porFormato[pergunta.formato ?? ''] ?? []),
  ];
}

function validadores(pergunta: PerguntaAnamnese): ValidatorFn[] {
  if (pergunta.tipo === 'unica' || pergunta.tipo === 'multipla') {
    return [Validators.required];
  }
  if (pergunta.tipo === 'textoLongo') {
    return [Validators.maxLength(TETO_TEXTO_LONGO)];
  }
  return validadoresDoTexto(pergunta);
}

const MENSAGENS: Readonly<Record<string, string>> = {
  required: 'Marque uma opção.',
  maxlength: 'Resposta muito longa.',
  cnpj: 'CNPJ inválido. Confira os números e as letras.',
  telefone: 'Informe um telefone com DDD.',
  email: 'Informe um e-mail válido.',
};

/** A mensagem do primeiro erro, so depois de a pessoa ter passado pelo campo. */
export function mensagemDoControle(
  controle: AbstractControl | undefined,
): string | null {
  if (controle === undefined || !controle.touched || controle.valid) {
    return null;
  }
  const chave = Object.keys(controle.errors ?? {})[0];
  return MENSAGENS[chave] ?? controle.errors?.[chave] ?? 'Resposta inválida.';
}

export function alternar(controle: AbstractControl, ligado: boolean): void {
  if (ligado && controle.disabled) controle.enable({ emitEvent: false });
  if (!ligado && controle.enabled) controle.disable({ emitEvent: false });
}

export type GrupoDeRespostas = FormGroup<
  Record<string, FormControl<ValorGrupo>>
>;
export type GrupoDeOutros = FormGroup<Record<string, FormControl<string>>>;

export function criarRespostasFixas(): GrupoDeRespostas {
  return new FormGroup(
    Object.fromEntries(
      PERGUNTAS_ANAMNESE.map((pergunta) => [
        pergunta.chave,
        new FormControl<ValorGrupo>(pergunta.tipo === 'multipla' ? [] : '', {
          nonNullable: true,
          validators: validadores(pergunta),
        }),
      ]),
    ),
  );
}

export function criarOutros(): GrupoDeOutros {
  return new FormGroup(
    Object.fromEntries(
      PERGUNTAS_ANAMNESE.filter(temOutro).map((pergunta) => [
        pergunta.chave,
        new FormControl('', {
          nonNullable: true,
          validators: [Validators.maxLength(TETO_TEXTO_CURTO)],
        }),
      ]),
    ),
  );
}

/** Liga e desliga a condicional e o "Qual?" conforme as respostas. */
export function sincronizarFixa(
  respostas: GrupoDeRespostas,
  outros: GrupoDeOutros,
): void {
  const valores = respostas.getRawValue() as Record<string, RespostaAnamnese>;
  for (const pergunta of PERGUNTAS_ANAMNESE) {
    alternar(
      respostas.controls[pergunta.chave],
      perguntaVisivel(pergunta, valores),
    );
    const outro = outros.controls[pergunta.chave];
    if (outro !== undefined) {
      alternar(outro, outroMarcado(pergunta, valores[pergunta.chave]));
    }
  }
}

/**
 * Preenche a parte fixa: com a ficha deste pedido, se ja houver; senao, com a
 * ULTIMA ficha do cliente (decisao de 04/12/2026); e, por fim, nome, e-mail e
 * telefone do cadastro nos campos que ficaram vazios. So chaves que sao
 * pergunta: resposta antiga de pergunta que saiu nao entra.
 */
export function preencherFixa(
  respostas: GrupoDeRespostas,
  outros: GrupoDeOutros,
  base: FichaAnamnese | null,
  preenchimento: SituacaoAnamnese['preenchimento'],
): void {
  for (const pergunta of PERGUNTAS_ANAMNESE) {
    const controle = respostas.controls[pergunta.chave];
    const valor = base?.respostas[pergunta.chave];
    if (valor !== undefined) controle.setValue(valor, { emitEvent: false });
    if (pergunta.preenchimento !== undefined && controle.value === '') {
      controle.setValue(preenchimento[pergunta.preenchimento], {
        emitEvent: false,
      });
    }
    const outro = base?.outros[pergunta.chave];
    if (outro !== undefined) {
      outros.controls[pergunta.chave]?.setValue(outro, { emitEvent: false });
    }
  }
  sincronizarFixa(respostas, outros);
}
