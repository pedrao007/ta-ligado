// Closures: a função de dentro lembra das variáveis da função de fora,
// mesmo depois que a de fora já terminou.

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

fala(a(), a(), a()); // cada contador tem o seu próprio 'n'
fala(b());

// duas funções compartilhando a MESMA variável
funcao conta() {
  bora saldo = 100;
  funcao deposita(x) { saldo = saldo + x; devolve saldo; }
  funcao saca(x) { saldo = saldo - x; devolve saldo; }
  devolve [deposita, saca];
}

bora c = conta();
bora deposita = c[0];
bora saca = c[1];
fala(deposita(50));
fala(saca(30));

// cada volta do loop cria a sua própria variável 'dobro'
bora funcs = [];
repete (bora i = 1; i <= 3; i = i + 1) {
  bora dobro = i * 2;
  funcao pega() { devolve dobro; }
  empurra(funcs, pega);
}
fala(funcs[0](), funcs[1](), funcs[2]());
