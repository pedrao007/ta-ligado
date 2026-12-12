import { compile } from './compiler';
import { tokenize } from './lexer';
import { parse } from './parser';
import { TaError } from './errors';
import { VM, type VMOptions } from './vm';
import type { FunctionProto } from './bytecode';
import type { Value } from './value';

export const VERSION = '0.1.0';

export { tokenize } from './lexer';
export { parse } from './parser';
export { compile } from './compiler';
export { disassemble, FunctionProto } from './bytecode';
export { astToString } from './sexp';
export { TaError, formatError } from './errors';
export { VM, type VMOptions } from './vm';
export { inspect, stringify, type Value } from './value';

/** Código-fonte -> bytecode. */
export function compileSource(source: string, opts: { repl?: boolean } = {}): FunctionProto {
  try {
    return compile(parse(tokenize(source)), opts);
  } catch (e) {
    // parênteses ou blocos aninhados em milhares de níveis estouram a pilha do próprio JS
    if (e instanceof RangeError) throw new TaError('sintaxe', 'código aninhado demais pra mim', 1);
    throw e;
  }
}

/** Compila e roda um programa numa VM nova. Devolve o valor final (só usado no modo REPL). */
export function run(source: string, opts: VMOptions = {}): Value {
  return new VM(opts).run(compileSource(source));
}
