import type { FunctionProto } from './bytecode';
import type { VM } from './vm';

/** Tudo que existe em tempo de execução: números, textos, booleanos, nada, listas e funções. */
export type Value = number | string | boolean | null | Value[] | Closure | Native;

/**
 * Variável capturada por uma função interna.
 * Enquanto a função dona ainda tá rodando, o upvalue fica "aberto" e aponta pro slot da pilha;
 * quando ela sai de escopo, o valor é copiado pra cá e o upvalue "fecha".
 */
export class Upvalue {
  closed = false;
  value: Value = null;
  constructor(public slot: number) {}
}

export class Closure {
  constructor(
    public proto: FunctionProto,
    public upvalues: Upvalue[],
  ) {}
}

export class Native {
  constructor(
    public name: string,
    public arity: number, // -1 = quantidade variável
    public fn: (args: Value[], vm: VM) => Value,
  ) {}
}

/** Só 'nada' e 'treta' são falsos. O resto (inclusive 0 e "") é verdadeiro. */
export const isFalsy = (v: Value): boolean => v === null || v === false;

export function tipoDe(v: Value): string {
  if (v === null) return 'nada';
  if (Array.isArray(v)) return 'lista';
  switch (typeof v) {
    case 'number':
      return 'numero';
    case 'string':
      return 'texto';
    case 'boolean':
      return 'booleano';
    default:
      return 'funcao';
  }
}

/** Como o valor aparece no `fala(...)`. */
export function stringify(v: Value, seen: Set<object> = new Set()): string {
  if (v === null) return 'nada';
  switch (typeof v) {
    case 'boolean':
      return v ? 'firmeza' : 'treta';
    case 'number':
      return Object.is(v, -0) ? '0' : String(v);
    case 'string':
      return v;
  }
  if (Array.isArray(v)) {
    if (seen.has(v)) return '[...]';
    seen.add(v);
    const text = `[${v.map((x) => inspect(x, seen)).join(', ')}]`;
    seen.delete(v);
    return text;
  }
  if (v instanceof Closure) return `<funcao ${v.proto.name}>`;
  return `<nativa ${(v as Native).name}>`;
}

/** Igual ao stringify, mas textos vêm entre aspas (usado dentro de listas e no REPL). */
export function inspect(v: Value, seen: Set<object> = new Set()): string {
  return typeof v === 'string' ? JSON.stringify(v) : stringify(v, seen);
}
