import AsyncStorage from '@react-native-async-storage/async-storage';
import {Appearance} from 'react-native';

const SCORE_KEY = 'score';

// ---------------------------------------------------------------------------------------
// Allgemein
// ---------------------------------------------------------------------------------------

// Speichert einen Wert als JSON. Liefert true bei Erfolg, wirft nie.
export async function setAsyncStorage(key, value) {
    try {
        await AsyncStorage.setItem(key, JSON.stringify(value));
        return true;
    } catch (e) {
        console.log(e);
        return false;
    }
}

// Löscht einen gespeicherten Wert. Wirft nie.
export async function removeAsyncStorage(key) {
    try {
        await AsyncStorage.removeItem(key);
    } catch (e) {
        console.log(e);
    }
}

// Liest einen mit setAsyncStorage gespeicherten Wert. Gibt fallback zurück, wenn er fehlt oder defekt ist.
export async function getAsyncStorage(key, fallback = null) {
    try {
        return parseJson(await AsyncStorage.getItem(key), fallback);
    } catch (e) {
        console.log(e);
        return fallback;
    }
}

function parseJson(raw, fallback) {
    if (raw === null || raw === undefined) return fallback;
    try {
        return JSON.parse(raw);
    } catch (e) {
        console.warn('Beschädigter Storage-Eintrag', e);
        return fallback;
    }
}

function parseIntOrNull(value) {
    const number = parseInt(value, 10);
    return Number.isNaN(number) ? null : number;
}

// ---------------------------------------------------------------------------------------
// Einstellungen beim App-Start laden
// ---------------------------------------------------------------------------------------

const SETTING_KEYS = ['colorScheme', 'myTeamId', 'myTeamChangedLate', 'myTeamName', 'myYearId'];

export async function loadStorageData() {
    let stored = {};
    try {
        // ein einziger nativer Aufruf statt fünf nacheinander
        stored = Object.fromEntries(await AsyncStorage.multiGet(SETTING_KEYS));
    } catch (e) {
        console.error(e); // Standardwerte unten greifen
    }

    global.colorSchemeSaved = parseJson(stored.colorScheme, 'system');
    global.colorScheme = global.colorSchemeSaved === 'system'
        ? Appearance.getColorScheme()
        : global.colorSchemeSaved;

    global.myTeamId = parseIntOrNull(parseJson(stored.myTeamId, null));
    global.myTeamChangedLate = parseIntOrNull(parseJson(stored.myTeamChangedLate, null));
    global.myTeamName = parseJson(stored.myTeamName, '');
    global.myYearId = parseIntOrNull(parseJson(stored.myYearId, null));

    if (global.isProductionWebview) {
        global.myTeamId = 0; // reason: do not show TeamSelectScreen for this host!
    }
}

// ---------------------------------------------------------------------------------------
// Spielstand-Backup (Notfall-Kopie, falls der Server nicht erreichbar ist)
// Format: {[matchId]: {[teamId]: punkte}}
// ---------------------------------------------------------------------------------------

// Alle Zugriffe laufen nacheinander. So überschreiben sich schnell aufeinanderfolgende
// Lese-ändern-Schreib-Vorgänge nicht gegenseitig (Lost Update).
let scoreQueue = Promise.resolve();

function enqueueScoreTask(task) {
    const run = scoreQueue.then(task);
    scoreQueue = run.catch(() => {}); // ein Fehler soll die Warteschlange nicht blockieren
    return run;
}

const toPoints = (value) => parseInt(value, 10) || 0;

async function readScores() {
    try {
        const parsed = parseJson(await AsyncStorage.getItem(SCORE_KEY), null);
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (e) {
        return {};
    }
}

const writeScores = (scores) => AsyncStorage.setItem(SCORE_KEY, JSON.stringify(scores));

// Ändert die Tore eines Teams (nur für GOAL_*-Codes). direction: +1 = Tor, -1 = Tor zurücknehmen.
// Wirft nie: Ein Speicherfehler darf das Senden des Ereignisses nicht verhindern.
function changeScore(code, matchId, teamId, direction) {
    const goals = /^GOAL_(\d+)/.exec(code);
    if (!goals) return Promise.resolve();
    const delta = parseInt(goals[1], 10) * direction;

    return enqueueScoreTask(async () => {
        const scores = await readScores();
        const matchScore = scores[matchId] ?? {};
        matchScore[teamId] = Math.max(0, toPoints(matchScore[teamId]) + delta);
        scores[matchId] = matchScore;
        await writeScores(scores);
    }).catch((e) => console.warn('changeScore failed', e));
}

// Zählt Tore eines Teams hoch
export const setScore = (code, matchId, teamId) => changeScore(code, matchId, teamId, 1);

// Nimmt Tore eines Teams wieder zurück (nie unter 0)
export const undoScore = (code, matchId, teamId) => changeScore(code, matchId, teamId, -1);

// Setzt den lokalen Stand eines Spiels auf den Serverstand. Wirft nie.
export function syncScore(match, score) {
    return enqueueScoreTask(async () => {
        const scores = await readScores();
        scores[match.id] = {
            [match.team1_id]: toPoints(score?.[match.team1_id]),
            [match.team2_id]: toPoints(score?.[match.team2_id]),
        };
        await writeScores(scores);
    }).catch((e) => console.warn('syncScore failed', e));
}

export function clearScores() {
    return enqueueScoreTask(() => AsyncStorage.setItem(SCORE_KEY, '{}'))
        .catch((e) => console.warn('clearScores failed', e));
}

// Unverändert für bestehende Aufrufer: liefert den rohen JSON-String (oder null)
export function getScore() {
    return enqueueScoreTask(() => AsyncStorage.getItem(SCORE_KEY));
}

// Stand eines Spiels als Objekt {[teamId]: punkte} oder null. Wartet auf ausstehende Schreibvorgänge.
export function getMatchScore(matchId) {
    return enqueueScoreTask(async () => {
        const scores = await readScores();
        return scores[matchId] ?? null;
    });
}
