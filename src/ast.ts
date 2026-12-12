export type BinOp = '+' | '-' | '*' | '/' | '%' | '==' | '!=' | '<' | '<=' | '>' | '>=';

export type Expr =
  | { kind: 'Num'; value: number; line: number }
  | { kind: 'Str'; value: string; line: number }
  | { kind: 'Bool'; value: boolean; line: number }
  | { kind: 'Nil'; line: number }
  | { kind: 'Var'; name: string; line: number }
  | { kind: 'List'; items: Expr[]; line: number }
  | { kind: 'Unary'; op: '-' | 'nao'; operand: Expr; line: number }
  | { kind: 'Binary'; op: BinOp; left: Expr; right: Expr; line: number }
  | { kind: 'Logical'; op: 'e' | 'ou'; left: Expr; right: Expr; line: number }
  | { kind: 'Assign'; target: Expr; value: Expr; line: number }
  | { kind: 'Call'; callee: Expr; args: Expr[]; line: number }
  | { kind: 'Index'; obj: Expr; index: Expr; line: number };

export type FunStmt = { kind: 'Fun'; name: string; params: string[]; body: Stmt[]; line: number; endLine: number };

export type Stmt =
  | { kind: 'Expr'; expr: Expr; line: number }
  | { kind: 'Var'; name: string; init?: Expr; line: number }
  | FunStmt
  | { kind: 'Block'; body: Stmt[]; line: number; endLine: number }
  | { kind: 'If'; cond: Expr; then: Stmt; otherwise?: Stmt; line: number }
  | { kind: 'While'; cond: Expr; body: Stmt; line: number }
  | { kind: 'For'; init?: Stmt; cond?: Expr; step?: Expr; body: Stmt; line: number }
  | { kind: 'Break'; line: number }
  | { kind: 'Continue'; line: number }
  | { kind: 'Return'; value?: Expr; line: number };
