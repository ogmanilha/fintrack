import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, money, test } from './fixtures';

const FIXTURES = path.resolve(__dirname, '../../api/tests/fixtures');
const importRows = (page: Page) => page.getByTestId('import-row');

async function upload(page: Page, file: string | { name: string; mimeType: string; buffer: Buffer }) {
  await page.getByLabel('Arquivo do extrato').setInputFiles(typeof file === 'string' ? path.join(FIXTURES, file) : file);
}

test.describe('Importação de extratos', () => {
  test('importa OFX com revisão e não duplica ao reenviar', async ({ page, user: _user }) => {
    await page.goto('/transactions');
    await page.getByRole('link', { name: 'Importar' }).click();
    await expect(page.getByRole('heading', { name: 'Importar extrato' })).toBeVisible();

    await upload(page, 'banco-sgml.ofx');
    await expect(page.getByText('banco-sgml.ofx')).toBeVisible();
    await expect(page.getByText('OFX · para Carteira')).toBeVisible();
    await expect(importRows(page)).toHaveCount(3);
    await expect(page.getByText('3 novo(s)')).toBeVisible();

    // Categorias sugeridas por palavras-chave
    const netflix = importRows(page).first();
    await expect(netflix.getByRole('combobox').locator('option:checked')).toHaveText('Assinaturas');
    const drogasil = importRows(page).nth(2);
    await expect(drogasil.getByRole('combobox').locator('option:checked')).toHaveText('Saúde');

    // Revisão: edita descrição, troca categoria e desmarca um item
    await netflix.getByRole('textbox').fill('Netflix');
    await drogasil.getByRole('combobox').selectOption({ label: 'Outras despesas' });
    await page.getByRole('checkbox', { name: 'Importar SALARIO EMPRESA' }).uncheck();
    await expect(page.getByText('2 de 3 selecionado(s)')).toBeVisible();

    await page.getByRole('button', { name: 'Importar 2 lançamento(s)' }).click();
    await expect(page.getByRole('heading', { name: '2 lançamento(s) importado(s)' })).toBeVisible();

    await page.getByRole('button', { name: 'Ver lançamentos' }).click();
    await expect(page).toHaveURL(/month=all/);
    const txRows = page.locator('table tbody tr');
    await expect(txRows).toHaveCount(2);
    await expect(txRows.filter({ hasText: 'Netflix' })).toContainText('Assinaturas');
    await expect(txRows.filter({ hasText: 'DROGASIL & CIA' })).toContainText('Outras despesas');

    // Reenviar o mesmo arquivo: os dois importados são reconhecidos
    await page.goto('/import');
    await upload(page, 'banco-sgml.ofx');
    await expect(page.getByText('2 já importado(s)')).toBeVisible();
    await expect(page.getByText('1 novo(s)')).toBeVisible();
    await expect(page.getByText('1 de 3 selecionado(s)')).toBeVisible();
    await page.getByRole('button', { name: 'Importar 1 lançamento(s)' }).click();
    await expect(page.getByRole('heading', { name: '1 lançamento(s) importado(s)' })).toBeVisible();

    await page.goto('/accounts');
    await expect(page.locator('.card', { hasText: 'Carteira' })).toContainText(money('R$ 3.378,00'));
  });

  test('pede as colunas quando o CSV não é reconhecido', async ({ page, user: _user }) => {
    await page.goto('/import');
    await upload(page, {
      name: 'planilha.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('quando|o que|quanto\n01/11/2026|Café da manhã|-7,50\n02/11/2026|Reembolso|20,00'),
    });

    await expect(page.getByRole('heading', { name: 'Indique as colunas do arquivo' })).toBeVisible();
    await expect(page.getByRole('cell', { name: 'Café da manhã' })).toBeVisible();
    await page.getByLabel('Coluna da data').selectOption({ label: 'quando' });
    await page.getByLabel('Coluna da descrição').selectOption({ label: 'o que' });
    await page.getByLabel('Coluna do valor').selectOption({ label: 'quanto' });
    await page.getByRole('button', { name: 'Aplicar colunas' }).click();

    await expect(importRows(page)).toHaveCount(2);
    await expect(importRows(page).first()).toContainText(money('R$ 7,50'));
    await expect(importRows(page).nth(1)).toContainText(money('+R$ 20,00'));
  });

  test('inverte sinais de fatura de cartão e lê arquivo em windows-1252', async ({ page, user: _user }) => {
    await page.goto('/import');
    // Fatura: compras positivas. Arquivo salvo em Latin-1 (comum em exportações do Excel)
    const csv = 'Data;Descrição;Valor\n03/11/2026;Padaria São João;12,50\n10/11/2026;Pagamento recebido;-500,00\n';
    await upload(page, { name: 'fatura.csv', mimeType: 'text/csv', buffer: Buffer.from(csv, 'latin1') });

    await expect(page.getByRole('textbox', { name: 'Descrição da linha 2' })).toHaveValue('Padaria São João');
    await expect(importRows(page).first()).toContainText('+R$');

    await page.getByLabel('Inverter sinais (fatura de cartão)').check();
    await expect(importRows(page).first()).not.toContainText('+R$');
    await expect(importRows(page).first().getByRole('combobox').locator('option:checked')).toHaveText('Alimentação');
    await expect(importRows(page).nth(1)).toContainText(money('+R$ 500,00'));
  });

  test('mostra avisos de linhas ignoradas', async ({ page, user: _user }) => {
    await page.goto('/import');
    await upload(page, 'itau-extrato.csv');
    await expect(importRows(page)).toHaveCount(3);
    await expect(page.getByText('1 linha(s) de saldo ignorada(s).')).toBeVisible();
    await expect(page.getByText(/linha 10/)).toBeVisible();
  });
});
