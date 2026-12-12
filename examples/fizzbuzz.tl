// O clássico: múltiplos de 3 viram Fizz, de 5 viram Buzz, de ambos FizzBuzz.

repete (bora i = 1; i <= 15; i = i + 1) {
  se (i % 15 == 0) fala("FizzBuzz");
  senao se (i % 3 == 0) fala("Fizz");
  senao se (i % 5 == 0) fala("Buzz");
  senao fala(i);
}
