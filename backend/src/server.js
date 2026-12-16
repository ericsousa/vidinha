import { createApp } from './app.js';
import { hasFrontendDirectory } from './http.js';

const app = createApp();

app
  .listen()
  .then(({ host, port }) => {
    const frontendPresent = hasFrontendDirectory(app.config.frontendDir);
    console.log(`Vidinha back-end em execução: http://${host}:${port}`);
    console.log(`Persistência local: ${app.config.dataFile}`);
    console.log(`Modo de teste: ${app.config.testMode ? 'ativo' : 'desativado'}`);
    console.log(
      `Front-end irmão (${app.config.frontendDir}): ${frontendPresent ? 'detectado e servido' : 'ausente (somente API)'}`
    );
  })
  .catch((error) => {
    console.error('Falha ao iniciar o servidor Vidinha:', error);
    process.exitCode = 1;
  });

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    try {
      await app.close();
    } finally {
      process.exit(0);
    }
  });
}
