// Reine Hilfsfunktionen ohne React/Styles: einfach zu testen und wiederzuverwenden.

export const CODE = {
    MATCH_START: 'MATCH_START',
    MATCH_END: 'MATCH_END',
    MATCH_CONCLUDE: 'MATCH_CONCLUDE',
    PHOTO_ADD: 'PHOTO_ADD',
    PHOTO_UPLOAD: 'PHOTO_UPLOAD',
    LOGOUT: 'LOGOUT',
    IS_ALIVE: 'IS_ALIVE',
    GOAL_1POINT: 'GOAL_1POINT',
    GOAL_2POINT: 'GOAL_2POINT',
    GOAL_3POINT: 'GOAL_3POINT',
    RESULT_WIN_NONE: 'RESULT_WIN_NONE',
    RESULT_WIN_TEAM1: 'RESULT_WIN_TEAM1',
    RESULT_WIN_TEAM2: 'RESULT_WIN_TEAM2',
};

export const PREFIX = {
    ON_PLACE: 'ON_PLACE_',
    GOAL: 'GOAL_',
    FOUL: 'FOUL_',
    RESULT_WIN: 'RESULT_WIN_',
};

// Welcher Code gehört zu welchem Flag in liveLogsCalc?
export const ON_PLACE_FLAGS = {
    ON_PLACE_REF: 'isRefereeOnPlace',
    ON_PLACE_TEAM1: 'isTeam1OnPlace',
    ON_PLACE_TEAM2: 'isTeam2OnPlace',
};

// Welcher Code gehört zu welchem Wert von liveLogsCalc.teamWon?
export const RESULT_TEAM_WON = {
    RESULT_WIN_NONE: 0,
    RESULT_WIN_TEAM1: 1,
    RESULT_WIN_TEAM2: 2,
};

export const isOnPlaceButton = (code) => code in ON_PLACE_FLAGS;
export const isOnPlaceDone = (code, logs) => !!logs[ON_PLACE_FLAGS[code]];
export const isResultButton = (code) => code in RESULT_TEAM_WON;
export const isResultSelected = (code, logs) =>
    isResultButton(code) && logs.teamWon === RESULT_TEAM_WON[code];

// "Anwesend"-Buttons, die bereits aktiv sind, werden per Klick wieder zurückgenommen.
export const isCancelButton = (code, logs) => isOnPlaceButton(code) && isOnPlaceDone(code, logs);

export const parseScore = (scoreObj, teamId) => parseInt(scoreObj?.[teamId]) || 0;

export const isButtonDisabled = (code, logs, isSendingEvent) =>
    isResultSelected(code, logs) || isSendingEvent;

// Rahmen um den Ergebnis-Button, der zum aktuellen Spielstand passt.
export function getResultBorderWidth(code, logs, match) {
    if (!isResultButton(code)) return 0;
    const s1 = parseScore(logs.score, match.team1_id);
    const s2 = parseScore(logs.score, match.team2_id);
    const leading = s1 === s2 ? CODE.RESULT_WIN_NONE
        : s1 > s2 ? CODE.RESULT_WIN_TEAM1
            : CODE.RESULT_WIN_TEAM2;
    return code === leading ? 4 : 0;
}

export function showButtonArrow(logs) {
    return !!(
        (logs.isMatchReadyToStart && !logs.isMatchStarted)
        || (logs.isTime2matchEnd && logs.isMatchStarted && !logs.isMatchEnded)
        || (logs.isMatchEnded && logs.teamWon !== undefined && !logs.isMatchConcluded)
    );
}

// Ist der Button in der aktuellen Spielphase sichtbar?
export function isEventVisibleInPhase(code, logs, maxPhotos) {
    const {isMatchStarted, isMatchEnded, isMatchConcluded, isMatchReadyToStart, teamWon} = logs;

    if (code.startsWith(PREFIX.ON_PLACE)) return !isMatchStarted;
    if (code === CODE.MATCH_START) return !!isMatchReadyToStart && !isMatchStarted;
    if (code.startsWith(PREFIX.GOAL) || code.startsWith(PREFIX.FOUL) || code === CODE.MATCH_END) {
        return !!isMatchStarted && !isMatchEnded;
    }
    if (code.startsWith(PREFIX.RESULT_WIN)) return !!isMatchEnded && !isMatchConcluded;
    if (code === CODE.MATCH_CONCLUDE) return teamWon !== undefined && !isMatchConcluded;
    if (code === CODE.PHOTO_ADD) return !!isMatchConcluded && (logs.photos?.length ?? 0) < maxPhotos;
    if (code === CODE.LOGOUT) return !!isMatchConcluded;
    return false;
}

// Ist der Button für die Sportart des Spiels sichtbar?
// null = alle Sportarten, positive ID = nur diese, negative ID = alle außer dieser.
export function isEventVisibleForSport(showOnSportsOnly, sportId) {
    return !!(
        showOnSportsOnly === null
        || sportId === showOnSportsOnly
        || (showOnSportsOnly < 0 && sportId !== showOnSportsOnly * -1)
    );
}

export function getButtonText(code, name, match) {
    const sportName = match.sport.name;
    if (code === CODE.GOAL_1POINT && sportName === 'Basketball') return '1 Punkt';
    if (code === CODE.GOAL_1POINT && sportName === 'Volleyball') return 'Punktgewinn';
    return name
        .replace(/: /i, ':\n')
        .replace(/Team 1/i, () => match.teams1.name)
        .replace(/Team 2/i, () => match.teams2.name);
}

// Welche "Anwesend"-Buttons gehören zu welchem Team (Schlüssel in logsCalc und match: teams1 / teams2)
export const TEAM_ON_PLACE_SLOT = {ON_PLACE_TEAM1: 'teams1', ON_PLACE_TEAM2: 'teams2'};

// Alles außer Sitzungssignalen und Fotos wird lokal gespeichert und über die Warteschlange gesendet.
// LOGOUT und IS_ALIVE sind nur im Moment gültig (ein später zugestelltes LOGOUT würde eine neue Sitzung
// beenden), Fotos sind zu groß für den AsyncStorage.
const NOT_QUEUED = new Set([CODE.LOGOUT, CODE.IS_ALIVE, CODE.PHOTO_ADD, CODE.PHOTO_UPLOAD]);
export const isQueuedEvent = (code) => !NOT_QUEUED.has(code);

// Woran man am Serverstand erkennt, dass ein Phasen-Ereignis schon gespeichert wurde
const PHASE_MARKERS = {
    ON_PLACE_REF: (s) => s.isRefereeOnPlace,
    ON_PLACE_TEAM1: (s) => s.isTeam1OnPlace,
    ON_PLACE_TEAM2: (s) => s.isTeam2OnPlace,
    MATCH_START: (s) => s.isMatchStarted,
    MATCH_END: (s) => s.isMatchEnded,
    MATCH_CONCLUDE: (s) => s.isMatchConcluded,
    RESULT_WIN_NONE: (s) => s.teamWon === 0,
    RESULT_WIN_TEAM1: (s) => s.teamWon === 1,
    RESULT_WIN_TEAM2: (s) => s.teamWon === 2,
};

// Zähler, an dem man am Serverstand erkennt, ob ein Ereignis schon gespeichert wurde
// (Notbehelf gegen Duplikate, ohne Idempotenz-Schlüssel auf dem Server):
// Phase = Flag (0/1), Tor = Punkte des Teams, Foul = Summe der Fouls dieses Codes im Team.
// null = nicht prüfbar (z.B. Kommentar oder Foul ohne Team).
export function readServerCounter(code, teamId, state, op = 'add') {
    if (op === 'remarks' || op === 'color') return null; // wiederholbar, kein Zähler nötig

    const marker = PHASE_MARKERS[code];
    if (marker) return state && marker(state) ? 1 : 0;

    if (teamId === null || teamId === undefined) return null;
    if (code.startsWith(PREFIX.GOAL)) return parseScore(state?.score, teamId);
    if (code.startsWith(PREFIX.FOUL)) {
        const perPlayer = state?.[code + '_V2']?.[teamId];
        if (!perPlayer) return 0;
        return Object.values(perPlayer).reduce((sum, entry) => sum + Math.abs(Number(entry?.count) || 0), 0);
    }
    return null;
}
