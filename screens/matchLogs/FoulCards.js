import {memo} from 'react';
import * as FoulFunctions from '../../components/functions/FoulFunctions';
import {useTick} from './useTicker';

// Gibt es für dieses Team und diesen Foul-Code mindestens eine laufende Sperre (reEntryTime)?
function hasActiveSuspension(logs, code, teamId) {
    const perPlayer = logs[code + '_V2']?.[teamId];
    if (!perPlayer) return false;
    return Object.values(perPlayer).some(
        (entry) => entry?.reEntryTime && Object.keys(entry.reEntryTime).length > 0
    );
}

/**
 * Foul-Karten samt Sperren-Countdown. Der Sekundentakt läuft nur, solange eine Sperre
 * angezeigt wird, und rendert nur diese Komponente neu, nicht den Screen.
 * Die Sekunden seit der letzten Server-Antwort kommen aus einem Zeitstempel.
 */
function FoulCards({logs, code, teamId, receivedAtRef}) {
    useTick(hasActiveSuspension(logs, code, teamId));
    const diff = Math.floor((Date.now() - receivedAtRef.current) / 1000);
    return FoulFunctions.getFoulCards(logs, code, teamId, diff) ?? null;
}

// memo: kein Neu-Rendern bei Screen-Änderungen, die Foul-Daten nicht betreffen (z.B. Tippen im Kommentarfeld)
export default memo(FoulCards);
