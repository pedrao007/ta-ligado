import { readFileSync } from 'node:fs';
import * as readline from 'node:readline';
import {
  TaError, VERSION, VM, astToString, compile, compileSource, disassemble, formatError, inspect, parse, tokenize,
} from './index';

// `taligado x.tl | head` fecha o pipe no meio: sai quieto, sem stack trace
process.stdout.on('error', (e: NodeJS.ErrnoException) => {
  if (e.code === 'EPIPE') process.exit(0);
  throw e;
});

const tty = !!process.stdout.isTTY;
const paint = (code: number, s: string) => (tty ? `\x1b[${code}m${s}\x1b[0m` : s);
const red = (s: string) => paint(31, s);
const green = (s: string) => paint(32, s);
const dim = (s: string) => paint(90, s);

const HELP = `Tá Ligado ${VERSION}: a linguagem que só quem tá ligado entende

uso:
  taligado <arquivo.tl>          roda um programa
  taligado run <arquivo.tl>      idem
  taligado repl                  modo interativo (é o padrão sem argumentos)
  taligado ast <arquivo.tl>      mostra a árvore sintática (AST)
  taligado disasm <arquivo.tl>   mostra o bytecode que o compilador gerou`;

function load(path: string | undefined): string {
  if (!path) {
    console.error(red('faltou o arquivo!') + ' ex: taligado examples/ola.tl');
    process.exit(2);
  }
  try {
    return readFileSync(path, 'utf8');
  } catch {
    console.error(red(`não achei o arquivo '${path}'`));
    process.exit(2);
  }
}

/** Roda `fn`; se der erro da linguagem, mostra bonito e marca o exit code. */
function guarded(source: string, fn: () => void) {
  try {
    fn();
  } catch (e) {
    if (!(e instanceof TaError)) throw e;
    console.error(red(formatError(e, source)));
    process.exitCode = 1;
  }
}

// ---------- REPL ----------

/** Falta fechar algum ( [ { ou aspas? Então o comando continua na próxima linha. */
function isComplete(src: string): boolean {
  let depth = 0;
  let inString = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inString) {
      if (c === '\\') i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === '/' && src[i + 1] === '/') while (i < src.length && src[i] !== '\n') i++;
    else if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) depth--;
  }
  return !inString && depth <= 0;
}

function repl() {
  const vm = new VM({ out: (s) => process.stdout.write(s) });
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const prompt = (more: boolean) => rl.setPrompt(green(more ? '... ' : 'tl> '));
  let buffer = '';

  console.log(`Tá Ligado ${VERSION} ${dim('(digita "sair" pra vazar)')}`);
  prompt(false);
  rl.prompt();

  rl.on('line', (line) => {
    if (!buffer && ['sair', 'exit', 'vaza'].includes(line.trim())) return rl.close();
    buffer += line + '\n';

    if (!isComplete(buffer)) {
      prompt(true);
      return rl.prompt();
    }

    let src = buffer.trim();
    buffer = '';
    if (src && !/[;}]$/.test(src)) src += ';'; // no REPL o ';' final é opcional
    if (src) {
      try {
        const value = vm.run(compileSource(src, { repl: true }));
        if (value !== null) console.log(dim(inspect(value)));
      } catch (e) {
        if (!(e instanceof TaError)) throw e;
        console.log(red(formatError(e, src)));
      }
    }
    prompt(false);
    rl.prompt();
  });

  rl.on('close', () => {
    console.log('');
    process.exit(0);
  });
}

// ---------- main ----------

const [cmd, arg] = process.argv.slice(2);

switch (cmd) {
  case undefined:
  case 'repl':
    repl();
    break;
  case '-h':
  case '--help':
    console.log(HELP);
    break;
  case '-v':
  case '--version':
    console.log(VERSION);
    break;
  case 'ast': {
    const src = load(arg);
    guarded(src, () => console.log(astToString(parse(tokenize(src)))));
    break;
  }
  case 'disasm': {
    const src = load(arg);
    guarded(src, () => console.log(disassemble(compile(parse(tokenize(src))))));
    break;
  }
  default: {
    // `taligado run arquivo.tl` ou só `taligado arquivo.tl`
    const path = cmd === 'run' ? arg : cmd;
    const src = load(path);
    guarded(src, () => {
      new VM({ out: (s) => process.stdout.write(s) }).run(compileSource(src));
    });
  }
}
