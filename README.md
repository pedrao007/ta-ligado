# Tá Ligado

Uma linguagem de programação em gíria brasileira, com **compilador de bytecode e máquina virtual escritos do zero** em TypeScript. Zero dependências em runtime.

> **English:** a small programming language whose keywords are Brazilian slang. Hand-written lexer, Pratt parser, bytecode compiler and a stack-based VM with closures (Lua-style upvalues), plus a REPL, AST/bytecode inspectors and a browser playground. No runtime dependencies.

```
funcao fib(n) {
  se (n < 2) devolve n;
  devolve fib(n - 1) + fib(n - 2);
}

repete (bora i = 0; i < 10; i = i + 1) {
  fala("fib(" + i + ") =", fib(i));
}
```

## Rodando

Precisa de Node 18 ou mais novo.

```bash
npm install
npm start -- examples/ola.tl     # roda um programa
npm start                        # abre o REPL
npm test                         # 87 testes (vitest)
```

Pra ter o comando `taligado` no terminal:

```bash
npm run build && npm link
taligado examples/fibonacci.tl
taligado ast examples/ola.tl       # a árvore sintática que o parser montou
taligado disasm examples/ola.tl    # o bytecode que o compilador gerou
```

**Playground no navegador:** abra `docs/index.html`. Pra publicar, ative o GitHub Pages em *Settings → Pages → Deploy from a branch → `main` / `/docs`*.

## A linguagem

| Tá Ligado | Equivale a | Exemplo |
|---|---|---|
| `bora` | `let` | `bora x = 10;` |
| `fala(...)` | `print` | `fala("oi", x);` |
| `se` / `senao` | `if` / `else` | `se (x > 3) { ... } senao { ... }` |
| `enquanto` | `while` | `enquanto (x < 10) { x = x + 1; }` |
| `repete` | `for` | `repete (bora i = 0; i < 5; i = i + 1) { ... }` |
| `vaza` / `pula` | `break` / `continue` | `se (achou) vaza;` |
| `funcao` / `devolve` | `function` / `return` | `funcao soma(a, b) { devolve a + b; }` |
| `firmeza` / `treta` / `nada` | `true` / `false` / `null` | `bora ok = firmeza;` |
| `e` / `ou` / `nao` | `&&` / `\|\|` / `!` | `se (a e nao b) { ... }` |

**Tipos:** números (sempre `double`, como no JS), textos, booleanos, `nada`, listas e funções.

- Só `nada` e `treta` são falsos. `0` e `""` contam como verdadeiros.
- `+` soma números, junta textos (convertendo o outro lado) e junta listas.
- Índice negativo conta do fim: `xs[-1]`, `"texto"[-1]`.
- Comentários com `//`. O `;` é obrigatório (no REPL, é opcional).
- Palavras reservadas aceitam acento: `função`, `senão`, `não`.

**Biblioteca padrão:** `fala`, `tamanho`, `empurra`, `tira`, `texto`, `numero`, `tipo`, `raiz`, `piso`, `absoluto`, `relogio`.

## Exemplos

Todos estão em [`examples/`](examples): `ola`, `fizzbuzz`, `fibonacci`, `closures`, `primos` (crivo de Eratóstenes) e `ordenacao` (bolha e quicksort).

### Closures

A função de dentro lembra das variáveis da função de fora, mesmo depois que ela terminou:

```
funcao contador() {
  bora n = 0;
  funcao incrementa() {
    n = n + 1;
    devolve n;
  }
  devolve incrementa;
}

bora a = contador();
bora b = contador();

fala(a(), a(), a()); // 1 2 3
fala(b());           // 1  (cada contador tem o seu próprio 'n')
```

### Erros que ajudam

```
deu ruim na linha 2: divisão por zero
  2 |   devolve a / b;
  em dividir() (linha 2)
  em media() (linha 6)
  em <script> (linha 10)
```

```
erro de sintaxe (linha 1, coluna 17): esperava ';' no fim da declaração (achei 'fala')
  1 | bora nome = "Zé"
                      ^
```

## Por dentro

```
código .tl ──▶ Lexer ──▶ Parser ──▶ Compilador ──▶ VM
               tokens    AST        bytecode        execução
```

| Etapa | Arquivo | O que faz |
|---|---|---|
| Lexer | [`src/lexer.ts`](src/lexer.ts) | Scanner escrito à mão. Rastreia linha e coluna e dá dicas pra quem vem de outras linguagens (`não existe '&&' aqui: usa 'e'`). |
| Parser | [`src/parser.ts`](src/parser.ts) | Descida recursiva nos comandos e *Pratt parser* nas expressões. Gera a AST ([`src/ast.ts`](src/ast.ts)). |
| Compilador | [`src/compiler.ts`](src/compiler.ts) | Percorre a AST e emite bytecode. Resolve cada nome como **local** (slot da pilha), **upvalue** (capturado por closure) ou **global**. Remenda os saltos, e `vaza`/`pula` limpam as variáveis locais antes de saltar. |
| VM | [`src/vm.ts`](src/vm.ts) | Máquina de pilha com *call frames*, closures com upvalues abertos e fechados, erros com stack trace e limite opcional de instruções. |

Dá pra ver cada etapa pelo CLI. Esse é o bytecode do `contador` de cima (`taligado disasm`):

```
== contador ==
0000    2 CONST            0  0
0002    3 CLOSURE          1  <fn incrementa>
0004    |   local 1
0006    7 GET_LOCAL        2
0008    | RETURN
0009    8 NIL
0010    | RETURN

== incrementa ==
0000    4 GET_UPVALUE      0
0002    | CONST            0  1
0004    | ADD
0005    | SET_UPVALUE      0
0007    | POP
0008    5 GET_UPVALUE      0
0010    | RETURN
0011    6 NIL
0012    | RETURN
```

E a AST de `bora x = dobro(1 + 2 * 3);` (`taligado ast`):

```
(bora x (chama dobro (+ 1 (* 2 3))))
```

### Como as closures funcionam

Quando `incrementa` usa o `n` de `contador`, o compilador marca `n` como capturada e a função interna ganha um **upvalue** apontando pra ela. Enquanto `contador` ainda tá rodando, o upvalue aponta direto pro slot da pilha (*aberto*). Quando `n` sai de escopo, a VM copia o valor pra dentro do upvalue (*fechado*), e ele continua vivo junto com a closure. Duas closures que capturam a mesma variável compartilham o mesmo upvalue. É a mesma ideia da VM do Lua.

## Testes

`npm test` roda 87 testes (vitest) cobrindo lexer, parser, compilador, VM, closures, mensagens de erro e os exemplos. Dois deles são **testes diferenciais**: 600 expressões aleatórias comparadas com um avaliador de referência (pega erro de precedência, associatividade e curto-circuito) e os algoritmos de ordenação escritos em Tá Ligado comparados com o `sort` do JS.

## Estrutura

```
src/
  lexer.ts      texto -> tokens
  parser.ts     tokens -> AST
  ast.ts        tipos da árvore
  compiler.ts   AST -> bytecode
  bytecode.ts   instruções (opcodes) e disassembler
  vm.ts         máquina virtual
  value.ts      valores em tempo de execução, closures e upvalues
  stdlib.ts     funções nativas
  errors.ts     erros e mensagens formatadas
  sexp.ts       impressão da AST
  cli.ts        linha de comando e REPL
  web.ts        entrada do playground
test/           testes (vitest)
examples/       programas .tl
docs/           playground (GitHub Pages)
scripts/        build (esbuild)
```

## Ideias pra contribuir

- [ ] `para item em lista { ... }`
- [ ] Dicionários: `{ "chave": valor }`
- [ ] Interpolação de texto: `"oi, {nome}"`
- [ ] `importa "outro.tl";` (módulos)
- [ ] Constant folding no compilador (`2 * 3` vira `6`)
- [ ] Otimização de chamada em cauda (recursão sem estourar a pilha)
- [ ] Syntax highlighting pro VS Code
- [ ] Classes e métodos

## Créditos

Inspirado no livro [*Crafting Interpreters*](https://craftinginterpreters.com), de Robert Nystrom, e na VM do Lua.

## Licença

[MIT](LICENSE)
