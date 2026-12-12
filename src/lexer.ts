import { TaError } from './errors';

export type TokenType =
  | 'NUM' | 'STR' | 'IDENT'
  | 'bora' | 'se' | 'senao' | 'enquanto' | 'repete' | 'funcao' | 'devolve' | 'vaza' | 'pula'
  | 'firmeza' | 'treta' | 'nada' | 'e' | 'ou' | 'nao'
  | '(' | ')' | '{' | '}' | '[' | ']' | ',' | ';'
  | '+' | '-' | '*' | '/' | '%' | '=' | '==' | '!=' | '<' | '<=' | '>' | '>='
  | 'EOF';

export interface Token {
  type: TokenType;
  lexeme: string;
  value?: number | string;
  line: number;
  col: number;
}

// Palavras reservadas (aceita com e sem acento).
const KEYWORDS = new Map<string, TokenType>([
  ['bora', 'bora'], ['se', 'se'], ['senao', 'senao'], ['senão', 'senao'],
  ['enquanto', 'enquanto'], ['repete', 'repete'], ['funcao', 'funcao'], ['função', 'funcao'],
  ['devolve', 'devolve'], ['vaza', 'vaza'], ['pula', 'pula'],
  ['firmeza', 'firmeza'], ['treta', 'treta'], ['nada', 'nada'],
  ['e', 'e'], ['ou', 'ou'], ['nao', 'nao'], ['não', 'nao'],
]);

const SINGLE = new Set(['(', ')', '{', '}', '[', ']', ',', ';', '+', '-', '*', '/', '%', '<', '>', '=']);
const TWO_CHARS = new Set(['==', '!=', '<=', '>=']);

const isDigit = (c: string | undefined) => c !== undefined && c >= '0' && c <= '9';
const isIdentStart = (c: string | undefined) => c !== undefined && /[\p{L}_]/u.test(c);
const isIdentPart = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}_]/u.test(c);

const ESCAPES: Record<string, string> = { n: '\n', t: '\t', r: '\r', '"': '"', '\\': '\\' };

export function tokenize(src: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  let line = 1;
  let col = 1;

  const next = (): string => {
    const c = src[i++];
    if (c === '\n') {
      line++;
      col = 1;
    } else col++;
    return c;
  };
  const push = (type: TokenType, start: number, l: number, c: number, value?: number | string) =>
    tokens.push({ type, lexeme: src.slice(start, i), value, line: l, col: c });

  while (i < src.length) {
    const c = src[i];
    const start = i;
    const l = line;
    const cl = col;

    if (c === ' ' || c === '\t' || c === '\r' || c === '\n') {
      next();
      continue;
    }

    // comentário de linha
    if (c === '/' && src[i + 1] === '/') {
      while (i < src.length && src[i] !== '\n') next();
      continue;
    }

    if (isDigit(c)) {
      while (isDigit(src[i])) next();
      if (src[i] === '.' && isDigit(src[i + 1])) {
        next();
        while (isDigit(src[i])) next();
      }
      push('NUM', start, l, cl, Number(src.slice(start, i)));
      continue;
    }

    if (isIdentStart(c)) {
      while (isIdentPart(src[i])) next();
      push(KEYWORDS.get(src.slice(start, i)) ?? 'IDENT', start, l, cl);
      continue;
    }

    if (c === '"') {
      next();
      let s = '';
      for (;;) {
        if (i >= src.length) throw new TaError('sintaxe', 'texto sem aspas de fechamento', l, cl);
        const ch = next();
        if (ch === '"') break;
        if (ch !== '\\') {
          s += ch;
          continue;
        }
        if (i >= src.length) throw new TaError('sintaxe', 'texto sem aspas de fechamento', l, cl);
        const esc = next();
        const real = ESCAPES[esc];
        if (real === undefined) throw new TaError('sintaxe', `escape inválido '\\${esc}' no texto`, line, col - 1);
        s += real;
      }
      push('STR', start, l, cl, s);
      continue;
    }

    const two = src.slice(i, i + 2);
    if (TWO_CHARS.has(two)) {
      next();
      next();
      push(two as TokenType, start, l, cl);
      continue;
    }
    if (SINGLE.has(c)) {
      next();
      push(c as TokenType, start, l, cl);
      continue;
    }

    // mensagens amigáveis pra quem vem de outras linguagens
    if (c === '!') throw new TaError('sintaxe', "não existe '!' aqui: usa 'nao' (ou '!=' pra diferente)", l, cl);
    if (c === '&') throw new TaError('sintaxe', "não existe '&&' aqui: usa 'e'", l, cl);
    if (c === '|') throw new TaError('sintaxe', "não existe '||' aqui: usa 'ou'", l, cl);
    throw new TaError('sintaxe', `caractere estranho '${c}'`, l, cl);
  }

  tokens.push({ type: 'EOF', lexeme: '', line, col });
  return tokens;
}
