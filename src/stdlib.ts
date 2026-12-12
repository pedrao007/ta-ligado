import type { VM } from './vm';
import { Native, stringify, tipoDe, type Value } from './value';

type Fn = (args: Value[], vm: VM) => Value;

/** Instala as funções nativas como variáveis globais da VM. */
export function installNatives(vm: VM) {
  const def = (name: string, arity: number, fn: Fn) => vm.globals.set(name, new Native(name, arity, fn));
  const math = (name: string, f: (n: number) => number) =>
    def(name, 1, ([x], vm) => {
      if (typeof x !== 'number') throw vm.error(`'${name}' só funciona com número (recebeu ${tipoDe(x)})`);
      return f(x);
    });

  def('fala', -1, (args, vm) => {
    vm.out(args.map((a) => stringify(a)).join(' ') + '\n');
    return null;
  });

  def('tamanho', 1, ([x], vm) => {
    if (typeof x === 'string' || Array.isArray(x)) return x.length;
    throw vm.error(`'tamanho' só funciona com texto ou lista (recebeu ${tipoDe(x)})`);
  });

  def('empurra', 2, ([xs, v], vm) => {
    if (!Array.isArray(xs)) throw vm.error(`'empurra' precisa de uma lista (recebeu ${tipoDe(xs)})`);
    xs.push(v);
    return null;
  });

  def('tira', 1, ([xs], vm) => {
    if (!Array.isArray(xs)) throw vm.error(`'tira' precisa de uma lista (recebeu ${tipoDe(xs)})`);
    if (xs.length === 0) throw vm.error("não dá pra 'tirar' de uma lista vazia");
    return xs.pop() as Value;
  });

  def('texto', 1, ([x]) => stringify(x));

  // converte texto em número; se não der, devolve 'nada'
  def('numero', 1, ([x], vm) => {
    if (typeof x === 'number') return x;
    if (typeof x !== 'string') throw vm.error(`'numero' precisa de texto ou número (recebeu ${tipoDe(x)})`);
    const n = Number(x.trim());
    return x.trim() === '' || Number.isNaN(n) ? null : n;
  });

  def('tipo', 1, ([x]) => tipoDe(x));
  def('relogio', 0, () => Date.now()); // milissegundos, bom pra medir tempo

  math('raiz', Math.sqrt);
  math('piso', Math.floor);
  math('absoluto', Math.abs);
}
