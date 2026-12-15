import { z } from 'zod';

/**
 * Os DOIS fluxos de upload, e a politica de cada um.
 *
 * A arquitetura 6.2 e explicita: "sao dois fluxos de upload distintos, com regras
 * de autorizacao e de retencao proprias, e nao devem compartilhar o mesmo
 * endpoint nem o mesmo bucket logico". Este arquivo e a metade da separacao que
 * cabe em dado; a outra metade sao os modulos, os controladores e os prefixos de
 * objeto, que sao distintos no servidor.
 *
 * ┌──────────────┬───────────────────────────┬──────────────────────────────┐
 * │              │ anexo-cliente             │ entregavel-advogado          │
 * ├──────────────┼───────────────────────────┼──────────────────────────────┤
 * │ quem envia   │ o cliente DO PEDIDO       │ o advogado ATRIBUIDO         │
 * │ efeito       │ nenhum sobre o estado     │ grava `arquivoAtual`         │
 * │ prefixo      │ anexos/{pedidoId}/        │ entregaveis/{pedidoId}/{id}/ │
 * │ retencao     │ 30 dias, mesmo ciclo      │ 30 dias a partir de entregue │
 * │ tipos        │ JPG e PDF, 5 MB, ate 3    │ PDF e DOCX, 20 MB, um        │
 * │ politica     │ CONFIRMADA na reuniao     │ CONFIRMADA (decisoes.md 3.1) │
 * └──────────────┴───────────────────────────┴──────────────────────────────┘
 */

/**
 * O DOCX (Word moderno). `.doc` (Word 97) e `.docm` (com macro) continuam
 * recusados: o primeiro e um formato binario que o portao nao sabe conferir, e o
 * segundo carrega codigo (decisoes.md, 3.1). A conferencia vai alem da extensao
 * e do `Content-Type`: a varredura le a estrutura do arquivo
 * (`apps/api/src/varredura/docx.ts`).
 */
export const TIPO_DOCX =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/**
 * As extensoes que cada tipo aceita, em minusculas. O nome do arquivo precisa
 * terminar numa delas: um `.docm` declarado como DOCX e recusado aqui, antes de
 * qualquer URL ser emitida.
 */
export const EXTENSOES_DO_TIPO: Readonly<Record<string, readonly string[]>> = {
  'image/jpeg': ['.jpg', '.jpeg'],
  'application/pdf': ['.pdf'],
  [TIPO_DOCX]: ['.docx'],
};

/** O nome curto do tipo, para a mensagem de recusa. */
const NOME_DO_TIPO: Readonly<Record<string, string>> = {
  'image/jpeg': 'JPG',
  'application/pdf': 'PDF',
  [TIPO_DOCX]: 'DOCX',
};

/**
 * O tipo que a extensao indica, para o navegador que manda `file.type` vazio —
 * acontece com DOCX em alguns sistemas. `''` quando a extensao nao e aceita em
 * fluxo nenhum: o servidor recusa com a mensagem certa.
 */
export function tipoPelaExtensao(nome: string): string {
  const minusculo = nome.toLowerCase();
  for (const [tipo, extensoes] of Object.entries(EXTENSOES_DO_TIPO)) {
    if (extensoes.some((extensao) => minusculo.endsWith(extensao))) return tipo;
  }
  return '';
}

export const FLUXOS_UPLOAD = ['anexo-cliente', 'entregavel-advogado'] as const;
export type FluxoUpload = (typeof FLUXOS_UPLOAD)[number];

export interface PoliticaUpload {
  readonly tipos: readonly string[];
  readonly tamanhoMaximoBytes: number;
  readonly maximoPorEnvio: number;
}

const MB = 1024 * 1024;

export const POLITICA_UPLOAD: Readonly<Record<FluxoUpload, PoliticaUpload>> = {
  'anexo-cliente': {
    tipos: ['image/jpeg', 'application/pdf'],
    tamanhoMaximoBytes: 5 * MB,
    maximoPorEnvio: 3,
  },
  /* Confirmada em decisoes.md, 3.1: PDF e DOCX, 20 MB. */
  'entregavel-advogado': {
    tipos: ['application/pdf', TIPO_DOCX],
    tamanhoMaximoBytes: 20 * MB,
    // Um entregavel por envio: cada upload e uma VERSAO nova de um entregavel
    // especifico (ADR-11), nao um lote.
    maximoPorEnvio: 1,
  },
};

/**
 * Os estados de um arquivo, do pedido de envio ate o veredito.
 *
 * `limpo` E O UNICO QUE PODE SER SERVIDO (regra inviolavel 6), e a checagem vive
 * num lugar so — `arquivos/portao.ts`, na API. Os outros existem para que "ainda
 * nao varrido" e "varrido e reprovado" sejam distinguiveis: sem essa distincao, o
 * painel nao consegue mostrar arquivo parado em quarentena, que a arquitetura
 * (secao 9) pede como sinal operacional.
 */
export const ESTADOS_ARQUIVO = [
  /** URL assinada emitida; o navegador ainda nao confirmou o envio. */
  'pendente_upload',
  /** Objeto no bucket de quarentena, varredura enfileirada. */
  'pendente_scan',
  /** ClamAV limpo E magic bytes conferem. Movido para o bucket de arquivos. */
  'limpo',
  /** ClamAV acusou. O objeto e descartado; o documento fica como trilha. */
  'infectado',
  /** Passou pelo antivirus e o conteudo nao bate com o tipo declarado. */
  'rejeitado',
  /**
   * Removido pela retencao (B2, decisoes.md 2.2 e 2.3). O objeto saiu dos
   * baldes; o documento fica como trilha de que o arquivo existiu.
   */
  'excluido',
] as const;

export type EstadoArquivo = (typeof ESTADOS_ARQUIVO)[number];

/**
 * A funcao que decide se um arquivo pode ser servido.
 *
 * Vive em `shared` para que a TELA possa perguntar a mesma coisa que o servidor
 * — o botao de baixar so aparece quando ha o que baixar. Isso NAO faz dela a
 * fronteira: quem emite o link e `arquivos/portao.ts`, na API, e e la que a regra
 * inviolavel 6 e cumprida. Uma copia da regra na tela sem a do servidor seria
 * enfeite; a do servidor sem a da tela ofereceria um botao que sempre falha.
 */
export function podeSerServido(estado: EstadoArquivo): boolean {
  return estado === 'limpo';
}

/**
 * O arquivo CHEGOU ao bucket? Tudo, menos `pendente_upload`.
 *
 * `pendente_upload` e so a intencao: a URL assinada foi emitida, e o registro
 * nasce antes do `PUT` do navegador. Se o `PUT` falhar, o registro fica — e
 * tratar isso como "ha arquivo" fazia o cliente ler "em verificacao de
 * seguranca" para sempre e, pior, deixava CONFIRMAR A ENTREGA de um arquivo
 * que nunca existiu (19/11/2026). Entregue so e alcancado depois do upload
 * (regra inviolavel 14), e upload e arquivo no bucket, nao pedido de URL.
 *
 * A tela e o servidor perguntam a mesma coisa: a tela, para nao oferecer o
 * botao; o servidor (`EntregaveisService`), para recusar a confirmacao.
 */
export function arquivoFoiEnviado(estado: EstadoArquivo): boolean {
  return estado !== 'pendente_upload';
}

/**
 * A autorizacao de UM envio direto ao bucket: a URL assinada e os cabecalhos
 * que foram assinados com ela.
 *
 * O NAVEGADOR MANDA `cabecalhos` COMO VEIO. Cabecalho assinado que nao chega
 * igual no `PUT` e recusa do Cloud Storage; ate 19/11/2026 a API devolvia so a
 * URL e nenhum arquivo subia em producao (ver `UrlDeEscrita`, na API).
 */
export type EnvioAutorizado = {
  readonly url: string;
  readonly cabecalhos: Readonly<Record<string, string>>;
  readonly validoPorSegundos: number;
};

export const esquemaPedidoDeUpload = z.object({
  nome: z
    .string()
    .trim()
    .min(1, 'Informe o nome do arquivo.')
    .max(200, 'Nome de arquivo muito longo.')
    /*
     * Barra e contrabarra fora: este nome participa do caminho do objeto no
     * bucket, e `../` num nome de arquivo e a travessia de diretorio mais antiga
     * que existe.
     */
    .refine(
      (nome) => !nome.includes('/') && !nome.includes('\\'),
      'O nome do arquivo nao pode conter barras.',
    ),
  tipo: z.string().min(1, 'Informe o tipo do arquivo.'),
  tamanhoBytes: z
    .int('Informe o tamanho em bytes inteiros.')
    .positive('Arquivo vazio.'),
});

export type PedidoDeUpload = z.infer<typeof esquemaPedidoDeUpload>;

/**
 * Confere um envio contra a politica do FLUXO — nunca contra uma politica fixa.
 *
 * Devolve a mensagem do problema, ou `null`. Uma funcao pura, usada pelos dois
 * lados: o servidor recusa com ela, e a tela mostra o mesmo texto antes de mandar.
 */
export function conferirPolitica(
  fluxo: FluxoUpload,
  arquivos: readonly PedidoDeUpload[],
): string | null {
  const politica = POLITICA_UPLOAD[fluxo];

  if (arquivos.length === 0) return 'Escolha ao menos um arquivo.';

  if (arquivos.length > politica.maximoPorEnvio) {
    return `Sao no maximo ${String(politica.maximoPorEnvio)} arquivo(s) por envio.`;
  }

  const aceitos = politica.tipos.map((tipo) => NOME_DO_TIPO[tipo]).join(' ou ');
  for (const arquivo of arquivos) {
    if (!politica.tipos.includes(arquivo.tipo)) {
      return `Tipo nao aceito neste envio. Envie ${aceitos}.`;
    }
    const nome = arquivo.nome.toLowerCase();
    if (!EXTENSOES_DO_TIPO[arquivo.tipo].some((ext) => nome.endsWith(ext))) {
      return `A extensao do arquivo nao corresponde ao tipo. Envie ${aceitos}.`;
    }
    if (arquivo.tamanhoBytes > politica.tamanhoMaximoBytes) {
      const mb = Math.floor(politica.tamanhoMaximoBytes / MB);
      return `Cada arquivo pode ter no maximo ${String(mb)} MB.`;
    }
  }

  return null;
}

/** O prefixo do objeto no bucket. E o "bucket logico" da arquitetura 6.2: os
 * buckets fisicos sao os mesmos, e o caminho e o que permite IAM, retencao e
 * varredura diferentes por fluxo. */
export function prefixoDoFluxo(
  fluxo: FluxoUpload,
  pedidoId: string,
  entregavelId?: string,
): string {
  return fluxo === 'anexo-cliente'
    ? `anexos/${pedidoId}`
    : `entregaveis/${pedidoId}/${String(entregavelId)}`;
}

/**
 * O que a tela diz do arquivo enviado (Bloco C do lote de novembro). Quatro
 * respostas, e `null` para `pendente_upload`, que nao e arquivo
 * (`arquivoFoiEnviado`).
 *
 * `liberado` E `podeSerServido`, e nada alem: e o veredito que o portao serve
 * e o instante em que o aviso ao cliente nasce, na mesma transacao. A tela do
 * advogado nao pode dizer "liberado" de um arquivo que o cliente nao consegue
 * baixar.
 */
export type SituacaoDoArquivo =
  | 'em_verificacao'
  | 'liberado'
  | 'recusado'
  | 'removido';

export function situacaoDoArquivo(
  estado: EstadoArquivo,
): SituacaoDoArquivo | null {
  switch (estado) {
    case 'pendente_upload':
      return null;
    case 'pendente_scan':
      return 'em_verificacao';
    case 'limpo':
      return 'liberado';
    case 'infectado':
    case 'rejeitado':
      return 'recusado';
    case 'excluido':
      return 'removido';
  }
}
