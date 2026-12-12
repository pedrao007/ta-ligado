/**
 * Conjunto de instruções da VM (baseada em pilha).
 *
 * Operandos (cada um ocupa uma "palavra" no array de código):
 *   Const, GetGlobal, DefineGlobal, SetGlobal  -> índice na tabela de constantes
 *   GetLocal, SetLocal, GetUpvalue, SetUpvalue -> slot / índice
 *   Call, BuildList                            -> quantidade
 *   Jump, JumpIfFalse                          -> endereço absoluto de destino
 *   Closure                                    -> constante da função + (isLocal, índice) por upvalue
 */
export enum Op {
  Const, Nil, True, False, Pop,
  GetLocal, SetLocal, GetGlobal, DefineGlobal, SetGlobal, GetUpvalue, SetUpvalue,
  Add, Sub, Mul, Div, Mod, Neg, Not,
  Eq, Neq, Lt, Lte, Gt, Gte,
  Jump, JumpIfFalse,
  Call, Closure, CloseUpvalue, Return,
  BuildList, GetIndex, SetIndex,
}

/** Uma função já compilada: seu bytecode, a tabela de constantes e a linha de cada instrução. */
export class FunctionProto {
  code: number[] = [];
  lines: number[] = [];
  constants: Array<number | string | FunctionProto> = [];
  upvalueCount = 0;
  constructor(
    public name: string,
    public arity: number,
  ) {}
}

const opName = (op: Op) => Op[op].replace(/([a-z])([A-Z])/g, '$1_$2').toUpperCase();

const WITH_CONSTANT = new Set<number>([Op.Const, Op.GetGlobal, Op.DefineGlobal, Op.SetGlobal]);
const WITH_NUMBER = new Set<number>([Op.GetLocal, Op.SetLocal, Op.GetUpvalue, Op.SetUpvalue, Op.Call, Op.BuildList]);
const WITH_JUMP = new Set<number>([Op.Jump, Op.JumpIfFalse]);

const showConstant = (c: number | string | FunctionProto) =>
  c instanceof FunctionProto ? `<fn ${c.name}>` : typeof c === 'string' ? JSON.stringify(c) : String(c);

/** Mostra o bytecode de forma legível (e o das funções internas logo depois). */
export function disassemble(fn: FunctionProto): string {
  const out: string[] = [`== ${fn.name} ==`];
  let prevLine = -1;

  for (let i = 0; i < fn.code.length; ) {
    const op = fn.code[i] as Op;
    const line = fn.lines[i];
    const gutter = line === prevLine ? '   |' : String(line).padStart(4);
    prevLine = line;
    const head = `${String(i).padStart(4, '0')} ${gutter} ${opName(op).padEnd(14)}`;
    const arg = fn.code[i + 1];

    if (WITH_CONSTANT.has(op)) {
      out.push(`${head} ${String(arg).padStart(3)}  ${showConstant(fn.constants[arg])}`);
      i += 2;
    } else if (WITH_NUMBER.has(op)) {
      out.push(`${head} ${String(arg).padStart(3)}`);
      i += 2;
    } else if (WITH_JUMP.has(op)) {
      out.push(`${head} -> ${String(arg).padStart(4, '0')}`);
      i += 2;
    } else if (op === Op.Closure) {
      const target = fn.constants[arg] as FunctionProto;
      out.push(`${head} ${String(arg).padStart(3)}  ${showConstant(target)}`);
      for (let j = 0; j < target.upvalueCount; j++) {
        const at = i + 2 + j * 2;
        out.push(`${String(at).padStart(4, '0')}    |   ${fn.code[at] ? 'local' : 'upvalue'} ${fn.code[at + 1]}`);
      }
      i += 2 + target.upvalueCount * 2;
    } else {
      out.push(head.trimEnd());
      i += 1;
    }
  }

  for (const c of fn.constants) if (c instanceof FunctionProto) out.push('', disassemble(c));
  return out.join('\n');
}
