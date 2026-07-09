const { io } = require('socket.io-client');
const URL = 'http://localhost:3000';

async function testSubirYQuerer() {
  console.log('=== TEST 1: Subir apuesta (envido 2 + subir 3 = 5) ===');
  const clientes = [];
  let estados = [null, null, null, null];
  for (let i = 0; i < 4; i++) {
    const s = io(URL, { transports: ['websocket'] });
    clientes.push(s);
    s.on('estado_mesa', (e) => { estados[i] = e; });
    await new Promise(res => s.on('connect', res));
    s.emit('unirse_lobby', `T${i}`);
  }
  await new Promise(r => setTimeout(r, 300));
  for (let i = 0; i < 4; i++) clientes[i].emit('sentarse', { mesaId: 'mesa-2', asiento: i });
  await new Promise(r => setTimeout(r, 400));
  for (let i = 0; i < 4; i++) clientes[i].emit('quiero_mus', false);
  await new Promise(r => setTimeout(r, 300));

  clientes[0].emit('envidar', 2);
  await new Promise(r => setTimeout(r, 150));
  clientes[1].emit('envidar', 3); // sube: total deberia ser 5
  await new Promise(r => setTimeout(r, 150));
  console.log('Cantidad tras envido 2 + subir 3:', estados[0].envites.lance_grande.cantidadActual, '(esperado: 5)');
  clientes[0].emit('querer');
  await new Promise(r => setTimeout(r, 300));

  // Resto de lances: pasar directo
  for (const lance of ['lance_chica', 'lance_pares', 'lance_juego']) {
    clientes[0].emit('querer');
    await new Promise(r => setTimeout(r, 250));
  }
  console.log('Puntos finales:', estados[0].puntos, '(alguien deberia tener +5 del envite grande)');
  clientes.forEach(c => c.disconnect());
}

async function testOrdago() {
  console.log('\n=== TEST 2: Órdago aceptado termina la partida ===');
  const clientes = [];
  let estados = [null, null, null, null];
  for (let i = 0; i < 4; i++) {
    const s = io(URL, { transports: ['websocket'] });
    clientes.push(s);
    s.on('estado_mesa', (e) => { estados[i] = e; });
    await new Promise(res => s.on('connect', res));
    s.emit('unirse_lobby', `O${i}`);
  }
  await new Promise(r => setTimeout(r, 300));
  for (let i = 0; i < 4; i++) clientes[i].emit('sentarse', { mesaId: 'mesa-3', asiento: i });
  await new Promise(r => setTimeout(r, 400));
  for (let i = 0; i < 4; i++) clientes[i].emit('quiero_mus', false);
  await new Promise(r => setTimeout(r, 300));

  clientes[0].emit('ordago');
  await new Promise(r => setTimeout(r, 200));
  clientes[1].emit('querer');
  await new Promise(r => setTimeout(r, 400));

  console.log('Fase tras órdago querido:', estados[0].fase, '(esperado: fin_partida)');
  console.log('Ganador:', estados[0].ganador);
  console.log('Resultado:', JSON.stringify(estados[0].resultadoUltimaMano));
  clientes.forEach(c => c.disconnect());
}

async function testBots() {
  console.log('\n=== TEST 3: Bots juegan solos (solo 1 humano + 3 bots) ===');
  // Sentamos 4 humanos primero para que arranque la mano, luego desconectamos 3 (se vuelven bots)
  const clientes = [];
  let estado0 = null;
  for (let i = 0; i < 4; i++) {
    const s = io(URL, { transports: ['websocket'] });
    clientes.push(s);
    if (i === 0) s.on('estado_mesa', (e) => { estado0 = e; });
    await new Promise(res => s.on('connect', res));
    s.emit('unirse_lobby', `B${i}`);
  }
  await new Promise(r => setTimeout(r, 300));
  for (let i = 0; i < 4; i++) clientes[i].emit('sentarse', { mesaId: 'mesa-4', asiento: i });
  await new Promise(r => setTimeout(r, 400));

  // Desconectamos los asientos 1, 2, 3 -> se convierten en bots
  clientes[1].disconnect();
  clientes[2].disconnect();
  clientes[3].disconnect();
  await new Promise(r => setTimeout(r, 500));
  console.log('Jugadores tras desconectar 3:', JSON.stringify(estado0.jugadores));

  // El humano (asiento 0) corta el mus; los bots deberian responder solos sin que hagamos nada mas
  clientes[0].emit('quiero_mus', false);

  // Esperamos varios segundos dejando que la IA de los bots actue sola (tick cada 1.8s)
  await new Promise(r => setTimeout(r, 12000));
  console.log('Fase tras esperar a los bots (sin intervenir):', estado0.fase);
  console.log('Puntos:', JSON.stringify(estado0.puntos));
  console.log(estado0.fase !== 'descarte' && estado0.fase !== 'lance_grande' ? 'BOTS AVANZARON LA PARTIDA SOLOS ✅' : 'Los bots no han avanzado o siguen en fases iniciales (revisar)');
  clientes[0].disconnect();
}

async function main() {
  await testSubirYQuerer();
  await testOrdago();
  await testBots();
  process.exit(0);
}
main().catch(e => { console.error('EXCEPCION:', e); process.exit(1); });
