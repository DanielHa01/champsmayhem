import React from 'react';
import { createRoot } from 'react-dom/client';
import { loadDataset } from './engine/data.ts';
import { restoreSave, SAVE_KEY } from './engine/save.ts';
import { decodeProgress } from './features/storage.ts';
import { PROGRESS_KEY } from './features/progression.ts';
import { ENGINE_VERSION } from './engine/types.ts';
import { App } from './App.tsx';
import './styles.css';
import './components/Players.css';
import './features/features.css';

const root = createRoot(document.getElementById('root')!);

async function bootstrap() {
  try {
    const dataUrl = import.meta.glob('../data/champions.json', {
      eager: true,
      query: '?url',
      import: 'default',
    })['../data/champions.json'];
    if (typeof dataUrl !== 'string') {
      throw new Error('The prepared data/champions.json is missing. Supply the compatible dataset and rebuild.');
    }
    const response = await fetch(dataUrl);
    if (!response.ok) {
      throw new Error('The prepared Champions dataset could not be loaded. Try reloading this page.');
    }
    const data = loadDataset(await response.json());
    if (import.meta.env.DEV && import.meta.env.MODE === 'portrait-editor' && location.pathname === '/__portrait-editor') {
      const { PortraitEditor } = await import('./dev/PortraitEditor.tsx');
      root.render(<PortraitEditor data={data} />);
      return;
    }
    let initial = null;
    let saveError: string | null = null;
    let storageWarning: string | null = null;

    try {
      const saved = localStorage.getItem(SAVE_KEY) ?? localStorage.getItem('champs-mayhem:v1.6');
      if (saved !== null) {
        const restored = restoreSave(saved, data);
        if (restored.ok) initial = restored.state;
        else saveError = restored.error;
      }
      // Keep incompatible runs until the player confirms a new draft.
      const hasOldSave = Object.keys(localStorage).some(
        key => /^champs-mayhem:v\d+(?:\.\d+)?$/.test(key) && key !== SAVE_KEY,
      );
      if (saved === null && hasOldSave) {
        saveError = `An earlier game save is incompatible with engine ${ENGINE_VERSION}.`;
      }
    } catch {
      storageWarning = 'Local saving is unavailable in this browser. Keep this tab open to finish your run.';
    }

    let initialProgress: string | null = null;
    let initialProgressError: string | null = null;
    try { const raw = localStorage.getItem(PROGRESS_KEY); initialProgress = raw ? await decodeProgress(raw) : null; }
    catch (error) { initialProgressError = error instanceof Error ? error.message : 'Stored history could not be read.'; }

    root.render(
      <React.StrictMode>
        <App
          data={data}
          initial={initial}
          initialSaveError={saveError}
          initialStorageWarning={storageWarning}
          initialProgress={initialProgress}
          initialProgressError={initialProgressError}
        />
      </React.StrictMode>,
    );
  } catch (error) {
    root.render(
      <main className="boot-error">
        <p className="eyebrow">CHAMPS MAYHEM / DATA ERROR</p>
        <h1>THE POOL IS OFFLINE.</h1>
        <p role="alert">
          {error instanceof Error ? error.message : 'The prepared Champions dataset could not be loaded.'}
        </p>
        <p>A compatible schema 1, v3-decimal Champions 2021–2026 dataset is required. No results have been invented.</p>
        <button onClick={() => location.reload()}>Try again</button>
      </main>,
    );
  }
}

void bootstrap();
