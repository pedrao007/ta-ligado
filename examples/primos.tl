// Crivo de Eratóstenes: acha todos os primos até o limite.

funcao crivo(limite) {
  bora ehPrimo = [];
  repete (bora i = 0; i <= limite; i = i + 1) empurra(ehPrimo, firmeza);
  ehPrimo[0] = treta;
  ehPrimo[1] = treta;

  repete (bora i = 2; i * i <= limite; i = i + 1) {
    se (ehPrimo[i]) {
      repete (bora j = i * i; j <= limite; j = j + i) ehPrimo[j] = treta;
    }
  }

  bora primos = [];
  repete (bora i = 2; i <= limite; i = i + 1) {
    se (ehPrimo[i]) empurra(primos, i);
  }
  devolve primos;
}

bora ate100 = crivo(100);
fala("primos até 100:", ate100);
fala("quantos:", tamanho(ate100));
