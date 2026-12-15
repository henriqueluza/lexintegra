import { z } from 'zod';
import { normalizarTelefone, telefoneEhValido } from '../telefone.js';

/**
 * A SOLICITACAO DE ATENDIMENTO (pedido do escritorio de 13/12/2026): o cliente
 * pede, pela plataforma e nao por WhatsApp, um servico que nao esta no
 * catalogo — defesa em processo, propositura de acao, audiencia ou diligencia
 * administrativa. Nao e compra, nao tem preco e nao gera pedido: e uma
 * MENSAGEM ao escritorio, que avalia o caso e responde por fora (e-mail ou
 * telefone), com proposta propria.
 *
 * SO O CLIENTE AUTENTICADO ENVIA. Um formulario publico seria a primeira rota
 * da home a chamar a API (regra inviolavel 10) e uma porta aberta a spam sem
 * identidade; o cliente com login ja tem nome e e-mail conferidos.
 *
 * LGPD: a mensagem pode trazer detalhe do caso juridico. Nao entra em log nem
 * no e-mail de aviso ao administrador — so na plataforma, atras do login.
 */
export const TIPOS_DE_ATENDIMENTO = [
  'defesa-processo',
  'propositura-acao',
  'audiencia',
  'diligencia-administrativa',
] as const;

export type TipoDeAtendimento = (typeof TIPOS_DE_ATENDIMENTO)[number];

/** Os rotulos das duas telas e do e-mail: uma fonte so. */
export const ROTULO_DO_ATENDIMENTO: Readonly<Record<TipoDeAtendimento, string>> =
  {
    'defesa-processo': 'Defesa em processo',
    'propositura-acao': 'Propositura de ação',
    audiencia: 'Realização de audiência',
    'diligencia-administrativa': 'Diligência administrativa',
  };

/**
 * `nova` e o que chegou e ninguem pegou; `em_atendimento`, o que o escritorio
 * ja esta tratando; `encerrada`, o que foi respondido (com contratacao ou
 * nao). So o administrador muda o estado, e qualquer estado vai a qualquer
 * outro: e uma caixa de entrada, nao uma maquina de estados de entrega.
 */
export const ESTADOS_DO_ATENDIMENTO = [
  'nova',
  'em_atendimento',
  'encerrada',
] as const;

export type EstadoDoAtendimento = (typeof ESTADOS_DO_ATENDIMENTO)[number];

export const ROTULO_DO_ESTADO_DO_ATENDIMENTO: Readonly<
  Record<EstadoDoAtendimento, string>
> = {
  nova: 'Recebida',
  em_atendimento: 'Em atendimento',
  encerrada: 'Encerrada',
};

/**
 * Quantas solicitacoes NAO ENCERRADAS um cliente pode ter ao mesmo tempo. E o
 * freio contra o envio repetido (alem do limite por endereco da rota): quem
 * tem tres casos esperando resposta escreve na conversa que ja existe, ou
 * espera o escritorio encerrar uma.
 */
export const MAXIMO_DE_ATENDIMENTOS_ABERTOS = 3;

export const TAMANHO_MINIMO_DA_MENSAGEM = 20;
export const TAMANHO_MAXIMO_DA_MENSAGEM = 4000;

export const esquemaNovoAtendimento = z.object({
  tipo: z.enum(TIPOS_DE_ATENDIMENTO, {
    error: 'Escolha o tipo de serviço.',
  }),
  /* `trim` antes do `min`: "   " nao e mensagem. */
  mensagem: z
    .string()
    .trim()
    .min(
      TAMANHO_MINIMO_DA_MENSAGEM,
      `Conte um pouco mais sobre o caso (pelo menos ${String(TAMANHO_MINIMO_DA_MENSAGEM)} caracteres).`,
    )
    .max(
      TAMANHO_MAXIMO_DA_MENSAGEM,
      `A mensagem pode ter no máximo ${String(TAMANHO_MAXIMO_DA_MENSAGEM)} caracteres.`,
    ),
  /*
   * OPCIONAL: o e-mail da conta ja e um caminho de resposta. Quando vem, e
   * normalizado aqui — o que se grava e o que foi conferido.
   */
  telefone: z
    .string()
    .trim()
    .optional()
    .transform((valor) =>
      valor === undefined || valor === '' ? null : normalizarTelefone(valor),
    )
    .refine(
      (valor) => valor === null || telefoneEhValido(valor),
      'Informe um telefone com DDD, ou deixe em branco.',
    ),
});

export type NovoAtendimento = z.input<typeof esquemaNovoAtendimento>;
export type AtendimentoValidado = z.output<typeof esquemaNovoAtendimento>;

export const esquemaEstadoDoAtendimento = z.object({
  estado: z.enum(ESTADOS_DO_ATENDIMENTO, { error: 'Estado desconhecido.' }),
});

export type MudancaDeEstadoDoAtendimento = z.infer<
  typeof esquemaEstadoDoAtendimento
>;

/**
 * O que o CLIENTE ve das proprias solicitacoes. `type` e nao `interface`: vai
 * para `app-tabela` (ver `EntregaResumo`).
 */
export type AtendimentoDoCliente = {
  readonly id: string;
  readonly tipo: TipoDeAtendimento;
  readonly mensagem: string;
  readonly estado: EstadoDoAtendimento;
  /** ISO 8601, ou `null` enquanto o carimbo do servidor nao materializou. */
  readonly criadoEm: string | null;
};

/**
 * O que o ADMINISTRADOR ve: a solicitacao e o caminho de resposta (nome,
 * e-mail da conta e o telefone, se o cliente deixou).
 */
export type AtendimentoDoAdmin = AtendimentoDoCliente & {
  readonly clienteId: string;
  readonly nome: string | null;
  readonly email: string | null;
  readonly telefone: string | null;
  readonly atualizadoEm: string | null;
};
