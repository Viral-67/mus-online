// game-engine.js — Estado y flujo de una partida de Mus para una mesa de 4 jugadores

const {
  crearBaraja, barajar, repartirMano,
  evaluarGrande, evaluarChica, evaluarPares, compararPares,
  evaluarJuego, compararJuego,
} = require('./mus-rules');

const FASES = {
  ESPERANDO: 'esperando',       // faltan jugadores
  DESCARTE: 'descarte',         // fase de mus / descartes
  LANCE_GRANDE: 'lance_grande',
  LANCE_CHICA: 'lance_chica',
  LANCE_PARES: 'lance_pares',
  LANCE_JUEGO: 'lance_juego',
  RECUENTO: 'recuento',
  FIN_PARTIDA: 'fin_partida',
};

const ORDEN_LANCES = [FASES.LANCE_GRANDE, FASES.LANCE_CHICA, FASES.LANCE_PARES, FASES.LANCE_JUEGO];

// Parejas: asientos 0 y 2 son pareja A; asientos 1 y 3 son pareja B
function parejaDe(asiento) {
  return asiento % 2 === 0 ? 'A' : 'B';
}

class MesaMus {
  constructor(id, puntosParaGanar = 30) {
    this.id = id;
    this.puntosParaGanar = puntosParaGanar;
    this.jugadores = [null, null, null, null]; // { socketId, nombre }
    this.fase = FASES.ESPERANDO;
    this.manoDe = 0; // asiento que reparte/es "mano" esta ronda
    this.turnoActual = 0;
    this.cartas = [[], [], [], []];
    this.descartesPendientes = [false, false, false, false];
    this.quiereMus = [null, null, null, null]; // true/false/null por jugador en fase descarte
    this.puntos = { A: 0, B: 0 };
    this.envites = {}; // estado del envite del lance actual
    this.historial = [];
    this.botsActivos = [false, false, false, false];
  }

  sentar(asiento, socketId, nombre) {
    if (this.jugadores[asiento]) return false;
    this.jugadores[asiento] = { socketId, nombre };
    this.botsActivos[asiento] = false;
    if (this.jugadores.every(j => j)) {
      this.iniciarMano();
    }
    return true;
  }

  levantar(asiento) {
    // El jugador se va; se sustituye por un bot para no romper la partida en curso
    if (this.fase !== FASES.ESPERANDO) {
      this.botsActivos[asiento] = true;
    } else {
      this.jugadores[asiento] = null;
    }
  }

  ocuparConBot(asiento, socketId, nombre) {
    if (!this.botsActivos[asiento]) return false;
    this.jugadores[asiento] = { socketId, nombre };
    this.botsActivos[asiento] = false;
    return true;
  }

  iniciarMano() {
    const baraja = barajar(crearBaraja());
    const { manos } = repartirMano(baraja, 4, 4);
    this.cartas = manos;
    this.baraja = baraja.slice(16); // resto para descartes
    this.fase = FASES.DESCARTE;
    this.quiereMus = [null, null, null, null];
    this.turnoActual = this.manoDe;
    this.envites = {};
    this.historial.push({ tipo: 'reparto', mano: this.manoDe });
  }

  // --- Fase de descarte / mus ---
  decidirMus(asiento, quiere) {
    if (this.fase !== FASES.DESCARTE) return { error: 'No es fase de descarte' };
    this.quiereMus[asiento] = quiere;
    if (this.quiereMus.every(q => q === false)) {
      // Nadie quiere mus -> se corta, empieza lance de Grande
      this.pasarALance(FASES.LANCE_GRANDE);
      return { cortado: true };
    }
    if (this.quiereMus.every(q => q !== null)) {
      if (this.quiereMus.some(q => q === false)) {
        this.pasarALance(FASES.LANCE_GRANDE);
        return { cortado: true };
      }
      // Todos quieren mus: se procesan descartes
      return { esperandoDescartes: true };
    }
    return { ok: true };
  }

  descartar(asiento, indices) {
    if (this.fase !== FASES.DESCARTE) return { error: 'No es fase de descarte' };
    const mano = this.cartas[asiento];
    const nuevasCartas = mano.filter((_, i) => !indices.includes(i));
    const necesarias = mano.length - nuevasCartas.length;
    for (let i = 0; i < necesarias; i++) {
      nuevasCartas.push(this.baraja.shift());
    }
    this.cartas[asiento] = nuevasCartas;
    this.descartesPendientes[asiento] = false;
    if (this.descartesPendientes.every(d => !d)) {
      // Todos descartaron; se vuelve a preguntar mus (puede repetirse)
      this.quiereMus = [null, null, null, null];
    }
    return { ok: true };
  }

  pasarALance(fase) {
    this.fase = fase;
    this.turnoActual = this.manoDe;
    this.envites[fase] = { bote: 0, apostado: {A: 0, B: 0}, pasado: {A: false, B: false}, cerrado: false };
  }

  // --- Envites ---
  envidar(asiento, cantidad) {
    const pareja = parejaDe(asiento);
    const e = this.envites[this.fase];
    if (!e || e.cerrado) return { error: 'No hay envite abierto' };
    e.apostado[pareja] = cantidad;
    e.pasado[pareja] = false;
    e.pasado[pareja === 'A' ? 'B' : 'A'] = false; // el rival debe responder
    return { ok: true };
  }

  verOQuerer(asiento, quiere) {
    const pareja = parejaDe(asiento);
    const e = this.envites[this.fase];
    if (!e) return { error: 'No hay envite' };
    if (quiere) {
      e.cerrado = true;
      e.ganadaPor = null; // se resuelve en recuento
    } else {
      e.cerrado = true;
      e.rechazadoPor = pareja;
      // La pareja que NO rechazó gana el bote de este lance (1 punto o lo apostado antes)
      const ganadora = pareja === 'A' ? 'B' : 'A';
      this.puntos[ganadora] += Math.max(1, e.apostado[ganadora] || 1);
    }
    this.siguienteLanceOFinal();
    return { ok: true };
  }

  siguienteLanceOFinal() {
    const idx = ORDEN_LANCES.indexOf(this.fase);
    if (idx < ORDEN_LANCES.length - 1) {
      this.pasarALance(ORDEN_LANCES[idx + 1]);
    } else {
      this.hacerRecuento();
    }
  }

  // --- Recuento final ---
  hacerRecuento() {
    this.fase = FASES.RECUENTO;
    const resultado = { grande: null, chica: null, pares: null, juego: null };

    // Grande: gana quien tenga el rango más alto (comparación de arrays)
    const grandes = this.cartas.map((mano, i) => ({ asiento: i, rango: evaluarGrande(mano) }));
    resultado.grande = this._ganadorPorRango(grandes);

    // Chica: gana el rango más bajo
    const chicas = this.cartas.map((mano, i) => ({ asiento: i, rango: evaluarChica(mano) }));
    resultado.chica = this._ganadorPorRango(chicas, true);

    // Pares
    const pares = this.cartas.map((mano, i) => ({ asiento: i, par: evaluarPares(mano) }));
    const conPares = pares.filter(p => p.par);
    if (conPares.length > 0) {
      conPares.sort((a, b) => compararPares(b.par, a.par));
      resultado.pares = { asiento: conPares[0].asiento, detalle: conPares[0].par };
    }

    // Juego / Punto
    const juegos = this.cartas.map((mano, i) => ({ asiento: i, ...evaluarJuego(mano) }));
    const conJuego = juegos.filter(j => j.tieneJuego);
    if (conJuego.length > 0) {
      conJuego.sort((a, b) => compararJuego(b.suma, a.suma));
      resultado.juego = { asiento: conJuego[0].asiento, suma: conJuego[0].suma, esJuego: true };
    } else {
      // Punto: gana la suma más alta
      const maxSuma = Math.max(...juegos.map(j => j.suma));
      const ganador = juegos.find(j => j.suma === maxSuma);
      resultado.juego = { asiento: ganador.asiento, suma: ganador.suma, esJuego: false };
    }

    this._asignarPuntosRecuento(resultado);
    this.resultadoUltimaMano = resultado;
    this.terminarMano();
    return resultado;
  }

  _ganadorPorRango(lista, menorGana = false) {
    let mejor = lista[0];
    for (const item of lista.slice(1)) {
      const cmp = this._compararArrays(item.rango, mejor.rango);
      if ((menorGana && cmp < 0) || (!menorGana && cmp > 0)) mejor = item;
    }
    return { asiento: mejor.asiento };
  }

  _compararArrays(a, b) {
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) return a[i] - b[i];
    }
    return 0;
  }

  _asignarPuntosRecuento(resultado) {
    if (resultado.grande) this.puntos[parejaDe(resultado.grande.asiento)] += 1;
    if (resultado.chica) this.puntos[parejaDe(resultado.chica.asiento)] += 1;
    if (resultado.pares) {
      this.puntos[parejaDe(resultado.pares.asiento)] += resultado.pares.detalle.puntos;
    }
    if (resultado.juego) {
      const pts = resultado.juego.esJuego ? (resultado.juego.suma === 31 ? 3 : 2) : 1;
      this.puntos[parejaDe(resultado.juego.asiento)] += pts;
    }
  }

  terminarMano() {
    if (this.puntos.A >= this.puntosParaGanar || this.puntos.B >= this.puntosParaGanar) {
      this.fase = FASES.FIN_PARTIDA;
      this.ganador = this.puntos.A > this.puntos.B ? 'A' : 'B';
    } else {
      this.manoDe = (this.manoDe + 1) % 4;
      this.iniciarMano();
    }
  }

  estadoPublico(paraAsiento) {
    return {
      id: this.id,
      fase: this.fase,
      jugadores: this.jugadores.map((j, i) => ({
        nombre: j ? j.nombre : null,
        ocupado: !!j,
        esBot: this.botsActivos[i],
      })),
      misCartas: paraAsiento != null ? this.cartas[paraAsiento] : null,
      puntos: this.puntos,
      manoDe: this.manoDe,
      turnoActual: this.turnoActual,
      envites: this.envites,
      resultadoUltimaMano: this.resultadoUltimaMano || null,
      ganador: this.ganador || null,
    };
  }
}

module.exports = { MesaMus, FASES, parejaDe };
