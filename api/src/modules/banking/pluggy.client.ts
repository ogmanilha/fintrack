/**
 * Cliente mínimo da API da Pluggy (https://api.pluggy.ai) — só o que o FinTrack usa.
 * Autentica com clientId/clientSecret (POST /auth → apiKey) e envia `X-API-KEY` nas demais chamadas.
 */
import { AppError } from '../../lib/errors.js';

export interface PluggyItem {
  id: string;
  status: string;
  executionStatus?: string | null;
  error?: { code?: string; message?: string } | null;
  connector: { id: number; name: string; imageUrl?: string | null };
  lastUpdatedAt?: string | null;
}

export interface PluggyAccount {
  id: string;
  itemId: string;
  type: 'BANK' | 'CREDIT';
  subtype: 'CHECKING_ACCOUNT' | 'SAVINGS_ACCOUNT' | 'CREDIT_CARD';
  name: string;
  marketingName?: string | null;
  number?: string | null;
  balance: number;
  currencyCode: string;
  creditData?: {
    balanceCloseDate?: string | null;
    balanceDueDate?: string | null;
    creditLimit?: number | null;
  } | null;
}

export interface PluggyTransaction {
  id: string;
  accountId: string;
  date: string;
  description: string;
  descriptionRaw?: string | null;
  /** DEBIT: dinheiro saindo da conta; CREDIT: entrando */
  type: 'DEBIT' | 'CREDIT';
  amount: number;
  amountInAccountCurrency?: number | null;
  currencyCode: string;
  status?: 'PENDING' | 'POSTED';
  category?: string | null;
  creditCardMetadata?: { installmentNumber?: number; totalInstallments?: number } | null;
}

interface Page<T> {
  results: T[];
  page: number;
  total: number;
  totalPages: number;
}

export class PluggyError extends AppError {
  constructor(message: string, public readonly status: number) {
    super(message, status >= 500 ? 502 : 422, 'BANK_PROVIDER_ERROR');
  }
}

/** A chave da Pluggy vale 2h; renovamos com folga. */
const API_KEY_TTL_MS = 100 * 60 * 1000;

export class PluggyClient {
  private apiKey: string | null = null;
  private apiKeyExpiresAt = 0;

  constructor(
    private readonly baseUrl: string,
    private readonly clientId: string,
    private readonly clientSecret: string,
  ) {}

  private async authenticate() {
    const res = await fetch(`${this.baseUrl}/auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientId: this.clientId, clientSecret: this.clientSecret }),
    });
    if (!res.ok) throw new PluggyError('Credenciais da Pluggy inválidas', res.status);
    const body = (await res.json()) as { apiKey: string };
    this.apiKey = body.apiKey;
    this.apiKeyExpiresAt = Date.now() + API_KEY_TTL_MS;
    return this.apiKey;
  }

  private async request<T>(method: string, path: string, body?: unknown, retry = true): Promise<T> {
    const apiKey = this.apiKey && Date.now() < this.apiKeyExpiresAt ? this.apiKey : await this.authenticate();
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: { 'X-API-KEY': apiKey, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (res.status === 401 && retry) {
      this.apiKey = null; // chave revogada/expirada antes do previsto: autentica de novo uma vez
      return this.request(method, path, body, false);
    }
    if (!res.ok) {
      const detail = await res.json().catch(() => null) as { message?: string } | null;
      throw new PluggyError(detail?.message ?? `Erro da Pluggy (${res.status})`, res.status);
    }
    return (res.status === 204 ? undefined : await res.json()) as T;
  }

  createConnectToken(itemId?: string, options?: { webhookUrl?: string; clientUserId?: string; avoidDuplicates?: boolean }) {
    return this.request<{ accessToken: string }>('POST', '/connect_token', { itemId, options });
  }

  getItem(id: string) {
    return this.request<PluggyItem>('GET', `/items/${encodeURIComponent(id)}`);
  }

  /** Pede à Pluggy para buscar dados novos na instituição (assíncrono; avisa por webhook). */
  updateItem(id: string) {
    return this.request<PluggyItem>('PATCH', `/items/${encodeURIComponent(id)}`, {});
  }

  deleteItem(id: string) {
    return this.request<void>('DELETE', `/items/${encodeURIComponent(id)}`);
  }

  async listAccounts(itemId: string) {
    return (await this.request<Page<PluggyAccount>>('GET', `/accounts?itemId=${encodeURIComponent(itemId)}`)).results;
  }

  /** Todas as transações da conta desde `from` (YYYY-MM-DD), percorrendo as páginas (até 500 por página). */
  async listTransactions(accountId: string, from: string) {
    const all: PluggyTransaction[] = [];
    for (let page = 1; page <= 50; page++) {
      const res = await this.request<Page<PluggyTransaction>>(
        'GET',
        `/transactions?accountId=${encodeURIComponent(accountId)}&from=${from}&pageSize=500&page=${page}`,
      );
      all.push(...res.results);
      if (page >= res.totalPages) break;
    }
    return all;
  }
}
