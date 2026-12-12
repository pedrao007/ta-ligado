import { TaError, formatError, run } from './index';

const MAX_OUTPUT = 200_000;

/** Roda um programa pro playground: nunca lança erro, devolve a saída e a mensagem de erro (se houver). */
export function execute(source: string, maxSteps = 20_000_000): { output: string; error: string | null } {
  let output = '';
  try {
    run(source, {
      maxSteps,
      out: (text) => {
        output += text;
        if (output.length > MAX_OUTPUT) throw new Error('saída grande demais, parei por aqui');
      },
    });
    return { output, error: null };
  } catch (e) {
    return { output, error: e instanceof TaError ? formatError(e, source) : String(e instanceof Error ? e.message : e) };
  }
}
