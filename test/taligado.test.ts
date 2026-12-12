import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { TaError, VM, astToString, compileSource, disassemble, formatError, parse, run, tokenize } from '../src/index';

/** Roda um programa e devolve tudo que ele escreveu com `fala`. */
function saida(src: string, maxSteps = 5_000_000): string {
  let out = '';
  run(src, { out: (s) => (out += s), maxSteps });
  return out;
}

/** Roda um programa que tem que falhar e devolve o erro da linguagem. */
function erro(src: string, maxSteps = 5_000_000): TaError {
  try {
    saida(src, maxSteps);
  } catch (e) {
    if (e instanceof TaError) return e;
    throw e;
  }
  throw new Error('era pra dar erro, mas rodou liso');
}

describe('lexer', () => {
  it('separa números, textos, palavras reservadas e comentários', () => {
    const toks = tokenize('bora x = 3.14; // comentário\nfala("oi");');
    expect(toks.map((t) => t.type)).toEqual(['bora', 'IDENT', '=', 'NUM', ';', 'IDENT', '(', 'STR', ')', ';', 'EOF']);
    expect(toks[3].value).toBe(3.14);
    expect(toks[7].value).toBe('oi');
    expect(toks[5].line).toBe(2);
  });

  it('aceita palavras reservadas com acento', () => {
    expect(tokenize('função senão não').map((t) => t.type)).toEqual(['funcao', 'senao', 'nao', 'EOF']);
  });

  it('aceita identificadores com acento', () => {
    expect(saida('bora ação = 7; fala(ação);')).toBe('7\n');
  });

  it('dá dica pra quem vem de outras linguagens', () => {
    expect(() => tokenize('!x')).toThrow(/nao/);
    expect(() => tokenize('a && b')).toThrow(/'e'/);
    expect(() => tokenize('a || b')).toThrow(/'ou'/);
  });

  it('acusa texto sem fechar e escape inválido', () => {
    const e = erro('fala("abc);');
    expect(e.kind).toBe('sintaxe');
    expect(e.message).toMatch(/sem aspas/);
    expect(() => tokenize('"a\\q"')).toThrow(/escape inválido/);
  });

  it('acusa caractere estranho', () => {
    expect(() => tokenize('bora x = 3 # 4;')).toThrow(/caractere estranho '#'/);
  });
});

describe('expressões', () => {
  it('respeita a precedência dos operadores', () => {
    expect(saida('fala(1 + 2 * 3, (1 + 2) * 3, 10 % 4, 7 / 2, -3 + 5);')).toBe('7 9 2 3.5 2\n');
  });

  it('menos unário', () => {
    expect(saida('fala(-2 * 3, - -4);')).toBe('-6 4\n');
  });

  it('textos: concatenação, conversão e escapes', () => {
    expect(saida('fala("a" + "b", "n=" + 1, "x" + firmeza, "a\\nb");')).toBe('ab n=1 xfirmeza a\nb\n');
  });

  it('comparações e igualdade', () => {
    const src = 'fala(1 < 2, 2 <= 2, 3 > 4, "a" < "b", 1 == 1, "1" == 1, nada == nada, [1] == [1], 1 != 2);';
    expect(saida(src)).toBe('firmeza firmeza treta firmeza firmeza treta firmeza treta firmeza\n');
  });

  it('lógica: e, ou, nao', () => {
    expect(saida('fala(firmeza e treta, firmeza ou treta, nao treta, nao 1 == 2);')).toBe('treta firmeza firmeza firmeza\n');
  });

  it("'e' e 'ou' devolvem um dos operandos", () => {
    expect(saida('fala(1 e 2, nada ou "x", treta e 1, 0 ou 5);')).toBe('2 x treta 0\n');
  });

  it('só nada e treta são falsos', () => {
    expect(saida('se (0) fala("zero é verdade"); se ("") fala("vazio também"); se (nada) fala("nunca");')).toBe(
      'zero é verdade\nvazio também\n',
    );
  });

  it('curto-circuito não avalia o lado direito sem necessidade', () => {
    const src = `
      funcao boom() { fala("boom"); devolve firmeza; }
      treta e boom();
      firmeza ou boom();
      firmeza e boom();
    `;
    expect(saida(src)).toBe('boom\n');
  });

  it('atribuição é expressão', () => {
    expect(saida('bora a; bora b; a = b = 5; fala(a, b);')).toBe('5 5\n');
  });
});

describe('variáveis e escopo', () => {
  it('variável sem valor é nada', () => {
    expect(saida('bora x; fala(x);')).toBe('nada\n');
  });

  it('global pode ser redeclarada', () => {
    expect(saida('bora x = 1; bora x = 2; fala(x);')).toBe('2\n');
  });

  it('bloco faz sombra da variável de fora', () => {
    expect(saida('bora x = "fora"; { bora x = "dentro"; fala(x); } fala(x);')).toBe('dentro\nfora\n');
  });

  it('o valor inicial enxerga a variável de fora', () => {
    expect(saida('bora x = 1; { bora x = x + 10; fala(x); } fala(x);')).toBe('11\n1\n');
  });

  it('não deixa declarar duas vezes no mesmo bloco', () => {
    const e = erro('{ bora a = 1; bora a = 2; }');
    expect(e.kind).toBe('sintaxe');
    expect(e.message).toMatch(/já existe/);
  });

  it('variável do repete não vaza pra fora do loop', () => {
    const e = erro('repete (bora i = 0; i < 2; i = i + 1) {} fala(i);');
    expect(e.message).toMatch(/'i' não existe/);
  });
});

describe('controle de fluxo', () => {
  it('se / senao se / senao', () => {
    const src = `
      funcao classifica(n) {
        se (n < 0) devolve "negativo";
        senao se (n == 0) devolve "zero";
        senao devolve "positivo";
      }
      fala(classifica(-5), classifica(0), classifica(7));
    `;
    expect(saida(src)).toBe('negativo zero positivo\n');
  });

  it('enquanto', () => {
    expect(saida('bora i = 1; bora s = 0; enquanto (i <= 10) { s = s + i; i = i + 1; } fala(s);')).toBe('55\n');
  });

  it('repete (estilo C) e repete sem partes', () => {
    expect(saida('bora s = 0; repete (bora i = 1; i <= 100; i = i + 1) s = s + i; fala(s);')).toBe('5050\n');
    expect(saida('bora n = 0; repete (;;) { n = n + 1; se (n == 5) vaza; } fala(n);')).toBe('5\n');
  });

  it('vaza sai do loop limpando as variáveis locais', () => {
    const src = `
      bora i = 0;
      enquanto (firmeza) {
        bora a = 10;
        se (i == 3) { bora b = 20; vaza; }
        i = i + 1;
      }
      fala(i);
    `;
    expect(saida(src)).toBe('3\n');
  });

  it('pula no repete ainda executa o passo', () => {
    expect(saida('repete (bora i = 0; i < 6; i = i + 1) { se (i % 2 == 0) pula; fala(i); }')).toBe('1\n3\n5\n');
  });

  it('pula no enquanto', () => {
    expect(saida('bora i = 0; enquanto (i < 6) { i = i + 1; se (i % 2 == 0) pula; fala(i); }')).toBe('1\n3\n5\n');
  });

  it('vaza dentro de função mantém a pilha consistente', () => {
    const src = `
      funcao f() {
        bora s = 0;
        repete (bora i = 0; i < 10; i = i + 1) {
          bora t = i * 2;
          se (t > 10) vaza;
          s = s + t;
        }
        devolve s;
      }
      fala(f(), f());
    `;
    expect(saida(src)).toBe('30 30\n');
  });

  it('vaza só sai do loop de dentro', () => {
    const src = `
      bora total = 0;
      repete (bora i = 0; i < 3; i = i + 1) {
        repete (bora j = 0; j < 10; j = j + 1) {
          se (j == 2) vaza;
          total = total + 1;
        }
      }
      fala(total);
    `;
    expect(saida(src)).toBe('6\n');
  });
});

describe('funções', () => {
  it('recursão', () => {
    const src = `
      funcao fib(n) { se (n < 2) devolve n; devolve fib(n - 1) + fib(n - 2); }
      funcao fat(n) { se (n <= 1) devolve 1; devolve n * fat(n - 1); }
      fala(fib(15), fat(10));
    `;
    expect(saida(src)).toBe('610 3628800\n');
  });

  it('sem devolve, devolve nada', () => {
    expect(saida('funcao f() {} fala(f());')).toBe('nada\n');
  });

  it('funções são valores', () => {
    const src = `
      funcao aplica(f, x) { devolve f(x); }
      funcao dobro(n) { devolve n * 2; }
      fala(aplica(dobro, 21));
    `;
    expect(saida(src)).toBe('42\n');
  });

  it('recursão mútua entre globais', () => {
    const src = `
      funcao ehPar(n) { se (n == 0) devolve firmeza; devolve ehImpar(n - 1); }
      funcao ehImpar(n) { se (n == 0) devolve treta; devolve ehPar(n - 1); }
      fala(ehPar(10), ehImpar(7));
    `;
    expect(saida(src)).toBe('firmeza firmeza\n');
  });

  it('funções aparecem com o nome quando impressas', () => {
    expect(saida('funcao oi() {} fala(oi, fala);')).toBe('<funcao oi> <nativa fala>\n');
  });
});

describe('closures', () => {
  it('cada contador tem o seu estado', () => {
    const src = `
      funcao contador() {
        bora n = 0;
        funcao inc() { n = n + 1; devolve n; }
        devolve inc;
      }
      bora a = contador();
      bora b = contador();
      fala(a(), a(), a());
      fala(b());
    `;
    expect(saida(src)).toBe('1 2 3\n1\n');
  });

  it('duas closures compartilham a mesma variável', () => {
    const src = `
      funcao cria() {
        bora x = 0;
        funcao inc() { x = x + 1; devolve x; }
        funcao ver() { devolve x; }
        devolve [inc, ver];
      }
      bora p = cria();
      p[0](); p[0]();
      fala(p[1]());
    `;
    expect(saida(src)).toBe('2\n');
  });

  it('parâmetro capturado sobrevive depois que a função retorna', () => {
    const src = `
      funcao somador(a) { funcao soma(b) { devolve a + b; } devolve soma; }
      bora soma5 = somador(5);
      fala(soma5(1), soma5(10));
    `;
    expect(saida(src)).toBe('6 15\n');
  });

  it('captura através de dois níveis de função', () => {
    const src = `
      funcao externa() {
        bora x = 1;
        funcao meio() {
          funcao interna() { x = x + 1; devolve x; }
          devolve interna;
        }
        devolve meio();
      }
      bora f = externa();
      fala(f(), f());
    `;
    expect(saida(src)).toBe('2 3\n');
  });

  it('variável declarada dentro do corpo do loop é nova a cada volta', () => {
    const src = `
      bora fs = [];
      repete (bora i = 0; i < 3; i = i + 1) {
        bora j = i * 10;
        funcao g() { devolve j; }
        empurra(fs, g);
      }
      fala(fs[0](), fs[1](), fs[2]());
    `;
    expect(saida(src)).toBe('0 10 20\n');
  });

  it('a variável do próprio repete é uma só (todas enxergam o valor final)', () => {
    const src = `
      bora fs = [];
      repete (bora i = 0; i < 3; i = i + 1) {
        funcao g() { devolve i; }
        empurra(fs, g);
      }
      fala(fs[0](), fs[1](), fs[2]());
    `;
    expect(saida(src)).toBe('3 3 3\n');
  });

  it('função local pode se chamar recursivamente', () => {
    const src = `
      funcao f() {
        funcao fat(n) { se (n <= 1) devolve 1; devolve n * fat(n - 1); }
        devolve fat(5);
      }
      fala(f());
    `;
    expect(saida(src)).toBe('120\n');
  });
});

describe('listas e textos', () => {
  it('literal, índice, índice negativo, tamanho e atribuição', () => {
    expect(saida('bora xs = [10, 20, 30]; fala(xs[0], xs[-1], tamanho(xs)); xs[1] = 99; fala(xs);')).toBe(
      '10 30 3\n[10, 99, 30]\n',
    );
  });

  it('empurra e tira', () => {
    expect(saida('bora xs = [1]; empurra(xs, 2); empurra(xs, 3); fala(tira(xs)); fala(xs);')).toBe('3\n[1, 2]\n');
  });

  it('+ junta listas', () => {
    expect(saida('fala([1, 2] + [3]);')).toBe('[1, 2, 3]\n');
  });

  it('listas aninhadas mostram os textos entre aspas', () => {
    expect(saida('fala([1, "a", [2, nada], firmeza]);')).toBe('[1, "a", [2, nada], firmeza]\n');
  });

  it('listas podem apontar pra si mesmas sem travar o fala', () => {
    expect(saida('bora xs = [1]; empurra(xs, xs); fala(xs);')).toBe('[1, [...]]\n');
  });

  it('índice e tamanho de texto', () => {
    expect(saida('bora s = "tá ligado"; fala(s[0], s[-1], tamanho(s));')).toBe('t o 9\n');
  });

  it('conversões e tipos', () => {
    const src = 'fala(texto(42) + "!", numero("3.5") + 1, numero("abc"), tipo(1), tipo("a"), tipo([]), tipo(nada), tipo(firmeza), tipo(fala));';
    expect(saida(src)).toBe('42! 4.5 nada numero texto lista nada booleano funcao\n');
  });

  it('matemática básica', () => {
    expect(saida('fala(raiz(81), piso(3.9), absoluto(-7));')).toBe('9 3 7\n');
  });
});

describe('erros de execução', () => {
  it('variável que não existe, com a linha certa', () => {
    const e = erro('fala("ok");\nfala(y);');
    expect(e.kind).toBe('runtime');
    expect(e.line).toBe(2);
    expect(e.message).toMatch(/'y' não existe/);
  });

  it('atribuir em variável que não existe', () => {
    expect(erro('x = 1;').message).toMatch(/'x' não existe/);
  });

  it('divisão por zero', () => {
    expect(erro('fala(1 / 0);').message).toMatch(/divisão por zero/);
    expect(erro('fala(1 % 0);').message).toMatch(/divisão por zero/);
  });

  it('chamar o que não é função', () => {
    expect(erro('bora x = 3; x();').message).toMatch(/não é uma função/);
  });

  it('quantidade errada de argumentos', () => {
    expect(erro('funcao soma(a, b) { devolve a + b; } soma(1);').message).toMatch(/espera 2 argumento/);
    expect(erro('tamanho();').message).toMatch(/espera 1/);
  });

  it('índice fora do alcance', () => {
    expect(erro('fala([1, 2][5]);').message).toMatch(/fora do alcance/);
    expect(erro('fala([1, 2][0.5]);').message).toMatch(/inteiro/);
  });

  it('tipos incompatíveis', () => {
    expect(erro('fala("a" - 1);').message).toMatch(/só funciona com números/);
    expect(erro('fala(-"a");').message).toMatch(/número/);
    expect(erro('fala(1 < "a");').message).toMatch(/não dá pra comparar numero com texto/);
    expect(erro('fala(nada + 1);').message).toMatch(/recebeu nada e numero/);
  });

  it('mostra a pilha de chamadas', () => {
    const src = [
      'funcao a() { devolve b(); }',
      'funcao b() { devolve c(); }',
      'funcao c() { devolve 1 / 0; }',
      'a();',
    ].join('\n');
    const e = erro(src);
    expect(e.trace.map((t) => t.fn)).toEqual(['c', 'b', 'a', '<script>']);
    expect(e.trace.map((t) => t.line)).toEqual([3, 2, 1, 4]);
    expect(formatError(e, src)).toMatch(/em c\(\) \(linha 3\)/);
  });

  it('recursão infinita estoura a pilha em vez de travar', () => {
    expect(erro('funcao f() { devolve f(); } f();').message).toMatch(/estourou a pilha/);
  });

  it('limite de instruções corta loop infinito', () => {
    expect(erro('enquanto (firmeza) {}', 1000).message).toMatch(/demorou demais/);
  });
});

describe('erros de sintaxe', () => {
  it('falta de ; aponta pro fim da linha anterior', () => {
    const e = erro('bora x = 1\nfala(x);');
    expect(e.kind).toBe('sintaxe');
    expect(e.message).toMatch(/esperava ';'/);
    expect(e.line).toBe(1);
    expect(e.col).toBe(11);
    expect(formatError(e, 'bora x = 1\nfala(x);')).toMatch(/1 \| bora x = 1\n\s+\^/);
  });

  it('vaza/pula fora de loop', () => {
    expect(erro('vaza;').message).toMatch(/dentro de/);
    expect(erro('funcao f() { pula; }').message).toMatch(/dentro de/);
  });

  it('devolve fora de função', () => {
    expect(erro('devolve 1;').message).toMatch(/dentro de função/);
  });

  it('alvo de atribuição inválido', () => {
    expect(erro('1 = 2;').message).toMatch(/só dá pra atribuir/);
  });

  it('bloco sem fechar', () => {
    expect(erro('se (firmeza) {').message).toMatch(/esperava '}'.*o fim do arquivo/);
  });

  it('declaração onde só cabe comando', () => {
    expect(erro('se (firmeza) bora x = 1;').message).toMatch(/aqui não pode declarar/);
  });
});

describe('REPL e VM', () => {
  it('guarda globais entre execuções e devolve o valor da última expressão', () => {
    const vm = new VM({ out: () => {} });
    expect(vm.run(compileSource('bora x = 20;', { repl: true }))).toBeNull();
    vm.run(compileSource('funcao dobro(n) { devolve n * 2; }', { repl: true }));
    expect(vm.run(compileSource('dobro(x) + 2;', { repl: true }))).toBe(42);
  });

  it('a VM continua usável depois de um erro', () => {
    const vm = new VM({ out: () => {} });
    vm.run(compileSource('bora x = 1;', { repl: true }));
    expect(() => vm.run(compileSource('x / 0;', { repl: true }))).toThrow(TaError);
    expect(vm.run(compileSource('x + 1;', { repl: true }))).toBe(2);
  });
});

describe('ferramentas: AST e bytecode', () => {
  it('imprime a AST como S-expression', () => {
    expect(astToString(parse(tokenize('bora x = 1 + 2 * 3;')))).toBe('(bora x (+ 1 (* 2 3)))');
    expect(astToString(parse(tokenize('funcao dobro(n) { devolve n * 2; }')))).toBe('(funcao dobro (n)\n  (devolve (* n 2)))');
    expect(astToString(parse(tokenize('nao a e b ou c;')))).toBe('(ou (e (nao a) b) c)');
  });

  it('mostra o bytecode', () => {
    const text = disassemble(compileSource('bora x = 1 + 2; fala(x);'));
    expect(text).toContain('== <script> ==');
    for (const op of ['CONST', 'ADD', 'DEFINE_GLOBAL', 'GET_GLOBAL', 'CALL', 'RETURN']) expect(text).toContain(op);
  });

  it('mostra os upvalues capturados pelas closures', () => {
    const text = disassemble(compileSource('funcao f() { bora n = 0; funcao g() { devolve n; } devolve g; }'));
    expect(text).toContain('CLOSURE');
    expect(text).toMatch(/\| +local 1/);
    expect(text).toContain('GET_UPVALUE');
    expect(text).toContain('== g ==');
  });
});

describe('exemplos', () => {
  const dir = fileURLToPath(new URL('../examples/', import.meta.url));
  const files = readdirSync(dir).filter((f) => f.endsWith('.tl'));

  it.each(files)('%s roda sem erro', (file) => {
    expect(saida(readFileSync(dir + file, 'utf8'), 50_000_000).length).toBeGreaterThan(0);
  });

  it('fizzbuzz', () => {
    const lines = saida(readFileSync(dir + 'fizzbuzz.tl', 'utf8')).trim().split('\n');
    expect(lines).toHaveLength(15);
    expect(lines[2]).toBe('Fizz');
    expect(lines[4]).toBe('Buzz');
    expect(lines[14]).toBe('FizzBuzz');
  });

  it('closures', () => {
    expect(saida(readFileSync(dir + 'closures.tl', 'utf8'))).toBe('1 2 3\n1\n150\n120\n2 4 6\n');
  });

  it('ordenação', () => {
    const out = saida(readFileSync(dir + 'ordenacao.tl', 'utf8'));
    expect(out).toContain('[3, 9, 10, 27, 38, 43, 82]');
    expect(out).toContain('["abacaxi", "acerola", "banana", "caju"]');
  });
});


describe('mais casos de closures e pilha', () => {
  it('vaza com closure capturando variável do corpo do loop', () => {
    const src = `
      bora fs = [];
      bora i = 0;
      enquanto (firmeza) {
        bora k = i * 100;
        funcao g() { devolve k; }
        empurra(fs, g);
        i = i + 1;
        se (i == 3) vaza;
      }
      fala(fs[0](), fs[1](), fs[2]());
    `;
    expect(saida(src)).toBe('0 100 200\n');
  });

  it('pula com closure capturando variável do corpo do loop', () => {
    const src = `
      bora fs = [];
      repete (bora i = 0; i < 4; i = i + 1) {
        bora k = i * 10;
        funcao g() { devolve k; }
        se (i % 2 == 1) pula;
        empurra(fs, g);
      }
      fala(fs[0](), fs[1]());
    `;
    expect(saida(src)).toBe('0 20\n');
  });

  it('depois de um vaza, as variáveis seguintes continuam nos slots certos', () => {
    const src = `
      funcao f() {
        repete (bora i = 0; i < 10; i = i + 1) {
          bora a = i * 2;
          bora b = a + 1;
          se (i == 3) vaza;
        }
        bora depois = 42;
        bora outro = "ok";
        devolve depois + tamanho(outro);
      }
      fala(f());
    `;
    expect(saida(src)).toBe('44\n');
  });

  it('depois de vários pula, as variáveis do corpo continuam nos slots certos', () => {
    const src = `
      funcao g() {
        bora soma = 0;
        repete (bora i = 0; i < 6; i = i + 1) {
          bora dobro = i * 2;
          se (i % 2 == 0) pula;
          soma = soma + dobro;
        }
        bora fim = soma + 1000;
        devolve fim;
      }
      fala(g());
    `;
    expect(saida(src)).toBe('1018\n');
  });

  it('recursão funda (5000 chamadas) não estoura nada', () => {
    expect(saida('funcao soma(n) { se (n == 0) devolve 0; devolve n + soma(n - 1); } fala(soma(5000));')).toBe('12502500\n');
  });

  it('barra o aninhamento absurdo em vez de quebrar o processo', () => {
    const e = erro('fala(' + '('.repeat(50_000) + '1' + ')'.repeat(50_000) + ');');
    expect(e.kind).toBe('sintaxe');
    expect(e.message).toMatch(/aninhado demais/);
  });
});

// ---------- teste diferencial: compara a linguagem com um avaliador de referência ----------

/** Gerador pseudo-aleatório determinístico (mulberry32): os testes sempre rodam os mesmos casos. */
function prng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Node =
  | { t: 'num'; v: number }
  | { t: 'bool'; v: boolean }
  | { t: 'neg'; a: Node }
  | { t: 'nao'; a: Node }
  | { t: 'bin'; op: string; a: Node; b: Node };

const PREC: Record<string, number> = { ou: 1, e: 2, '==': 4, '!=': 4, '<': 5, '<=': 5, '>': 5, '>=': 5, '+': 6, '-': 6, '*': 7 };
const precOf = (n: Node): number => (n.t === 'bin' ? PREC[n.op] : n.t === 'nao' ? 3 : n.t === 'neg' ? 8 : 9);

function genNum(rand: () => number, depth: number): Node {
  if (depth === 0 || rand() < 0.25) return { t: 'num', v: Math.floor(rand() * 10) };
  if (rand() < 0.15) return { t: 'neg', a: genNum(rand, depth - 1) };
  const op = ['+', '-', '*'][Math.floor(rand() * 3)];
  return { t: 'bin', op, a: genNum(rand, depth - 1), b: genNum(rand, depth - 1) };
}

function genBool(rand: () => number, depth: number): Node {
  if (depth === 0 || rand() < 0.2) {
    if (rand() < 0.3) return { t: 'bool', v: rand() < 0.5 };
    const op = ['<', '<=', '>', '>=', '==', '!='][Math.floor(rand() * 6)];
    return { t: 'bin', op, a: genNum(rand, 2), b: genNum(rand, 2) };
  }
  if (rand() < 0.25) return { t: 'nao', a: genBool(rand, depth - 1) };
  const op = rand() < 0.5 ? 'e' : 'ou';
  return { t: 'bin', op, a: genBool(rand, depth - 1), b: genBool(rand, depth - 1) };
}

/** Escreve em Tá Ligado usando o mínimo de parênteses (testa a precedência e a associatividade do parser). */
function print(n: Node): string {
  switch (n.t) {
    case 'num':
      return String(n.v);
    case 'bool':
      return n.v ? 'firmeza' : 'treta';
    case 'neg':
      return '- ' + (precOf(n.a) < 8 ? `(${print(n.a)})` : print(n.a));
    case 'nao':
      return 'nao ' + (precOf(n.a) < 3 ? `(${print(n.a)})` : print(n.a));
    case 'bin': {
      const p = PREC[n.op];
      const left = precOf(n.a) < p ? `(${print(n.a)})` : print(n.a);
      const right = precOf(n.b) <= p ? `(${print(n.b)})` : print(n.b);
      return `${left} ${n.op} ${right}`;
    }
  }
}

function evaluate(n: Node): number | boolean {
  switch (n.t) {
    case 'num':
    case 'bool':
      return n.v;
    case 'neg':
      return -(evaluate(n.a) as number);
    case 'nao':
      return !evaluate(n.a);
    case 'bin': {
      const a = evaluate(n.a) as number;
      const b = evaluate(n.b) as number;
      switch (n.op) {
        case '+': return a + b;
        case '-': return a - b;
        case '*': return a * b;
        case '<': return a < b;
        case '<=': return a <= b;
        case '>': return a > b;
        case '>=': return a >= b;
        case '==': return a === b;
        case '!=': return a !== b;
        case 'e': return a && b;
        default: return a || b;
      }
    }
  }
}

const show = (v: number | boolean) => (typeof v === 'boolean' ? (v ? 'firmeza' : 'treta') : String(Object.is(v, -0) ? 0 : v));

describe('teste diferencial', () => {
  it('600 expressões aleatórias dão o mesmo resultado que o avaliador de referência', () => {
    const rand = prng(2026);
    const lines: string[] = [];
    const expected: string[] = [];
    for (let i = 0; i < 600; i++) {
      const tree = i % 2 === 0 ? genNum(rand, 5) : genBool(rand, 4);
      lines.push(`fala(${print(tree)});`);
      expected.push(show(evaluate(tree)));
    }
    expect(saida(lines.join('\n')).trim().split('\n')).toEqual(expected);
  });

  it('bolha e quicksort escritos em Tá Ligado ordenam igual ao sort do JS', () => {
    const dir = fileURLToPath(new URL('../examples/', import.meta.url));
    const lib = readFileSync(dir + 'ordenacao.tl', 'utf8').split('bora bagunca')[0];
    const rand = prng(7);
    const calls: string[] = [];
    const expected: string[] = [];
    for (let i = 0; i < 60; i++) {
      const xs = Array.from({ length: Math.floor(rand() * 13) }, () => Math.floor(rand() * 100));
      const sorted = `[${[...xs].sort((a, b) => a - b).join(', ')}]`;
      calls.push(`fala(bolha([${xs.join(', ')}]), rapida([${xs.join(', ')}]));`);
      expected.push(`${sorted} ${sorted}`);
    }
    expect(saida(lib + calls.join('\n')).trim().split('\n')).toEqual(expected);
  });
});
