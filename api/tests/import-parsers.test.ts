import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseAmount, parseCsv, parseDate, parseOfx, parseStatement, splitCsvLine } from '../src/modules/imports/parsers.js';

const fixture = (name: string) => fs.readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

describe('parseAmount', () => {
  it.each([
    ['1.234,56', 123456],
    ['-1.234,56', -123456],
    ['1,234.56', 123456],
    ['R$ -12,30', -1230],
    ['(12,30)', -1230],
    ['12,30 D', -1230],
    ['12,30 C', 1230],
    ['12,30-', -1230],
    ['-45.90', -4590],
    ['12.5', 1250],
    ['1.234', 123400],
    ['1.234.567', 123456700],
    ['+80', 8000],
    ['0,005', 1],
    ['  3500,00 ', 350000],
  ])('%s → %i centavos', (raw, expected) => {
    expect(parseAmount(raw)).toBe(expected);
  });

  it.each(['', 'abc', '--', '1-2', undefined])('rejeita %s', (raw) => {
    expect(parseAmount(raw as string)).toBeNull();
  });
});

describe('parseDate', () => {
  it.each([
    ['2026-11-05', '2026-11-05'],
    ['05/11/2026', '2026-11-05'],
    ['5/1/26', '2026-01-05'],
    ['05-11-2026', '2026-11-05'],
    ['05.11.2026', '2026-11-05'],
    ['20261105', '2026-11-05'],
    ['20261102100000[-3:BRT]', '2026-11-02'],
    ['2026-11-05T10:00:00Z', '2026-11-05'],
  ])('%s → %s', (raw, expected) => {
    expect(parseDate(raw)).toBe(expected);
  });

  it.each(['31/02/2026', '2026-13-01', 'ontem', ''])('rejeita %s', (raw) => {
    expect(parseDate(raw)).toBeNull();
  });
});

describe('splitCsvLine', () => {
  it('respeita aspas e aspas escapadas', () => {
    expect(splitCsvLine('01/01/2026;"Loja ""X""; Centro";-10,00', ';')).toEqual(['01/01/2026', 'Loja "X"; Centro', '-10,00']);
  });
});

describe('parseCsv', () => {
  it('lê extrato no formato Nubank (vírgula, valor com sinal)', () => {
    const { rows, columns } = parseCsv(fixture('nubank-conta.csv'));
    expect(columns).toMatchObject({ date: 'Data', description: 'Descrição', amount: 'Valor' });
    expect(rows.map((r) => [r.date, r.amount])).toEqual([
      ['2026-11-05', 850000],
      ['2026-11-06', -4590],
      ['2026-11-06', -4590],
      ['2026-11-10', -120000],
    ]);
    // Linhas idênticas recebem IDs diferentes, mas estáveis
    expect(rows[1].externalId).not.toBe(rows[2].externalId);
    expect(parseCsv(fixture('nubank-conta.csv')).rows[2].externalId).toBe(rows[2].externalId);
  });

  it('lê extrato com cabeçalho após informações da conta, débito/crédito separados e linha de saldo', () => {
    const { rows, warnings, columns } = parseCsv(fixture('itau-extrato.csv'));
    expect(columns).toMatchObject({ date: 'Data', description: 'Lançamento', debit: 'Débito (R$)', credit: 'Crédito (R$)' });
    expect(rows.map((r) => [r.description, r.amount])).toEqual([
      ['PIX ENVIADO; JOAO', -15000],
      ['UBER TRIP 8821', -2345],
      ['SALARIO EMPRESA X', 654321],
    ]);
    expect(warnings).toEqual([
      '1 linha(s) ignorada(s) por data, descrição ou valor inválido (linha 10).',
      '1 linha(s) de saldo ignorada(s).',
    ]);
  });

  it('reimporta o CSV exportado pelo próprio FinTrack, com categoria e sem transferências', () => {
    const csv = '﻿Data;Descrição;Tipo;Categoria;Conta;Conta destino;Valor;Pago;Observações\n' +
      '2026-11-01;Mercado;Despesa;Alimentação;Carteira;;-123,45;Sim;\n' +
      '2026-11-02;Reserva;Transferência;;Carteira;Poupança;100,00;Sim;\n' +
      '2026-11-03;Salário;Receita;Salário;Carteira;;5000,00;Sim;';
    const { rows, warnings } = parseCsv(csv);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ amount: -12345, categoryName: 'Alimentação' });
    expect(warnings[0]).toContain('1 transferência(s) ignorada(s)');
  });

  it('inverte sinais para faturas de cartão', () => {
    const { rows } = parseCsv('date,title,amount\n2026-11-03,Padaria,12.50\n2026-11-04,Pagamento recebido,-500.00', {
      invertSigns: true,
    });
    expect(rows.map((r) => r.amount)).toEqual([-1250, 50000]);
  });

  it('aceita mapeamento manual de colunas', () => {
    const csv = 'quando|o que|quanto\n01/11/2026|Café|-7,50';
    expect(() => parseCsv(csv)).toThrow(expect.objectContaining({ code: 'CSV_COLUMNS_NOT_FOUND' }));
    const { rows } = parseCsv(csv, { mapping: { date: 0, description: 1, amount: 2 } });
    expect(rows[0]).toMatchObject({ date: '2026-11-01', description: 'Café', amount: -750 });
  });
});

describe('parseOfx', () => {
  it('lê OFX 1.x (SGML) com vírgula decimal e entidades', () => {
    const { rows, format } = parseOfx(fixture('banco-sgml.ofx'));
    expect(format).toBe('OFX');
    expect(rows).toEqual([
      expect.objectContaining({ date: '2026-11-02', amount: -8990, description: 'NETFLIX.COM', externalId: 'ofx:20261102001' }),
      expect.objectContaining({ date: '2026-11-05', amount: 350000, description: 'SALARIO EMPRESA' }),
      expect.objectContaining({ amount: -3210, description: 'DROGASIL & CIA' }),
    ]);
  });

  it('lê OFX 2.x (XML) de cartão de crédito', () => {
    const { rows } = parseStatement(fixture('cartao-xml.ofx'));
    expect(rows.map((r) => [r.externalId, r.amount])).toEqual([
      ['ofx:cc-1', -25000],
      ['ofx:cc-2', 25000],
    ]);
  });
});
