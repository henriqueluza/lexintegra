import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
  type OnInit,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  BLOCOS_ANAMNESE,
  type FichaAnamnese,
  type PerguntaAnamnese,
  type RespostaAnamnese,
} from 'shared/anamnese';
import {
  MOTIVO_DA_FICHA_FECHADA,
  type FichaDoPedidoParaCliente,
  type PerguntaDoServico,
} from 'shared/ficha-do-pedido';
import { ApiClienteService } from '../../autenticacao/api-cliente.service';
import { FichaLeitura } from '../../comum/ficha-leitura/ficha-leitura';
import { Botao } from '../../ui/botao/botao';
import { Campo } from '../../ui/campo/campo';
import type { Mascara } from '../../ui/campo/mascaras';
import { Carregando } from '../../ui/carregando/carregando';
import {
  GrupoOpcoes,
  type OpcaoGrupo,
  type ValorGrupo,
} from '../../ui/grupo-opcoes/grupo-opcoes';
import { MensagemErro } from '../../ui/mensagem-erro/mensagem-erro';
import { mensagemDoErro } from '../erros';
import {
  criarOutros,
  criarRespostasFixas,
  mensagemDoControle,
  preencherFixa,
  sincronizarFixa,
} from './formulario-fixo';
import {
  criarGrupoDoServico,
  erroDoServico,
  opcoesDa,
  respostasDoGrupo,
  type GrupoDoServico,
} from './formulario-servico';

/** Redacao da interface; decisoes de aprovacao estao em docs/revisao-frontend.md. */
export const AVISO_FICHA =
  'As perguntas são sobre a sua empresa. As de marcar são obrigatórias; os campos de texto são opcionais. As respostas ficam visíveis só para o advogado responsável por este pedido e para a administração do escritório.';

/** Resposta 3.4 do escritorio: a correcao fecha quando o pedido vai ao advogado. */
export const AVISO_JANELA =
  'Você pode corrigir esta ficha até o pedido ser encaminhado ao advogado. Depois disso, ela fica disponível só para consulta.';

/**
 * A ficha DE UM PEDIDO (Bloco B do lote de novembro de 2026): preencher, ver e
 * corrigir, numa tela so. A parte fixa (`shared/anamnese`) e igual para todo
 * servico; as perguntas do servico vem congeladas no pedido.
 *
 * QUEM DECIDE SE AINDA DA PARA CORRIGIR E O SERVIDOR (`motivo`). Com a janela
 * fechada, a tela so mostra as respostas; um envio fora de hora seria recusado
 * com 409 de qualquer forma, e a tela entao recarrega e mostra por que.
 */
@Component({
  selector: 'app-cliente-ficha',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    Botao,
    Campo,
    Carregando,
    FichaLeitura,
    GrupoOpcoes,
    MensagemErro,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './cliente-ficha.html',
  styleUrl: './cliente-ficha.css',
})
export class ClienteFicha implements OnInit {
  private readonly api = inject(ApiClienteService);
  private readonly pedidoId =
    inject(ActivatedRoute).snapshot.queryParamMap.get('pedido') ?? '';

  protected readonly aviso = AVISO_FICHA;
  protected readonly avisoJanela = AVISO_JANELA;
  protected readonly blocos = BLOCOS_ANAMNESE;
  protected readonly dados = signal<FichaDoPedidoParaCliente | null>(null);
  /** Com respostas gravadas e a janela aberta, a tela abre no resumo. */
  protected readonly editando = signal(false);
  protected readonly enviando = signal(false);
  protected readonly salva = signal(false);
  protected readonly falha = signal<string | null>(null);

  protected readonly respostas = criarRespostasFixas();
  protected readonly outros = criarOutros();
  protected servico: GrupoDoServico = criarGrupoDoServico([], null);

  constructor() {
    this.respostas.valueChanges
      .pipe(takeUntilDestroyed(inject(DestroyRef)))
      .subscribe(() => sincronizarFixa(this.respostas, this.outros));
  }

  async ngOnInit(): Promise<void> {
    await this.carregar();
  }

  protected motivo(): string | null {
    const motivo = this.dados()?.motivo ?? null;
    return motivo === null ? null : MOTIVO_DA_FICHA_FECHADA[motivo];
  }

  protected opcoes(pergunta: PerguntaAnamnese): readonly OpcaoGrupo[] {
    return pergunta.opcoes ?? [];
  }

  protected opcoesDoServico(
    pergunta: PerguntaDoServico,
  ): readonly OpcaoGrupo[] {
    return opcoesDa(pergunta);
  }

  protected texto(chave: string): FormControl<string> {
    return this.respostas.controls[chave] as FormControl<string>;
  }

  protected textoDoServico(id: string): FormControl<string> {
    return this.servico.controls[id] as FormControl<string>;
  }

  protected marcarDoServico(id: string): FormControl<ValorGrupo> {
    return this.servico.controls[id];
  }

  protected visivel(pergunta: PerguntaAnamnese): boolean {
    return this.respostas.controls[pergunta.chave].enabled;
  }

  protected outroVisivel(pergunta: PerguntaAnamnese): boolean {
    return this.outros.controls[pergunta.chave]?.enabled ?? false;
  }

  protected tipoDoCampo(pergunta: PerguntaAnamnese): 'text' | 'email' | 'tel' {
    if (pergunta.formato === 'email') return 'email';
    if (pergunta.formato === 'telefone') return 'tel';
    return 'text';
  }

  protected mascaraDa(pergunta: PerguntaAnamnese): Mascara | null {
    return pergunta.formato === 'telefone' || pergunta.formato === 'cnpj'
      ? pergunta.formato
      : null;
  }

  protected erroDa(pergunta: PerguntaAnamnese): string | null {
    return mensagemDoControle(this.respostas.controls[pergunta.chave]);
  }

  protected erroDoOutro(pergunta: PerguntaAnamnese): string | null {
    return mensagemDoControle(this.outros.controls[pergunta.chave]);
  }

  protected erroDaDoServico(pergunta: PerguntaDoServico): string | null {
    return erroDoServico(this.servico.controls[pergunta.id]);
  }

  protected corrigir(): void {
    this.salva.set(false);
    this.editando.set(true);
  }

  protected async enviar(): Promise<void> {
    const dados = this.dados();
    if (dados === null || this.enviando()) return;
    for (const grupo of [this.respostas, this.outros, this.servico]) {
      grupo.markAllAsTouched();
    }
    if (this.respostas.invalid || this.outros.invalid || this.servico.invalid) {
      this.falha.set('Revise as respostas destacadas antes de enviar.');
      return;
    }

    this.enviando.set(true);
    this.falha.set(null);
    try {
      const gravada = await this.api.gravarFichaDoPedido(this.pedidoId, {
        /* `value`, e nao `getRawValue`: o que esta desabilitado nao vai. */
        fixa: {
          respostas: this.respostas.value as Record<string, RespostaAnamnese>,
          outros: this.outros.value as Record<string, string>,
        },
        servico: respostasDoGrupo(dados.perguntasDoServico, this.servico),
      });
      this.dados.set(gravada);
      this.editando.set(false);
      this.salva.set(true);
    } catch (erro) {
      /* A janela fechou enquanto a pessoa preenchia: a tela mostra o motivo. */
      if (erro instanceof HttpErrorResponse && erro.status === 409) {
        await this.carregar();
        return;
      }
      this.falha.set(mensagemDoErro(erro));
    } finally {
      this.enviando.set(false);
    }
  }

  private async carregar(): Promise<void> {
    try {
      const dados = await this.api.obterFichaDoPedido(this.pedidoId);
      const base: FichaAnamnese | null =
        dados.respostas?.fixa ?? dados.sugestao;
      preencherFixa(this.respostas, this.outros, base, dados.preenchimento);
      this.servico = criarGrupoDoServico(
        dados.perguntasDoServico,
        dados.respostas?.servico ?? null,
      );
      this.editando.set(dados.motivo === null && dados.respostas === null);
      this.dados.set(dados);
    } catch (erro) {
      this.falha.set(mensagemDoErro(erro));
    }
  }
}
