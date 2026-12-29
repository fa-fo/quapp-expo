import AsyncStorage from '@react-native-async-storage/async-storage';
import {readServerCounter} from './matchLogsHelpers';

const BASE_DELAY_MS = 2000;
const MAX_DELAY_MS = 30000;

const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const delayFor = (attempts) =>
    Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** Math.min(Math.max(attempts - 1, 0), 4)) + Math.random() * 500;

/**
 * Persistente Warteschlange für Ereignisse, die nicht verloren gehen dürfen (Tore, Fouls).
 *
 * - Strikt der Reihe nach, immer nur ein Versuch gleichzeitig.
 * - Wird vor dem Senden gespeichert und erst nach der Server-Bestätigung entfernt
 *   (überlebt App-Neustart und Absturz).
 * - Netzwerkfehler/Timeout: Wiederholen mit Backoff (2 s, 4 s, 8 s ... max. 30 s).
 * - Der Server lehnt ab (status !== 'success'): nicht wiederholen. Das Ereignis wird "rejected",
 *   die Warteschlange hält an, bis der Nutzer es erneut versucht oder verwirft.
 * - Notbehelf gegen Duplikate: Nach einem unsicheren Versuch (Anfrage evtl. angekommen, Antwort verloren)
 *   wird vor dem nächsten Versuch der Serverstand geholt. Hat sich der Zähler des Ereignisses seit dem
 *   Versuch verändert (siehe readServerCounter), gilt es als gespeichert und wird nicht erneut gesendet.
 *
 * Abhängigkeiten werden übergeben:
 *   send(item)          -> Promise<json>   Anfrage; wirft bei Netzwerkfehler/Timeout
 *   probe()             -> Promise<logsCalc|null>   aktueller Serverstand
 *   getServerState()    -> zuletzt bekannter Serverstand (logsCalc)
 *   isSuccess(item, json) optional: wann gilt die Antwort als erfolgreich
 *   isSessionActive()   optional: false = auf einen gültigen isLoggedIn-Wert warten (nichts senden, nichts löschen)
 *   isSessionLost(item, json) optional: Sitzung beendet -> Ereignis bleibt in der Warteschlange, kein 'rejected'
 *   onRejected(item, json) optional: Antwort des Servers, die nicht als Erfolg gilt
 *   onSent(item, json)  nach bestätigtem Senden (vor dem Entfernen aus der Warteschlange)
 *   onServerState(s)    wenn ein Serverstand durch eine Prüfanfrage bekannt wurde
 */
export function createEventQueue({
                                      storageKey,
                                      send,
                                      probe,
                                      getServerState,
                                      onSent,
                                      onServerState,
                                      // Wann gilt ein Ereignis als gesendet? Standard: status === 'success'
                                      isSuccess = (item, json) => json?.status === 'success',
                                      // Antwort, die nicht als Erfolg gilt (z.B. mit isLoggedIn 0): Zustand trotzdem weitergeben
                                      onRejected = () => {},
                                      // Hat der Server die Sitzung beendet (z.B. isLoggedIn 0)? Dann ist das Ereignis nicht abgelehnt,
                                      // sondern wartet, bis die Sitzung wieder gültig ist.
                                      isSessionLost = () => false,
                                      // Ist die Sitzung aktuell gültig (zuletzt bekannter isLoggedIn-Wert)? Sonst wird nichts gesendet
                                      // und nichts aus der Warteschlange gelöscht.
                                      isSessionActive = () => true,
                                  }) {
    let items = [];
    let started = false;
    let running = false;
    let loadPromise = null;
    let wake = null; // beendet die aktuelle Wartezeit vorzeitig
    let kickPending = false; // ein kick kam, während gerade ein Versuch lief: nächste Wartezeit überspringen
    const listeners = new Set();

    function notify() {
        const snapshot = items.map((item) => ({...item}));
        listeners.forEach((listener) => listener(snapshot));
    }

    async function commit() {
        notify();
        try {
            await AsyncStorage.setItem(storageKey, JSON.stringify(items));
        } catch (e) {
            console.warn('Warteschlange konnte nicht gespeichert werden', e);
        }
    }

    function load() {
        if (!loadPromise) {
            loadPromise = (async () => {
                try {
                    const raw = await AsyncStorage.getItem(storageKey);
                    const loaded = raw ? JSON.parse(raw) : [];
                    if (Array.isArray(loaded)) {
                        items = loaded.map((item) => ({...item, inFlight: false}));
                    }
                } catch (e) {
                    console.warn('Warteschlange konnte nicht geladen werden', e);
                }
                notify();
            })();
        }
        return loadPromise;
    }

    function sleep(ms) {
        if (kickPending) {
            kickPending = false;
            return Promise.resolve();
        }
        return new Promise((resolve) => {
            const timer = setTimeout(done, ms);

            function done() {
                clearTimeout(timer);
                wake = null;
                resolve();
            }

            wake = done;
        });
    }

    // Ein Versuch für das erste Ereignis. Ergebnis: 'sent' | 'resolved' | 'rejected' | 'retry' | 'paused'
    async function attempt(item) {
        // Solange der letzte bekannte isLoggedIn-Wert nicht gültig ist, wird auf eine neue Antwort gewartet
        if (!isSessionActive()) return 'paused';

        let state;

        if (item.ambiguous) {
            // Ein früherer Versuch kann angekommen sein, ohne dass die Antwort ankam: erst prüfen.
            try {
                state = await probe();
            } catch (e) {
                state = null;
            }
            if (!state) {
                item.attempts += 1;
                await commit();
                return 'retry';
            }
            onServerState(state);

            // Ein Stand ohne gültige Anmeldung sagt nichts darüber, ob das Ereignis gespeichert ist
            if (isSessionLost(item, {object: state})) return 'paused';

            const now = readServerCounter(item.code, item.teamId, state, item.op);

            // Bedingtes Zurücknehmen: nur senden, wenn das Ereignis auf dem Server wirklich gesetzt ist
            if (item.conditional) {
                if (now === 0) {
                    items = items.filter((i) => i.id !== item.id);
                    await commit();
                    return 'resolved'; // nichts zurückzunehmen
                }
                item.conditional = false;
            }

            if (item.baseline !== null && now !== null && now !== item.baseline) {
                items = items.filter((i) => i.id !== item.id);
                await commit();
                return 'resolved'; // bereits gespeichert: nicht noch einmal senden
            }
        } else {
            state = getServerState();
        }

        // Wurde das Ereignis während der Prüfanfrage zurückgenommen, darf es nicht mehr gesendet werden
        if (!items.some((i) => i.id === item.id)) return 'removed';

        // Vor dem Senden festhalten: Zählerstand und "unsicher". Falls die App jetzt abstürzt, wird
        // nach dem Neustart zuerst geprüft statt blind erneut gesendet.
        item.baseline = readServerCounter(item.code, item.teamId, state, item.op);
        item.ambiguous = true;
        item.inFlight = true;
        await commit();

        try {
            const json = await send(item);
            item.inFlight = false;
            if (isSessionLost(item, json)) {
                // Nicht angenommen, weil der Schiedsrichter nicht angemeldet ist: nicht abgelehnt, sondern pausiert.
                // Das gilt für jede Antwort, auch wenn status 'success' lautet: nie ein Ereignis löschen.
                onRejected(item, json); // Zustand weitergeben (isLoggedIn 0 löst den Auto-Logout aus)
                item.ambiguous = false;
                await commit();
                return 'paused';
            }

            if (isSuccess(item, json)) {
                // Erst den neuen Serverstand übernehmen, dann das Ereignis aus der Warteschlange nehmen.
                // So gibt es keinen Zwischenzustand, in dem das Ereignis in der Anzeige fehlt.
                onSent(item, json);
                items = items.filter((i) => i.id !== item.id);
                await commit();
                return 'sent';
            }
            onRejected(item, json);
            item.state = 'rejected';
            item.ambiguous = false;
            item.error = json?.message ?? null;
            await commit();
            return 'rejected';
        } catch (e) {
            // Netzwerkfehler oder Timeout: unklar, ob der Server es bekommen hat (ambiguous bleibt true)
            item.inFlight = false;
            item.attempts += 1;
            await commit();
            return 'retry';
        }
    }

    async function pump() {
        if (running || !started) return;
        running = true;
        try {
            await load();
            while (started) {
                const item = items[0];
                if (!item || item.state === 'rejected') break; // abgelehnt: wartet auf den Nutzer
                const outcome = await attempt(item);
                if (outcome === 'paused') break; // weiter erst nach erneuter Anmeldung (kick oder neuer Start)
                if (outcome === 'retry') await sleep(delayFor(item.attempts));
            }
        } finally {
            running = false;
        }
    }

    function makeItem(entry) {
        return {
            id: newId(),
            op: 'add', // 'add' | 'cancel' | 'remarks'
            ...entry,
            state: 'pending',
            ambiguous: false,
            inFlight: false,
            attempts: 0,
            baseline: null,
            error: null,
        };
    }

    return {
        load: () => load(),

        async start() {
            started = true;
            await load();
            pump();
        },

        stop() {
            started = false;
            if (wake) wake();
        },

        // Sofort erneut versuchen (App im Vordergrund, Verbindung wieder da)
        kick() {
            if (wake) {
                wake();
            } else {
                kickPending = true; // läuft gerade ein Versuch, wird danach nicht gewartet
                pump();
            }
        },

        // Neues Ereignis hinten anhängen. Es wird gespeichert, bevor das Senden beginnt.
        async add(entry) {
            await load();
            const item = makeItem(entry);
            items.push(item);
            await commit();
            pump();
            return item.id;
        },

        // Nimmt das neueste Ereignis zurück, aber nur, wenn noch nie ein Versuch gestartet wurde.
        removeLast() {
            // Trikotfarben sind keine "Eingabe", die man rückgängig macht: das letzte andere Ereignis zählt
            let index = items.length - 1;
            while (index >= 0 && items[index].op === 'color') index -= 1;
            const last = items[index];
            if (!last || last.state !== 'pending' || last.ambiguous || last.conditional) return null;
            items = items.filter((_, i) => i !== index);
            commit();
            return {...last};
        },

        // Entfernt noch nie gesendete Einträge, z.B. eine überholte Farbwahl desselben Teams
        dropUnsent(predicate) {
            const before = items.length;
            items = items.filter((item) => !(predicate(item) && item.state === 'pending' && !item.ambiguous));
            if (items.length !== before) commit();
        },

        // Nimmt ein noch nicht (sicher) gesendetes Ereignis zurück, z.B. "Anwesend" wieder abwählen.
        // Betrachtet wird das letzte Ereignis mit diesem Code. Ergebnis:
        //  'removed'     nie gesendet (oder abgelehnt): einfach gelöscht, der Server erfährt nichts davon
        //  'compensated' ein Versuch lief schon und kann angekommen sein: gelöscht, dafür wird ein bedingtes
        //                Zurücknehmen eingereiht (wird nur gesendet, wenn es auf dem Server gesetzt ist)
        //  null          nicht möglich (kein add, oder der Versuch läuft gerade): normales cancel einreihen
        async retract(code, cancelEntry) {
            await load();
            for (let i = items.length - 1; i >= 0; i--) {
                const item = items[i];
                if (item.code !== code) continue;
                if (item.op !== 'add' || item.inFlight) return null;

                items = items.filter((_, index) => index !== i);
                let result = 'removed';
                if (item.ambiguous) {
                    items.push({...makeItem({...cancelEntry, op: 'cancel'}), conditional: true, ambiguous: true});
                    result = 'compensated';
                }
                await commit();
                this.kick(); // eine laufende Wartezeit des gelöschten Ereignisses beenden
                return result;
            }
            return null;
        },

        // Abgelehntes Ereignis noch einmal versuchen
        retry(id) {
            const item = items.find((i) => i.id === id && i.state === 'rejected');
            if (!item) return;
            item.state = 'pending';
            item.error = null;
            item.ambiguous = false;
            commit();
            this.kick();
        },

        // Abgelehntes Ereignis verwerfen. Gibt das Ereignis zurück (z.B. um den lokalen Spielstand zu korrigieren).
        discard(id) {
            const item = items.find((i) => i.id === id && i.state === 'rejected');
            if (!item) return null;
            items = items.filter((i) => i.id !== id);
            commit();
            this.kick();
            return {...item};
        },

        // Löscht die gespeicherte Warteschlange, aber nur, wenn nichts mehr darin wartet
        async purge() {
            if (items.length > 0) return false;
            try {
                await AsyncStorage.removeItem(storageKey);
                return true;
            } catch (e) {
                console.warn('Warteschlange konnte nicht gelöscht werden', e);
                return false;
            }
        },

        // Wartet, bis die Warteschlange leer ist (oder maxMs vergangen sind), z.B. vor dem Verlassen des Screens
        waitUntilEmpty(maxMs) {
            return new Promise((resolve) => {
                if (items.length === 0) {
                    resolve();
                    return;
                }
                const timer = setTimeout(done, maxMs);
                const listener = (snapshot) => {
                    if (snapshot.length === 0) done();
                };

                function done() {
                    clearTimeout(timer);
                    listeners.delete(listener);
                    resolve();
                }

                listeners.add(listener);
            });
        },

        getItems: () => items.map((item) => ({...item})),

        subscribe(listener) {
            listeners.add(listener);
            listener(items.map((item) => ({...item})));
            return () => listeners.delete(listener);
        },
    };
}
