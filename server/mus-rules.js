// mus-rules.js — Lógica pura del juego del Mus (sin red, testeable a parte)

const PALOS = ['oros', 'copas', 'espadas', 'bastos'];
const NUMEROS = [1, 2, 3, 4, 5, 6, 7, 10, 11, 12]; // 8 y 9 no existen en baraja española

function crearBaraja() {
  const cartas = [];
  for (const palo of PALOS) {
    for (const numero of NUMEROS) {
      cartas.push({ numero, palo, id: `${numero}_${palo}` });
    }
  }
  return cartas;
}

function barajar(cartas) {
  const arr = [...cartas];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Rango para Grande/Chica. El 3 vale como Rey (12) y el 2 vale como As (1) a efectos de rango.
// Orden de mayor a menor: Rey(12/3) > Caballo(11) > Sota(10) > 7 > 6 > 5 > 4 > As(1/2)
const RANGO_GRANDE = { 12: 8, 3: 8, 11: 7, 10: 6, 7: 5, 6: 4, 5: 3, 4: 2, 1: 1, 2: 1 };

function rangoCarta(numero) {
  return RANGO_GRANDE[numero];
}

// Valor para el cómputo de Juego/Punto: figuras y 3/2(como Rey/As) valen 10/1, resto valor nominal
function valorJuego(numero) {
  if (numero === 10 || numero === 11 || numero === 12) return 10;
  if (numero === 3) return 10; // el 3 cuenta como Rey (10) para el juego
  if (numero === 2) return 1; // el 2 cuenta como As (1) para el juego
  return numero;
}

function repartirMano(baraja, jugadoresCount = 4, cartasPorJugador = 4) {
  const mazo = [...baraja];
  const manos = [];
  for (let j = 0; j < jugadoresCount; j++) {
    manos.push(mazo.splice(0, cartasPorJugador));
  }
  return { manos, resto: mazo };
}

// --- Evaluación de una mano de 4 cartas ---

function evaluarGrande(mano) {
  // Se ordena de mayor a menor rango; se compara carta a carta
  return [...mano].map(c => rangoCarta(c.numero)).sort((a, b) => b - a);
}

function evaluarChica(mano) {
  return [...mano].map(c => rangoCarta(c.numero)).sort((a, b) => a - b);
}

function evaluarPares(mano) {
  // Agrupamos por rango (no por número exacto; el 3=Rey y 2=As agrupan con Reyes/Ases)
  const cuenta = {};
  for (const c of mano) {
    const r = rangoCarta(c.numero);
    cuenta[r] = (cuenta[r] || 0) + 1;
  }
  const grupos = Object.values(cuenta).sort((a, b) => b - a);
  // grupos[0] es el grupo más grande
  if (grupos[0] === 4) return { tipo: 'duples', valor: 4, puntos: 8, desc: 'Cuatro iguales (duples)' };
  if (grupos[0] === 3) return { tipo: 'medias', valor: 3, puntos: 3, desc: 'Medias (tres iguales)' };
  if (grupos[0] === 2 && grupos[1] === 2) return { tipo: 'duples', valor: 2.5, puntos: 8, desc: 'Duples (dos parejas)' };
  if (grupos[0] === 2) return { tipo: 'pareja', valor: 1, puntos: 1, desc: 'Pareja' };
  return null; // no tiene pares
}

function compararPares(a, b) {
  // a, b son resultado de evaluarPares (o null). Mayor jerarquía: duples > medias > pareja
  const jerarquia = { duples: 3, medias: 2, pareja: 1 };
  if (!a && !b) return 0;
  if (!a) return -1;
  if (!b) return 1;
  const ja = jerarquia[a.tipo], jb = jerarquia[b.tipo];
  if (ja !== jb) return ja - jb;
  return a.valor - b.valor; // más alto gana en empate de tipo (aprox.)
}

function evaluarJuego(mano) {
  const suma = mano.reduce((acc, c) => acc + valorJuego(c.numero), 0);
  if (suma >= 31) {
    return { tieneJuego: true, suma };
  }
  return { tieneJuego: false, suma }; // se jugará "Punto" con la suma
}

// Jerarquía de Juego: 31 (mejor) > 32 > 40 > 37 > 36 > 35 > 34 > 33
const JERARQUIA_JUEGO = { 31: 8, 32: 7, 40: 6, 37: 5, 36: 4, 35: 3, 34: 2, 33: 1 };

function compararJuego(sumaA, sumaB) {
  const ja = JERARQUIA_JUEGO[sumaA] || 0;
  const jb = JERARQUIA_JUEGO[sumaB] || 0;
  return ja - jb;
}

module.exports = {
  PALOS, NUMEROS,
  crearBaraja, barajar, repartirMano,
  rangoCarta, valorJuego,
  evaluarGrande, evaluarChica, evaluarPares, compararPares,
  evaluarJuego, compararJuego,
};
