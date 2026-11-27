export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

/**
 * Lê o arquivo como texto detectando a codificação. Extratos de bancos brasileiros
 * costumam vir em windows-1252 (OFX com CHARSET:1252, CSVs gerados no Excel).
 */
export async function readStatementFile(file: File): Promise<string> {
  const buffer = await file.arrayBuffer()
  const head = new TextDecoder('windows-1252').decode(buffer.slice(0, 1024))

  if (/CHARSET:\s*(1252|ISO-8859-1)|encoding="(windows-1252|iso-8859-1)"/i.test(head)) {
    return new TextDecoder('windows-1252').decode(buffer)
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer).replace(/^﻿/, '')
  } catch {
    return new TextDecoder('windows-1252').decode(buffer)
  }
}
