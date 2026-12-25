import {useSyncExternalStore} from 'react';

// Ein gemeinsamer Sekundentakt für die ganze App. Nur Komponenten, die useTick(true)
// aufrufen, werden im Takt neu gerendert. Der Timer läuft nur, solange mindestens
// eine Komponente abonniert hat.
const TICK_INTERVAL_MS = 1000;

let count = 0;
let timer = null;
const listeners = new Set();

function subscribe(listener) {
    listeners.add(listener);
    if (!timer) {
        timer = setInterval(() => {
            count += 1;
            listeners.forEach((l) => l());
        }, TICK_INTERVAL_MS);
    }
    return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
            clearInterval(timer);
            timer = null;
            count = 0;
        }
    };
}

const subscribeNothing = () => () => {};
const getSnapshot = () => count;

export function useTick(enabled = true) {
    return useSyncExternalStore(enabled ? subscribe : subscribeNothing, getSnapshot);
}
