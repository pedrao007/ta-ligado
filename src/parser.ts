import type { BinOp, Expr, Stmt } from './ast';
import { TaError } from './errors';
import type { Token, TokenType } from './lexer';

// Poder de ligação dos operadores binários (maior = gruda mais forte).
// 'nao' fica entre 'e' (2) e '==' (4): "nao a == b" significa nao (a == b).
const BINDING: Partial<Record<TokenType, number>> = {
  ou: 1,
  e: 2,
  '==': 4, '!=': 4,
  '<': 5, '<=': 5, '>': 5, '>=': 5,
  '+': 6, '-': 6,
  '*': 7, '/': 7, '%': 7,
};
const NAO_OPERAND = 4;
const NEG_OPERAND = 8;

export function parse(tokens: Token[]): Stmt[] {
  return new Parser(tokens).program();
}

const describe = (t: Token) => (t.type === 'EOF' ? 'o fim do arquivo' : `'${t.lexeme}'`);

class Parser {
  private i = 0;
  constructor(private toks: Token[]) {}

  // ---------- utilitários ----------
  private get cur(): Token {
    return this.toks[this.i];
  }
  private check(type: TokenType): boolean {
    return this.cur.type === type;
  }
  private advance(): Token {
    const t = this.cur;
    if (t.type !== 'EOF') this.i++;
    return t;
  }
  private match(type: TokenType): Token | null {
    return this.check(type) ? this.advance() : null;
  }
  private fail(msg: string): TaError {
    const t = this.cur;
    const prev = this.toks[this.i - 1];
    const text = `${msg} (achei ${describe(t)})`;
    // se o que faltou era no fim da linha anterior (ex: um ';'), aponta pra lá
    if (prev && prev.line < t.line) return new TaError('sintaxe', text, prev.line, prev.col + prev.lexeme.length);
    return new TaError('sintaxe', text, t.line, t.col);
  }
  private expect(type: TokenType, msg: string): Token {
    if (this.check(type)) return this.advance();
    throw this.fail(msg);
  }

  // ---------- statements ----------
  program(): Stmt[] {
    const out: Stmt[] = [];
    while (!this.check('EOF')) out.push(this.declaration());
    return out;
  }

  private declaration(): Stmt {
    if (this.check('bora')) return this.varDecl();
    if (this.check('funcao')) return this.funDecl();
    return this.statement();
  }

  private varDecl(): Stmt {
    const kw = this.advance();
    const name = this.expect('IDENT', "esperava o nome da variável depois de 'bora'");
    const init = this.match('=') ? this.expression() : undefined;
    this.expect(';', "esperava ';' no fim da declaração");
    return { kind: 'Var', name: name.lexeme, init, line: kw.line };
  }

  private funDecl(): Stmt {
    const kw = this.advance();
    const name = this.expect('IDENT', "esperava o nome da função depois de 'funcao'");
    this.expect('(', "esperava '(' depois do nome da função");
    const params: string[] = [];
    if (!this.check(')')) {
      do {
        params.push(this.expect('IDENT', 'esperava o nome de um parâmetro').lexeme);
      } while (this.match(','));
    }
    this.expect(')', "esperava ')' depois dos parâmetros");
    this.expect('{', "esperava '{' pra abrir o corpo da função");
    const { body, endLine } = this.blockBody();
    return { kind: 'Fun', name: name.lexeme, params, body, line: kw.line, endLine };
  }

  /** Lê até o '}' (o '{' já foi consumido). */
  private blockBody(): { body: Stmt[]; endLine: number } {
    const body: Stmt[] = [];
    while (!this.check('}') && !this.check('EOF')) body.push(this.declaration());
    const close = this.expect('}', "esperava '}' pra fechar o bloco");
    return { body, endLine: close.line };
  }

  private statement(): Stmt {
    const t = this.cur;
    switch (t.type) {
      case 'se':
        return this.ifStmt();
      case 'enquanto': {
        this.advance();
        this.expect('(', "esperava '(' depois do 'enquanto'");
        const cond = this.expression();
        this.expect(')', "esperava ')' depois da condição");
        return { kind: 'While', cond, body: this.statement(), line: t.line };
      }
      case 'repete':
        return this.forStmt();
      case 'devolve': {
        this.advance();
        const value = this.check(';') ? undefined : this.expression();
        this.expect(';', "esperava ';' depois do 'devolve'");
        return { kind: 'Return', value, line: t.line };
      }
      case 'vaza':
      case 'pula': {
        this.advance();
        this.expect(';', `esperava ';' depois do '${t.lexeme}'`);
        return { kind: t.type === 'vaza' ? 'Break' : 'Continue', line: t.line };
      }
      case '{': {
        this.advance();
        const { body, endLine } = this.blockBody();
        return { kind: 'Block', body, line: t.line, endLine };
      }
      default: {
        const expr = this.expression();
        this.expect(';', "esperava ';' no fim do comando");
        return { kind: 'Expr', expr, line: t.line };
      }
    }
  }

  private ifStmt(): Stmt {
    const kw = this.advance();
    this.expect('(', "esperava '(' depois do 'se'");
    const cond = this.expression();
    this.expect(')', "esperava ')' depois da condição");
    const then = this.statement();
    const otherwise = this.match('senao') ? this.statement() : undefined;
    return { kind: 'If', cond, then, otherwise, line: kw.line };
  }

  private forStmt(): Stmt {
    const kw = this.advance();
    this.expect('(', "esperava '(' depois do 'repete'");
    let init: Stmt | undefined;
    if (this.match(';')) init = undefined;
    else if (this.check('bora')) init = this.varDecl();
    else {
      const expr = this.expression();
      this.expect(';', "esperava ';' depois do início do 'repete'");
      init = { kind: 'Expr', expr, line: kw.line };
    }
    const cond = this.check(';') ? undefined : this.expression();
    this.expect(';', "esperava ';' depois da condição do 'repete'");
    const step = this.check(')') ? undefined : this.expression();
    this.expect(')', "esperava ')' no fim do 'repete'");
    return { kind: 'For', init, cond, step, body: this.statement(), line: kw.line };
  }

  // ---------- expressões ----------
  private expression(): Expr {
    const left = this.binary(0);
    const eq = this.match('=');
    if (!eq) return left;
    if (left.kind !== 'Var' && left.kind !== 'Index') {
      throw new TaError('sintaxe', 'só dá pra atribuir (=) em variável ou em posição de lista', eq.line, eq.col);
    }
    return { kind: 'Assign', target: left, value: this.expression(), line: eq.line };
  }

  private binary(minBinding: number): Expr {
    let left = this.prefix();
    for (;;) {
      const op = this.cur;
      const power = BINDING[op.type];
      if (power === undefined || power < minBinding) return left;
      this.advance();
      const right = this.binary(power + 1);
      left =
        op.type === 'e' || op.type === 'ou'
          ? { kind: 'Logical', op: op.type, left, right, line: op.line }
          : { kind: 'Binary', op: op.type as BinOp, left, right, line: op.line };
    }
  }

  private prefix(): Expr {
    const t = this.cur;
    if (t.type === 'nao') {
      this.advance();
      return { kind: 'Unary', op: 'nao', operand: this.binary(NAO_OPERAND), line: t.line };
    }
    if (t.type === '-') {
      this.advance();
      return { kind: 'Unary', op: '-', operand: this.binary(NEG_OPERAND), line: t.line };
    }
    return this.postfix();
  }

  private postfix(): Expr {
    let expr = this.primary();
    for (;;) {
      const t = this.cur;
      if (t.type === '(') {
        this.advance();
        const args: Expr[] = [];
        if (!this.check(')')) {
          do {
            args.push(this.expression());
          } while (this.match(','));
        }
        this.expect(')', "esperava ')' depois dos argumentos");
        expr = { kind: 'Call', callee: expr, args, line: t.line };
      } else if (t.type === '[') {
        this.advance();
        const index = this.expression();
        this.expect(']', "esperava ']' depois do índice");
        expr = { kind: 'Index', obj: expr, index, line: t.line };
      } else return expr;
    }
  }

  private primary(): Expr {
    const t = this.cur;
    switch (t.type) {
      case 'NUM':
        this.advance();
        return { kind: 'Num', value: t.value as number, line: t.line };
      case 'STR':
        this.advance();
        return { kind: 'Str', value: t.value as string, line: t.line };
      case 'firmeza':
      case 'treta':
        this.advance();
        return { kind: 'Bool', value: t.type === 'firmeza', line: t.line };
      case 'nada':
        this.advance();
        return { kind: 'Nil', line: t.line };
      case 'IDENT':
        this.advance();
        return { kind: 'Var', name: t.lexeme, line: t.line };
      case '(': {
        this.advance();
        const inner = this.expression();
        this.expect(')', "esperava ')' pra fechar o parêntese");
        return inner;
      }
      case '[': {
        this.advance();
        const items: Expr[] = [];
        if (!this.check(']')) {
          do {
            items.push(this.expression());
          } while (this.match(','));
        }
        this.expect(']', "esperava ']' no fim da lista");
        return { kind: 'List', items, line: t.line };
      }
      case 'bora':
      case 'funcao':
        throw this.fail(`aqui não pode declarar '${t.lexeme}': coloca dentro de { }`);
      default:
        throw this.fail('esperava uma expressão');
    }
  }
}
