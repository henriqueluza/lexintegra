import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import {
  ROTULO_DO_ATENDIMENTO,
  type AtendimentoDoAdmin,
  type EstadoDoAtendimento,
} from 'shared/esquemas/atendimento';
import { formatarTelefone } from 'shared/telefone';
import { ApiAtendimentosService } from '../../autenticacao/api-atendimentos.service';
import { SeloAtendimento } from '../../comum/selo-atendimento/selo-atendimento';
import { Botao } from '../../ui/botao/botao';
import { EstadoVazio } from '../../ui/estado-vazio/estado-vazio';
import { MensagemErro } from '../../ui/mensagem-erro/mensagem-erro';
import { mensagemDoErro } from '../erros';

type Filtro = 'abertas' | EstadoDoAtendimento | 'todas';

interface AcaoDeEstado {
  readonly estado: EstadoDoAtendimento;
  readonly rotulo: string;
  readonly principal: boolean;
}

/**
 * Cada estado oferece so o que faz sentido a partir dele. O servidor aceita
 * qualquer transicao (e uma caixa de entrada, nao uma maquina de estados);
 * a tela e que evita botao inutil. "Reabrir" volta para `em_atendimento`: quem
 * reabre ja conhece o caso, e `nova` quer dizer "ninguem pegou".
 */
const ACOES: Readonly<Record<EstadoDoAtendimento, readonly AcaoDeEstado[]>> = {
  nova: [
    { estado: 'em_atendimento', rotulo: 'Em atendimento', principal: true },
    { estado: 'encerrada', rotulo: 'Encerrar', principal: false },
  ],
  em_atendimento: [
    { estado: 'encerrada', rotulo: 'Encerrar', principal: true },
  ],
  encerrada: [
    { estado: 'em_atendimento', rotulo: 'Reabrir', principal: false },
  ],
};

/**
 * A caixa de entrada das solicitacoes de atendimento (servico fora do
 * catalogo). A resposta ao cliente e feita por e-mail ou telefone, fora da
 * plataforma; aqui o escritorio so acompanha em que pe cada caso esta.
 *
 * Lista de cartoes e nao `app-tabela`: a mensagem pode ter 4000 caracteres e
 * numa celula de tabela viraria uma coluna ilegivel. A mensagem e dado
 * sensivel de caso juridico: so aparece nesta tela, atras do login.
 */
@Component({
  selector: 'app-admin-atendimentos',
  imports: [Botao, EstadoVazio, MensagemErro, SeloAtendimento],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin-atendimentos.html',
  styleUrl: './admin-atendimentos.css',
})
export class AdminAtendimentos implements OnInit {
  private readonly api = inject(ApiAtendimentosService);

  protected readonly filtros: readonly {
    valor: Filtro;
    rotulo: string;
  }[] = [
    { valor: 'abertas', rotulo: 'Não encerradas' },
    { valor: 'nova', rotulo: 'Recebidas' },
    { valor: 'em_atendimento', rotulo: 'Em atendimento' },
    { valor: 'encerrada', rotulo: 'Encerradas' },
    { valor: 'todas', rotulo: 'Todas' },
  ];

  protected readonly filtro = signal<Filtro>('abertas');
  protected readonly itens = signal<readonly AtendimentoDoAdmin[]>([]);
  protected readonly carregando = signal(true);
  protected readonly falhaDaLista = signal(false);
  protected readonly emCurso = signal<string | null>(null);
  protected readonly falha = signal<string | null>(null);
  protected readonly expandidas = signal<ReadonlySet<string>>(new Set());

  protected readonly visiveis = computed(() => {
    const filtro = this.filtro();
    return this.itens().filter((item) =>
      filtro === 'todas'
        ? true
        : filtro === 'abertas'
          ? item.estado !== 'encerrada'
          : item.estado === filtro,
    );
  });

  ngOnInit(): void {
    void this.recarregar();
  }

  protected acoesDe(item: AtendimentoDoAdmin): readonly AcaoDeEstado[] {
    return ACOES[item.estado];
  }

  protected rotuloDoTipo(item: AtendimentoDoAdmin): string {
    return ROTULO_DO_ATENDIMENTO[item.tipo];
  }

  protected data(item: AtendimentoDoAdmin): string {
    return item.criadoEm === null
      ? '—'
      : new Date(item.criadoEm).toLocaleString('pt-BR', {
          timeZone: 'America/Sao_Paulo',
          dateStyle: 'short',
          timeStyle: 'short',
        });
  }

  protected telefoneFormatado(item: AtendimentoDoAdmin): string | null {
    return item.telefone === null ? null : formatarTelefone(item.telefone);
  }

  /** `tel:` com o codigo do pais: abre certo no celular e no softphone. */
  protected telefoneHref(item: AtendimentoDoAdmin): string {
    return `tel:+55${item.telefone ?? ''}`;
  }

  protected longa(item: AtendimentoDoAdmin): boolean {
    return item.mensagem.length > 280;
  }

  protected aberta(id: string): boolean {
    return this.expandidas().has(id);
  }

  protected alternar(id: string): void {
    const proximas = new Set(this.expandidas());
    if (!proximas.delete(id)) proximas.add(id);
    this.expandidas.set(proximas);
  }

  protected async mudar(
    item: AtendimentoDoAdmin,
    estado: EstadoDoAtendimento,
  ): Promise<void> {
    if (this.emCurso() !== null) return;
    this.emCurso.set(item.id);
    this.falha.set(null);
    try {
      const atualizado = await this.api.mudarEstado(item.id, estado);
      this.itens.update((atuais) =>
        atuais.map((atual) => (atual.id === item.id ? atualizado : atual)),
      );
    } catch (erro) {
      this.falha.set(mensagemDoErro(erro));
    } finally {
      this.emCurso.set(null);
    }
  }

  private async recarregar(): Promise<void> {
    this.carregando.set(true);
    this.falhaDaLista.set(false);
    try {
      this.itens.set(await this.api.listarDoAdmin());
    } catch {
      this.falhaDaLista.set(true);
    } finally {
      this.carregando.set(false);
    }
  }
}
