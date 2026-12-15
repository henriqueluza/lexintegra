import type { Firestore } from 'firebase-admin/firestore';
import { FirestoreFalso } from '../firestore-falso.js';
import { AvisosDoAdvogadoService } from './avisos.service.js';

const ANA = 'uid-ana';
const CARLOS = 'uid-carlos';

function montar(): {
  banco: FirestoreFalso;
  avisos: AvisosDoAdvogadoService;
} {
  const banco = new FirestoreFalso();
  const pedido = (
    id: string,
    advogadoId: string | null,
    naoVistas: number,
    extra: Record<string, unknown> = {},
  ): void => {
    banco.documentos.set(`pedidos/${id}`, {
      clienteId: 'uid-clara',
      advogadoId,
      distribuido: advogadoId !== null,
      observacoesNaoVistas: naoVistas,
      temObservacaoNaoVista: naoVistas > 0,
      ...extra,
    });
  };

  pedido('p1', ANA, 2);
  pedido('p2', ANA, 1);
  pedido('p3', ANA, 0);
  pedido('p4', CARLOS, 5);
  pedido('p5', null, 3);
  pedido('p6', ANA, 4, { contestacao: { cobrancaId: 'pix_1', abertaEm: 1 } });

  return {
    banco,
    avisos: new AvisosDoAdvogadoService(banco as unknown as Firestore),
  };
}

/*
 * Bloco C (resposta 4.5 de 04/12/2026): o advogado tem ciencia da mensagem do
 * cliente enquanto esta logado. Esta e a leitura que o painel faz a cada
 * minuto, e ela so ve o que e DELE (item 2.6.1).
 */
describe('AvisosDoAdvogadoService', () => {
  it('soma as mensagens nao vistas dos pedidos atribuidos a ele', async () => {
    const { avisos } = montar();

    const resultado = await avisos.doAdvogado(ANA);

    expect(resultado.observacoesNaoVistas).toBe(3);
    expect(
      [...resultado.pedidos].sort((a, b) =>
        a.pedidoId.localeCompare(b.pedidoId),
      ),
    ).toEqual([
      { pedidoId: 'p1', observacoesNaoVistas: 2 },
      { pedidoId: 'p2', observacoesNaoVistas: 1 },
    ]);
  });

  it('nao ve pedido de outro advogado nem da caixa de entrada', async () => {
    const { avisos } = montar();

    const ids = (await avisos.doAdvogado(ANA)).pedidos.map((p) => p.pedidoId);

    expect(ids).not.toContain('p4');
    expect(ids).not.toContain('p5');
  });

  /* Pausado por contestacao nada muda, nem o "lido": o aviso nao poderia
   * apagar, entao nao acende. Volta quando a contestacao fecha. */
  it('deixa de fora o pedido pausado por contestacao', async () => {
    const { avisos } = montar();

    const ids = (await avisos.doAdvogado(ANA)).pedidos.map((p) => p.pedidoId);

    expect(ids).not.toContain('p6');
  });

  it('advogado sem mensagem nova recebe zero', async () => {
    const { avisos } = montar();

    expect(await avisos.doAdvogado('uid-sem-nada')).toEqual({
      observacoesNaoVistas: 0,
      pedidos: [],
    });
  });

  /* So leitura: a consulta do painel, a cada minuto, nao escreve nada. */
  it('nao escreve', async () => {
    const { banco, avisos } = montar();

    await avisos.doAdvogado(ANA);

    expect(banco.escritas).toEqual([]);
  });
});
