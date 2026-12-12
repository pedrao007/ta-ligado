// Dois algoritmos de ordenação escritos em Tá Ligado.

funcao bolha(xs) {
  bora n = tamanho(xs);
  repete (bora i = 0; i < n - 1; i = i + 1) {
    bora trocou = treta;
    repete (bora j = 0; j < n - i - 1; j = j + 1) {
      se (xs[j] > xs[j + 1]) {
        bora tmp = xs[j];
        xs[j] = xs[j + 1];
        xs[j + 1] = tmp;
        trocou = firmeza;
      }
    }
    se (nao trocou) vaza; // já tá ordenado, pode parar
  }
  devolve xs;
}

funcao rapida(xs) {
  se (tamanho(xs) <= 1) devolve xs;
  bora pivo = xs[0];
  bora menores = [];
  bora maiores = [];
  repete (bora i = 1; i < tamanho(xs); i = i + 1) {
    se (xs[i] < pivo) empurra(menores, xs[i]);
    senao empurra(maiores, xs[i]);
  }
  devolve rapida(menores) + [pivo] + rapida(maiores);
}

bora bagunca = [38, 27, 43, 3, 9, 82, 10];
fala("bolha: ", bolha([38, 27, 43, 3, 9, 82, 10]));
fala("rápida:", rapida(bagunca));
fala("textos:", rapida(["banana", "abacaxi", "caju", "acerola"]));
