import { useEffect, useReducer, useState } from "react";
import { Library } from "@turbo/core";
import { ProfileForm } from "./ProfileForm.js";
import { indexedDbLibraryStore, requestPersistentStorage } from "./storage.js";
import { WorkoutLibrary } from "./WorkoutLibrary.js";

export function App() {
  const [library, setLibrary] = useState<Library | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Library mutates in place; bump to re-render after each change.
  const [, refresh] = useReducer((n: number) => n + 1, 0);

  useEffect(() => {
    void requestPersistentStorage();
    indexedDbLibraryStore()
      .then((store) => Library.open(store, () => crypto.randomUUID()))
      .then(setLibrary)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  return (
    <main style={{ fontFamily: "system-ui, sans-serif", maxWidth: 1400, margin: "2rem auto", padding: "0 1rem" }}>
      <h1>Browser Turbo Controller</h1>
      {error ? <p role="alert">Browser storage is unavailable, so the Workout Library cannot open: {error}</p> : null}
      {library ? (
        <>
          <ProfileForm
            ftp={library.ftp}
            onSave={async (ftp) => {
              const result = await library.setFtp(ftp);
              refresh();
              return result;
            }}
          />
          <WorkoutLibrary library={library} ftp={library.ftp} onChange={refresh} />
        </>
      ) : error ? null : (
        <p>Loading…</p>
      )}
    </main>
  );
}
