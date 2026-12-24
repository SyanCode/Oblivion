import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

/** `npm run app` : ouvre l'application et rend la main au terminal. Elle retient quel Node fait tourner la mémoire. */
const electron = createRequire(import.meta.url)('electron') as unknown as string;
const env = { ...process.env, OBLIVION_NODE: process.execPath };
delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
spawn(electron, [fileURLToPath(new URL('..', import.meta.url)), ...process.argv.slice(2)], { detached: true, stdio: 'ignore', env }).unref();
