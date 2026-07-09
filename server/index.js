// index.js — Servidor de Mus Online (lobby + mesas en tiempo real)

const path = require('path');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { MesaMus, parejaDe } = require('./game-engine');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.use(express.static(path.join(__dirname, '..', 'public')));

// --- Estado en memoria: mesas del lobby ---
const NUM_MESAS = 6;
const mesas = new Map();
for (let i = 1; i <= NUM_MESAS; i++) {
  mesas.set(`mesa-${i}`, new MesaMus(`mesa-${i}`));
}

// socketId -> { mesaId, asiento, nombre }
const sesiones = new Map();

function resumenLobby() {
  return Array.from(mesas.values()).map(m => ({
    id: m.id,
    fase: m.fase,
    jugadores: m.jugadores.map((j, i) => ({
      nombre: j ? j.nombre : null,
      ocupado: !!j,
      esBot: m.botsActivos[i],
    })),
  }));
}

function emitirEstadoMesa(mesa) {
  for (let asiento = 0; asiento < 4; asiento++) {
    const jugador = mesa.jugadores[asiento];
    if (jugador && !mesa.botsActivos[asiento]) {
      io.to(jugador.socketId).emit('estado_mesa', mesa.estadoPublico(asiento));
    }
  }
}

function emitirLobby() {
  io.emit('lobby', resumenLobby());
}

io.on('connection', (socket) => {
  socket.emit('lobby', resumenLobby());

  socket.on('unirse_lobby', (nombre) => {
    sesiones.set(socket.id, { nombre: nombre || `Jugador${socket.id.slice(0, 4)}` });
    socket.emit('lobby', resumenLobby());
  });

  socket.on('sentarse', ({ mesaId, asiento }) => {
    const mesa = mesas.get(mesaId);
    const sesion = sesiones.get(socket.id);
    if (!mesa || !sesion) return;

    // Si esa silla tiene un bot activo, el jugador lo releva
    if (mesa.botsActivos[asiento]) {
      mesa.ocuparConBot(asiento, socket.id, sesion.nombre);
    } else {
      const ok = mesa.sentar(asiento, socket.id, sesion.nombre);
      if (!ok) {
        socket.emit('error_mesa', 'Esa silla ya está ocupada');
        return;
      }
    }
    sesiones.set(socket.id, { ...sesion, mesaId, asiento });
    socket.join(mesaId);
    emitirLobby();
    emitirEstadoMesa(mesa);
  });

  socket.on('levantarse', () => {
    const sesion = sesiones.get(socket.id);
    if (!sesion || sesion.mesaId == null) return;
    const mesa = mesas.get(sesion.mesaId);
    if (mesa) {
      mesa.levantar(sesion.asiento);
      socket.leave(sesion.mesaId);
      emitirLobby();
      emitirEstadoMesa(mesa);
    }
    sesiones.set(socket.id, { nombre: sesion.nombre });
  });

  // --- Acciones de juego ---
  socket.on('quiero_mus', (quiere) => accionMesa(socket, (mesa, asiento) => {
    const r = mesa.decidirMus(asiento, quiere);
    return r;
  }));

  socket.on('descartar', (indices) => accionMesa(socket, (mesa, asiento) => {
    return mesa.descartar(asiento, indices);
  }));

  socket.on('envidar', (cantidad) => accionMesa(socket, (mesa, asiento) => {
    return mesa.envidar(asiento, cantidad);
  }));

  socket.on('querer', () => accionMesa(socket, (mesa, asiento) => mesa.verOQuerer(asiento, true)));
  socket.on('no_querer', () => accionMesa(socket, (mesa, asiento) => mesa.verOQuerer(asiento, false)));
  socket.on('ordago', () => accionMesa(socket, (mesa, asiento) => mesa.ordago(asiento)));

  socket.on('seña', (tipo) => {
    const sesion = sesiones.get(socket.id);
    if (!sesion || sesion.mesaId == null) return;
    // Retransmitimos la seña a todos en la mesa (visible medio segundo en el cliente)
    io.to(sesion.mesaId).emit('seña_mostrada', { asiento: sesion.asiento, tipo });
  });

  socket.on('disconnect', () => {
    const sesion = sesiones.get(socket.id);
    if (sesion && sesion.mesaId != null) {
      const mesa = mesas.get(sesion.mesaId);
      if (mesa) {
        mesa.levantar(sesion.asiento); // se convierte en bot, no desaparece de golpe
        emitirLobby();
        emitirEstadoMesa(mesa);
      }
    }
    sesiones.delete(socket.id);
  });

  function accionMesa(socket, callback) {
    const sesion = sesiones.get(socket.id);
    if (!sesion || sesion.mesaId == null) {
      socket.emit('error_mesa', 'No estás sentado en ninguna mesa');
      return;
    }
    const mesa = mesas.get(sesion.mesaId);
    if (!mesa) return;
    const resultado = callback(mesa, sesion.asiento);
    if (resultado && resultado.error) {
      socket.emit('error_mesa', resultado.error);
      return;
    }
    emitirEstadoMesa(mesa);
    emitirLobby();
  }
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Servidor de Mus Online escuchando en el puerto ${PORT}`);
});

// --- IA básica de los bots ---
// Los bots son conservadores: nunca envidan, aceptan pasar y rechazan los envites del rival.
// Objetivo: que la partida nunca se quede colgada esperando a un asiento ocupado por un bot.
function procesarBots(mesa) {
  let cambio = false;

  if (mesa.fase === 'descarte') {
    for (let asiento = 0; asiento < 4; asiento++) {
      if (mesa.botsActivos[asiento] && mesa.jugadores[asiento] && mesa.quiereMus[asiento] === null) {
        mesa.decidirMus(asiento, false); // el bot siempre corta el mus, mantiene la partida simple
        cambio = true;
      }
    }
  } else if (typeof mesa.fase === 'string' && mesa.fase.startsWith('lance_')) {
    const e = mesa.envites[mesa.fase];
    if (e && !e.cerrado) {
      if (e.huboEnvite) {
        // Responde el primer bot que pertenezca a la pareja que NO envidó
        const asientoBot = [0, 1, 2, 3].find(
          (i) => mesa.botsActivos[i] && mesa.jugadores[i] && parejaDe(i) !== e.ultimaParejaQueEnvido
        );
        if (asientoBot !== undefined) {
          mesa.verOQuerer(asientoBot, false); // conservador: no acepta envites del rival
          cambio = true;
        }
      } else {
        // Nadie ha envidado: un bot pasa para que la mano siga su curso
        const asientoBot = [0, 1, 2, 3].find((i) => mesa.botsActivos[i] && mesa.jugadores[i]);
        if (asientoBot !== undefined) {
          mesa.verOQuerer(asientoBot, true);
          cambio = true;
        }
      }
    }
  }

  if (cambio) {
    emitirEstadoMesa(mesa);
    emitirLobby();
  }
}

setInterval(() => {
  mesas.forEach(procesarBots);
}, 1800);
