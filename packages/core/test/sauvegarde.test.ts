import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { aGarder, encodeurDeTest, exporterJson, Memoire, restaurerBase, Sauvegardes, verifierBase } from '@oblivion/core';

let d: string, base: string, m: Memoire, heure: Date, s: Sauvegardes;
const ouvrir = () => new Memoire(base, { encodeur: async () => encodeurDeTest() });
const noter = (titre: string) => m.remember({}, { neurones: [{ titre, contenu: `Contenu de ${titre}`, zone: 'temporal', source: 'test' }] });
beforeEach(async () => {
  d = mkdtempSync(join(tmpdir(), 'oblivion-s-')); base = join(d, 'oblivion.db'); heure = new Date(2026, 11, 26, 9, 0, 0);
  m = ouvrir(); await m.prechauffer(); s = new Sauvegardes(join(d, 'copies'), () => heure);
});
afterEach(() => { m.fermer(); rmSync(d, { recursive: true, force: true }); });

describe('sauvegarde', () => {
  it('en fait une par jour, et aucune quand la mémoire est vide', async () => {
    expect(await s.auBesoin(m.db)).toBeNull();
    await noter('Boulangerie');
    expect((await s.auBesoin(m.db))!.nom).toBe('oblivion-2026-12-26-090000.db');
    expect(await s.auBesoin(m.db)).toBeNull();
    const vide = new Memoire(':memory:');
    expect(s.alerte(vide.db)).toEqual({ type: 'vide', jour: '2026-12-26' });
    vide.fermer();
    heure = new Date(2026, 11, 27, 0, 1, 0);
    expect((await s.auBesoin(m.db))!.jour).toBe('2026-12-27');
    expect(readdirSync(join(d, 'copies'))).toHaveLength(2);
  });
  it('rend exactement la mémoire du moment, recherche comprise, et garde l’ancienne base', async () => {
    await noter('Boulangerie'); await noter('Vélo');
    const avant = exporterJson(m).tables, copie = (await s.faire(m.db))!;
    await noter('Après la copie'); await m.forget({}, { id: 'n1', motif: 'essai' } as never);
    m.fermer();
    const r = await restaurerBase(copie.fichier, base);
    expect(r).toMatchObject({ neurones: 2 });
    m = ouvrir(); await m.prechauffer();
    expect(exporterJson(m).tables).toEqual(avant);
    expect((await m.chercher('boulangerie')).resultats[0]!.n.titre).toBe('Boulangerie');
    // Les vecteurs sont dans la copie : rien à recalculer.
    expect(m.db.prepare('SELECT count(*) FROM vecteurs').pluck().get()).toBe(2);
    expect(verifierBase(r.ancienne!).neurones).toBe(2);
    await noter('Après la restauration');
  });
  it('refuse une copie abîmée sans toucher à la base', async () => {
    for (let i = 0; i < 30; i++) await noter(`Souvenir numéro ${i} ${'mot'.repeat(i)}`);
    const { fichier } = (await s.faire(m.db))!;
    m.fermer();
    const intacte = readFileSync(base), octets = readFileSync(fichier);
    const coupee = join(d, 'coupee.db'), brouillee = join(d, 'brouillee.db'), autre = join(d, 'autre.db');
    writeFileSync(coupee, octets); truncateSync(coupee, octets.length >> 1);
    writeFileSync(brouillee, Buffer.from(octets).fill(0xab, 4096 * 3, 4096 * 12));
    writeFileSync(autre, 'pas une base');
    for (const f of [coupee, brouillee, autre, join(d, 'absente.db')]) await expect(restaurerBase(f, base)).rejects.toThrow(/abîmée|illisible|existe pas/);
    expect(readFileSync(base).equals(intacte)).toBe(true);
    expect(readdirSync(d).filter((f) => f.includes('restauration'))).toEqual([]);
    m = ouvrir();
  });
  it('restaure même quand la base est détruite', async () => {
    await noter('Boulangerie');
    const { fichier } = (await s.faire(m.db))!;
    m.fermer();
    writeFileSync(base, 'détruite');
    expect(() => ouvrir()).toThrow();
    const r = await restaurerBase(fichier, base);
    expect(readFileSync(r.ancienne!, 'utf8')).toBe('détruite');
    m = ouvrir();
    expect(m.mesures().neurones).toBe(1);
  });
  it('signale un échec, puis l’oublie quand ça remarche', async () => {
    await noter('Boulangerie');
    writeFileSync(join(d, 'copies'), 'un fichier à la place du dossier');
    expect(await s.auBesoin(m.db)).toBeNull();
    expect(s.alerte(m.db)).toEqual({ type: 'echec', raison: expect.stringContaining('inaccessible') });
    expect(s.derniere()).toBeNull();
    rmSync(join(d, 'copies'));
    await s.auBesoin(m.db);
    expect(s.alerte(m.db)).toBeNull();
    expect(existsSync(join(d, 'copies', 'en-cours.tmp'))).toBe(false);
  });
  it('garde 14 jours, 12 mois et tout le dernier jour, sans toucher aux autres fichiers', () => {
    const noms = Array.from({ length: 500 }, (_, i) => `oblivion-${new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10)}-090000.db`);
    const dernier = noms.at(-1)!, g = aGarder([...noms, dernier.replace('0900', '0800'), 'notes.txt']);
    expect(g.has('notes.txt')).toBe(false);
    expect(g.has(dernier.replace('0900', '0800'))).toBe(true);
    expect(noms.slice(-14).every((n) => g.has(n))).toBe(true);
    expect(new Set([...g].map((n) => n.slice(9, 16))).size).toBe(12);
    expect(g.size).toBe(14 + 11 + 1);
  });
});
