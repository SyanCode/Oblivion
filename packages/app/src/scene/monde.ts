import type { Anatomie } from './anatomie';
import { Reseau } from './reseau';
/** La scène en cours, lue par l'interface pour placer ses étiquettes. */
export const monde: { anatomie: Anatomie | null; reseau: Reseau | null } = { anatomie: null, reseau: null };
