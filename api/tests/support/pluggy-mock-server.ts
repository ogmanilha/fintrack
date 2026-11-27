/** Sobe o servidor falso da Pluggy como processo próprio (usado pelos testes E2E). */
import { createPluggyMock } from './pluggy-mock.js';

const port = Number(process.env.PLUGGY_MOCK_PORT ?? 4599);
const mock = createPluggyMock(port, { control: true });
await mock.start();
console.log(`Pluggy falso em http://127.0.0.1:${port}`);

const stop = () => mock.stop().then(() => process.exit(0));
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
