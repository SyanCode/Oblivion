// Envoie le son du micro à la page par blocs de 32 ms (512 échantillons à 16 kHz).
class Micro extends AudioWorkletProcessor {
  constructor() { super(); this.bloc = new Float32Array(512); this.n = 0; }
  process([entree]) {
    const s = entree[0];
    if (s) for (let i = 0; i < s.length; i++) {
      this.bloc[this.n++] = s[i];
      if (this.n === 512) { this.port.postMessage(this.bloc.slice()); this.n = 0; }
    }
    return true;
  }
}
registerProcessor('micro', Micro);
