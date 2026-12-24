import { describe, expect, it } from 'vitest';
import { detecterSecret, mots } from '@oblivion/core';

// Valeurs factices, assemblées pour ne pas déclencher les scanners de dépôts.
const refuses = [
  'mot de passe : hunter2', 'mdp: soleil', 'Le mot de passe du wifi est Tr0ub4dor', 'API_KEY=abcd1234efgh', 'password = "s3cret!"',
  'sk-' + 'ant-api03-AbCdEfGhIjKlMnOpQrStUv', 'gh' + 'p_' + 'a1B2'.repeat(9), 'AK' + 'IAIOSFODNN7EXAMPLE',
  'Authorization: Bearer abcdefghijklmnopqrstuv', 'postgres://camille:motsecret@db:5432/x', '-----BEGIN OPENSSH ' + 'PRIVATE KEY-----',
  'carte 4111 1111 1111 1111', 'ey' + 'JhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.abc123',
];
const acceptes = [
  'Le mot de passe est rangé dans Bitwarden', 'Utiliser un token court plutôt qu’une session', 'Budget de 1200 tokens par recall',
  'Commit 9fceb02d0ae598e95dc970b74767f19372d61af8', 'Téléphone 06 12 34 56 78', 'mot de passe : dans le gestionnaire de mots de passe',
  'Lire la clé avec API_KEY=${API_KEY}', 'UUID 123e4567-e89b-12d3-a456-426614174000', 'https://github.com/SyanCode/Mas', 'Rotation des tokens : tous les 90 jours',
];
describe('secrets', () => {
  it.each(refuses)('refuse %s', (t) => expect(detecterSecret(t)).not.toBeNull());
  it.each(acceptes)('accepte %s', (t) => expect(detecterSecret(t)).toBeNull());
});
describe('racines françaises', () => {
  it.each([['déployer', 'déploiement'], ['boulangeries', 'boulangerie'], ['décision', 'décisions'], ['installé', 'installer'], ['active', 'actif']])('%s ~ %s', (a, b) => {
    expect(mots(a)[0]!.slice(0, 5)).toBe(mots(b)[0]!.slice(0, 5));
  });
});
