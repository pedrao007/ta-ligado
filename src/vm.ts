import { FunctionProto, Op } from './bytecode';
import { TaError } from './errors';
import { installNatives } from './stdlib';
import { Closure, Native, Upvalue, isFalsy, stringify, tipoDe, type Value } from './value';

interface Frame {
  closure: Closure;
  ip: number; // próxima instrução
  base: number; // onde a função começa na pilha (slot 0 = a própria closure)
}

export interface VMOptions {
  /** Pra onde vai a saída do `fala`. Por padrão, console.log. */
  out?: (text: string) => void;
  /** Limite de instruções por execução (protege contra loop infinito). */
  maxSteps?: number;
}

const MAX_FRAMES = 10_000;
const SYMBOL: Record<number, string> = { [Op.Sub]: '-', [Op.Mul]: '*', [Op.Div]: '/', [Op.Mod]: '%' };

export class VM {
  /** Variáveis globais. Ficam guardadas entre execuções (é o que faz o REPL funcionar). */
  globals = new Map<string, Value>();
  out: (text: string) => void;
  maxSteps: number;

  private stack: Value[] = [];
  private frames: Frame[] = [];
  private open: Upvalue[] = []; // upvalues que ainda apontam pra pilha

  constructor(opts: VMOptions = {}) {
    this.out = opts.out ?? ((t) => console.log(t.endsWith('\n') ? t.slice(0, -1) : t));
    this.maxSteps = opts.maxSteps ?? Infinity;
    installNatives(this);
  }

  run(script: FunctionProto): Value {
    const closure = new Closure(script, []);
    this.stack = [closure];
    this.frames = [{ closure, ip: 0, base: 0 }];
    this.open = [];
    try {
      return this.execute();
    } finally {
      this.stack = [];
      this.frames = [];
      this.open = [];
    }
  }

  /** Cria um erro de execução já com a pilha de chamadas. */
  error(msg: string): TaError {
    const trace = this.frames
      .map((f) => ({ fn: f.closure.proto.name, line: f.closure.proto.lines[Math.max(0, f.ip - 1)] ?? 0 }))
      .reverse();
    return new TaError('runtime', msg, trace[0]?.line ?? 0, 0, trace);
  }

  // ---------- upvalues ----------
  private capture(slot: number): Upvalue {
    for (const uv of this.open) if (uv.slot === slot) return uv; // várias closures compartilham a mesma variável
    const uv = new Upvalue(slot);
    this.open.push(uv);
    return uv;
  }
  /** Fecha os upvalues a partir de `from`: copia o valor da pilha pra dentro deles. */
  private closeUpvalues(from: number) {
    let keep = 0;
    for (const uv of this.open) {
      if (uv.slot >= from) {
        uv.value = this.stack[uv.slot];
        uv.closed = true;
      } else this.open[keep++] = uv;
    }
    this.open.length = keep;
  }

  private position(obj: Value, idx: Value): number {
    if (typeof idx !== 'number' || !Number.isInteger(idx)) {
      throw this.error(`o índice tem que ser um número inteiro (recebeu ${stringify(idx)})`);
    }
    const len = (obj as string | Value[]).length;
    const pos = idx < 0 ? len + idx : idx; // índice negativo conta de trás pra frente
    if (pos < 0 || pos >= len) throw this.error(`índice ${idx} fora do alcance (tamanho ${len})`);
    return pos;
  }

  // ---------- o loop principal ----------
  private execute(): Value {
    const stack = this.stack;
    const maxSteps = this.maxSteps;
    let steps = 0;
    let frame = this.frames[this.frames.length - 1];
    let proto = frame.closure.proto;
    let code = proto.code;

    for (;;) {
      if (++steps > maxSteps) throw this.error('demorou demais: loop infinito? (estourou o limite de instruções)');
      const op = code[frame.ip++];

      switch (op) {
        case Op.Const:
          stack.push(proto.constants[code[frame.ip++]] as Value);
          break;
        case Op.Nil:
          stack.push(null);
          break;
        case Op.True:
          stack.push(true);
          break;
        case Op.False:
          stack.push(false);
          break;
        case Op.Pop:
          stack.pop();
          break;

        case Op.GetLocal:
          stack.push(stack[frame.base + code[frame.ip++]]);
          break;
        case Op.SetLocal:
          stack[frame.base + code[frame.ip++]] = stack[stack.length - 1];
          break;

        case Op.GetGlobal: {
          const name = proto.constants[code[frame.ip++]] as string;
          if (!this.globals.has(name)) throw this.error(`a variável '${name}' não existe (esqueceu o 'bora'?)`);
          stack.push(this.globals.get(name) as Value);
          break;
        }
        case Op.DefineGlobal:
          this.globals.set(proto.constants[code[frame.ip++]] as string, stack.pop() as Value);
          break;
        case Op.SetGlobal: {
          const name = proto.constants[code[frame.ip++]] as string;
          if (!this.globals.has(name)) throw this.error(`a variável '${name}' não existe (declara com 'bora' antes)`);
          this.globals.set(name, stack[stack.length - 1]);
          break;
        }

        case Op.GetUpvalue: {
          const uv = frame.closure.upvalues[code[frame.ip++]];
          stack.push(uv.closed ? uv.value : stack[uv.slot]);
          break;
        }
        case Op.SetUpvalue: {
          const uv = frame.closure.upvalues[code[frame.ip++]];
          if (uv.closed) uv.value = stack[stack.length - 1];
          else stack[uv.slot] = stack[stack.length - 1];
          break;
        }

        case Op.Add: {
          const b = stack.pop() as Value;
          const a = stack.pop() as Value;
          if (typeof a === 'number' && typeof b === 'number') stack.push(a + b);
          else if (typeof a === 'string' || typeof b === 'string') stack.push(stringify(a) + stringify(b));
          else if (Array.isArray(a) && Array.isArray(b)) stack.push([...a, ...b]);
          else throw this.error(`'+' só funciona com números, textos ou listas (recebeu ${tipoDe(a)} e ${tipoDe(b)})`);
          break;
        }
        case Op.Sub:
        case Op.Mul:
        case Op.Div:
        case Op.Mod: {
          const b = stack.pop() as Value;
          const a = stack.pop() as Value;
          if (typeof a !== 'number' || typeof b !== 'number') {
            throw this.error(`'${SYMBOL[op]}' só funciona com números (recebeu ${tipoDe(a)} e ${tipoDe(b)})`);
          }
          if ((op === Op.Div || op === Op.Mod) && b === 0) throw this.error('divisão por zero');
          stack.push(op === Op.Sub ? a - b : op === Op.Mul ? a * b : op === Op.Div ? a / b : a % b);
          break;
        }
        case Op.Neg: {
          const a = stack.pop() as Value;
          if (typeof a !== 'number') throw this.error(`'-' só funciona com número (recebeu ${tipoDe(a)})`);
          stack.push(-a);
          break;
        }
        case Op.Not:
          stack.push(isFalsy(stack.pop() as Value));
          break;

        case Op.Eq:
        case Op.Neq: {
          const b = stack.pop() as Value;
          const a = stack.pop() as Value;
          stack.push(op === Op.Eq ? a === b : a !== b);
          break;
        }
        case Op.Lt:
        case Op.Lte:
        case Op.Gt:
        case Op.Gte: {
          const b = stack.pop() as Value;
          const a = stack.pop() as Value;
          const sameKind = (typeof a === 'number' && typeof b === 'number') || (typeof a === 'string' && typeof b === 'string');
          if (!sameKind) throw this.error(`não dá pra comparar ${tipoDe(a)} com ${tipoDe(b)}`);
          const x = a as number; // números e textos comparam igual em JS
          const y = b as number;
          stack.push(op === Op.Lt ? x < y : op === Op.Lte ? x <= y : op === Op.Gt ? x > y : x >= y);
          break;
        }

        case Op.Jump:
          frame.ip = code[frame.ip];
          break;
        case Op.JumpIfFalse: {
          const target = code[frame.ip++];
          if (isFalsy(stack[stack.length - 1])) frame.ip = target;
          break;
        }

        case Op.Call: {
          const argc = code[frame.ip++];
          const callee = stack[stack.length - 1 - argc];
          if (callee instanceof Closure) {
            if (argc !== callee.proto.arity) {
              throw this.error(`a função '${callee.proto.name}' espera ${callee.proto.arity} argumento(s), mas recebeu ${argc}`);
            }
            if (this.frames.length >= MAX_FRAMES) throw this.error('estourou a pilha: recursão infinita?');
            frame = { closure: callee, ip: 0, base: stack.length - argc - 1 };
            this.frames.push(frame);
            proto = callee.proto;
            code = proto.code;
          } else if (callee instanceof Native) {
            if (callee.arity >= 0 && argc !== callee.arity) {
              throw this.error(`'${callee.name}' espera ${callee.arity} argumento(s), mas recebeu ${argc}`);
            }
            const args = stack.splice(stack.length - argc, argc);
            stack.pop(); // a própria função nativa
            stack.push(callee.fn(args, this));
          } else {
            throw this.error(`isso não é uma função (é ${tipoDe(callee)})`);
          }
          break;
        }

        case Op.Closure: {
          const fn = proto.constants[code[frame.ip++]] as FunctionProto;
          const upvalues: Upvalue[] = [];
          for (let i = 0; i < fn.upvalueCount; i++) {
            const isLocal = code[frame.ip++];
            const index = code[frame.ip++];
            upvalues.push(isLocal ? this.capture(frame.base + index) : frame.closure.upvalues[index]);
          }
          stack.push(new Closure(fn, upvalues));
          break;
        }
        case Op.CloseUpvalue:
          this.closeUpvalues(stack.length - 1);
          stack.pop();
          break;

        case Op.Return: {
          const result = stack.pop() as Value;
          this.closeUpvalues(frame.base);
          this.frames.pop();
          if (this.frames.length === 0) return result;
          stack.length = frame.base; // joga fora a função, os argumentos e as variáveis locais
          stack.push(result);
          frame = this.frames[this.frames.length - 1];
          proto = frame.closure.proto;
          code = proto.code;
          break;
        }

        case Op.BuildList:
          stack.push(stack.splice(stack.length - code[frame.ip++]));
          break;
        case Op.GetIndex: {
          const idx = stack.pop() as Value;
          const obj = stack.pop() as Value;
          if (Array.isArray(obj) || typeof obj === 'string') stack.push(obj[this.position(obj, idx)]);
          else throw this.error(`só dá pra indexar lista ou texto (recebeu ${tipoDe(obj)})`);
          break;
        }
        case Op.SetIndex: {
          const value = stack.pop() as Value;
          const idx = stack.pop() as Value;
          const obj = stack.pop() as Value;
          if (!Array.isArray(obj)) throw this.error(`só dá pra mudar posição de lista (recebeu ${tipoDe(obj)})`);
          obj[this.position(obj, idx)] = value;
          stack.push(value);
          break;
        }

        default:
          throw this.error(`instrução desconhecida: ${op}`);
      }
    }
  }
}
