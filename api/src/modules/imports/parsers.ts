/**
 * Parsers de extratos bancários (CSV e OFX) — funções puras, sem acesso ao banco.
 * Valores sempre convertidos para centavos inteiros sem passar por ponto flutuante.
 */
import crypto from 'node:crypto';
import { AppError } from '../../lib/errors.js';

export interface ParsedRow {
  /** Linha no arquivo (1-based) ou posição no OFX, para mensagens. */
  line: number;
  /** YYYY-MM-DD */
  date: string;
  description: string;
  /** Centavos com sinal: negativo = saída. */
  amount: number;
  externalId: string;
  /** Nome de categoria vindo do arquivo (ex.: CSV exportado pelo FinTrack). */
  categoryName?: string;
}

export interface ParseResult {
  format: 'CSV' | 'OFX';
  rows: ParsedRow[];
  warnings: string[];
  columns?: Partial<Record<ColumnKey, string>>;
}

export type ColumnKey = 'date' | 'description' | 'amount' | 'credit' | 'debit' | 'category' | 'type';
export type ColumnMapping = Partial<Record<ColumnKey, number>>;

export const MAX_ROWS = 2000;
const MAX_DESCRIPTION = 120;

/* ------------------------------------------------------------------ */
/* Utilitários                                                         */
/* ------------------------------------------------------------------ */

export function normalizeText(value: string) {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9& ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanDescription(value: string) {
  const s = value.replace(/\s+/g, ' ').trim();
  return s.length > MAX_DESCRIPTION ? s.slice(0, MAX_DESCRIPTION).trim() : s;
}

/**
 * Converte valores monetários em vários formatos para centavos:
 * "1.234,56", "-1.234,56", "1,234.56", "R$ -12,30", "(12,30)", "12,30 D", "12,30-", "-12.5".
 */
export function parseAmount(raw: string | undefined | null): number | null {
  if (raw === undefined || raw === null) return null;
  let s = String(raw).trim();
  if (!s) return null;

  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  const dc = s.match(/\s*([DC])$/i);
  if (dc) {
    negative = dc[1].toUpperCase() === 'D' ? !negative : negative;
    s = s.slice(0, dc.index);
  }
  s = s.replace(/[^\d,.+-]/g, '');
  if (s.endsWith('-')) {
    negative = !negative;
    s = s.slice(0, -1);
  }
  if (s.startsWith('-')) {
    negative = !negative;
    s = s.slice(1);
  } else if (s.startsWith('+')) {
    s = s.slice(1);
  }
  if (!s || /[+-]/.test(s)) return null;

  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  const sepIndex = Math.max(lastComma, lastDot);
  let intPart = s;
  let decPart = '';

  if (sepIndex !== -1) {
    const sep = s[sepIndex];
    const after = s.slice(sepIndex + 1);
    const bothKinds = lastComma !== -1 && lastDot !== -1;
    const occurrences = s.split(sep).length - 1;
    // Regras:
    //  - os dois separadores presentes → o último é o decimal ("1.234,56" / "1,234.56")
    //  - um só tipo repetido → milhar ("1.234.567")
    //  - "." único seguido de 3 dígitos → milhar no padrão brasileiro ("1.234")
    //  - caso contrário → decimal ("12,30", "12.5", "-45.90")
    const isThousands = !bothKinds && (occurrences > 1 || (sep === '.' && after.length === 3));
    if (isThousands) {
      intPart = s.replace(/[.,]/g, '');
    } else {
      intPart = s.slice(0, sepIndex).replace(/[.,]/g, '');
      decPart = after;
    }
  }

  if (!/^\d*$/.test(intPart) || !/^\d*$/.test(decPart) || (!intPart && !decPart)) return null;

  const cents = Number(intPart || '0') * 100 + (decPart ? Math.round(Number(`0.${decPart}`) * 100) : 0);
  if (!Number.isSafeInteger(cents)) return null;
  return negative ? -cents : cents;
}

function isValidDate(y: number, m: number, d: number) {
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d && y >= 1970 && y <= 2100;
}

/** Aceita YYYY-MM-DD, DD/MM/YYYY, DD/MM/YY, DD-MM-YYYY, DD.MM.YYYY e YYYYMMDD (OFX). Retorna YYYY-MM-DD. */
export function parseDate(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const s = String(raw).trim();
  let y: number, m: number, d: number;

  let match = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (match) [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else if ((match = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})\b/))) {
    [d, m, y] = [Number(match[1]), Number(match[2]), Number(match[3])];
    if (y < 100) y += 2000;
  } else if ((match = s.match(/^(\d{4})(\d{2})(\d{2})/))) {
    [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  } else return null;

  if (!isValidDate(y, m, d)) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Linhas informativas comuns em extratos brasileiros que não são lançamentos. */
function isBalanceLine(description: string) {
  return /^(saldo|sdo|s d o)\b/.test(normalizeText(description));
}

/* ------------------------------------------------------------------ */
/* CSV                                                                 */
/* ------------------------------------------------------------------ */

function detectDelimiter(lines: string[]) {
  const candidates = [';', ',', '\t', '|'];
  let best = ';';
  let bestScore = -1;
  for (const c of candidates) {
    // Consistência: mesmo número de colunas nas primeiras linhas
    const counts = lines.slice(0, 15).map((l) => splitCsvLine(l, c).length);
    const max = Math.max(...counts);
    if (max < 2) continue;
    const score = counts.filter((n) => n === max).length * max;
    if (score > bestScore) {
      best = c;
      bestScore = score;
    }
  }
  return best;
}

export function splitCsvLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else current += ch;
    } else if (ch === '"' && current.trim() === '') {
      quoted = true;
      current = '';
    } else if (ch === delimiter) {
      cells.push(current.trim());
      current = '';
    } else current += ch;
  }
  cells.push(current.trim());
  return cells;
}

/** Divide em linhas respeitando quebras dentro de aspas e guarda o número real da linha no arquivo. */
function splitLines(content: string) {
  const lines: { text: string; number: number }[] = [];
  let current = '';
  let quoted = false;
  let lineNumber = 1;
  let startLine = 1;
  for (let i = 0; i < content.length; i++) {
    const ch = content[i];
    if (ch === '"') quoted = !quoted;
    if ((ch === '\n' || ch === '\r') && !quoted) {
      if (current.trim()) lines.push({ text: current, number: startLine });
      current = '';
      if (ch === '\r' && content[i + 1] === '\n') i++;
      lineNumber++;
      startLine = lineNumber;
    } else {
      if (ch === '\n') lineNumber++;
      current += ch;
    }
  }
  if (current.trim()) lines.push({ text: current, number: startLine });
  return lines;
}

const COLUMN_PATTERNS: Record<ColumnKey, (string | RegExp)[]> = {
  date: ['data', 'date', 'data lancamento', 'data de lancamento', 'data da transacao', 'data movimento', 'dt', /^data\b/, /\bdate\b/],
  description: [
    'descricao', 'description', 'historico', 'lancamento', 'title', 'titulo', 'memo', 'detalhes', 'estabelecimento',
    'identificacao', /descri/, /historico/, /estabelecimento/,
  ],
  amount: ['valor', 'value', 'amount', 'quantia', 'valor r', 'valor rs', 'montante', /^valor\b/, /\bamount\b/],
  credit: ['credito', 'creditos', 'entrada', 'entradas', 'credit', /credito/, /entrada/],
  debit: ['debito', 'debitos', 'saida', 'saidas', 'debit', /debito/, /saida/],
  category: ['categoria', 'category'],
  type: ['tipo', 'type'],
};

function findColumn(headers: string[], key: ColumnKey, taken: Set<number>) {
  const normalized = headers.map(normalizeText);
  for (const pattern of COLUMN_PATTERNS[key]) {
    const idx = normalized.findIndex(
      (h, i) => !taken.has(i) && (typeof pattern === 'string' ? h === pattern : pattern.test(h)),
    );
    if (idx !== -1) return idx;
  }
  return -1;
}

function detectColumns(headers: string[]): ColumnMapping | null {
  const taken = new Set<number>();
  const mapping: ColumnMapping = {};
  for (const key of ['date', 'amount', 'credit', 'debit', 'description', 'category', 'type'] as ColumnKey[]) {
    const idx = findColumn(headers, key, taken);
    if (idx !== -1) {
      mapping[key] = idx;
      taken.add(idx);
    }
  }
  const hasValue = mapping.amount !== undefined || mapping.credit !== undefined || mapping.debit !== undefined;
  return mapping.date !== undefined && mapping.description !== undefined && hasValue ? mapping : null;
}

function hashId(parts: (string | number)[]) {
  return crypto.createHash('sha1').update(parts.join('|')).digest('hex').slice(0, 32);
}

export function parseCsv(content: string, opts: { mapping?: ColumnMapping; invertSigns?: boolean } = {}): ParseResult {
  const lines = splitLines(content.replace(/^﻿/, ''));
  if (lines.length === 0) throw new AppError('O arquivo está vazio', 422, 'EMPTY_FILE');

  const delimiter = detectDelimiter(lines.map((l) => l.text));
  const table = lines.map((l) => splitCsvLine(l.text, delimiter));

  // O cabeçalho pode vir depois de algumas linhas de informações da conta
  let headerIndex = -1;
  let mapping: ColumnMapping | null = null;
  if (opts.mapping) {
    headerIndex = 0;
    mapping = opts.mapping;
  } else {
    for (let i = 0; i < Math.min(table.length, 20); i++) {
      mapping = detectColumns(table[i]);
      if (mapping) {
        headerIndex = i;
        break;
      }
    }
  }

  if (!mapping || headerIndex === -1) {
    throw new AppError(
      'Não identificamos as colunas de data, descrição e valor. Indique-as manualmente.',
      422,
      'CSV_COLUMNS_NOT_FOUND',
      { headers: table[0], sample: table.slice(1, 4) },
    );
  }

  const headers = table[headerIndex];
  const hasValue = mapping.amount !== undefined || mapping.credit !== undefined || mapping.debit !== undefined;
  if (mapping.date === undefined || mapping.description === undefined || !hasValue) {
    throw new AppError('Indique as colunas de data, descrição e valor', 422, 'INVALID_MAPPING');
  }
  const outOfRange = Object.values(mapping).some((i) => i === undefined || i < 0 || i >= headers.length);
  if (outOfRange) throw new AppError('Coluna inexistente no arquivo', 422, 'INVALID_MAPPING');

  const rows: ParsedRow[] = [];
  const warnings: string[] = [];
  const invalidLines: number[] = [];
  let balanceLines = 0;
  let transferLines = 0;
  const seen = new Map<string, number>();

  for (let i = headerIndex + 1; i < table.length; i++) {
    const cells = table[i];
    const lineNumber = lines[i].number;
    const get = (key: ColumnKey) => (mapping![key] !== undefined ? cells[mapping![key]!] ?? '' : '');

    if (cells.every((c) => !c)) continue;

    const description = cleanDescription(get('description'));
    if (description && isBalanceLine(description)) {
      balanceLines++;
      continue;
    }
    if (mapping.type !== undefined && normalizeText(get('type')) === 'transferencia') {
      transferLines++;
      continue;
    }

    const date = parseDate(get('date'));
    let amount: number | null;
    if (mapping.amount !== undefined) {
      amount = parseAmount(get('amount'));
    } else {
      const credit = parseAmount(get('credit')) ?? 0;
      const debit = parseAmount(get('debit')) ?? 0;
      amount = credit || debit ? Math.abs(credit) - Math.abs(debit) : null;
    }

    if (!date || amount === null || !description) {
      invalidLines.push(lineNumber);
      continue;
    }
    if (amount === 0) continue;
    if (opts.invertSigns) amount = -amount;

    // Linhas idênticas no mesmo arquivo são lançamentos legítimos (ex.: dois cafés no dia):
    // o índice de ocorrência mantém o ID estável ao reimportar o mesmo arquivo
    const baseKey = `${date}|${amount}|${normalizeText(description)}`;
    const occurrence = (seen.get(baseKey) ?? 0) + 1;
    seen.set(baseKey, occurrence);

    rows.push({
      line: lineNumber,
      date,
      description,
      amount,
      externalId: `csv:${hashId([baseKey, occurrence])}`,
      categoryName: get('category') || undefined,
    });
  }

  if (invalidLines.length) {
    const sample = invalidLines.slice(0, 5).join(', ');
    warnings.push(
      `${invalidLines.length} linha(s) ignorada(s) por data, descrição ou valor inválido (linha ${sample}${invalidLines.length > 5 ? '…' : ''}).`,
    );
  }
  if (balanceLines) warnings.push(`${balanceLines} linha(s) de saldo ignorada(s).`);
  if (transferLines) warnings.push(`${transferLines} transferência(s) ignorada(s) — registre-as entre contas no FinTrack.`);

  const columns: ParseResult['columns'] = {};
  for (const [key, idx] of Object.entries(mapping)) if (idx !== undefined) columns[key as ColumnKey] = headers[idx];

  return { format: 'CSV', rows, warnings, columns };
}

/* ------------------------------------------------------------------ */
/* OFX (1.x SGML e 2.x XML)                                           */
/* ------------------------------------------------------------------ */

function decodeEntities(s: string) {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, '&');
}

function ofxField(block: string, tag: string) {
  const match = block.match(new RegExp(`<${tag}>([^<\\r\\n]*)`, 'i'));
  return match ? decodeEntities(match[1].trim()) : '';
}

export function isOfx(content: string) {
  return /OFXHEADER|<OFX>/i.test(content.slice(0, 2000));
}

export function parseOfx(content: string): ParseResult {
  if (!isOfx(content)) throw new AppError('Arquivo OFX inválido', 422, 'INVALID_OFX');

  // Em OFX 1.x o fechamento de STMTTRN é opcional em alguns bancos
  const blocks = content.split(/<STMTTRN>/i).slice(1).map((b) => b.split(/<\/STMTTRN>|<\/BANKTRANLIST>/i)[0]);

  const rows: ParsedRow[] = [];
  const warnings: string[] = [];
  let invalid = 0;
  const seenFitIds = new Set<string>();

  blocks.forEach((block, i) => {
    const date = parseDate(ofxField(block, 'DTPOSTED'));
    const amount = parseAmount(ofxField(block, 'TRNAMT'));
    const memo = ofxField(block, 'MEMO');
    const name = ofxField(block, 'NAME');
    const description = cleanDescription(memo || name || ofxField(block, 'TRNTYPE'));
    let fitId = ofxField(block, 'FITID');

    if (!date || amount === null || !description) {
      invalid++;
      return;
    }
    if (amount === 0) return;

    if (!fitId || seenFitIds.has(fitId)) fitId = `${fitId || 'nofit'}-${hashId([date, amount, description, i])}`;
    seenFitIds.add(fitId);

    rows.push({ line: i + 1, date, description, amount, externalId: `ofx:${fitId}`.slice(0, 100) });
  });

  if (blocks.length === 0) warnings.push('Nenhuma transação encontrada no arquivo OFX.');
  if (invalid) warnings.push(`${invalid} transação(ões) ignorada(s) por data ou valor inválido.`);

  return { format: 'OFX', rows, warnings };
}

export function parseStatement(
  content: string,
  opts: { mapping?: ColumnMapping; invertSigns?: boolean } = {},
): ParseResult {
  const result = isOfx(content) ? parseOfx(content) : parseCsv(content, opts);
  if (result.rows.length > MAX_ROWS) {
    throw new AppError(`O arquivo tem ${result.rows.length} lançamentos; o máximo por importação é ${MAX_ROWS}.`, 422, 'TOO_MANY_ROWS');
  }
  return result;
}
