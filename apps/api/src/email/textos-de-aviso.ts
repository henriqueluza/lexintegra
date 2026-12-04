import type { EmailRedigido } from './email-transport.js';

/**
 * Os dois avisos do Bloco C do lote de novembro (respostas do escritorio de
 * 04/12/2026).
 *
 * `pedido-novo` vai ao ADMINISTRADOR (4.1): uma compra paga, com o nome de cada
 * servico e o valor, e o caminho para distribuir. NAO LEVA DADO DO CLIENTE —
 * nem nome, nem e-mail, nem ficha. Quem precisa saber de quem e o pedido abre a
 * plataforma, que pede login; o e-mail fica numa caixa que ninguem audita.
 *
 * `documento-disponivel` vai ao CLIENTE (4.3): ha documento novo no pedido, ja
 * verificado, e ele baixa na propria area. NAO LEVA O ARQUIVO NEM O NOME DELE:
 * o nome e dado do titular, e o arquivo so sai pelo portao (regra inviolavel
 * 6), com login.
 *
 * Os dois sao TEXTO VERSIONADO, como os de acesso: o rodape e o layout vem do
 * despachante, e nenhum modelo do painel do Resend entra no caminho.
 */
export interface CompraDoAviso {
  readonly servicos: readonly string[];
  readonly valorCentavos: number;
}

export interface DocumentoDoAviso {
  readonly servico: string;
}

type TextoDeAviso = Pick<EmailRedigido, 'assunto' | 'corpoTexto' | 'acao'>;

/** Centavos para reais, como o painel mostra (`apps/web/src/app/comum/moeda.ts`). */
export function emReais(centavos: number): string {
  return (centavos / 100).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

export function mensagemDePedidoNovo(
  compra: CompraDoAviso,
  base: string,
): TextoDeAviso {
  const quantidade = compra.servicos.length;
  const url = `${base}/admin/distribuicao`;
  const lista = compra.servicos.map((nome) => `- ${nome}`).join('\n');
  const pedidos = quantidade === 1 ? '1 pedido' : `${String(quantidade)} pedidos`;

  return {
    assunto:
      quantidade === 1
        ? 'Novo pedido na LexIntegra'
        : `Nova compra com ${String(quantidade)} pedidos na LexIntegra`,
    acao: { rotulo: 'Abrir a distribuição', url },
    corpoTexto:
      `Uma compra foi paga na LexIntegra e gerou ${pedidos} para distribuir:\n\n` +
      `${lista}\n\n` +
      `Valor da compra: ${emReais(compra.valorCentavos)}.\n\n` +
      'Para atribuir a um advogado, abra a distribuição:\n\n' +
      `${url}\n\n` +
      'Este e-mail não traz dados do cliente. Eles estão na plataforma, depois ' +
      'do login.',
  };
}

export function mensagemDeDocumentoDisponivel(
  documento: DocumentoDoAviso,
  base: string,
): TextoDeAviso {
  const url = `${base}/painel`;

  return {
    assunto: 'Há um documento novo no seu pedido',
    acao: { rotulo: 'Ver meu pedido', url },
    corpoTexto:
      `O escritório disponibilizou um documento no seu pedido "${documento.servico}". ` +
      'Ele já passou pela verificação de segurança e pode ser baixado na sua ' +
      'área:\n\n' +
      `${url}\n\n` +
      'Por segurança, o documento não vai anexado a este e-mail. Na mesma tela ' +
      'você confirma a entrega ou, se o serviço permitir, pede uma revisão.',
  };
}
