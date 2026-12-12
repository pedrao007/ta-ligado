// Recursão pura (lenta de propósito) e a versão com loop.

funcao fib(n) {
  se (n < 2) devolve n;
  devolve fib(n - 1) + fib(n - 2);
}

funcao fibRapido(n) {
  bora a = 0;
  bora b = 1;
  repete (bora i = 0; i < n; i = i + 1) {
    bora proximo = a + b;
    a = b;
    b = proximo;
  }
  devolve a;
}

repete (bora i = 0; i <= 10; i = i + 1) {
  fala("fib(" + i + ") =", fib(i));
}

fala("fibRapido(70) =", fibRapido(70));

bora inicio = relogio();
bora resultado = fib(24);
fala("fib(24) =", resultado, "em", relogio() - inicio, "ms");
