# Relatorio de qualidade

Gerado por `pnpm relatorio:qualidade` em 2026-12-04.

Este relatorio LE o que as ferramentas ja produziram; ele nao reprova nada. Quem
reprova e o limiar de cada uma, no lugar dela — cobertura no `jest.config.mjs`,
mutacao no `stryker.config.mjs`, complexidade e fronteiras no `pnpm lint`.

## Cobertura

| Pacote | Statements | Branches | Functions | Lines |
|---|---|---|---|---|
| API (NestJS) | 92.76% | 83.94% | 91.54% | 93.96% |
| Web (Angular) | 96.34% | 88.53% | 93.91% | 97.33% |
| Scanner (ClamAV) | 100% | 92.85% | 100% | 100% |
| shared | 97.84% | 97.26% | 99.54% | 97.86% |

Rode `pnpm test:coverage` para atualizar.

## Analise de mutacao

Alvos definidos pela arquitetura, secao 10: transicao de status do entregavel,
regras de autorizacao e assinatura do webhook. O calculo de saldo e intervalo de
reunioes entra quando a Etapa 10 existir.

| Alvo | Escore | Mortos | Sobreviventes | Limiar de quebra |
|---|---|---|---|---|
| shared | 97.51% | 469 | 12 | 96 |
| API | 87.28% | 583 | 85 | 86 |

Rode `pnpm mutacao` para atualizar.

## Complexidade ciclomatica

Funcoes analisadas: **9126**. Limite do lint: **10**.

| Complexidade | Funcao | Arquivo |
|---|---|---|
| 10 | `recusaDaEscrita` | apps/api/src/armazenamento/armazenamento-falso.ts:191 |
| 10 | `conferirGuardas` | apps/api/src/entregaveis/entregaveis.service.ts:289 |
| 10 | `avaliar` | apps/api/src/lgpd/eliminacao.service.ts:186 |
| 10 | `transicao` | apps/api/src/lgpd/protocolo.ts:119 |
| 10 | `traduzirFalha` | apps/web/src/app/autenticacao/sessao.service.ts:167 |
| 10 | `traduzirFalha` | apps/web/src/app/paginas/checkout/falhas.ts:27 |
| 10 | `enviar` | apps/web/src/app/paginas/cliente-ficha/cliente-ficha.ts:178 |
| 10 | `agruparItens` | apps/web/src/app/paginas/landing/servicos/apresentacao.ts:77 |
| 10 | `apresentar` | apps/web/src/app/paginas/landing/servicos/apresentacao.ts:140 |
| 10 | `anonima` | apps/web/src/app/paginas/legal/legal.spec.ts:10 |

## Dependencias

- Modulos no grafo: **806**
- Dependencias: **3619**
- Ciclos: **0**
- Violacoes de fronteira: **0** erro(s), 0 aviso(s)
