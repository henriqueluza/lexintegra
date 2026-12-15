import { ConflictException } from '@nestjs/common';
import type { Firestore } from 'firebase-admin/firestore';
import { CATALOGO_FICTICIO } from '../../../../scripts/dados-ficticios/catalogo-produtos.js';
import { respostasMinimasDaFicha } from '../arnes-anamnese.js';
import { comSnapshot } from '../arnes-pedidos.js';
import { ClientesService } from '../clientes/clientes.service.js';
import { firestoreDeTeste, limparEmuladores } from '../emulador.js';
import { AcessoPedidoService } from '../pedidos/acesso.service.js';
import { DistribuicaoService } from '../pedidos/distribuicao.service.js';
import { PedidosService } from '../pedidos/pedidos.service.js';
import { ProdutosService } from '../produtos/produtos.service.js';
import { ConsultaReunioesService } from '../reunioes/consulta.service.js';
import { FichasAnterioresService } from './anteriores.service.js';
import { FichasService } from './fichas.service.js';

/**
 * A ficha por pedido contra o Firestore de verdade (Bloco B do lote de
 * novembro): a janela que a atribuicao fecha, conferida dentro das duas
 * transacoes, e as perguntas do servico congeladas no snapshot.
 */

const ADMIN = 'uid-admin';
const CLARA = 'uid-clara';
const ANA = 'uid-ana';
/** A due diligence ficticia tem duas perguntas do servico. */
const DUE_DILIGENCE = CATALOGO_FICTICIO[2];

let banco: Firestore;
let produtos: ProdutosService;
let distribuicao: DistribuicaoService;
let fichas: FichasService;
let produtoId: string;

beforeAll(() => {
  banco = firestoreDeTeste();
});

beforeEach(async () => {
  await limparEmuladores();
  produtos = new ProdutosService(banco);
  const pedidos = new PedidosService(banco);
  const clientes = new ClientesService(banco);
  distribuicao = new DistribuicaoService(
    banco,
    clientes,
    new ConsultaReunioesService(banco),
  );
  fichas = new FichasService(
    banco,
    new AcessoPedidoService(banco),
    new FichasAnterioresService(banco, clientes),
  );

  produtoId = (await produtos.criar(DUE_DILIGENCE, ADMIN)).id;
  await banco.runTransaction(async (transacao) => {
    pedidos.gravar(
      transacao,
      pedidos.preparar(
        await comSnapshot(pedidos, [
          {
            pedidoId: 'p1',
            clienteId: CLARA,
            pagamentoId: 'pag-1',
            produtoOrigemId: produtoId,
          },
        ]),
      ),
    );
  });
  await banco
    .collection('clientes')
    .doc(CLARA)
    .set({ nome: 'Clara', email: 'clara@exemplo.test' });
  await banco
    .collection('advogados')
    .doc(ANA)
    .set({ nome: 'Ana', email: 'ana@escritorio.test', status: 'ativo' });
});

function corpo(operacao = 'Compra'): unknown {
  return {
    fixa: { respostas: respostasMinimasDaFicha() },
    servico: { operacao },
  };
}

async function motivo(promessa: Promise<unknown>): Promise<unknown> {
  const erro: unknown = await promessa.catch((e: unknown) => e);
  expect(erro).toBeInstanceOf(ConflictException);
  return ((erro as ConflictException).getResponse() as { motivo: string })
    .motivo;
}

it('a atribuicao fecha a ficha, e devolver a fila nao a reabre', async () => {
  await fichas.gravar('p1', CLARA, corpo());
  await fichas.gravar('p1', CLARA, corpo('Venda'));

  await distribuicao.atribuir('p1', ANA, ADMIN);
  expect(await motivo(fichas.gravar('p1', CLARA, corpo('Compra')))).toBe(
    'pedido-com-advogado',
  );

  await distribuicao.remover('p1', ADMIN);
  expect(await motivo(fichas.gravar('p1', CLARA, corpo('Compra')))).toBe(
    'pedido-com-advogado',
  );

  /* O que ficou e a ultima correcao feita com a janela aberta. */
  const lida = await fichas.paraCliente('p1', CLARA);
  expect(lida.respostas?.servico).toEqual({ operacao: 'Venda' });
  expect(lida.motivo).toBe('pedido-com-advogado');
});

it('responde as perguntas do dia da compra, e nao as do produto editado', async () => {
  await produtos.editar(
    produtoId,
    {
      ...DUE_DILIGENCE,
      perguntasDoServico: [
        {
          id: 'outra',
          texto: 'Pergunta criada depois da compra',
          tipo: 'texto',
          opcoes: [],
          obrigatoria: true,
        },
      ],
    },
    ADMIN,
  );

  const aberta = await fichas.paraCliente('p1', CLARA);
  expect(aberta.perguntasDoServico.map((p) => p.id)).toEqual([
    'operacao',
    'data-alvo',
  ]);
  /* A obrigatoria nova nao vale para este pedido: a gravacao passa sem ela. */
  await fichas.gravar('p1', CLARA, corpo());

  await distribuicao.atribuir('p1', ANA, ADMIN);
  const doAdvogado = await fichas.leitura('p1', {
    uid: ANA,
    perfil: 'advogado',
  });
  expect(doAdvogado.secoes[0]).toEqual({
    titulo: 'Perguntas deste serviço',
    campos: [
      {
        rotulo: 'Qual é a operação por trás da due diligence?',
        valor: 'Compra',
      },
      {
        rotulo: 'Até quando a operação precisa ser fechada?',
        valor: 'Não informado',
      },
    ],
  });
});
