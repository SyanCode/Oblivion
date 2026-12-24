import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('oblivionBureau', {
  montrer: () => ipcRenderer.send('montrer'),
  surAppel: (f: () => void) => { ipcRenderer.on('appel', () => f()); ipcRenderer.send('pret'); },
  surVisible: (f: (v: boolean) => void) => { ipcRenderer.on('visible', (_e, v: boolean) => f(v)); },
  choisirDossier: (depuis: string) => ipcRenderer.invoke('dossier', depuis) as Promise<string | null>,
});
