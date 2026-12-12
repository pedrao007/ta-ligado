export interface TraceEntry {
  fn: string;
  line: number;
}

/** Erro de sintaxe (lexer/parser/compilador) ou de execução (VM). */
export class TaError extends Error {
  constructor(
    public kind: 'sintaxe' | 'runtime',
    message: string,
    public line: number,
    public col = 0,
    public trace: TraceEntry[] = [],
  ) {
    super(message);
    this.name = 'TaError';
  }
}

/** Monta a mensagem que aparece no terminal: linha do código, setinha e pilha de chamadas. */
export function formatError(err: TaError, source?: string): string {
  const head =
    err.kind === 'sintaxe'
      ? `erro de sintaxe (linha ${err.line}${err.col ? `, coluna ${err.col}` : ''}): ${err.message}`
      : `deu ruim na linha ${err.line}: ${err.message}`;
  const out = [head];

  const text = source?.split('\n')[err.line - 1];
  if (text !== undefined) {
    const gutter = `${err.line} | `;
    out.push(`  ${gutter}${text}`);
    if (err.kind === 'sintaxe' && err.col) out.push(`  ${' '.repeat(gutter.length + err.col - 1)}^`);
  }

  const show = (t: TraceEntry) => `  em ${t.fn.startsWith('<') ? t.fn : `${t.fn}()`} (linha ${t.line})`;
  if (err.trace.length > 12) {
    out.push(...err.trace.slice(0, 6).map(show));
    out.push(`  ... mais ${err.trace.length - 12} chamadas ...`);
    out.push(...err.trace.slice(-6).map(show));
  } else {
    out.push(...err.trace.map(show));
  }
  return out.join('\n');
}
