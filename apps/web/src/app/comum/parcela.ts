import { parcelar } from 'shared/parcelamento';
import { paraReais } from './moeda';

/**
 * O texto do preco no cartao: a parcela em destaque e o total a vista, menor,
 * embaixo.
 *
 * A CONTA NAO E FEITA AQUI. Quem divide e `parcelar`, em `shared`, a mesma
 * funcao para o catalogo e o checkout; isto so escreve o resultado.
 *
 * Produto nao parcelavel mostra so o total, sem "1x de". Quando a divisao nao
 * fecha, o resto vai na primeira parcela, e o texto diz isso — mostrar "3x de"
 * com o valor da segunda parcela esconderia um centavo da primeira.
 *
 * Sem "sem juros": nada no codigo prova que o painel do AbacatePay nao cobra
 * juros do cliente. Ver o comentario de `parcelar`.
 */
export type PrecoExibido = {
  /** "12x de R$ 590,00", ou o total quando nao ha parcelamento. */
  readonly destaque: string;
  /** "ou R$ 7.080,00 à vista"; vazio quando o destaque ja e o total. */
  readonly total: string;
};

export function descreverPreco(
  totalCentavos: number,
  parcelas: number,
): PrecoExibido {
  const conta = parcelar(totalCentavos, parcelas);
  if (conta.parcelas === 1) {
    return { destaque: paraReais(conta.totalCentavos), total: '' };
  }

  const destaque = `${conta.parcelas}x de ${paraReais(conta.parcelaCentavos)}`;
  const total = `ou ${paraReais(conta.totalCentavos)} à vista`;
  if (conta.primeiraParcelaCentavos === conta.parcelaCentavos) {
    return { destaque, total };
  }
  return {
    destaque,
    total: `${total} · 1ª parcela ${paraReais(conta.primeiraParcelaCentavos)}`,
  };
}

/**
 * A linha do resumo do carrinho e do checkout: "ou em até 3x de R$ 230,00 no
 * cartão". Vazia quando a compra nao parcela — avulso no carrinho, item a
 * vista, ou total pequeno demais: nao se anuncia o que a pagina do gateway nao
 * vai oferecer.
 *
 * As `parcelas` vem de `parcelasDoCarrinho` (`shared/tipo-cobranca`), a MESMA
 * conta que o servidor manda ao gateway como teto.
 */
export function descreverCondicaoNoCartao(
  totalCentavos: number,
  parcelas: number,
): string {
  const preco = descreverPreco(totalCentavos, parcelas);
  if (preco.total === '') return '';

  const primeira = preco.total.split(' · ')[1];
  return primeira === undefined
    ? `ou em até ${preco.destaque} no cartão`
    : `ou em até ${preco.destaque} no cartão (${primeira})`;
}

/**
 * O aviso do carrinho com limites diferentes (decisao de 18/11/2026, mantida
 * depois da resposta do escritorio de 04/12/2026): o gateway aceita um teto so
 * por cobranca, e o item com menos parcelas limita a compra inteira. Um texto
 * so, para o carrinho e o checkout dizerem a mesma coisa.
 *
 * `parcelas` e o teto da compra (`parcelasDoCarrinho`). Quem decide SE o aviso
 * aparece e `carrinhoLimitaParcelamento`; isto so escreve.
 */
export function avisoParcelamentoLimitado(parcelas: number): string {
  if (parcelas <= 1) {
    return 'Um dos serviços do carrinho é só à vista, e por isso o pagamento no cartão é à vista. Para parcelar os outros, contrate-os em uma compra separada.';
  }
  return `Os serviços do carrinho têm limites de parcelas diferentes, e o cartão parcela a compra inteira em até ${String(parcelas)}x, o menor deles. Para usar o limite de cada um, contrate-os em compras separadas.`;
}
