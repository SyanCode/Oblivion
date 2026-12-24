import { describe, expect, it } from 'vitest';
import { appele, comprendre, Decoupeur, phrases } from '../src/jarvis/comprendre';

const libre = { nomRequis: false, accord: false, travaille: false };
describe('ce que Jarvis comprend', () => {
  it('reconnaît son nom, même mal transcrit, et seulement en tête', () => {
    for (const t of ['Jarvis, ouvre le projet', 'Jarvie ouvre le projet', 'J’arvis : ouvre le projet', "J'arvie, ouvre le projet", 'Hey Jarvis, ouvre le projet', 'Ok, Jarvis ouvre le projet']) expect(appele(t), t).toBe('ouvre le projet');
    for (const t of ['Ouvre le projet', 'J’arrive tout de suite', 'On parlait de Jarvis hier', 'J’avais oublié']) expect(appele(t), t).toBeNull();
  });
  it('en veille, ignore ce qui ne lui est pas adressé', () => {
    const v = { ...libre, nomRequis: true };
    expect(comprendre('Tu peux supprimer ce fichier', v).type).toBe('rien');
    expect(comprendre('Oui', { ...v, accord: true }).type).toBe('rien');
    expect(comprendre('Jarvis.', v).type).toBe('appel');
    expect(comprendre('Jarvis, range mes photos', v)).toEqual({ type: 'dire', texte: 'Range mes photos' });
  });
  it('n’accorde que sur un oui net', () => {
    const a = { ...libre, accord: true, travaille: true };
    for (const t of ['Oui.', 'Oui, vas-y.', 'Vas-y', 'D’accord', 'Oui, vas-y grec', 'Jarvis, oui']) expect(comprendre(t, a).type, t).toBe('oui');
    for (const t of ['Non', 'Oui, enfin non', 'Ok, attends', 'Ne fais pas ça', 'Surtout pas', 'Arrête']) expect(comprendre(t, a).type, t).toBe('non');
    for (const t of ['Ouistiti', 'Oui mais avant ça montre-moi le contenu du fichier', 'Quelle heure est-il ?', 'Okapi']) expect(comprendre(t, a).type, t).toBe('quoi');
  });
  it('s’arrête à la voix pendant une tâche', () => {
    expect(comprendre('Jarvis, stop', { ...libre, nomRequis: true, travaille: true }).type).toBe('arreter');
    expect(comprendre('Arrête le serveur de développement', libre).type).toBe('dire');
  });
  it('lit phrase par phrase, sans couper les nombres ni répéter', () => {
    const a = phrases('Version 3.2 prête. Je conti', 0, false);
    expect(a.lire).toEqual(['Version 3.2 prête.']);
    expect(phrases('Version 3.2 prête. Je continue', a.jusque, true).lire).toEqual(['Je continue']);
  });
  it('découpe la voix et ignore un bruit bref', () => {
    const d = new Decoupeur(), bloc = (v: number) => Float32Array.from({ length: 512 }, (_, i) => v * Math.sin(i / 3));
    const jouer = (v: number, n: number) => { let s: Float32Array | null = null; for (let i = 0; i < n; i++) s = d.pousser(bloc(v)) ?? s; return s; };
    expect(jouer(0.003, 40)).toBeNull();
    jouer(0.3, 2); expect(d.parle).toBe(false);
    jouer(0.003, 20); jouer(0.2, 30); expect(d.parle).toBe(true);
    expect(jouer(0.003, 30)!.length).toBeGreaterThan(30 * 512);
  });
});
