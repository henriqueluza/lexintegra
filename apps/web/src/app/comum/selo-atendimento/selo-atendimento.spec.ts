import { TestBed } from '@angular/core/testing';
import { SeloAtendimento } from './selo-atendimento';

describe('SeloAtendimento', () => {
  it.each([
    ['nova', 'Recebida'],
    ['em_atendimento', 'Em atendimento'],
    ['encerrada', 'Encerrada'],
  ] as const)('mostra o rotulo de %s', (estado, rotulo) => {
    const fixture = TestBed.createComponent(SeloAtendimento);
    fixture.componentRef.setInput('estado', estado);
    fixture.detectChanges();
    const selo = (fixture.nativeElement as HTMLElement).querySelector('.selo');
    expect(selo?.textContent?.trim()).toBe(rotulo);
    expect(selo?.classList.contains(`selo--${estado}`)).toBe(true);
  });
});
