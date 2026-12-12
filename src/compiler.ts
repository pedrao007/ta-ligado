import type { BinOp, Expr, FunStmt, Stmt } from './ast';
import { FunctionProto, Op } from './bytecode';
import { TaError } from './errors';

interface Local {
  name: string;
  depth: number;
  captured: boolean; // alguma função interna usa essa variável?
}
interface Capture {
  index: number; // slot (se isLocal) ou índice de upvalue da função de fora
  isLocal: boolean;
}
interface Loop {
  depth: number; // profundidade de escopo dentro do loop (quem é mais fundo é limpo no vaza/pula)
  breaks: number[];
  continues: number[];
  continueTarget: number | null; // null = ainda não se sabe (loop 'repete'), vira jump a ser remendado
}

/** Estado de compilação de uma função. As funções aninhadas formam uma cadeia via `enclosing`. */
class FnState {
  proto: FunctionProto;
  locals: Local[] = [{ name: '', depth: 0, captured: false }]; // slot 0 = a própria função que tá sendo chamada
  captures: Capture[] = [];
  depth = 0;
  loops: Loop[] = [];
  consts = new Map<string, number>();
  constructor(
    public enclosing: FnState | null,
    name: string,
    arity: number,
  ) {
    this.proto = new FunctionProto(name, arity);
  }
}

const BINARY_OPS: Record<BinOp, Op> = {
  '+': Op.Add, '-': Op.Sub, '*': Op.Mul, '/': Op.Div, '%': Op.Mod,
  '==': Op.Eq, '!=': Op.Neq, '<': Op.Lt, '<=': Op.Lte, '>': Op.Gt, '>=': Op.Gte,
};

/**
 * Compila um programa inteiro pra uma função "<script>".
 * No modo `repl`, o valor do último comando (se for uma expressão) vira o retorno.
 */
export function compile(program: Stmt[], opts: { repl?: boolean } = {}): FunctionProto {
  return new Compiler().script(program, !!opts.repl);
}

class Compiler {
  private fs!: FnState;

  script(program: Stmt[], repl: boolean): FunctionProto {
    this.fs = new FnState(null, '<script>', 0);
    const lastLine = program.length ? program[program.length - 1].line : 1;
    let returned = false;

    program.forEach((s, i) => {
      if (repl && i === program.length - 1 && s.kind === 'Expr') {
        this.expr(s.expr);
        this.emit(s.line, Op.Return);
        returned = true;
      } else this.stmt(s);
    });

    if (!returned) this.emit(lastLine, Op.Nil, Op.Return);
    return this.fs.proto;
  }

  // ---------- emissão ----------
  private get code(): number[] {
    return this.fs.proto.code;
  }
  private emit(line: number, ...words: number[]) {
    for (const w of words) {
      this.fs.proto.code.push(w);
      this.fs.proto.lines.push(line);
    }
  }
  private emitJump(line: number, op: Op): number {
    this.emit(line, op, -1);
    return this.code.length - 1; // posição do operando, pra remendar depois
  }
  private patch(pos: number) {
    this.code[pos] = this.code.length; // pula pra próxima instrução a ser emitida
  }
  private constant(v: number | string | FunctionProto): number {
    const { proto, consts } = this.fs;
    const key = v instanceof FunctionProto ? null : `${typeof v}:${v}`;
    if (key !== null) {
      const hit = consts.get(key);
      if (hit !== undefined) return hit;
    }
    proto.constants.push(v);
    const idx = proto.constants.length - 1;
    if (key !== null) consts.set(key, idx);
    return idx;
  }
  private err(msg: string, line: number): never {
    throw new TaError('sintaxe', msg, line);
  }

  // ---------- escopos ----------
  private beginScope() {
    this.fs.depth++;
  }
  private endScope(line: number) {
    const fs = this.fs;
    fs.depth--;
    while (fs.locals[fs.locals.length - 1].depth > fs.depth) {
      const local = fs.locals.pop()!;
      this.emit(line, local.captured ? Op.CloseUpvalue : Op.Pop);
    }
  }
  /** Emite os pops das variáveis mais fundas que `depth` sem tirá-las do compilador (vaza/pula). */
  private cleanup(depth: number, line: number) {
    const { locals } = this.fs;
    for (let i = locals.length - 1; i > 0 && locals[i].depth > depth; i--) {
      this.emit(line, locals[i].captured ? Op.CloseUpvalue : Op.Pop);
    }
  }
  private declareLocal(name: string, line: number) {
    const fs = this.fs;
    for (let i = fs.locals.length - 1; i > 0 && fs.locals[i].depth >= fs.depth; i--) {
      if (fs.locals[i].name === name) this.err(`já existe uma variável '${name}' neste bloco`, line);
    }
    fs.locals.push({ name, depth: fs.depth, captured: false });
  }

  // ---------- resolução de nomes: local -> upvalue -> global ----------
  private resolveLocal(fs: FnState, name: string): number {
    for (let i = fs.locals.length - 1; i > 0; i--) if (fs.locals[i].name === name) return i;
    return -1;
  }
  private resolveUpvalue(fs: FnState, name: string): number {
    if (!fs.enclosing) return -1;
    const local = this.resolveLocal(fs.enclosing, name);
    if (local !== -1) {
      fs.enclosing.locals[local].captured = true;
      return this.addCapture(fs, local, true);
    }
    const up = this.resolveUpvalue(fs.enclosing, name);
    return up !== -1 ? this.addCapture(fs, up, false) : -1;
  }
  private addCapture(fs: FnState, index: number, isLocal: boolean): number {
    const found = fs.captures.findIndex((c) => c.index === index && c.isLocal === isLocal);
    if (found !== -1) return found;
    fs.captures.push({ index, isLocal });
    return fs.captures.length - 1;
  }
  private variable(name: string, line: number, assign: boolean) {
    let slot = this.resolveLocal(this.fs, name);
    if (slot !== -1) return this.emit(line, assign ? Op.SetLocal : Op.GetLocal, slot);
    slot = this.resolveUpvalue(this.fs, name);
    if (slot !== -1) return this.emit(line, assign ? Op.SetUpvalue : Op.GetUpvalue, slot);
    this.emit(line, assign ? Op.SetGlobal : Op.GetGlobal, this.constant(name));
  }

  // ---------- statements ----------
  private stmt(s: Stmt) {
    const fs = this.fs;
    switch (s.kind) {
      case 'Expr':
        this.expr(s.expr);
        this.emit(s.line, Op.Pop);
        break;

      case 'Var':
        if (fs.depth > 0) {
          // o valor da expressão fica no topo da pilha e vira o slot da variável
          s.init ? this.expr(s.init) : this.emit(s.line, Op.Nil);
          this.declareLocal(s.name, s.line);
        } else {
          s.init ? this.expr(s.init) : this.emit(s.line, Op.Nil);
          this.emit(s.line, Op.DefineGlobal, this.constant(s.name));
        }
        break;

      case 'Fun':
        if (fs.depth > 0) {
          this.declareLocal(s.name, s.line); // declara antes, pra função poder se chamar (recursão)
          this.func(s);
        } else {
          this.func(s);
          this.emit(s.line, Op.DefineGlobal, this.constant(s.name));
        }
        break;

      case 'Block':
        this.beginScope();
        s.body.forEach((b) => this.stmt(b));
        this.endScope(s.endLine);
        break;

      case 'If': {
        this.expr(s.cond);
        const toElse = this.emitJump(s.line, Op.JumpIfFalse);
        this.emit(s.line, Op.Pop);
        this.stmt(s.then);
        const toEnd = this.emitJump(s.line, Op.Jump);
        this.patch(toElse);
        this.emit(s.line, Op.Pop);
        if (s.otherwise) this.stmt(s.otherwise);
        this.patch(toEnd);
        break;
      }

      case 'While': {
        const start = this.code.length;
        this.expr(s.cond);
        const exit = this.emitJump(s.line, Op.JumpIfFalse);
        this.emit(s.line, Op.Pop);
        const loop: Loop = { depth: fs.depth, breaks: [], continues: [], continueTarget: start };
        fs.loops.push(loop);
        this.stmt(s.body);
        fs.loops.pop();
        this.emit(s.line, Op.Jump, start);
        this.patch(exit);
        this.emit(s.line, Op.Pop);
        loop.breaks.forEach((b) => this.patch(b));
        break;
      }

      case 'For': {
        this.beginScope(); // a variável do 'repete (bora i ...)' vive só dentro do loop
        if (s.init) this.stmt(s.init);
        const start = this.code.length;
        let exit = -1;
        if (s.cond) {
          this.expr(s.cond);
          exit = this.emitJump(s.line, Op.JumpIfFalse);
          this.emit(s.line, Op.Pop);
        }
        const loop: Loop = { depth: fs.depth, breaks: [], continues: [], continueTarget: null };
        fs.loops.push(loop);
        this.stmt(s.body);
        fs.loops.pop();
        loop.continues.forEach((c) => this.patch(c)); // 'pula' cai aqui, antes do passo
        if (s.step) {
          this.expr(s.step);
          this.emit(s.line, Op.Pop);
        }
        this.emit(s.line, Op.Jump, start);
        if (exit !== -1) {
          this.patch(exit);
          this.emit(s.line, Op.Pop);
        }
        loop.breaks.forEach((b) => this.patch(b));
        this.endScope(s.line);
        break;
      }

      case 'Break':
      case 'Continue': {
        const loop = fs.loops[fs.loops.length - 1];
        if (!loop) this.err(`'${s.kind === 'Break' ? 'vaza' : 'pula'}' só funciona dentro de 'enquanto' ou 'repete'`, s.line);
        this.cleanup(loop.depth, s.line);
        if (s.kind === 'Break') loop.breaks.push(this.emitJump(s.line, Op.Jump));
        else if (loop.continueTarget !== null) this.emit(s.line, Op.Jump, loop.continueTarget);
        else loop.continues.push(this.emitJump(s.line, Op.Jump));
        break;
      }

      case 'Return':
        if (!fs.enclosing) this.err("'devolve' só funciona dentro de função", s.line);
        s.value ? this.expr(s.value) : this.emit(s.line, Op.Nil);
        this.emit(s.line, Op.Return);
        break;
    }
  }

  /** Compila uma função e deixa a closure resultante no topo da pilha. */
  private func(s: FunStmt) {
    const outer = this.fs;
    const fs = new FnState(outer, s.name, s.params.length);
    this.fs = fs;
    fs.depth = 1; // parâmetros e variáveis do corpo dividem o mesmo escopo
    for (const p of s.params) this.declareLocal(p, s.line);
    s.body.forEach((b) => this.stmt(b));
    this.emit(s.endLine, Op.Nil, Op.Return);
    fs.proto.upvalueCount = fs.captures.length;
    this.fs = outer;

    this.emit(s.line, Op.Closure, this.constant(fs.proto));
    for (const c of fs.captures) this.emit(s.line, c.isLocal ? 1 : 0, c.index);
  }

  // ---------- expressões ----------
  private expr(e: Expr) {
    switch (e.kind) {
      case 'Num':
      case 'Str':
        this.emit(e.line, Op.Const, this.constant(e.value));
        break;
      case 'Bool':
        this.emit(e.line, e.value ? Op.True : Op.False);
        break;
      case 'Nil':
        this.emit(e.line, Op.Nil);
        break;
      case 'Var':
        this.variable(e.name, e.line, false);
        break;
      case 'List':
        e.items.forEach((i) => this.expr(i));
        this.emit(e.line, Op.BuildList, e.items.length);
        break;
      case 'Unary':
        this.expr(e.operand);
        this.emit(e.line, e.op === '-' ? Op.Neg : Op.Not);
        break;
      case 'Binary':
        this.expr(e.left);
        this.expr(e.right);
        this.emit(e.line, BINARY_OPS[e.op]);
        break;

      case 'Logical': {
        // curto-circuito: o operando da esquerda fica na pilha como resultado se já decide tudo
        this.expr(e.left);
        if (e.op === 'e') {
          const end = this.emitJump(e.line, Op.JumpIfFalse);
          this.emit(e.line, Op.Pop);
          this.expr(e.right);
          this.patch(end);
        } else {
          const evalRight = this.emitJump(e.line, Op.JumpIfFalse);
          const end = this.emitJump(e.line, Op.Jump);
          this.patch(evalRight);
          this.emit(e.line, Op.Pop);
          this.expr(e.right);
          this.patch(end);
        }
        break;
      }

      case 'Assign':
        if (e.target.kind === 'Var') {
          this.expr(e.value);
          this.variable(e.target.name, e.line, true);
        } else if (e.target.kind === 'Index') {
          this.expr(e.target.obj);
          this.expr(e.target.index);
          this.expr(e.value);
          this.emit(e.line, Op.SetIndex);
        }
        break;

      case 'Call':
        this.expr(e.callee);
        e.args.forEach((a) => this.expr(a));
        this.emit(e.line, Op.Call, e.args.length);
        break;

      case 'Index':
        this.expr(e.obj);
        this.expr(e.index);
        this.emit(e.line, Op.GetIndex);
        break;
    }
  }
}
