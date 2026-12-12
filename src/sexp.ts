import type { Expr, Stmt } from './ast';

/** Mostra a árvore sintática como S-expression, bom pra ver como o parser entendeu o código. */
export function astToString(program: Stmt[]): string {
  return program.map((s) => stmt(s, 0)).join('\n');
}

function expr(e: Expr): string {
  switch (e.kind) {
    case 'Num':
      return String(e.value);
    case 'Str':
      return JSON.stringify(e.value);
    case 'Bool':
      return e.value ? 'firmeza' : 'treta';
    case 'Nil':
      return 'nada';
    case 'Var':
      return e.name;
    case 'List':
      return `(lista${e.items.map((i) => ' ' + expr(i)).join('')})`;
    case 'Unary':
      return `(${e.op} ${expr(e.operand)})`;
    case 'Binary':
    case 'Logical':
      return `(${e.op} ${expr(e.left)} ${expr(e.right)})`;
    case 'Assign':
      return `(= ${expr(e.target)} ${expr(e.value)})`;
    case 'Call':
      return `(chama ${expr(e.callee)}${e.args.map((a) => ' ' + expr(a)).join('')})`;
    case 'Index':
      return `(posicao ${expr(e.obj)} ${expr(e.index)})`;
  }
}

const kids = (list: Stmt[], d: number) => list.map((s) => '\n' + stmt(s, d)).join('');

function stmt(s: Stmt, d: number): string {
  const pad = '  '.repeat(d);
  switch (s.kind) {
    case 'Expr':
      return pad + expr(s.expr);
    case 'Var':
      return `${pad}(bora ${s.name}${s.init ? ' ' + expr(s.init) : ''})`;
    case 'Fun':
      return `${pad}(funcao ${s.name} (${s.params.join(' ')})${kids(s.body, d + 1)})`;
    case 'Block':
      return `${pad}(bloco${kids(s.body, d + 1)})`;
    case 'If':
      return `${pad}(se ${expr(s.cond)}${kids([s.then, ...(s.otherwise ? [s.otherwise] : [])], d + 1)})`;
    case 'While':
      return `${pad}(enquanto ${expr(s.cond)}${kids([s.body], d + 1)})`;
    case 'For': {
      const parts = [s.init ? stmt(s.init, 0) : '_', s.cond ? expr(s.cond) : '_', s.step ? expr(s.step) : '_'];
      return `${pad}(repete ${parts.join(' ')}${kids([s.body], d + 1)})`;
    }
    case 'Break':
      return `${pad}(vaza)`;
    case 'Continue':
      return `${pad}(pula)`;
    case 'Return':
      return `${pad}(devolve${s.value ? ' ' + expr(s.value) : ''})`;
  }
}
