const { io } = require('socket.io-client');

const URL = 'http://localhost:3000';
const clientes = [];
let estados = [null, null, null, null];
let errores = [];

function log(msg) { console.log(msg); }

async function main() {
  for (let i = 0; i < 4; i++) {
    const s = io(URL, { transports: ['websocket'] });
    clientes.push(s);
    s.on('error_mesa', (msg) => { errores.push(`Asiento ${i}: ${msg}`); });
    s.on('estado_mesa', (estado) => { estados[i] = estado; });
    await new Promise(res => s.on('connect', res));
    s.emit('unirse_lobby', `Test${i}`);
  }

  await new Promise(r => setTimeout(r, 300));

  // Todos se sientan en mesa-1
  for (let i = 0; i < 4; i++) {
    clientes[i].emit('sentarse', { mesaId: 'mesa-1', asiento: i });
  }
  await new Promise(r => setTimeout(r, 500));

  log('--- Tras sentarse ---');
  log('Fase: ' + (estados[0] ? estados[0].fase : 'null'));
  log('Cartas jugador 0: ' + JSON.stringify(estados[0] ? estados[0].misCartas : null));

  if (!estados[0] || estados[0].fase !== 'descarte') {
    log('FALLO: no se repartió correctamente al sentarse los 4');
    process.exit(1);
  }

  // Los 4 dicen "no hay mus" para cortar directo a los lances
  for (let i = 0; i < 4; i++) {
    clientes[i].emit('quiero_mus', false);
  }
  await new Promise(r => setTimeout(r, 400));
  log('--- Tras cortar mus ---');
  log('Fase: ' + estados[0].fase);
  if (estados[0].fase !== 'lance_grande') {
    log('FALLO: no se pasó a lance_grande tras cortar mus. Fase actual: ' + estados[0].fase);
    process.exit(1);
  }

  // Recorremos los 4 lances: en cada uno, asiento 0 envida, asiento 1 (rival) quiere
  const lances = ['lance_grande', 'lance_chica', 'lance_pares', 'lance_juego'];
  for (const lance of lances) {
    log(`--- Resolviendo ${lance} (fase real: ${estados[0].fase}) ---`);
    clientes[0].emit('envidar', 2);
    await new Promise(r => setTimeout(r, 150));
    clientes[1].emit('querer');
    await new Promise(r => setTimeout(r, 300));
    log('Puntos tras lance: A=' + estados[0].puntos.A + ' B=' + estados[0].puntos.B + ' | Fase ahora: ' + estados[0].fase);
  }

  await new Promise(r => setTimeout(r, 300));
  log('--- Estado final tras recuento ---');
  log('Fase: ' + estados[0].fase);
  log('Puntos: ' + JSON.stringify(estados[0].puntos));
  log('Resultado última mano: ' + JSON.stringify(estados[0].resultadoUltimaMano));

  if (errores.length) {
    log('ERRORES RECIBIDOS: ' + JSON.stringify(errores));
  } else {
    log('SIN ERRORES DE MESA EN TODA LA SIMULACIÓN.');
  }

  // Prueba de desconexión -> debe convertirse en bot
  clientes[2].disconnect();
  await new Promise(r => setTimeout(r, 400));
  log('--- Tras desconectar asiento 2 ---');
  log('Jugadores mesa (desde vista asiento 0): ' + JSON.stringify(estados[0].jugadores));

  process.exit(0);
}

main().catch(e => { console.error('EXCEPCION EN TEST:', e); process.exit(1); });
