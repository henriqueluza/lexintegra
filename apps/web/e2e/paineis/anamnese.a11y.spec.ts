import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { CONTAS, entrar, expect, test } from '../jornadas/pilha';

/**
 * Acessibilidade da ficha de anamnese (Bloco A da B2), sobre a pilha. Desde o
 * Bloco B do lote de novembro a ficha e por pedido; a tela e a do pedido que
 * ainda esta na fila (`clara-parecer`), aberta para preencher.
 *
 * E a tela mais longa da area do cliente — dez blocos, mais de quarenta
 * perguntas, grupos de radio e de caixa de marcar —, e a unica do painel em que
 * o cliente escreve muito. O `grupo-opcoes` ja passa pelo axe no catalogo; aqui
 * o que se confere e a pagina montada: um `h1`, os `h2` dos blocos, as legendas
 * e, depois do envio, o resumo so de leitura (`comum/ficha-leitura`).
 *
 * O ENVIO PASSA, e nao mostra erro: a ficha do pedido vem pre-preenchida com a
 * ficha por cliente que a semente grava, e todas as de marcar ja estao
 * respondidas. As mensagens de erro de cada grupo continuam no axe do
 * catalogo (`grupo-opcoes`) e nas suites de unidade da tela.
 *
 * O corte e o mesmo do catalogo: `serious` e `critical`.
 */
const GRAVIDADES = ['serious', 'critical'];

async function graves(page: Page): Promise<unknown[]> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  return violations
    .filter((v) => GRAVIDADES.includes(v.impact ?? ''))
    .map((v) => ({
      regra: v.id,
      descricao: v.help,
      onde: v.nodes.map((n) => n.target.join(' ')),
    }));
}

test('a ficha do pedido passa no axe, aberta e depois de enviada', async ({
  page,
}) => {
  await entrar(page, CONTAS.cliente);
  await page.goto('/painel/ficha?pedido=clara-parecer');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Ficha do pedido' }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { level: 2 })).toHaveCount(10);

  expect(await graves(page)).toEqual([]);

  await page.getByRole('button', { name: 'Enviar ficha' }).click();
  await expect(page.getByText('Ficha salva.')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Corrigir respostas' }),
  ).toBeVisible();

  expect(await graves(page)).toEqual([]);
});
