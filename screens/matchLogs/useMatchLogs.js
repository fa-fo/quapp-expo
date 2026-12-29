import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {AppState} from 'react-native';
import {useIsFocused, useNavigation} from '@react-navigation/native';
import * as AsyncStorageFunctions from '../../components/functions/AsyncStorageFunctions';
import * as DateFunctions from '../../components/functions/DateFunctions';
import {apiRequest} from './apiLane';
import {createEventQueue} from './eventQueue';
import {applyPendingToLogs} from './localState';
import {CODE, PREFIX, getButtonText, isQueuedEvent} from './matchLogsHelpers';

const ALIVE_CHECK_INTERVAL_MS = 10000; // wie oft geprüft wird, ob ein Ping fällig ist
const ALIVE_AFTER_MS = 20000; // Ping, wenn so lange nichts gesendet wurde
const SEND_COOLDOWN_MS = 500; // Sperre gegen versehentliche Mehrfach-Klicks

const MSG_SEND_FAILED = 'Das Ereignis konnte nicht gesendet werden. Bitte erneut versuchen.';
const MSG_NO_CONNECTION = 'Keine Verbindung zum Server. Es wird weiter versucht.';

const REMARKS_FLUSH_TIMEOUT_MS = 3000; // so lange wird vor dem Verlassen auf das Senden des Kommentars gewartet

const EVENTS_CACHE_KEY = 'matchEvents'; // Liste der Ereignis-Buttons, auch offline verfügbar

const getPin = (matchId) => global['refereePIN' + matchId];

// Enthält die Antwort einen logsCalc? Dann kennen wir auch isLoggedIn, selbst wenn das Ereignis nicht angenommen wurde.
const hasLogsCalc = (json) => json?.object?.isLoggedIn !== undefined;

// Antwort mit logsCalc, in der der Schiedsrichter angemeldet ist (isLoggedIn === 1)
const isLoggedInResponse = (json) => Number(json?.object?.isLoggedIn) === 1;

// Text für die Anzeige in der Warteschlange, z.B. "Tor: 2 Punkte (Team A)"
function makeLabel(match, eventItem, teamId) {
    const team = teamId === match.team1_id ? match.teams1 : teamId === match.team2_id ? match.teams2 : null;
    return getButtonText(eventItem.code, eventItem.name, match).replace(/\n/g, ' ') + (team ? ` (${team.name})` : '');
}

/**
 * Kapselt Laden, Alive-Ping, Warteschlange und lokalen Zustand der Spielereignisse.
 *
 * liveLogsCalc = zuletzt bekannter Serverstand, logs = Anzeige (Serverstand + noch nicht gesendete Ereignisse).
 */
export default function useMatchLogs(match) {
    const matchId = match.id;
    const navigation = useNavigation();
    const isFocused = useIsFocused();

    const nextSendAliveRef = useRef(Date.now() + ALIVE_AFTER_MS);
    const pingInFlightRef = useRef(false);
    const receivedAtRef = useRef(Date.now()); // Zeitpunkt der letzten Server-Antwort
    // Gesendete Ereignisse dieser Sitzung: inserted_id -> {code, teamId}. Basis für das Rückgängigmachen.
    const sentEventsRef = useRef(new Map());
    const serverStateRef = useRef(match.logsCalc); // zuletzt bekannter Serverstand (logsCalc)
    const queueRef = useRef(null);
    const purgedRef = useRef(false); // lokale Sicherungen nach Spielabschluss schon gelöscht?
    const lastQueuedRemarksRef = useRef(match.remarks ?? ''); // zuletzt gesicherter Kommentar des Schiedsrichters

    const [isLoading, setLoading] = useState(true);
    const [events, setEvents] = useState([]);
    const [eventsFailed, setEventsFailed] = useState(false);
    const [liveLogsCalc, setLiveLogsState] = useState(match.logsCalc);
    const [isSendingEvent, setIsSendingEvent] = useState(false);
    const [storedScore, setStoredScore] = useState(null); // {[teamId]: punkte} aus dem AsyncStorage
    const [sendError, setSendError] = useState(null);
    const [pingFailed, setPingFailed] = useState(false);
    const [queueItems, setQueueItems] = useState([]); // noch nicht übertragene Ereignisse
    const [queueReady, setQueueReady] = useState(false); // gespeicherte Warteschlange ist geladen
    // Trikotfarben: nur beim Start aus match.teams1.color / teams2.color gelesen, danach gilt die Auswahl hier
    const [teamColors, setTeamColors] = useState({
        teams1: match.teams1?.color ?? null, // Farbname (z.B. 'royalblue'), siehe teamColors.js
        teams2: match.teams2?.color ?? null,
    });

    // Jede neue Server-Antwort merkt sich den Zeitpunkt (Basis für die Sperren-Countdowns)
    // und wird lokal gesichert: Basis für die Anzeige, falls die App offline neu gestartet wird.
    const setLiveLogsCalc = useCallback((next) => {
        receivedAtRef.current = Date.now();
        serverStateRef.current = next;
        setLiveLogsState(next);
        // Nur gültige Sitzungen sichern: Ein Stand mit isLoggedIn 0 wäre nach der nächsten Anmeldung wertlos.
        // Nach dem Spielabschluss ohne wartende Ereignisse wird nichts mehr gesichert.
        const finished = next?.isMatchConcluded && (queueRef.current?.getItems().length ?? 0) === 0;
        if (next && !finished && (next.isLoggedIn === undefined || Number(next.isLoggedIn) === 1)) {
            AsyncStorageFunctions.setAsyncStorage('serverState_' + matchId, {
                ...next,
                showFoulOutModal: 0, // einmalige Hinweise nicht wiederholen
                showDoubleYellowModal: 0,
            });
        }
    }, [matchId]);

    const setNextSendAlive = useCallback(() => {
        nextSendAliveRef.current = Date.now() + ALIVE_AFTER_MS;
    }, []);

    // Lokal gespeicherten Spielstand lesen
    const refreshScore = useCallback(async () => {
        try {
            setStoredScore(await AsyncStorageFunctions.getMatchScore(matchId));
        } catch (e) {
            // Spielstand bleibt wie er war
        }
    }, [matchId]);

    // IS_ALIVE-Anfrage. Ping und Prüfanfrage der Warteschlange teilen sich eine laufende Anfrage:
    // So wird nicht doppelt gesendet, und beide bekommen dieselbe Antwort (derselbe Zustand, nur ein Update).
    const aliveRequestRef = useRef(null);
    const requestAlive = useCallback(() => {
        if (!aliveRequestRef.current) {
            aliveRequestRef.current = apiRequest('matcheventLogs/add/' + matchId, 'POST', {
                refereePIN: getPin(matchId),
                matchEventCode: CODE.IS_ALIVE,
                datetimeSent: DateFunctions.getLocalDatetime(),
            }).finally(() => {
                aliveRequestRef.current = null;
            });
        }
        return aliveRequestRef.current;
    }, [matchId]);

    // Warteschlange für alle Ereignisse außer LOGOUT, IS_ALIVE und Fotos
    // (persistent, strikt der Reihe nach, mit Wiederholung)
    if (queueRef.current === null) {
        queueRef.current = createEventQueue({
            storageKey: 'eventQueue_' + matchId,
            getServerState: () => serverStateRef.current,
            // Ein Ereignis ist gesendet, wenn die Antwort einen angemeldeten Schiedsrichter zeigt (isLoggedIn).
            // Zurücknehmen und Kommentar: dort zählt weiterhin status.
            isSuccess: (item, json) => (item.op === 'add'
                ? isLoggedInResponse(json)
                : json?.status === 'success'),
            send: async (item) => {
                const refereePIN = getPin(matchId); // die PIN wird bewusst nicht in der Warteschlange gespeichert
                if (item.op === 'color') {
                    return apiRequest('teams/saveColor/' + item.teamId, 'POST', {
                        color: item.color,
                        refereePIN,
                    });
                }
                if (item.op === 'cancel') {
                    return apiRequest('matcheventLogs/cancel/' + matchId + '/0', 'POST', {
                        refereePIN,
                        matchEventCode: item.code,
                    });
                }
                if (item.op === 'remarks') {
                    await apiRequest('matcheventLogs/saveRemarks/' + matchId, 'POST', {
                        remarks: item.remarks,
                        refereePIN,
                        matchEventCode: item.code,
                        datetimeSent: item.datetimeSent,
                    });
                    // Wie bisher wird die Antwort nicht ausgewertet; erneutes Speichern ist unkritisch
                    return {status: 'success'};
                }
                return apiRequest('matcheventLogs/add/' + matchId, 'POST', {
                    refereePIN,
                    matchEventCode: item.code,
                    datetimeSent: item.datetimeSent, // Zeitpunkt des Drückens, bei jedem Versuch gleich
                    ...(item.teamId !== null ? {team_id: item.teamId} : {}),
                    ...(item.playerNumber !== null ? {playerNumber: item.playerNumber} : {}),
                });
            },
            probe: async () => {
                const json = await requestAlive();
                return hasLogsCalc(json) ? json.object : null;
            },
            onServerState: (state) => setLiveLogsCalc(state),
            // Abgemeldet (isLoggedIn 0): Ereignisse warten, statt als abgelehnt zu gelten
            isSessionLost: (item, json) => hasLogsCalc(json) && !isLoggedInResponse(json),
            // Solange der zuletzt bekannte isLoggedIn-Wert nicht 1 ist, wird auf eine neue Antwort gewartet
            isSessionActive: () => Number(serverStateRef.current?.isLoggedIn) === 1,
            // Auch abgelehnte Antworten übernehmen: Sie zeigen z.B. isLoggedIn 0 (Auto-Logout)
            onRejected: (item, json) => {
                if (hasLogsCalc(json)) setLiveLogsCalc(json.object);
            },
            onSent: (item, json) => {
                if (item.op === 'remarks') return;
                // saveColor ist kein Spielereignis: kein Zustand aus der Antwort, Alive-Timer wird nicht erneuert
                if (item.op === 'color') return;
                if (item.op === 'add' && json.object?.inserted_id !== undefined) {
                    sentEventsRef.current.set(json.object.inserted_id, {
                        code: item.code,
                        teamId: item.saveScore ? item.teamId : null,
                    });
                }
                if (json.object) setLiveLogsCalc(json.object);
                setNextSendAlive();
            },
        });
    }
    const queue = queueRef.current;

    useEffect(() => {
        let cancelled = false;
        const unsubscribe = queue.subscribe(setQueueItems);
        const appStateSubscription = AppState.addEventListener('change', (state) => {
            if (state === 'active') queue.kick(); // zurück in der App: sofort erneut versuchen
        });

        (async () => {
            await queue.load();
            if (cancelled) return;

            setQueueReady(true);

            // Noch nicht gesendete Ereignisse aus einer früheren Sitzung: der dazu passende, lokal
            // gesicherte Serverstand ist die richtige Basis (der Stand aus der Spielliste ist älter).
            const pending = queue.getItems();
            const pendingRemarks = pending.filter((item) => item.op === 'remarks').pop();
            if (pendingRemarks) lastQueuedRemarksRef.current = pendingRemarks.remarks;
            // Noch nicht gesendete Farbwahl aus einer früheren Sitzung ist neuer als match.teamsX.color
            const pendingColors = pending.filter((item) => item.op === 'color');
            if (pendingColors.length > 0) {
                setTeamColors((prev) => {
                    const next = {...prev};
                    pendingColors.forEach((item) => {
                        next[item.slot] = item.color;
                    });
                    return next;
                });
            }
            let base = serverStateRef.current;
            if (pending.length > 0) {
                const snapshot = await AsyncStorageFunctions.getAsyncStorage('serverState_' + matchId, null);
                if (snapshot && !cancelled) {
                    // Nur die Spieldaten kommen aus dem Backup. Der Anmeldestatus gehört zur aktuellen Sitzung,
                    // sonst würde ein alter Stand sofort den Auto-Logout auslösen.
                    base = {...snapshot, isLoggedIn: serverStateRef.current?.isLoggedIn};
                    setLiveLogsCalc(base);
                }
            }

            // Lokaler Spielstand = Serverstand + noch nicht gesendete Tore
            await AsyncStorageFunctions.syncScore(match, applyPendingToLogs(base, pending)?.score);
            if (cancelled) return;
            refreshScore();
            queue.start();
        })();

        return () => {
            cancelled = true;
            appStateSubscription.remove();
            unsubscribe();
            queue.stop();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [queue]);

    // Spiel abgeschlossen (vom Server bestätigt) und alles gesendet: Die lokalen Sicherungen von Warteschlange
    // und Serverstand werden nicht mehr gebraucht und gelöscht.
    useEffect(() => {
        if (queueItems.length > 0) {
            purgedRef.current = false; // es kam wieder etwas dazu: später erneut aufräumen
            return;
        }
        if (!queueReady || !liveLogsCalc?.isMatchConcluded || purgedRef.current) return;
        purgedRef.current = true;
        queue.purge();
        AsyncStorageFunctions.removeAsyncStorage('serverState_' + matchId);
    }, [queueItems.length, queueReady, liveLogsCalc?.isMatchConcluded, queue, matchId]);

    // Beim (erneuten) Fokussieren den Ping-Timer zurücksetzen
    useEffect(() => navigation.addListener('focus', setNextSendAlive), [navigation, setNextSendAlive]);

    // Ereignisliste: aus dem lokalen Speicher; nur wenn dort keine steht, wird sie vom Server geladen
    useEffect(() => {
        let cancelled = false;

        (async () => {
            const cached = await AsyncStorageFunctions.getAsyncStorage(EVENTS_CACHE_KEY, null);
            if (Array.isArray(cached) && cached.length > 0) {
                if (!cancelled) {
                    setEvents(cached);
                    setLoading(false);
                }
                return;
            }

            try {
                const json = await apiRequest('matchevents/all/1');
                if (json?.status === 'success') {
                    AsyncStorageFunctions.setAsyncStorage(EVENTS_CACHE_KEY, json.object);
                    if (!cancelled) setEvents(json.object);
                } else if (!cancelled) {
                    setEventsFailed(true);
                }
            } catch (e) {
                if (!cancelled) setEventsFailed(true); // offline und noch nie geladen
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [matchId]);

    useEffect(() => {
        if (!isSendingEvent) refreshScore();
    }, [events, isSendingEvent, refreshScore]);

    // Alive-Ping: ein stabiles Interval, der Zeitpunkt des nächsten Pings liegt im Ref
    useEffect(() => {
        if (!isFocused) return;

        const id = setInterval(async () => {
            if (Date.now() < nextSendAliveRef.current || pingInFlightRef.current) return;
            pingInFlightRef.current = true;
            try {
                const json = await requestAlive();
                if (json.status === 'success') {
                    setLiveLogsCalc(json.object);
                    setNextSendAlive();
                    setPingFailed(false);
                    // Verbindung ist wieder da und die Sitzung gültig (isLoggedIn 1): Warteschlange sofort versuchen
                    if (isLoggedInResponse(json)) queue.kick();
                } else {
                    if (hasLogsCalc(json)) setLiveLogsCalc(json.object); // z.B. isLoggedIn 0
                    setPingFailed(true);
                }
            } catch (e) {
                setPingFailed(true);
            } finally {
                pingInFlightRef.current = false;
            }
        }, ALIVE_CHECK_INTERVAL_MS);

        return () => clearInterval(id);
    }, [isFocused, matchId, queue, requestAlive, setNextSendAlive, setLiveLogsCalc]);

    // Anzeige: Serverstand plus noch nicht gesendete Ereignisse. Bei leerer Warteschlange ist das derselbe Wert.
    const logs = useMemo(() => applyPendingToLogs(liveLogsCalc, queueItems), [liveLogsCalc, queueItems]);

    // Ereignis senden (Tor, Foul, Spielstart, Ergebnis, ...). details: {teamId, playerNumber, remarks}.
    // saveScore speichert den Spielstand lokal (Direkt-Tore). Der Aufruf kehrt zurück, sobald das Ereignis lokal
    // gespeichert ist; die Übertragung übernimmt die Warteschlange.
    const submitEvent = useCallback(async (eventItem, details = {}) => {
        const {teamId = null, playerNumber = null, remarks = '', saveScore = false} = details;
        const {code} = eventItem;

        if (!isQueuedEvent(code)) {
            // Sitzungssignal (LOGOUT): nur direkt, nicht gespeichert
            try {
                return await apiRequest('matcheventLogs/add/' + matchId, 'POST', {
                    refereePIN: getPin(matchId),
                    matchEventCode: code,
                    datetimeSent: DateFunctions.getLocalDatetime(),
                });
            } catch (e) {
                return undefined;
            }
        }

        const isOnPlace = code.startsWith(PREFIX.ON_PLACE);
        if (!isOnPlace) setIsSendingEvent(true); // kurze Sperre gegen Doppelklicks
        try {
            const scored = !!(saveScore && teamId);
            if (scored) await AsyncStorageFunctions.setScore(code, matchId, teamId);

            const datetimeSent = DateFunctions.getLocalDatetime();
            await queue.add({
                op: 'add',
                code,
                teamId,
                playerNumber,
                saveScore: scored,
                datetimeSent,
                label: makeLabel(match, eventItem, teamId),
            });
            if (code === CODE.MATCH_CONCLUDE && remarks !== '') {
                await queue.add({
                    op: 'remarks',
                    code,
                    teamId: null,
                    playerNumber: null,
                    saveScore: false,
                    remarks,
                    datetimeSent,
                    label: 'Kommentar des Schiedsrichters',
                });
            }
            if (scored) await refreshScore();
        } finally {
            if (!isOnPlace) setTimeout(() => setIsSendingEvent(false), SEND_COOLDOWN_MS);
        }
    }, [match, matchId, queue, refreshScore]);

    // Kommentar des Schiedsrichters sichern (z.B. beim Verlassen oder Auto-Logout), auch ohne Spielabschluss.
    // Er wird lokal gespeichert und über die Warteschlange gesendet. Ist die Sitzung gültig, wird kurz auf das
    // Senden gewartet, damit er vor dem LOGOUT beim Server ankommt. Bei einem Auto-Logout bleibt er in der
    // Warteschlange und wird nach der nächsten Anmeldung gesendet.
    const saveRemarksDraft = useCallback(async (remarks) => {
        if (!remarks || remarks.trim() === '' || remarks === lastQueuedRemarksRef.current) return;
        lastQueuedRemarksRef.current = remarks;
        await queue.add({
            op: 'remarks',
            code: CODE.MATCH_CONCLUDE, // wie beim Abschließen: dieselbe Anfrage
            teamId: null,
            playerNumber: null,
            saveScore: false,
            remarks,
            datetimeSent: DateFunctions.getLocalDatetime(),
            label: 'Kommentar des Schiedsrichters',
        });
        if (Number(serverStateRef.current?.isLoggedIn) === 1) {
            await queue.waitUntilEmpty(REMARKS_FLUSH_TIMEOUT_MS);
        }
    }, [queue]);

    // Trikotfarbe eines Teams speichern (slot: 'teams1' | 'teams2', color: Farbname wie 'royalblue', kein Hex-Code).
    // Sie wird sofort angezeigt, lokal gesichert und über die Warteschlange an teams/saveColor/<teamId> gesendet. Eine noch nicht gesendete frühere
    // Farbwahl desselben Teams wird dabei ersetzt.
    const saveTeamColor = useCallback(async (slot, color) => {
        const teamId = slot === 'teams1' ? match.team1_id : match.team2_id;
        setTeamColors((prev) => ({...prev, [slot]: color})); // sofort anzeigen
        queue.dropUnsent((item) => item.op === 'color' && item.teamId === teamId);
        await queue.add({
            op: 'color',
            code: 'TEAM_COLOR',
            slot,
            teamId,
            color,
            playerNumber: null,
            saveScore: false,
            datetimeSent: DateFunctions.getLocalDatetime(),
            label: `Trikotfarbe (${match[slot].name})`,
        });
    }, [match, queue]);

    // Direkt-Ereignis ohne Dialog (Tore speichern den Spielstand lokal mit)
    const sendEvent = useCallback(
        (eventItem, teamId = null) => submitEvent(eventItem, {teamId, saveScore: true}),
        [submitEvent]
    );

    // Ereignis zurücknehmen (z.B. "Anwesend" wieder abwählen), läuft ebenfalls über die Warteschlange
    const cancelEvent = useCallback(async (eventItem) => {
        const cancelEntry = {
            op: 'cancel',
            code: eventItem.code,
            teamId: null,
            playerNumber: null,
            saveScore: false,
            datetimeSent: DateFunctions.getLocalDatetime(),
            label: makeLabel(match, eventItem, null) + ' zurücknehmen',
        };
        // Wurde das Ereignis noch nicht (sicher) gesendet, wird es einfach aus der Warteschlange genommen
        if (await queue.retract(eventItem.code, cancelEntry)) return;
        await queue.add(cancelEntry);
    }, [match, queue]);

    // Letzte Eingabe rückgängig machen.
    // Warten noch Ereignisse in der Warteschlange, wird das neueste daraus entfernt (nur wenn nie ein
    // Sendeversuch lief). Sonst geht es für Ereignisse dieser Sitzung an den Server (sentEventsRef):
    // Nur dann lässt sich der lokale Spielstand sicher zurückrechnen. Das geht nur online.
    const lastInsertedId = liveLogsCalc?.inserted_id;
    const lastQueued = queueItems.filter((item) => item.op !== 'color').pop(); // Farben sind nicht rückgängig zu machen
    const canUndo = lastQueued
        ? lastQueued.state === 'pending' && !lastQueued.ambiguous && !lastQueued.conditional
        : lastInsertedId !== undefined && sentEventsRef.current.has(lastInsertedId);

    const undoLastEvent = useCallback(async () => {
        if (queue.getItems().some((item) => item.op !== 'color')) {
            const removed = queue.removeLast();
            if (removed?.saveScore) {
                await AsyncStorageFunctions.undoScore(removed.code, matchId, removed.teamId);
                await refreshScore();
            }
            return;
        }

        const undone = sentEventsRef.current.get(lastInsertedId);
        if (!undone) return;
        setIsSendingEvent(true);
        setSendError(null);

        try {
            const json = await apiRequest(
                'matcheventLogs/cancel/' + matchId + '/' + lastInsertedId,
                'POST',
                {refereePIN: getPin(matchId)}
            );
            if (json?.status === 'success') {
                // Spielstand selbst zurückrechnen (nur Tore ändern ihn)
                sentEventsRef.current.delete(lastInsertedId);
                if (undone.teamId) {
                    await AsyncStorageFunctions.undoScore(undone.code, matchId, undone.teamId);
                }
                setLiveLogsCalc(json.object);
            } else {
                if (hasLogsCalc(json)) setLiveLogsCalc(json.object); // z.B. isLoggedIn 0
                setSendError(MSG_SEND_FAILED);
            }
        } catch (e) {
            setSendError(MSG_SEND_FAILED);
        } finally {
            // kurze Sperre gegen Doppelklicks
            setTimeout(() => setIsSendingEvent(false), SEND_COOLDOWN_MS);
        }
    }, [matchId, lastInsertedId, queue, refreshScore, setLiveLogsCalc]);

    // Foto hochladen. Liefert true bei Erfolg; die Fehlermeldung zeigt der Foto-Dialog selbst an.
    // Fotos sind zu groß für den lokalen Speicher und gehen nur direkt.
    const uploadPhoto = useCallback(async (base64) => {
        try {
            const json = await apiRequest('matcheventLogs/add/' + matchId, 'POST', {
                refereePIN: getPin(matchId),
                matchEventCode: CODE.PHOTO_UPLOAD,
                datetimeSent: DateFunctions.getLocalDatetime(),
                photo: `data:image/jpg;base64,${base64}`,
            });
            if (isLoggedInResponse(json)) {
                setLiveLogsCalc(json.object);
                setNextSendAlive();
                return true;
            }
            if (hasLogsCalc(json)) setLiveLogsCalc(json.object); // z.B. isLoggedIn 0
        } catch (e) {
            // fällt durch auf false
        }
        return false;
    }, [matchId, setNextSendAlive, setLiveLogsCalc]);

    // Abgelehntes Ereignis erneut versuchen oder verwerfen (dann auch den lokalen Spielstand zurücknehmen)
    const retryQueued = useCallback((id) => queue.retry(id), [queue]);
    const discardQueued = useCallback(async (id) => {
        const removed = queue.discard(id);
        if (removed?.op === 'color') {
            setTeamColors((prev) => ({...prev, [removed.slot]: match[removed.slot]?.color ?? null}));
        }
        if (removed?.saveScore) {
            await AsyncStorageFunctions.undoScore(removed.code, matchId, removed.teamId);
            await refreshScore();
        }
    }, [queue, match, matchId, refreshScore]);

    const errorMessage = sendError ?? (pingFailed ? MSG_NO_CONNECTION : null);
    const dismissError = useCallback(() => setSendError(null), []);

    return {
        isLoading,
        events,
        eventsFailed,
        liveLogsCalc,
        logs,
        isSendingEvent,
        storedScore,
        receivedAtRef,
        errorMessage,
        dismissError,
        sendEvent,
        submitEvent,
        cancelEvent,
        undoLastEvent,
        canUndo,
        queueItems,
        queueReady,
        teamColors,
        saveRemarksDraft,
        saveTeamColor,
        retryQueued,
        discardQueued,
        uploadPhoto,
    };
}
