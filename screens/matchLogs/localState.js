import {CODE, ON_PLACE_FLAGS, PREFIX, RESULT_TEAM_WON, parseScore, readServerCounter} from './matchLogsHelpers';

/**
 * Lokale Anzeige: zuletzt bekannter Serverstand + noch nicht gesendete Ereignisse der Warteschlange.
 *
 * Ist der Server erreichbar, kommt der Serverstand zurück und ersetzt die Annäherung hier.
 * Offline bildet diese Datei nach, was der Server aus den Ereignissen berechnen würde.
 * Das ist eine Annäherung. NICHT lokal berechnet werden (kommen erst mit der nächsten Server-Antwort):
 *  - Sperrzeiten (reEntryTime) und deren Countdown
 *  - Hinausstellung nach Fouls (showFoulOutModal) und Gelb-Rot (showDoubleYellowModal)
 *  - isTime2matchEnd (hängt von Spielzeit und Uhrzeit ab)
 */

// "Alle 3 Buttons müssen grün sein, damit es losgehen kann"
const withReadyFlag = (state) => ({
    ...state,
    isMatchReadyToStart: !!(state.isRefereeOnPlace && state.isTeam1OnPlace && state.isTeam2OnPlace),
});

// isMatchLive: Spiel gestartet und noch nicht beendet
const withLiveFlag = (state) => ({...state, isMatchLive: !!(state.isMatchStarted && !state.isMatchEnded)});

function applyItem(state, item) {
    const {op, code, teamId, playerNumber} = item;

    if (op === 'remarks') return state;

    if (op === 'color') return state; // Trikotfarben werden nicht aus logsCalc gelesen (siehe useMatchLogs: teamColors)

    if (op === 'cancel') {
        const flag = ON_PLACE_FLAGS[code];
        return flag ? withReadyFlag({...state, [flag]: false}) : state;
    }

    if (ON_PLACE_FLAGS[code]) return withReadyFlag({...state, [ON_PLACE_FLAGS[code]]: true});
    if (code in RESULT_TEAM_WON) return {...state, teamWon: RESULT_TEAM_WON[code]};

    switch (code) {
        case CODE.MATCH_START:
            return withLiveFlag({...state, isMatchStarted: true});
        case CODE.MATCH_END:
            return withLiveFlag({...state, isMatchEnded: true});
        case CODE.MATCH_CONCLUDE:
            return {...state, isMatchConcluded: true};
        default:
            break;
    }

    if (code.startsWith(PREFIX.GOAL)) {
        const points = parseInt(/^GOAL_(\d+)/.exec(code)?.[1], 10) || 0;
        return {...state, score: {...state.score, [teamId]: parseScore(state.score, teamId) + points}};
    }

    if (code.startsWith(PREFIX.FOUL)) {
        const key = code + '_V2';
        const player = String(playerNumber ?? '–');
        const perTeam = {...(state[key]?.[teamId] ?? {})};
        const entry = perTeam[player] ?? {count: 0};
        const count = Number(entry.count) || 0;
        perTeam[player] = {...entry, count: count < 0 ? count - 1 : count + 1};
        return {...state, [key]: {...state[key], [teamId]: perTeam}};
    }

    return state;
}

// Hat der Server das Ereignis schon verbucht (Antwort ging verloren)? Dann nicht ein zweites Mal anwenden.
function isReflectedOnServer(item, base) {
    if (!item.ambiguous || item.baseline === null || item.baseline === undefined) return false;
    const now = readServerCounter(item.code, item.teamId, base, item.op);
    return now !== null && now !== item.baseline;
}

export function applyPendingToLogs(base, items) {
    if (!base || items.length === 0) return base;
    let state = base;
    for (const item of items) {
        if (!isReflectedOnServer(item, base)) state = applyItem(state, item);
    }
    return state;
}
