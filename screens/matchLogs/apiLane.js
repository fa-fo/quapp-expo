import fetchApi from '../../components/fetchApi';

// Alle API-Anfragen dieses Screens laufen nacheinander (eine "Spur"). Dadurch
//  - kommen Antworten in der Reihenfolge der Anfragen an (kein veralteter Serverstand zuletzt),
//  - sieht eine Prüfanfrage den Zustand nach einer vorherigen, unsicheren Anfrage.
// Ein Timeout verhindert, dass eine hängende Anfrage alles blockiert.
const REQUEST_TIMEOUT_MS = 30000;

let lane = Promise.resolve();

function withTimeout(promise, ms) {
    let timer;
    const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), ms);
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export function apiRequest(path, method, body) {
    const run = lane.then(() => withTimeout(fetchApi(path, method, body), REQUEST_TIMEOUT_MS));
    lane = run.catch(() => {}); // ein Fehler soll die Spur nicht blockieren
    return run;
}
