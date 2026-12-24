/** Pont vers l'application Windows ; absent dans un navigateur. */
export interface Bureau { montrer(): void; surAppel(f: () => void): void; surVisible(f: (v: boolean) => void): void; choisirDossier(depuis: string): Promise<string | null> }
export const bureau = (window as unknown as { oblivionBureau?: Bureau }).oblivionBureau;
if (bureau) document.documentElement.classList.add('bureau');
