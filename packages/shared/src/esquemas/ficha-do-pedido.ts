import { z } from 'zod';
import {
  FORMATO_ID_DA_PERGUNTA,
  TETO_OPCOES_DA_PERGUNTA,
  TETO_PERGUNTAS_DO_SERVICO,
  TETO_TEXTO_DA_OPCAO,
  TETO_TEXTO_DA_PERGUNTA,
  TIPOS_PERGUNTA_DO_SERVICO,
  erroDaResposta,
  limparRespostasDoServico,
  tipoTemOpcoes,
  type CorpoFichaDoPedido,
  type PerguntaDoServico,
} from '../ficha-do-pedido.js';
import { TETO_TEXTO_LONGO } from '../anamnese.js';
import { esquemaAnamnese } from './anamnese.js';

/**
 * Os schemas da ficha por pedido (`ficha-do-pedido.ts`): a pergunta do servico,
 * que o administrador grava no produto, e o corpo que o cliente envia.
 */

const esquemaPerguntaBruta = z.object({
  id: z
    .string()
    .regex(FORMATO_ID_DA_PERGUNTA, 'Identificador de pergunta invalido.'),
  texto: z
    .string()
    .trim()
    .min(3, 'Escreva a pergunta.')
    .max(
      TETO_TEXTO_DA_PERGUNTA,
      `A pergunta pode ter no maximo ${String(TETO_TEXTO_DA_PERGUNTA)} caracteres.`,
    ),
  tipo: z.enum(TIPOS_PERGUNTA_DO_SERVICO, 'Escolha o tipo de resposta.'),
  opcoes: z
    .array(
      z
        .string()
        .trim()
        .min(1, 'Opcao vazia.')
        .max(
          TETO_TEXTO_DA_OPCAO,
          `Cada opcao pode ter no maximo ${String(TETO_TEXTO_DA_OPCAO)} caracteres.`,
        ),
    )
    .max(
      TETO_OPCOES_DA_PERGUNTA,
      `Sao no maximo ${String(TETO_OPCOES_DA_PERGUNTA)} opcoes por pergunta.`,
    )
    .default([]),
  obrigatoria: z.boolean().default(false),
});

/**
 * As de marcar precisam de pelo menos duas opcoes, distintas; as outras nao
 * levam opcao nenhuma — o que veio e descartado, e nao recusado: e o rastro de
 * a pessoa ter trocado o tipo depois de digitar as opcoes.
 */
export const esquemaPerguntaDoServico = esquemaPerguntaBruta
  .superRefine((pergunta, contexto) => {
    if (!tipoTemOpcoes(pergunta.tipo)) return;
    if (pergunta.opcoes.length < 2) {
      contexto.addIssue({
        code: 'custom',
        path: ['opcoes'],
        message: 'Liste pelo menos duas opcoes.',
      });
    } else if (new Set(pergunta.opcoes).size !== pergunta.opcoes.length) {
      contexto.addIssue({
        code: 'custom',
        path: ['opcoes'],
        message: 'Ha opcao repetida.',
      });
    }
  })
  .transform((pergunta): PerguntaDoServico => ({
    id: pergunta.id,
    texto: pergunta.texto,
    tipo: pergunta.tipo,
    opcoes: tipoTemOpcoes(pergunta.tipo) ? pergunta.opcoes : [],
    obrigatoria: pergunta.obrigatoria,
  }));

/** A lista do produto: com teto, e cada id uma vez so (e a chave da resposta). */
export const esquemaPerguntasDoServico = z
  .array(esquemaPerguntaDoServico)
  .max(
    TETO_PERGUNTAS_DO_SERVICO,
    `Sao no maximo ${String(TETO_PERGUNTAS_DO_SERVICO)} perguntas por servico.`,
  )
  .superRefine((perguntas, contexto) => {
    const ids = perguntas.map((pergunta) => pergunta.id);
    if (new Set(ids).size !== ids.length) {
      contexto.addIssue({
        code: 'custom',
        message: 'Ha pergunta repetida.',
      });
    }
  });

/*
 * A forma generica do que pode chegar: texto ou lista de textos, por chave
 * curta. Quem confere contra AS PERGUNTAS DO PEDIDO e o `superRefine`, porque
 * so o servico sabe quais sao (elas estao no snapshot).
 */
const formaDasRespostas = z
  .record(
    z.string().max(40),
    z.union([
      z.string().max(TETO_TEXTO_LONGO + 100),
      z.array(z.string().max(TETO_TEXTO_DA_OPCAO)).max(TETO_OPCOES_DA_PERGUNTA),
    ]),
  )
  .optional()
  .default({});

/** As respostas as perguntas do servico de UM pedido. */
export function esquemaRespostasDoServico(
  perguntas: readonly PerguntaDoServico[],
): z.ZodType<Record<string, string | string[]>> {
  return formaDasRespostas
    .superRefine((respostas, contexto) => {
      for (const pergunta of perguntas) {
        const erro = erroDaResposta(pergunta, respostas[pergunta.id]);
        if (erro !== null) {
          contexto.addIssue({
            code: 'custom',
            path: [pergunta.id],
            message: erro,
          });
        }
      }
    })
    .transform((respostas) => limparRespostasDoServico(perguntas, respostas));
}

/** O corpo inteiro: a parte fixa de sempre e as respostas do servico. */
export function esquemaFichaDoPedido(
  perguntas: readonly PerguntaDoServico[],
): z.ZodType<CorpoFichaDoPedido> {
  return z.object({
    fixa: esquemaAnamnese,
    servico: esquemaRespostasDoServico(perguntas),
  });
}
