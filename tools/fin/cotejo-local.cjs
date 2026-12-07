// Disparador de laboratorio. El destino queda fijo en la base sintética de Docker.
const {execFile} = require('node:child_process');
const {promisify} = require('node:util');
const {setTimeout: esperar} = require('node:timers/promises');

const ejecutar = promisify(execFile);
const [comercio, dias = '30', modo, ...extra] = process.argv.slice(2);

async function cotejar() {
  const {stdout} = await ejecutar('docker', [
    'exec', 'supabase_db_micomercio-prueba-local', 'psql', '-X', '-qAt', '-w',
    '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'fin_resumen_test_20261203', '-c',
    `set statement_timeout = '45s'; select fin_private.cotejo_periodico('${comercio}'::uuid, ${dias});`,
  ], {timeout: 55000});
  console.log(stdout.trim());
}

async function main() {
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(comercio ?? '') ||
      !/^[1-9]\d?$/.test(dias) || Number(dias) > 92 ||
      (modo !== undefined && modo !== '--una-vez') || extra.length) {
    throw new Error('Uso: node tools/fin/cotejo-local.cjs <uuid-comercio-sintético> [días] [--una-vez]');
  }

  if (modo === '--una-vez') return cotejar();

  for (;;) {
    try {
      await cotejar();
    } catch (error) {
      console.error(`${new Date().toISOString()} FIN1: falló el cotejo local (${error.code ?? 'error'}).`);
    }
    // Esperar después de cada llamada evita acumular ejecuciones lentas.
    await esperar(60000);
  }
}

main().catch(error => {
  console.error(error.stderr?.trim() || error.message);
  process.exitCode = 1;
});
