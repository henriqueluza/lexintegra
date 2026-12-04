import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import type { Firestore } from 'firebase-admin/firestore';
import {
  camposDaFicha,
  congelarProduto,
  esquemaAnamnese,
  type NovoProduto,
  type Perfil,
} from 'shared';
import { CLIENTES_FICTICIOS } from '../../../../scripts/dados-ficticios/clientes-pedidos.js';
import { respostasMinimasDaFicha } from '../arnes-anamnese.js';
import { ClientesService } from '../clientes/clientes.service.js';
import { FirestoreFalso } from '../firestore-falso.js';
import { AcessoPedidoService } from '../pedidos/acesso.service.js';
import { FichasAnterioresService } from './anteriores.service.js';
import { FichasService } from './fichas.service.js';

const CLARA = 'uid-clara';
const BRUNO = 'uid-bruno';
const ANA = 'uid-ana';

const PRODUTO: NovoProduto = {
  nome: 'Contrato de prestacao de servicos',
  descricao: 'Minuta de contrato com o paciente.',
  precoCentavos: 90_000,
  entregaveis: ['Minuta'],
  textosOrientativos: [],
  quantidadeReunioes: 0,
  prazoValidadeReunioesDias: 30,
  intervaloMinimoReunioesDias: 0,
  numeroRevisoesPermitidas: 2,
  parcelas: 1,
  tipoCobranca: 'avulso',
  descricaoDetalhada: 'Texto detalhado.',
  perguntasDoServico: [
    {
      id: 'procedimentos',
      texto: 'Quais procedimentos o contrato cobre?',
      tipo: 'texto',
      opcoes: [],
      obrigatoria: true,
    },
    {
      id: 'vigencia',
      texto: 'Quando o contrato comeca?',
      tipo: 'data',
      opcoes: [],
      obrigatoria: false,
    },
  ],
};

function montar(): { banco: FirestoreFalso; fichas: FichasService } {
  const banco = new FirestoreFalso();
  const db = banco as unknown as Firestore;
  return {
    banco,
    fichas: new FichasService(
      db,
      new AcessoPedidoService(db),
      new FichasAnterioresService(db, new ClientesService(db)),
    ),
  };
}

function pedido(
  banco: FirestoreFalso,
  id: string,
  extra: Record<string, unknown> = {},
): void {
  banco.documentos.set(`pedidos/${id}`, {
    clienteId: CLARA,
    snapshot: congelarProduto(PRODUTO),
    advogadoId: null,
    distribuido: false,
    situacao: 'ativo',
    criadoEm: { toMillis: () => Number(id.replace(/\D/g, '')) },
    ...extra,
  });
}

function corpo(procedimentos = 'Harmonizacao facial'): unknown {
  return {
    fixa: {
      respostas: { ...respostasMinimasDaFicha(), razaoSocial: 'Clinica' },
    },
    servico: { procedimentos, vigencia: '2027-01-15' },
  };
}

const quem = (
  uid: string,
  perfil: Perfil,
): { uid: string; perfil: Perfil } => ({
  uid,
  perfil,
});

async function motivoDoConflito(promessa: Promise<unknown>): Promise<unknown> {
  const erro: unknown = await promessa.catch((e: unknown) => e);
  expect(erro).toBeInstanceOf(ConflictException);
  return ((erro as ConflictException).getResponse() as { motivo: string })
    .motivo;
}

describe('FichasService', () => {
  describe('o cliente', () => {
    it('abre a ficha vazia com as perguntas do snapshot e a janela aberta', async () => {
      const { banco, fichas } = montar();
      pedido(banco, 'p1');

      const ficha = await fichas.paraCliente('p1', CLARA);

      expect(ficha).toMatchObject({
        pedidoId: 'p1',
        produto: PRODUTO.nome,
        motivo: null,
        respostas: null,
        sugestao: null,
        leitura: { origem: 'nenhuma', secoes: [] },
      });
      expect(ficha.perguntasDoServico.map((p) => p.id)).toEqual([
        'procedimentos',
        'vigencia',
      ]);
    });

    it('pedido de outra pessoa e 404, para ler e para gravar', async () => {
      const { banco, fichas } = montar();
      pedido(banco, 'p1');

      await expect(fichas.paraCliente('p1', BRUNO)).rejects.toThrow(
        NotFoundException,
      );
      await expect(fichas.gravar('p1', BRUNO, corpo())).rejects.toThrow(
        NotFoundException,
      );
      expect(banco.escritas).toEqual([]);
    });

    it('grava, ve o que respondeu e corrige enquanto a janela esta aberta', async () => {
      const { banco, fichas } = montar();
      pedido(banco, 'p1');

      const primeira = await fichas.gravar('p1', CLARA, corpo());
      expect(primeira.respostas?.servico).toEqual({
        procedimentos: 'Harmonizacao facial',
        vigencia: '2027-01-15',
      });
      expect(primeira.leitura.origem).toBe('pedido');
      expect(primeira.leitura.secoes[0]).toEqual({
        titulo: 'Perguntas deste serviço',
        campos: [
          {
            rotulo: 'Quais procedimentos o contrato cobre?',
            valor: 'Harmonizacao facial',
          },
          { rotulo: 'Quando o contrato comeca?', valor: '15/01/2027' },
        ],
      });
      expect(banco.documentos.get('pedidos/p1')).toHaveProperty(
        'fichaPreenchidaEm',
      );

      const corrigida = await fichas.gravar('p1', CLARA, corpo('Botox'));
      expect(corrigida.respostas?.servico['procedimentos']).toBe('Botox');
      expect(banco.documentos.get('pedidos/p1/ficha/atual')).toMatchObject({
        clienteId: CLARA,
        modelo: 'pedido-v1',
        modeloFixo: 'definitiva-v1',
        edicoes: 2,
      });
    });

    it('valida contra as perguntas DO PEDIDO e nao escreve nada quando recusa', async () => {
      const { banco, fichas } = montar();
      pedido(banco, 'p1');

      await expect(fichas.gravar('p1', CLARA, corpo('  '))).rejects.toThrow(
        BadRequestException,
      );
      expect(banco.escritas).toEqual([]);
    });
  });

  /** A janela de edicao: resposta 3.4 do escritorio, conferida no servidor. */
  describe('a janela de edicao', () => {
    it.each([
      [
        'atribuido a um advogado',
        { fichaFechadaEm: 'carimbo' },
        'pedido-com-advogado',
      ],
      [
        'atribuido antes do marcador',
        { atribuidoEm: 'carimbo' },
        'pedido-com-advogado',
      ],
      [
        'devolvido a fila',
        { atribuidoEm: 'carimbo', fichaFechadaEm: 'carimbo' },
        'pedido-com-advogado',
      ],
      ['cancelado', { situacao: 'cancelado' }, 'pedido-encerrado'],
      ['estornado', { situacao: 'estornado' }, 'pedido-encerrado'],
      [
        'com contestacao aberta',
        { contestacao: { cobrancaId: 'c', abertaEm: 'x' } },
        'contestacao-aberta',
      ],
    ])('recusa com 409 o pedido %s', async (_caso, extra, motivo) => {
      const { banco, fichas } = montar();
      pedido(banco, 'p1', extra);

      expect(await motivoDoConflito(fichas.gravar('p1', CLARA, corpo()))).toBe(
        motivo,
      );
      expect(banco.escritas).toEqual([]);
      expect((await fichas.paraCliente('p1', CLARA)).motivo).toBe(motivo);
    });
  });

  describe('o pre-preenchimento', () => {
    it('vem da ficha de outro pedido do cliente', async () => {
      const { banco, fichas } = montar();
      pedido(banco, 'p1');
      pedido(banco, 'p2');
      await fichas.gravar('p1', CLARA, corpo());

      const nova = await fichas.paraCliente('p2', CLARA);

      expect(nova.respostas).toBeNull();
      expect(nova.sugestao?.respostas['razaoSocial']).toBe('Clinica');
    });

    it('sem ficha de pedido, vem da ficha inicial por cliente', async () => {
      const { banco, fichas } = montar();
      pedido(banco, 'p1');
      banco.documentos.set('clientes/uid-clara/anamnese/definitiva-v1', {
        campos: [],
        modelo: 'definitiva-v1',
        respostas: { razaoSocial: 'Clinica Antiga' },
        outros: {},
      });

      expect(
        (await fichas.paraCliente('p1', CLARA)).sugestao?.respostas[
          'razaoSocial'
        ],
      ).toBe('Clinica Antiga');
    });
  });

  /** Resposta 3.5: o advogado so consulta; o administrador le tudo. */
  describe('a leitura', () => {
    it('o advogado atribuido le; outro advogado recebe 404', async () => {
      const { banco, fichas } = montar();
      pedido(banco, 'p1');
      await fichas.gravar('p1', CLARA, corpo());
      banco.documentos.set('pedidos/p1', {
        ...banco.documentos.get('pedidos/p1'),
        advogadoId: ANA,
        distribuido: true,
      });

      expect((await fichas.leitura('p1', quem(ANA, 'advogado'))).origem).toBe(
        'pedido',
      );
      await expect(
        fichas.leitura('p1', quem('uid-outro', 'advogado')),
      ).rejects.toThrow(NotFoundException);
    });

    it('pedido ainda na fila nao e de advogado nenhum, mas o admin le', async () => {
      const { banco, fichas } = montar();
      pedido(banco, 'p1');

      await expect(fichas.leitura('p1', quem(ANA, 'advogado'))).rejects.toThrow(
        NotFoundException,
      );
      expect(
        (await fichas.leitura('p1', quem('uid-admin', 'admin'))).origem,
      ).toBe('nenhuma');
    });

    it('pedido antigo, sem ficha propria, mostra a ficha por cliente', async () => {
      const { banco, fichas } = montar();
      pedido(banco, 'p1', { advogadoId: ANA, distribuido: true });
      banco.documentos.set('clientes/uid-clara/anamnese/definitiva-v1', {
        campos: [{ rotulo: 'Razão social', valor: 'Clinica Antiga' }],
        criadoEm: 1,
      });

      expect(await fichas.leitura('p1', quem(ANA, 'advogado'))).toEqual({
        origem: 'anterior',
        secoes: [
          {
            titulo: 'Ficha inicial (preenchida antes da ficha por pedido)',
            campos: [{ rotulo: 'Razão social', valor: 'Clinica Antiga' }],
          },
        ],
        atualizadaEm: null,
      });
    });
  });

  /**
   * A semente passa os exemplos pelo schema e derruba se um for recusado; este
   * teste pega o mesmo defeito sem precisar subir os emuladores.
   */
  it.each(CLIENTES_FICTICIOS.map((c) => [c.chave, c.anamnese] as const))(
    'a ficha ficticia de %s passa pelo schema sem mudar',
    (_chave, anamnese) => {
      const ficha = { outros: {}, ...anamnese };
      const lida = esquemaAnamnese.parse(ficha);
      expect(camposDaFicha(lida)).toEqual(camposDaFicha(ficha));
    },
  );
});
