import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  type AbstractControl,
  type ValidationErrors,
  Validators,
} from '@angular/forms';
import {
  MAXIMO_DE_ATENDIMENTOS_ABERTOS,
  ROTULO_DO_ATENDIMENTO,
  TAMANHO_MAXIMO_DA_MENSAGEM,
  TAMANHO_MINIMO_DA_MENSAGEM,
  TIPOS_DE_ATENDIMENTO,
  type AtendimentoDoCliente,
  type TipoDeAtendimento,
} from 'shared/esquemas/atendimento';
import { normalizarTelefone, telefoneEhValido } from 'shared/telefone';
import { ApiAtendimentosService } from '../../autenticacao/api-atendimentos.service';
import { SeloAtendimento } from '../../comum/selo-atendimento/selo-atendimento';
import { Botao } from '../../ui/botao/botao';
import { Campo } from '../../ui/campo/campo';
import { EstadoVazio } from '../../ui/estado-vazio/estado-vazio';
import {
  GrupoOpcoes,
  type OpcaoGrupo,
} from '../../ui/grupo-opcoes/grupo-opcoes';
import { MensagemErro } from '../../ui/mensagem-erro/mensagem-erro';
import { mensagemDoErro } from '../erros';

/** A partir daqui a mensagem da lista e recolhida e ganha "Ler tudo". */
const LIMITE_DA_PREVIA = 180;

/** Telefone e opcional: vazio passa, preenchido precisa ter DDD. */
function telefoneOpcional(controle: AbstractControl): ValidationErrors | null {
  const bruto = String(controle.value ?? '').trim();
  if (bruto === '') return null;
  return telefoneEhValido(normalizarTelefone(bruto))
    ? null
    : { telefone: true };
}

/** "   " nao e mensagem: o tamanho conta sem as pontas, como no servidor. */
function mensagemMinima(controle: AbstractControl): ValidationErrors | null {
  const tamanho = String(controle.value ?? '').trim().length;
  return tamanho >= TAMANHO_MINIMO_DA_MENSAGEM ? null : { minima: true };
}

/**
 * "Fale com o escritorio": o cliente pede um servico que nao esta no catalogo
 * (defesa em processo, propositura de acao, audiencia, diligencia
 * administrativa). Nao e compra e nao gera cobranca; o escritorio avalia e
 * responde por e-mail ou telefone, fora da plataforma.
 *
 * So existe para cliente autenticado (rota filha de `painel`): um formulario
 * publico seria a primeira rota publica a chamar a API (regra inviolavel 10).
 * A validacao daqui e conveniencia; o servidor e a fonte da verdade, inclusive
 * do teto de solicitacoes abertas (409).
 */
@Component({
  selector: 'app-cliente-atendimento',
  imports: [
    Botao,
    Campo,
    EstadoVazio,
    GrupoOpcoes,
    MensagemErro,
    ReactiveFormsModule,
    SeloAtendimento,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './cliente-atendimento.html',
  styleUrl: './cliente-atendimento.css',
})
export class ClienteAtendimento implements OnInit {
  private readonly api = inject(ApiAtendimentosService);

  protected readonly maximoAbertas = MAXIMO_DE_ATENDIMENTOS_ABERTOS;
  protected readonly minimo = TAMANHO_MINIMO_DA_MENSAGEM;
  protected readonly maximo = TAMANHO_MAXIMO_DA_MENSAGEM;
  protected readonly limitePrevia = LIMITE_DA_PREVIA;

  protected readonly opcoes: readonly OpcaoGrupo[] = TIPOS_DE_ATENDIMENTO.map(
    (valor) => ({ valor, rotulo: ROTULO_DO_ATENDIMENTO[valor] }),
  );

  protected readonly formulario = new FormGroup({
    tipo: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    mensagem: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        mensagemMinima,
        Validators.maxLength(TAMANHO_MAXIMO_DA_MENSAGEM),
      ],
    }),
    telefone: new FormControl('', {
      nonNullable: true,
      validators: [telefoneOpcional],
    }),
  });

  protected readonly solicitacoes = signal<readonly AtendimentoDoCliente[]>([]);
  protected readonly carregando = signal(true);
  protected readonly falhaDaLista = signal(false);
  protected readonly enviando = signal(false);
  protected readonly enviado = signal(false);
  protected readonly falha = signal<string | null>(null);
  protected readonly tentou = signal(false);
  protected readonly expandidas = signal<ReadonlySet<string>>(new Set());
  /** Tamanho da mensagem digitada, para o contador. */
  protected readonly digitados = signal(0);

  protected readonly abertas = computed(
    () => this.solicitacoes().filter((s) => s.estado !== 'encerrada').length,
  );

  constructor() {
    this.formulario.controls.mensagem.valueChanges.subscribe((valor) =>
      this.digitados.set(valor.length),
    );
  }

  ngOnInit(): void {
    void this.recarregar();
  }

  protected rotuloDoTipo(tipo: TipoDeAtendimento): string {
    return ROTULO_DO_ATENDIMENTO[tipo];
  }

  protected data(solicitacao: AtendimentoDoCliente): string {
    return solicitacao.criadoEm === null
      ? '—'
      : new Date(solicitacao.criadoEm).toLocaleString('pt-BR', {
          timeZone: 'America/Sao_Paulo',
          dateStyle: 'short',
          timeStyle: 'short',
        });
  }

  protected longa(solicitacao: AtendimentoDoCliente): boolean {
    return solicitacao.mensagem.length > LIMITE_DA_PREVIA;
  }

  protected aberta(id: string): boolean {
    return this.expandidas().has(id);
  }

  protected alternar(id: string): void {
    const proximas = new Set(this.expandidas());
    if (!proximas.delete(id)) proximas.add(id);
    this.expandidas.set(proximas);
  }

  /** O erro de um campo so aparece depois de tocar ou de tentar enviar. */
  protected erroDe(nome: 'tipo' | 'mensagem' | 'telefone'): string | null {
    const controle = this.formulario.controls[nome];
    if (controle.valid || !(controle.touched || this.tentou())) return null;
    switch (nome) {
      case 'tipo':
        return 'Escolha o tipo de serviço.';
      case 'telefone':
        return 'Informe um telefone com DDD, ou deixe em branco.';
      case 'mensagem':
        return controle.hasError('maxlength')
          ? `A mensagem pode ter no máximo ${String(this.maximo)} caracteres.`
          : `Conte um pouco mais sobre o caso (pelo menos ${String(this.minimo)} caracteres).`;
    }
  }

  protected async enviar(): Promise<void> {
    this.tentou.set(true);
    this.enviado.set(false);
    this.falha.set(null);
    this.formulario.markAllAsTouched();
    if (this.formulario.invalid || this.enviando()) return;

    const { tipo, mensagem, telefone } = this.formulario.getRawValue();
    this.enviando.set(true);
    try {
      await this.api.solicitar({
        tipo: tipo as TipoDeAtendimento,
        mensagem: mensagem.trim(),
        ...(telefone.trim() === '' ? {} : { telefone: telefone.trim() }),
      });
      this.formulario.reset();
      this.tentou.set(false);
      this.enviado.set(true);
      await this.recarregar();
    } catch (erro) {
      this.falha.set(
        mensagemDoErro(erro, {
          409: `Você já tem ${String(this.maximoAbertas)} solicitações em andamento. Aguarde o retorno do escritório antes de enviar outra.`,
          429: 'Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente de novo.',
        }),
      );
    } finally {
      this.enviando.set(false);
    }
  }

  private async recarregar(): Promise<void> {
    this.falhaDaLista.set(false);
    try {
      this.solicitacoes.set(await this.api.listarDoCliente());
    } catch {
      this.falhaDaLista.set(true);
    } finally {
      this.carregando.set(false);
    }
  }
}
