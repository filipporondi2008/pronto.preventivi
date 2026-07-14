# Pronto Preventivi

Versione pronta per GitHub e Vercel.

## File da caricare nella radice del repository

- `index.html`
- `README.md`
- `package.json`
- `vercel.json`
- cartella `api`
- cartella `assets`
- cartella `css`
- cartella `js`

Non caricare il file ZIP direttamente e non inserire questi elementi dentro un'ulteriore sottocartella.

## Vercel

- Framework Preset: `Other`
- Root Directory: `./`
- Build Command: vuoto
- Output Directory: vuoto

La generazione IA richiede la variabile ambiente `ANTHROPIC_API_KEY`. Tutte le altre funzioni operano senza questa chiave.

## Salvataggio dati

I dati sono salvati nel `localStorage` del browser e, in questa fase, non sono sincronizzati tra dispositivi.
